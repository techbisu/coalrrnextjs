import { describe, it, expect, vi, beforeEach } from 'vitest'
import crypto from 'crypto'
import {
  FormDLedgerService,
  FormDTransactionPayload,
} from '@/modules/disbursement/services/FormDLedgerService'
import {
  BankBatchFileGenerator,
  BankBatchLineItem,
} from '@/modules/disbursement/services/BankBatchFileGenerator'
import {
  ReleaseDisbursementBatchUseCase,
  ReleaseDisbursementBatchRequest,
} from '@/application/use-cases/disbursement/ReleaseDisbursementBatchUseCase'
import {
  SettleDisbursementBatchUseCase,
  SettleDisbursementBatchRequest,
} from '@/application/use-cases/disbursement/SettleDisbursementBatchUseCase'
import {
  IDisbursementRepository,
  DisbursementOrderDTO,
  DisbursementOrderLineDTO,
  FormDLedgerRecordDTO,
  CreateFormDRecordDTO,
} from '@/modules/disbursement/interfaces/IDisbursementRepository'
import { disbursementConfig } from '@/core/config/disbursement.config'
import { roundToBankers } from '@/lib/utils/formatters'
import { EventBus } from '@/core/notifications/EventBus'

// Mock EventBus to verify outbox dispatch without network/database
vi.mock('@/core/notifications/EventBus', () => ({
  EventBus: { publish: vi.fn().mockResolvedValue(undefined) },
}))

// Mock Audit service
vi.mock('@/core/audit/services/AuditService', () => ({
  Audit: {
    logActivity: vi.fn().mockResolvedValue(undefined),
  },
}))

class InMemoryDisbursementRepository implements Partial<IDisbursementRepository> {
  orders = new Map<string, DisbursementOrderDTO>()
  ledgerEntries = new Map<string, FormDLedgerRecordDTO>()
  claims = new Map<string, { id: string; state: string; updt_ts?: Date; updt_by?: string }>()

  async findOrderById(orderId: string): Promise<DisbursementOrderDTO | null> {
    return this.orders.get(orderId) || null
  }

  async updateOrderStatus(
    orderId: string,
    status: string,
    metadata?: Record<string, unknown>
  ): Promise<boolean> {
    const existing = this.orders.get(orderId)
    if (!existing) return false
    existing.status = status
    if (metadata?.rtgs_status) existing.rtgs_status = String(metadata.rtgs_status)
    if (metadata?.rtgs_ack_file_id) existing.rtgs_ack_file_id = String(metadata.rtgs_ack_file_id)
    if (metadata?.actor) existing.executed_by = String(metadata.actor)
    return true
  }

  async findFormDLedgerByBatchId(batchId: string): Promise<FormDLedgerRecordDTO[]> {
    return Array.from(this.ledgerEntries.values()).filter((e) => e.order_id === batchId)
  }

  async findFormDLedgerByIdempotencyKey(idempotencyKey: string): Promise<FormDLedgerRecordDTO | null> {
    for (const entry of this.ledgerEntries.values()) {
      if (entry.idempotency_key === idempotencyKey) {
        return entry
      }
    }
    return null
  }

  async createFormDLedgerRecord(data: CreateFormDRecordDTO): Promise<FormDLedgerRecordDTO> {
    const existing = await this.findFormDLedgerByIdempotencyKey(data.idempotency_key)
    if (existing) return existing

    const id = data.id || `fld-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
    const record: FormDLedgerRecordDTO = {
      id,
      order_id: data.order_id,
      proposal_id: data.proposal_id,
      plot_id: data.plot_id || null,
      payee_type: data.payee_type,
      payee_pan_hash: data.payee_pan_hash || null,
      payee_name: data.payee_name || 'Payee',
      amount_land: data.amount_land,
      amount_rnr: data.amount_rnr,
      idempotency_key: data.idempotency_key,
      paid_at: new Date(),
      state: data.state || 'RELEASED',
      entry_by: data.entry_by,
      entry_ts: new Date(),
    }
    this.ledgerEntries.set(id, record)

    // link order line if present
    if (data.line_id) {
      const order = this.orders.get(data.order_id)
      const line = order?.lines?.find((l) => l.line_id === data.line_id)
      if (line) {
        line.ledger_entry_id = id
      }
    }

    return record
  }

  async appendLedgerEntry(data: any): Promise<any> {
    for (const entry of this.ledgerEntries.values()) {
      if (entry.idempotency_key === data.idempotency_key) {
        return { success: true, entry_id: entry.id, already_paid: true }
      }
    }
    const id = `fld-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
    const record: FormDLedgerRecordDTO = {
      id,
      order_id: data.order_id,
      proposal_id: 'mock-proposal',
      payee_type: data.payee_type,
      payee_pan_hash: data.payee_pan_hash || null,
      payee_name: data.payee_name || 'Payee',
      amount_land: data.amount_land,
      amount_rnr: data.amount_rnr,
      idempotency_key: data.idempotency_key,
      paid_at: new Date(),
      state: 'RELEASED',
      entry_by: data.entry_by,
      entry_ts: new Date(),
    }
    this.ledgerEntries.set(id, record)
    return { success: true, entry_id: id, already_paid: false }
  }

  async settleFormDLedgerRecord(entryId: string, utr: string, actor: string): Promise<boolean> {
    let matched = false
    for (const [id, record] of this.ledgerEntries.entries()) {
      if (id === entryId || record.order_id === entryId) {
        record.state = 'SETTLED'
        record.rtgs_utr_reference = utr
        matched = true
      }
    }
    return matched
  }

  async updateClaimPaymentStatus(claimId: string, state: string, actor: string): Promise<boolean> {
    const claim = this.claims.get(claimId)
    if (claim) {
      claim.state = state
      claim.updt_by = actor
      claim.updt_ts = new Date()
      return true
    }
    this.claims.set(claimId, { id: claimId, state, updt_by: actor, updt_ts: new Date() })
    return true
  }
}

describe('Wave 3: Form-D Ledger & RTGS Payment Batches ($C9$, BR-6)', () => {
  let repository: InMemoryDisbursementRepository
  let formDLedgerService: FormDLedgerService
  let releaseUseCase: ReleaseDisbursementBatchUseCase
  let settleUseCase: SettleDisbursementBatchUseCase

  // RFC 4122 compliant UUID v4 fixtures
  const mockProposalId = 'a1b2c3d4-e5f6-4a1b-8c2d-3e4f5a6b7c8d'
  const mockBatchId = 'b2c3d4e5-f6a1-4b2c-9d3e-4f5a6b7c8d9e'
  const mockClaimId1 = 'claim-001'
  const mockClaimId2 = 'claim-002'

  beforeEach(() => {
    vi.clearAllMocks()
    repository = new InMemoryDisbursementRepository()
    formDLedgerService = new FormDLedgerService(repository as any)
    releaseUseCase = new ReleaseDisbursementBatchUseCase(repository as any, formDLedgerService, { runInTransaction: <T>(fn: any) => fn({} as any) } as any)
    settleUseCase = new SettleDisbursementBatchUseCase(repository as any, formDLedgerService, { runInTransaction: <T>(fn: any) => fn({} as any) } as any)

    // Seed mock claims
    repository.claims.set(mockClaimId1, { id: mockClaimId1, state: 'PaymentEligible' })
    repository.claims.set(mockClaimId2, { id: mockClaimId2, state: 'PaymentEligible' })

    // Seed a mock batch in CONVERGENCE_VERIFIED status
    const orderLines: DisbursementOrderLineDTO[] = [
      {
        line_id: 'line-001',
        order_id: mockBatchId,
        source_module: 'payroll.compensation',
        payroll_id: 'pay-01',
        payroll_line_id: 'pline-01',
        claim_id: mockClaimId1,
        covers_land: true,
        amount: 250000.5,
      },
      {
        line_id: 'line-002',
        order_id: mockBatchId,
        source_module: 'payroll.compensation',
        payroll_id: 'pay-01',
        payroll_line_id: 'pline-02',
        claim_id: mockClaimId2,
        covers_land: true,
        amount: 500000.0,
      },
    ]

    repository.orders.set(mockBatchId, {
      order_id: mockBatchId,
      order_no: 'DISB/2026/001',
      proposal_id: mockProposalId,
      order_type: 'LAND',
      payee_type: 'INDIVIDUAL',
      payee_pan_last4: '9876',
      payee_pan_hash: 'a'.repeat(64),
      total_amount: 750000.5,
      status: disbursementConfig.orderStatuses.CONVERGENCE_VERIFIED,
      entry_by: 'officer@coalrr.gov.in',
      entry_ts: Math.floor(Date.now() / 1000),
      lines: orderLines,
    })
  })

  describe('1. Statutory Form-D Ledger & Cryptographic SHA-256 Idempotency ($C9$)', () => {
    it('computes deterministic SHA-256 idempotency key adhering to the C9 invariant formula', () => {
      const params = {
        batchId: mockBatchId,
        lineId: 'line-001',
        claimId: mockClaimId1,
        amount: 250000.5,
        ifsc: 'sbin0001234',
      }

      const expectedAmountStr = roundToBankers(250000.5, 2) // '250000.50'
      const rawExpected = `${mockBatchId}:line-001:${mockClaimId1}:${expectedAmountStr}:SBIN0001234`
      const expectedHash = crypto.createHash('sha256').update(rawExpected, 'utf8').digest('hex')

      const computed = FormDLedgerService.computeIdempotencyKey(params)

      expect(computed).toBe(expectedHash)
      expect(computed).toHaveLength(64)
    })

    it('guarantees strict idempotency by rejecting duplicate insertions for the same key', async () => {
      const recordInput: FormDTransactionPayload = {
        batch_id: mockBatchId,
        line_id: 'line-001',
        claim_id: mockClaimId1,
        proposal_id: mockProposalId,
        payee_type: 'INDIVIDUAL',
        beneficiary_name: 'Priya Sharma',
        amount: 250000.5,
        ifsc: 'SBIN0001234',
        payroll_line_id: 'm4-line-001',
        entry_by: 'finance_officer',
      }

      // First call: creates new record
      const firstResult = await formDLedgerService.recordTransaction(recordInput)
      expect(firstResult.is_duplicate).toBe(false)
      expect(firstResult.already_existed).toBe(false)
      expect(firstResult.status).toBe('RELEASED')
      expect(firstResult.amount).toBe('250000.50')

      // Second call with identical input: strictly idempotent
      const secondResult = await formDLedgerService.recordTransaction(recordInput)
      expect(secondResult.is_duplicate).toBe(true)
      expect(secondResult.already_existed).toBe(true)
      expect(secondResult.transaction_id).toBe(firstResult.transaction_id)
      expect(secondResult.idempotency_key).toBe(firstResult.idempotency_key)

      // Total records in repository must be exactly 1
      const storedEntries = await formDLedgerService.getTransactionsByBatch(mockBatchId)
      expect(storedEntries).toHaveLength(1)
    })
  })

  describe('2. RTGS / NEFT / PFMS Bank Batch File Generator', () => {
    it('generates compliant CSV bank transmission batch and computes valid batch hash', () => {
      const items: BankBatchLineItem[] = [
        {
          line_seq: 1,
          beneficiary_name: 'Priya Sharma',
          account_number: '123456789012',
          ifsc_code: 'SBIN0001234',
          amount: 250000.5,
          transaction_reference: 'TXN-b2c3d4e5-001',
          narration: 'CMP/AWD/DISB/2026/001',
        },
        {
          line_seq: 2,
          beneficiary_name: 'Rajesh Kumar, Legal Heir',
          account_number: '987654321098',
          ifsc_code: 'HDFC0005678',
          amount: 500000.0,
          transaction_reference: 'TXN-b2c3d4e5-002',
          narration: 'CMP/AWD/DISB/2026/001',
        },
      ]

      const file = BankBatchFileGenerator.generateBatchFile(mockBatchId, 'DISB/2026/001', items)

      expect(file.line_count).toBe(2)
      expect(file.total_amount).toBe('750000.50')
      expect(file.batch_hash).toHaveLength(64)
      expect(file.filename).toContain('RTGS_BATCH_DISB_2026_001_')

      // Verify CSV layout
      const lines = file.csv_content.split('\r\n')
      expect(lines[0]).toBe(BankBatchFileGenerator.CSV_HEADERS.join(','))
      expect(lines[1]).toContain('1,Priya Sharma,123456789012,SBIN0001234,250000.50,TXN-b2c3d4e5-001,CMP/AWD/DISB/2026/001')
      // Comma in name must be RFC 4180 escaped
      expect(lines[2]).toContain('"Rajesh Kumar, Legal Heir"')

      // Verify batch checksum integrity
      const isChecksumValid = BankBatchFileGenerator.verifyBatchHash(file.csv_content, file.batch_hash)
      expect(isChecksumValid).toBe(true)
    })
  })

  describe('3. ReleaseDisbursementBatchUseCase Lifecycle Transition', () => {
    it('fails if batch is not in CONVERGENCE_VERIFIED status', async () => {
      const order = repository.orders.get(mockBatchId)!
      order.status = disbursementConfig.orderStatuses.DRAFT

      const request: ReleaseDisbursementBatchRequest = {
        batch_id: mockBatchId,
        actor: 'officer_1',
      }

      const result = await releaseUseCase.execute(request)
      expect(result.isFailure).toBe(true)
      expect(String(result.error)).toContain('Status must be CONVERGENCE_VERIFIED')
    })

    it('successfully releases batch, generates Form-D ledger entries, and generates RTGS batch file', async () => {
      const request: ReleaseDisbursementBatchRequest = {
        batch_id: mockBatchId,
        actor: 'finance_officer',
        remarks: 'Authorized for direct bank payout',
      }

      const result = await releaseUseCase.execute(request)
      expect(result.isSuccess).toBe(true)

      const val = result.value!
      expect(val.status).toBe(disbursementConfig.orderStatuses.RELEASED)
      expect(val.batch_hash).toHaveLength(64)
      expect(val.ledger_entries_created).toBe(2)
      expect(val.line_count).toBe(2)
      expect(val.total_amount).toBe('750000.50')

      // Order status updated in repository
      const updatedOrder = await repository.findOrderById(mockBatchId)
      expect(updatedOrder?.status).toBe(disbursementConfig.orderStatuses.RELEASED)
      expect(updatedOrder?.rtgs_status).toBe(disbursementConfig.rtgsStatuses.RELEASED)

      // Form-D entries created in repository
      const ledgerEntries = await repository.findFormDLedgerByBatchId(mockBatchId)
      expect(ledgerEntries).toHaveLength(2)
      expect(ledgerEntries[0].state).toBe('RELEASED')
      expect(ledgerEntries[0].idempotency_key).toBeDefined()
    })

    it('returns existing release result idempotently when called on an already RELEASED batch', async () => {
      const request: ReleaseDisbursementBatchRequest = {
        batch_id: mockBatchId,
        actor: 'finance_officer',
      }

      // First execution
      const res1 = await releaseUseCase.execute(request)
      expect(res1.isSuccess).toBe(true)

      // Second execution on same batch
      const res2 = await releaseUseCase.execute(request)
      expect(res2.isSuccess).toBe(true)
      expect(res2.value!.batch_id).toBe(mockBatchId)
      expect(res2.value!.status).toBe(disbursementConfig.orderStatuses.RELEASED)

      // No new ledger entries created
      const ledgerEntries = await repository.findFormDLedgerByBatchId(mockBatchId)
      expect(ledgerEntries).toHaveLength(2)
    })
  })

  describe('4. SettleDisbursementBatchUseCase & Claims Payment State', () => {
    beforeEach(async () => {
      // First release the batch so it is in RELEASED status
      await releaseUseCase.execute({
        batch_id: mockBatchId,
        actor: 'finance_officer',
      })
    })

    it('successfully settles batch with UTR details, updates Form-D ledger and marks claims as Paid', async () => {
      const request: SettleDisbursementBatchRequest = {
        batch_id: mockBatchId,
        batch_utr: 'UTR-BANK-20261027-0099',
        actor: 'settlement_agent',
        utr_records: [
          { line_id: 'line-001', utr_reference: 'UTR-LINE-001-XYZ' },
          { line_id: 'line-002', utr_reference: 'UTR-LINE-002-ABC' },
        ],
      }

      const result = await settleUseCase.execute(request)
      expect(result.isSuccess).toBe(true)

      const val = result.value!
      expect(val.status).toBe(disbursementConfig.orderStatuses.SETTLED)
      expect(val.settled_lines_count).toBe(2)
      expect(val.claims_marked_paid).toBe(2)
      expect(val.batch_utr).toBe('UTR-BANK-20261027-0099')

      // Claims updated to 'Paid'
      const claim1 = repository.claims.get(mockClaimId1)
      const claim2 = repository.claims.get(mockClaimId2)
      expect(claim1?.state).toBe('Paid')
      expect(claim2?.state).toBe('Paid')

      // Form-D ledger records updated to SETTLED
      const ledgerEntries = await repository.findFormDLedgerByBatchId(mockBatchId)
      expect(ledgerEntries.every((e) => e.state === 'SETTLED')).toBe(true)

      // EventBus published DISBURSEMENT_SETTLED event
      expect(EventBus.publish).toHaveBeenCalledWith(
        expect.objectContaining({
          event_name: 'DISBURSEMENT_SETTLED',
          module: 'disbursement',
          entity_id: mockBatchId,
          data: expect.objectContaining({
            batch_id: mockBatchId,
            settled_lines_count: 2,
            claims_marked_paid: 2,
          }),
        }),
        undefined
      )
    })

    it('returns existing settlement idempotently if batch is already SETTLED', async () => {
      const request: SettleDisbursementBatchRequest = {
        batch_id: mockBatchId,
        batch_utr: 'UTR-BANK-20261027-0099',
        actor: 'settlement_agent',
      }

      const firstSettle = await settleUseCase.execute(request)
      expect(firstSettle.isSuccess).toBe(true)

      const secondSettle = await settleUseCase.execute(request)
      expect(secondSettle.isSuccess).toBe(true)
      expect(secondSettle.value!.status).toBe(disbursementConfig.orderStatuses.SETTLED)
    })
  })
})
