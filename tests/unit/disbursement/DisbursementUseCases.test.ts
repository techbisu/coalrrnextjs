import { describe, it, expect, vi, beforeEach } from 'vitest'
import { CreateDisbursementOrderUseCase } from '@/application/use-cases/disbursement/CreateDisbursementOrderUseCase'
import { CheckConvergenceUseCase } from '@/application/use-cases/disbursement/CheckConvergenceUseCase'
import { ReleaseDisbursementBatchUseCase } from '@/application/use-cases/disbursement/ReleaseDisbursementBatchUseCase'
import { SettleDisbursementBatchUseCase } from '@/application/use-cases/disbursement/SettleDisbursementBatchUseCase'
import { FormDLedgerService } from '@/modules/disbursement/services/FormDLedgerService'
import { TransformToTribunalUseCase } from '@/application/use-cases/disbursement/TransformToTribunalUseCase'
import { ApproveDisbursementOrderUseCase } from '@/application/use-cases/disbursement/ApproveDisbursementOrderUseCase'
import { DisbursementSecurityService } from '@/modules/disbursement/services/DisbursementSecurityService'
import { onDisbursementCompletedReaction } from '@/core/jobs/handlers/onDisbursementCompleted.reaction'
import {
  IDisbursementRepository,
  DisbursementOrderDTO,
  DisbursementOrderLineDTO,
  ConvergenceCheckResult,
  PaymentRecordResult,
  TribunalTransformResult,
  ExhaustMonetaryResult,
  AppendLedgerEntryDTO,
  AppendLedgerResult,
  FormDLedgerRecordDTO,
  ChainVerificationResult,
  AnnuityScheduleDTO,
  AnnuityInstallmentDTO,
  CreateAnnuityScheduleDTO,
  PlotPurchaseStatusSyncResult,
} from '@/modules/disbursement/interfaces/IDisbursementRepository'
import { disbursementConfig } from '@/core/config/disbursement.config'
import { CLAIM_STATES } from '@/core/config/claims.config'

// Mock EventBus to prevent real DB calls during tests
vi.mock('@/core/notifications/EventBus', () => ({
  EventBus: { publish: vi.fn().mockResolvedValue(undefined) },
}))

// Mock db to prevent connection attempts in unit tests
vi.mock('@/lib/db', () => ({
  db: {
    $queryRaw: vi.fn().mockResolvedValue([]),
    form_i_claim: {
      update: vi.fn().mockResolvedValue({}),
      findUnique: vi.fn().mockResolvedValue(null),
    },
  },
}))

class MockDisbursementRepository implements IDisbursementRepository {
  orders = new Map<string, DisbursementOrderDTO>()
  lines = new Map<string, DisbursementOrderLineDTO[]>()

  async findOrderById(orderId: string): Promise<DisbursementOrderDTO | null> {
    const ord = this.orders.get(orderId)
    if (!ord) return null
    return {
      ...ord,
      lines: this.lines.get(orderId) || [],
    }
  }

  async findOrdersByProposal(proposalId: string, status?: string): Promise<DisbursementOrderDTO[]> {
    return Array.from(this.orders.values()).filter(
      (o) => o.proposal_id === proposalId && (!status || o.status === status)
    )
  }

  // Counter ensures each createOrder call produces a distinct UUID-format ID.
  private _orderSeq = 0

  async createOrder(data: Omit<DisbursementOrderDTO, 'order_id' | 'entry_ts'>): Promise<DisbursementOrderDTO> {
    this._orderSeq += 1
    const seq = String(this._orderSeq).padStart(12, '0')
    const order_id = `11111111-1111-4111-8111-${seq}`
    const order: DisbursementOrderDTO = {
      order_id,
      ...data,
      entry_ts: Math.floor(Date.now() / 1000),
    }
    this.orders.set(order_id, order)
    return order
  }

  async addOrderLines(
    orderId: string,
    linesToAdd: Omit<DisbursementOrderLineDTO, 'line_id' | 'order_id'>[]
  ): Promise<DisbursementOrderLineDTO[]> {
    const created = linesToAdd.map((l, idx) => ({
      line_id: `line-${idx + 1}`,
      order_id: orderId,
      ...l,
    }))
    this.lines.set(orderId, (this.lines.get(orderId) || []).concat(created))
    return created
  }

  ledgerEntries = new Map<string, FormDLedgerRecordDTO>()

  async updateOrderStatus(
    orderId: string,
    status: string,
    metadata?: Record<string, unknown>
  ): Promise<boolean> {
    const ord = this.orders.get(orderId)
    if (ord) {
      ord.status = status
      if (metadata?.rtgs_status) ord.rtgs_status = String(metadata.rtgs_status)
      if (metadata?.rtgs_urn) ord.rtgs_urn = String(metadata.rtgs_urn)
      if (metadata?.rtgs_ack_file_id) ord.rtgs_ack_file_id = String(metadata.rtgs_ack_file_id)
      return true
    }
    return false
  }

  async createFormDLedgerRecord(data: any): Promise<FormDLedgerRecordDTO> {
    const entry: FormDLedgerRecordDTO = {
      id: data.id || `led-${this.ledgerEntries.size + 1}`,
      order_id: data.order_id,
      proposal_id: data.proposal_id,
      plot_id: data.plot_id,
      payee_type: data.payee_type,
      payee_pan_hash: data.payee_pan_hash,
      payee_name: data.payee_name,
      amount_land: data.amount_land,
      amount_rnr: data.amount_rnr,
      paid_at: new Date().toISOString(),
      state: data.state || 'RELEASED',
      entry_by: data.entry_by,
      idempotency_key: data.idempotency_key,
    }
    this.ledgerEntries.set(entry.id, entry)
    return entry
  }

  async findFormDLedgerByBatchId(batchId: string): Promise<FormDLedgerRecordDTO[]> {
    return Array.from(this.ledgerEntries.values()).filter((e) => e.order_id === batchId)
  }

  async settleFormDLedgerRecord(
    _lineId: string,
    _utr: string,
    _actor: string
  ): Promise<boolean> {
    return true
  }

  async updateClaimPaymentStatus(
    _claimId: string,
    _status: string,
    _actor: string
  ): Promise<boolean> {
    return true
  }

  clearedTribunalPossessionFreezes: Array<{ orderId: string; actor: string }> = []
  approveOrderCalls: Array<{ orderId: string; approver: string; remarks?: string }> = []

  async approveOrder(orderId: string, approver: string, remarks?: string): Promise<DisbursementOrderDTO> {
    const ord = this.orders.get(orderId)
    if (!ord) throw new Error('Order not found')
    ord.status = disbursementConfig.orderStatuses.FINANCE_APPROVED
    ord.approved_by = approver
    ord.approved_ts = Math.floor(Date.now() / 1000)
    this.approveOrderCalls.push({ orderId, approver, remarks })
    return { ...ord }
  }

  async clearTribunalPossessionFreeze(orderId: string, actor: string): Promise<void> {
    this.clearedTribunalPossessionFreezes.push({ orderId, actor })
  }

  async checkConvergence(orderId: string): Promise<ConvergenceCheckResult> {
    return {
      can_proceed: true,
      order_type: disbursementConfig.orderTypes.COMBINED,
      payee_pan: '1234',
      lines_total: 2,
      lines_passing: 2,
      failures: [],
      needs_tribunal: false,
      tribunal_lines: 0,
    }
  }

  async recordPayment(
    orderId: string,
    rtgsUrn: string,
    _actor: string,
    _rtgsAckFileId?: string | null
  ): Promise<PaymentRecordResult> {
    const ord = this.orders.get(orderId)
    if (ord) {
      ord.status = disbursementConfig.orderStatuses.EXECUTED
      ord.rtgs_urn = rtgsUrn
    }
    return {
      success: true,
      order_id: orderId,
      status: disbursementConfig.orderStatuses.EXECUTED,
      rtgs_urn: rtgsUrn,
      ledger_entries_created: 2,
    }
  }

  async transformToTribunal(
    orderId: string,
    courtId: string,
    _reason: string,
    _actor: string
  ): Promise<TribunalTransformResult> {
    const ord = this.orders.get(orderId)
    const prevType = ord?.order_type || disbursementConfig.orderTypes.LAND
    if (ord) {
      ord.order_type = disbursementConfig.orderTypes.TRIBUNAL
      ord.payee_type = disbursementConfig.payeeTypes.TRIBUNAL
      ord.court_id = courtId
    }
    return {
      success: true,
      order_id: orderId,
      court_id: courtId,
      previous_type: prevType,
    }
  }

  async exhaustForMonetary(
    _shareRegId: string,
    _payrollLineId: string,
    _payeePanHash: string,
    _actor: string
  ): Promise<ExhaustMonetaryResult> {
    this.exhaustForMonetaryCalls.push({ shareRegId: _shareRegId, payrollLineId: _payrollLineId })
    return {
      success: true,
      entry_id: 'ent-1',
      already_burned: false,
    }
  }

  // Track calls to exhaustForMonetary for P0 test assertions
  exhaustForMonetaryCalls: Array<{ shareRegId: string; payrollLineId: string }> = []

  async appendLedgerEntry(_data: AppendLedgerEntryDTO): Promise<AppendLedgerResult> {
    return {
      success: true,
      entry_id: 'ledger-entry-1',
      already_paid: false,
    }
  }

  syncSettledBatchToPurchaseStatusCalls: Array<{ orderId: string; actor: string }> = []
  async syncSettledBatchToPurchaseStatus(
    orderId: string,
    actor: string
  ): Promise<PlotPurchaseStatusSyncResult> {
    this.syncSettledBatchToPurchaseStatusCalls.push({ orderId, actor })
    return { plots_synced: 1, total_acres_settled: 2.5 }
  }

  async findFormDLedgerEntries(): Promise<FormDLedgerRecordDTO[]> {
    return []
  }

  async countFormDLedgerEntries(): Promise<number> {
    return 0
  }

  async verifyLedgerChain(): Promise<ChainVerificationResult> {
    return { valid: true, total_entries: 0, verified_count: 0, broken_at_entry_id: null, broken_at_index: null }
  }

  async createAnnuitySchedule(data: CreateAnnuityScheduleDTO): Promise<AnnuityScheduleDTO> {
    return {
      schedule_id: 'sch-1',
      award_line_id: data.award_line_id,
      monthly_amount: data.monthly_amount,
      total_months: data.total_months,
      start_date: data.start_date,
      status: 'ACTIVE',
      entry_by: data.entry_by,
      entry_ts: 1000,
    }
  }

  async findAnnuitySchedules(): Promise<AnnuityScheduleDTO[]> {
    return []
  }

  async getPendingAnnuityInstallments(): Promise<AnnuityInstallmentDTO[]> {
    return []
  }

  async transferAnnuitySuccessor(scheduleId: string, newCitizenId: string): Promise<AnnuityScheduleDTO> {
    return {
      schedule_id: scheduleId,
      award_line_id: 'award-1',
      monthly_amount: 1000,
      total_months: 12,
      start_date: '2026-01-01',
      current_payee_citizen: newCitizenId,
      status: 'ACTIVE',
      entry_by: 'user',
      entry_ts: 1000,
    }
  }

  async markInstallmentPaid(installmentId: string, orderId: string): Promise<AnnuityInstallmentDTO> {
    return {
      installment_id: installmentId,
      schedule_id: 'sch-1',
      seq: 1,
      due_date: '2026-01-01',
      order_id: orderId,
      status: 'PAID',
    }
  }

  async reconcileOrder(orderId: string): Promise<DisbursementOrderDTO> {
    const ord = this.orders.get(orderId)
    if (!ord) throw new Error('Order not found')
    ord.status = disbursementConfig.orderStatuses.RECONCILED
    return ord
  }

  async reverseLedgerEntry(): Promise<AppendLedgerResult> {
    return { success: true, entry_id: 'rev-1', already_paid: false }
  }

  async claimInstallment(installmentId: string): Promise<boolean> {
    return false
  }
}

describe('Disbursement & Permanent Ledger Use Cases (Module 8)', () => {
  let repo: MockDisbursementRepository
  const mockTx = { runInTransaction: <T>(fn: any) => fn({} as any) } as any
  const sampleProposalId = '22222222-2222-4222-8222-222222222222'
  const sampleCourtId = '33333333-3333-4333-8333-333333333333'
  const samplePanHash = 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855'

  beforeEach(() => {
    repo = new MockDisbursementRepository()
  })

  describe('CreateDisbursementOrderUseCase', () => {
    it('successfully creates order with lines', async () => {
      const useCase = new CreateDisbursementOrderUseCase(repo, mockTx)
      const result = await useCase.execute({
        proposal_id: sampleProposalId,
        order_type: disbursementConfig.orderTypes.COMBINED,
        payee_type: disbursementConfig.payeeTypes.INDIVIDUAL,
        payee_pan_hash: samplePanHash,
        payee_pan_last4: '1234',
        total_amount: 500000,
        amount_land: 350000,
        amount_rnr: 150000,
        entry_by: 'user-1',
        lines: [
          {
            source_module: disbursementConfig.sourceModules.COMPENSATION_PAYROLL,
            payroll_id: 'm4-pay-1',
            payroll_line_id: 'm4-line-1',
            share_reg_id: 'share-1',
            covers_land: true,
            amount: 350000,
          },
          {
            source_module: disbursementConfig.sourceModules.RNR_PAYROLL,
            payroll_id: 'm7-pay-1',
            payroll_line_id: 'm7-line-1',
            paf_id: 'paf-1',
            covers_land: false,
            amount: 150000,
          },
        ],
      })

      expect(result.isSuccess).toBe(true)
      if (result.isSuccess) {
        expect(result.value.order_id).toBeDefined()
        expect(result.value.status).toBe(disbursementConfig.orderStatuses.DRAFT)
        expect(result.value.lines).toHaveLength(2)
      }
    })

    it('creates order without lines (header-only)', async () => {
      const mockTx = { runInTransaction: <T>(fn: any) => fn({} as any) } as any

      const useCase = new CreateDisbursementOrderUseCase(repo, mockTx)
      const result = await useCase.execute({
        proposal_id: sampleProposalId,
        order_type: disbursementConfig.orderTypes.LAND,
        payee_type: disbursementConfig.payeeTypes.GOVERNMENT,
        total_amount: 450000,
        entry_by: 'user-1',
      })

      expect(result.isSuccess).toBe(true)
      if (result.isSuccess) {
        expect(result.value.status).toBe(disbursementConfig.orderStatuses.DRAFT)
        // No lines provided → lines array is absent or empty
        expect(!result.value.lines || result.value.lines.length === 0).toBe(true)
      }
    })

    it('fails when proposal_id is invalid UUID', async () => {
      const useCase = new CreateDisbursementOrderUseCase(repo, mockTx)
      const result = await useCase.execute({
        proposal_id: 'not-a-uuid',
        order_type: disbursementConfig.orderTypes.LAND,
        payee_type: disbursementConfig.payeeTypes.INDIVIDUAL,
        total_amount: 10000,
        entry_by: 'user-1',
      })

      expect(result.isFailure).toBe(true)
      expect(result.error).toBe('validation.disbursement.invalid_uuid')
    })

    it('fails when entry_by is missing', async () => {
      const useCase = new CreateDisbursementOrderUseCase(repo, mockTx)
      const result = await useCase.execute({
        proposal_id: sampleProposalId,
        order_type: disbursementConfig.orderTypes.LAND,
        payee_type: disbursementConfig.payeeTypes.INDIVIDUAL,
        total_amount: 10000,
        entry_by: '',
      })

      expect(result.isFailure).toBe(true)
      expect(result.error).toBe('validation.required_user')
    })

    it('fails when order_type is invalid', async () => {
      const useCase = new CreateDisbursementOrderUseCase(repo, mockTx)
      const result = await useCase.execute({
        proposal_id: sampleProposalId,
        order_type: 'INVALID_TYPE' as any,
        payee_type: disbursementConfig.payeeTypes.INDIVIDUAL,
        total_amount: 10000,
        entry_by: 'user-1',
      })

      expect(result.isFailure).toBe(true)
    })

    it('fails when total_amount is below minimum', async () => {
      const useCase = new CreateDisbursementOrderUseCase(repo, mockTx)
      const result = await useCase.execute({
        proposal_id: sampleProposalId,
        order_type: disbursementConfig.orderTypes.LAND,
        payee_type: disbursementConfig.payeeTypes.INDIVIDUAL,
        total_amount: 0,
        entry_by: 'user-1',
      })

      expect(result.isFailure).toBe(true)
      expect(result.error).toBe('validation.disbursement.min_amount')
    })
  })

  describe('CheckConvergenceUseCase', () => {
    it('verifies convergence and updates order status', async () => {
      const createUseCase = new CreateDisbursementOrderUseCase(repo, mockTx)
      const created = await createUseCase.execute({
        proposal_id: sampleProposalId,
        order_type: disbursementConfig.orderTypes.COMBINED,
        payee_type: disbursementConfig.payeeTypes.INDIVIDUAL,
        total_amount: 100000,
        entry_by: 'user-1',
      })

      expect(created.isSuccess).toBe(true)
      const orderId = (created as any).value.order_id

      const checkUseCase = new CheckConvergenceUseCase(repo)
      const result = await checkUseCase.execute({ order_id: orderId })

      expect(result.isSuccess).toBe(true)
      if (result.isSuccess) {
        expect(result.value.can_proceed).toBe(true)
        expect(result.value.lines_passing).toBe(2)
      }

      const updated = await repo.findOrderById(orderId)
      expect(updated?.status).toBe(disbursementConfig.orderStatuses.CONVERGENCE_VERIFIED)
    })

    it('fails when order does not exist', async () => {
      const checkUseCase = new CheckConvergenceUseCase(repo)
      const result = await checkUseCase.execute({
        order_id: '99999999-9999-4999-8999-999999999999',
      })

      expect(result.isFailure).toBe(true)
      expect(result.error).toBe('validation.disbursement.order_not_found')
    })

    it('fails when order_id is not a valid UUID', async () => {
      const checkUseCase = new CheckConvergenceUseCase(repo)
      const result = await checkUseCase.execute({ order_id: 'not-a-uuid' })

      expect(result.isFailure).toBe(true)
      expect(result.error).toBe('validation.disbursement.invalid_uuid')
    })
  })

  describe('ReleaseDisbursementBatchUseCase & SettleDisbursementBatchUseCase', () => {
    it('releases batch from CONVERGENCE_VERIFIED and settles with UTR reference, firing EventBus', async () => {
      const { EventBus } = await import('@/core/notifications/EventBus')

      const createUseCase = new CreateDisbursementOrderUseCase(repo, mockTx)
      const created = await createUseCase.execute({
        proposal_id: sampleProposalId,
        order_type: disbursementConfig.orderTypes.LAND,
        payee_type: disbursementConfig.payeeTypes.INDIVIDUAL,
        payee_pan_hash: samplePanHash,
        total_amount: 250000,
        entry_by: 'user-1',
        lines: [
          {
            source_module: disbursementConfig.sourceModules.COMPENSATION_PAYROLL,
            payroll_id: 'm4-pay-1',
            payroll_line_id: 'm4-line-1',
            share_reg_id: 'share-1',
            claim_id: 'claim-1',
            covers_land: true,
            amount: 250000,
          },
        ],
      })

      const orderId = (created as any).value.order_id

      // Order must be CONVERGENCE_VERIFIED before release
      await repo.updateOrderStatus(orderId, disbursementConfig.orderStatuses.CONVERGENCE_VERIFIED)

      const formDLedgerService = new FormDLedgerService(repo)
      const releaseUseCase = new ReleaseDisbursementBatchUseCase(repo, formDLedgerService, mockTx)
      const releaseResult = await releaseUseCase.execute({
        batch_id: orderId,
        actor: 'finance_officer',
      })

      expect(releaseResult.isSuccess).toBe(true)
      if (releaseResult.isSuccess) {
        expect(releaseResult.value.status).toBe(disbursementConfig.orderStatuses.RELEASED)
        expect(releaseResult.value.batch_hash).toBeDefined()
      }

      // EventBus.publish must have been called for DISBURSEMENT_RELEASED
      expect(EventBus.publish).toHaveBeenCalledWith(
        expect.objectContaining({ event_name: 'DISBURSEMENT_RELEASED' }),
        undefined
      )

      // Now settle the batch
      const settleUseCase = new SettleDisbursementBatchUseCase(repo, formDLedgerService, mockTx)
      const settleResult = await settleUseCase.execute({
        batch_id: orderId,
        batch_utr: 'UTR-TEST-12345',
        actor: 'finance_officer',
      })

      expect(settleResult.isSuccess).toBe(true)
      if (settleResult.isSuccess) {
        expect(settleResult.value.status).toBe(disbursementConfig.orderStatuses.SETTLED)
        expect(settleResult.value.claims_marked_paid).toBe(1)
        expect(settleResult.value.plots_synced).toBe(1)
      }
      expect(repo.syncSettledBatchToPurchaseStatusCalls).toHaveLength(1)
      expect(repo.syncSettledBatchToPurchaseStatusCalls[0].orderId).toBe(orderId)

      // Strict Idempotency: Second attempt to settle returns existing result without duplicating
      const secondAttempt = await settleUseCase.execute({
        batch_id: orderId,
        batch_utr: 'UTR-TEST-12345',
        actor: 'finance_officer',
      })

      expect(secondAttempt.isSuccess).toBe(true)
      if (secondAttempt.isSuccess) {
        expect(secondAttempt.value.status).toBe(disbursementConfig.orderStatuses.SETTLED)
      }
    })

    it('rejects DRAFT batch release — requires CONVERGENCE_VERIFIED status', async () => {
      const createUseCase = new CreateDisbursementOrderUseCase(repo, mockTx)
      const created = await createUseCase.execute({
        proposal_id: sampleProposalId,
        order_type: disbursementConfig.orderTypes.LAND,
        payee_type: disbursementConfig.payeeTypes.INDIVIDUAL,
        total_amount: 100000,
        entry_by: 'user-1',
        lines: [
          {
            source_module: disbursementConfig.sourceModules.COMPENSATION_PAYROLL,
            payroll_id: 'm4-pay-draft',
            payroll_line_id: 'm4-line-draft',
            covers_land: true,
            amount: 100000,
          },
        ],
      })

      const orderId = (created as any).value.order_id
      // Order is DRAFT by default — should NOT be releasable
      const formDLedgerService = new FormDLedgerService(repo)
      const releaseUseCase = new ReleaseDisbursementBatchUseCase(repo, formDLedgerService, mockTx)
      const result = await releaseUseCase.execute({
        batch_id: orderId,
        actor: 'finance_officer',
      })

      expect(result.isFailure).toBe(true)
      expect(result.error).toContain('batch_not_converged')
    })

    it('rejects settlement from unreleased status (requires RELEASED)', async () => {
      const createUseCase = new CreateDisbursementOrderUseCase(repo, mockTx)
      const created = await createUseCase.execute({
        proposal_id: sampleProposalId,
        order_type: disbursementConfig.orderTypes.RNR,
        payee_type: disbursementConfig.payeeTypes.INDIVIDUAL,
        total_amount: 80000,
        entry_by: 'user-1',
        lines: [
          {
            source_module: disbursementConfig.sourceModules.RNR_PAYROLL,
            payroll_id: 'm7-pay-1',
            payroll_line_id: 'm7-line-1',
            paf_id: 'paf-1',
            covers_land: false,
            amount: 80000,
          },
        ],
      })

      const orderId = (created as any).value.order_id
      await repo.updateOrderStatus(orderId, disbursementConfig.orderStatuses.CONVERGENCE_VERIFIED)

      const formDLedgerService = new FormDLedgerService(repo)
      const settleUseCase = new SettleDisbursementBatchUseCase(repo, formDLedgerService, mockTx)
      const result = await settleUseCase.execute({
        batch_id: orderId,
        batch_utr: 'UTR-CONV-999',
        actor: 'finance_officer',
      })

      expect(result.isFailure).toBe(true)
      expect(result.error).toBe('validation.disbursement.batch_not_released')
    })
  })

  describe('TransformToTribunalUseCase', () => {
    it('redirects disputed order to court tribunal account', async () => {
      const createUseCase = new CreateDisbursementOrderUseCase(repo, mockTx)
      const created = await createUseCase.execute({
        proposal_id: sampleProposalId,
        order_type: disbursementConfig.orderTypes.LAND,
        payee_type: disbursementConfig.payeeTypes.INDIVIDUAL,
        total_amount: 100000,
        entry_by: 'user-1',
      })

      const orderId = (created as any).value.order_id
      const transformUseCase = new TransformToTribunalUseCase(repo)
      const result = await transformUseCase.execute({
        order_id: orderId,
        court_id: sampleCourtId,
        reason: 'Title dispute between legal heirs under Title Suit 42/2026',
        actor: 'legal_officer',
      })

      expect(result.isSuccess).toBe(true)
      if (result.isSuccess) {
        expect(result.value.court_id).toBe(sampleCourtId)
      }

      const transformed = await repo.findOrderById(orderId)
      expect(transformed?.order_type).toBe(disbursementConfig.orderTypes.TRIBUNAL)
      expect(transformed?.payee_type).toBe(disbursementConfig.payeeTypes.TRIBUNAL)
      expect(transformed?.court_id).toBe(sampleCourtId)
    })

    it('fails when actor is missing', async () => {
      const transformUseCase = new TransformToTribunalUseCase(repo)
      const result = await transformUseCase.execute({
        order_id: '11111111-1111-4111-8111-111111111111',
        court_id: sampleCourtId,
        reason: 'Title dispute under Suit 42/2026',
        actor: '',
      })

      expect(result.isFailure).toBe(true)
      expect(result.error).toBe('validation.required_user')
    })

    it('fails when order does not exist', async () => {
      const transformUseCase = new TransformToTribunalUseCase(repo)
      const result = await transformUseCase.execute({
        order_id: '99999999-9999-4999-8999-999999999999',
        court_id: sampleCourtId,
        reason: 'Title dispute under Suit 42/2026',
        actor: 'legal_officer',
      })

      expect(result.isFailure).toBe(true)
      expect(result.error).toBe('validation.disbursement.order_not_found')
    })

    it('fails when court_id is not a valid UUID', async () => {
      const transformUseCase = new TransformToTribunalUseCase(repo)
      const result = await transformUseCase.execute({
        order_id: '11111111-1111-4111-8111-111111111111',
        court_id: 'not-a-uuid',
        reason: 'Title dispute under Suit 42/2026',
        actor: 'legal_officer',
      })

      expect(result.isFailure).toBe(true)
      expect(result.error).toBe('validation.disbursement.invalid_uuid')
    })

    it('fails when reason is too short', async () => {
      const transformUseCase = new TransformToTribunalUseCase(repo)
      const result = await transformUseCase.execute({
        order_id: '11111111-1111-4111-8111-111111111111',
        court_id: sampleCourtId,
        reason: 'no',
        actor: 'legal_officer',
      })

      expect(result.isFailure).toBe(true)
      expect(result.error).toBe('validation.disbursement.reason_required')
    })
  })

  // ══════════════════════════════════════════════════════════════════════════
  // P0 REMEDIATION TESTS — Finding E.1: XOR Burn Guard (monetary_in_lieu)
  // ══════════════════════════════════════════════════════════════════════════
  describe('XOR Burn Guard — monetary_in_lieu (P0 — Finding E.1)', () => {
    it('does NOT exhaust employment eligibility when claimant chose JOB (monetary_in_lieu: false)', async () => {
      // Scenario: Ramesh owns 2 acres, chose employment (Field 15 = false).
      // He receives land compensation. His job eligibility must NOT be destroyed.
      const createUseCase = new CreateDisbursementOrderUseCase(repo, mockTx)
      const created = await createUseCase.execute({
        proposal_id: sampleProposalId,
        order_type: disbursementConfig.orderTypes.LAND,
        payee_type: disbursementConfig.payeeTypes.INDIVIDUAL,
        payee_pan_hash: samplePanHash,
        payee_pan_last4: '9999',
        total_amount: 200000,
        amount_land: 200000,
        entry_by: 'officer-1',
        lines: [
          {
            source_module: disbursementConfig.sourceModules.COMPENSATION_PAYROLL,
            payroll_id: 'm4-pay-job',
            payroll_line_id: 'm4-line-job',
            share_reg_id: 'share-job-001',
            covers_land: true,
            monetary_in_lieu: false, // ← chose employment, NOT cash
            amount: 200000,
          },
        ],
      })

      const orderId = (created as any).value.order_id
      await repo.updateOrderStatus(orderId, disbursementConfig.orderStatuses.RELEASED)

      const formDLedgerService = new FormDLedgerService(repo)
      const settleUseCase = new SettleDisbursementBatchUseCase(repo, formDLedgerService, mockTx)
      const result = await settleUseCase.execute({
        batch_id: orderId,
        batch_utr: 'UTR-JOB-001',
        actor: 'finance_officer',
      })

      expect(result.isSuccess).toBe(true)
      // CRITICAL: exhaustForMonetary must NOT have been called — Ramesh keeps his job right
      expect(repo.exhaustForMonetaryCalls).toHaveLength(0)
    })

    it('exhausts employment eligibility when claimant chose MONEY (monetary_in_lieu: true)', async () => {
      // Scenario: Sita owns 1.5 acres, chose cash in lieu of employment (Field 15 = true).
      // She receives land compensation. Her employment eligibility MUST be burned (XOR).
      const createUseCase = new CreateDisbursementOrderUseCase(repo, mockTx)
      const created = await createUseCase.execute({
        proposal_id: sampleProposalId,
        order_type: disbursementConfig.orderTypes.LAND,
        payee_type: disbursementConfig.payeeTypes.INDIVIDUAL,
        payee_pan_hash: samplePanHash,
        payee_pan_last4: '8888',
        total_amount: 150000,
        amount_land: 150000,
        entry_by: 'officer-1',
        lines: [
          {
            source_module: disbursementConfig.sourceModules.COMPENSATION_PAYROLL,
            payroll_id: 'm4-pay-money',
            payroll_line_id: 'm4-line-money',
            share_reg_id: 'share-money-001',
            covers_land: true,
            monetary_in_lieu: true, // ← explicitly chose cash over job
            amount: 150000,
          },
        ],
      })

      const orderId = (created as any).value.order_id
      await repo.updateOrderStatus(orderId, disbursementConfig.orderStatuses.RELEASED)

      const formDLedgerService = new FormDLedgerService(repo)
      const settleUseCase = new SettleDisbursementBatchUseCase(repo, formDLedgerService, mockTx)
      const result = await settleUseCase.execute({
        batch_id: orderId,
        batch_utr: 'UTR-MONEY-001',
        actor: 'finance_officer',
      })

      expect(result.isSuccess).toBe(true)
      // CRITICAL: exhaustForMonetary MUST have been called exactly once for share-money-001
      expect(repo.exhaustForMonetaryCalls).toHaveLength(1)
      expect(repo.exhaustForMonetaryCalls[0].shareRegId).toBe('share-money-001')
      expect(repo.exhaustForMonetaryCalls[0].payrollLineId).toBe('m4-line-money')
    })
  })

  // ══════════════════════════════════════════════════════════════════════════
  // P1 REMEDIATION TESTS — Layer 4: ApproveDisbursementOrderUseCase
  // ══════════════════════════════════════════════════════════════════════════
  describe('ApproveDisbursementOrderUseCase (P1 — Finding A.3)', () => {
    it('successfully approves CONVERGENCE_VERIFIED order and publishes DISBURSEMENT_ORDER_APPROVED', async () => {
      const { EventBus } = await import('@/core/notifications/EventBus')
      vi.clearAllMocks()

      const createUseCase = new CreateDisbursementOrderUseCase(repo, mockTx)
      const created = await createUseCase.execute({
        proposal_id: sampleProposalId,
        order_type: disbursementConfig.orderTypes.LAND,
        payee_type: disbursementConfig.payeeTypes.INDIVIDUAL,
        total_amount: 300000,
        entry_by: 'officer-1',
      })

      const orderId = (created as any).value.order_id
      await repo.updateOrderStatus(orderId, disbursementConfig.orderStatuses.CONVERGENCE_VERIFIED)

      const approveUseCase = new ApproveDisbursementOrderUseCase(repo)
      const result = await approveUseCase.execute({
        order_id: orderId,
        actor: 'finance_manager_1',
        remarks: 'All documents verified and audited',
      })

      expect(result.isSuccess).toBe(true)
      if (result.isSuccess) {
        expect(result.value.status).toBe(disbursementConfig.orderStatuses.FINANCE_APPROVED)
        expect(result.value.approved_by).toBe('finance_manager_1')
      }

      // Order in repository must be updated
      const updatedOrder = await repo.findOrderById(orderId)
      expect(updatedOrder?.status).toBe(disbursementConfig.orderStatuses.FINANCE_APPROVED)

      // EventBus must be notified
      expect(EventBus.publish).toHaveBeenCalledWith(
        expect.objectContaining({
          event_name: 'DISBURSEMENT_ORDER_APPROVED',
          entity_id: orderId,
          user_id: 'finance_manager_1',
        })
      )
    })

    it('rejects approval when order is in DRAFT (requires CONVERGENCE_VERIFIED)', async () => {
      const createUseCase = new CreateDisbursementOrderUseCase(repo, mockTx)
      const created = await createUseCase.execute({
        proposal_id: sampleProposalId,
        order_type: disbursementConfig.orderTypes.LAND,
        payee_type: disbursementConfig.payeeTypes.INDIVIDUAL,
        total_amount: 150000,
        entry_by: 'officer-1',
      })

      const orderId = (created as any).value.order_id
      // Order is in DRAFT status
      const approveUseCase = new ApproveDisbursementOrderUseCase(repo)
      const result = await approveUseCase.execute({
        order_id: orderId,
        actor: 'finance_manager_1',
      })

      expect(result.isFailure).toBe(true)
      expect(result.error).toBe('validation.disbursement.order_not_convergence_verified')
    })

    it('fails when order does not exist', async () => {
      const approveUseCase = new ApproveDisbursementOrderUseCase(repo)
      const result = await approveUseCase.execute({
        order_id: '99999999-9999-4999-8999-999999999999',
        actor: 'finance_manager_1',
      })

      expect(result.isFailure).toBe(true)
      expect(result.error).toBe('validation.disbursement.order_not_found')
    })

    it('fails when actor is missing', async () => {
      const approveUseCase = new ApproveDisbursementOrderUseCase(repo)
      const result = await approveUseCase.execute({
        order_id: '11111111-1111-4111-8111-111111111111',
        actor: '',
      })

      expect(result.isFailure).toBe(true)
      expect(result.error).toBe('validation.required_user')
    })
  })

  // ══════════════════════════════════════════════════════════════════════════
  // P1 REMEDIATION TESTS — CheckConvergenceUseCase DRAFT enforcement
  // ══════════════════════════════════════════════════════════════════════════
  describe('CheckConvergenceUseCase 6-State Guard', () => {
    it('rejects convergence check if order is not in DRAFT', async () => {
      const createUseCase = new CreateDisbursementOrderUseCase(repo, mockTx)
      const created = await createUseCase.execute({
        proposal_id: sampleProposalId,
        order_type: disbursementConfig.orderTypes.LAND,
        payee_type: disbursementConfig.payeeTypes.INDIVIDUAL,
        total_amount: 100000,
        entry_by: 'user-1',
      })

      const orderId = (created as any).value.order_id
      await repo.updateOrderStatus(orderId, disbursementConfig.orderStatuses.CONVERGENCE_VERIFIED)

      const checkUseCase = new CheckConvergenceUseCase(repo)
      const result = await checkUseCase.execute({ order_id: orderId })

      expect(result.isFailure).toBe(true)
      expect(result.error).toBe('validation.disbursement.order_not_draft')
    })
  })

  // ══════════════════════════════════════════════════════════════════════════
  // P1 REMEDIATION TESTS — TransformToTribunalUseCase
  // ══════════════════════════════════════════════════════════════════════════
  describe('TransformToTribunalUseCase 6-State Guard & EventBus', () => {
    it('publishes DISBURSEMENT_TRIBUNAL_TRANSFORMED on EventBus', async () => {
      const { EventBus } = await import('@/core/notifications/EventBus')
      vi.clearAllMocks()

      const createUseCase = new CreateDisbursementOrderUseCase(repo, mockTx)
      const created = await createUseCase.execute({
        proposal_id: sampleProposalId,
        order_type: disbursementConfig.orderTypes.LAND,
        payee_type: disbursementConfig.payeeTypes.INDIVIDUAL,
        total_amount: 100000,
        entry_by: 'user-1',
      })

      const orderId = (created as any).value.order_id
      const transformUseCase = new TransformToTribunalUseCase(repo)
      const result = await transformUseCase.execute({
        order_id: orderId,
        court_id: sampleCourtId,
        reason: 'Disputed title ownership between claimants',
        actor: 'legal_officer_1',
      })

      expect(result.isSuccess).toBe(true)
      expect(EventBus.publish).toHaveBeenCalledWith(
        expect.objectContaining({
          event_name: 'DISBURSEMENT_TRIBUNAL_TRANSFORMED',
          entity_id: orderId,
          user_id: 'legal_officer_1',
        })
      )
    })

    it('rejects tribunal transformation if order is already EXECUTED', async () => {
      const createUseCase = new CreateDisbursementOrderUseCase(repo, mockTx)
      const created = await createUseCase.execute({
        proposal_id: sampleProposalId,
        order_type: disbursementConfig.orderTypes.LAND,
        payee_type: disbursementConfig.payeeTypes.INDIVIDUAL,
        total_amount: 100000,
        entry_by: 'user-1',
      })

      const orderId = (created as any).value.order_id
      await repo.updateOrderStatus(orderId, disbursementConfig.orderStatuses.EXECUTED)

      const transformUseCase = new TransformToTribunalUseCase(repo)
      const result = await transformUseCase.execute({
        order_id: orderId,
        court_id: sampleCourtId,
        reason: 'Disputed title ownership between claimants',
        actor: 'legal_officer_1',
      })

      expect(result.isFailure).toBe(true)
      expect(result.error).toBe('validation.disbursement.order_cannot_transform_tribunal')
    })
  })

  // ══════════════════════════════════════════════════════════════════════════
  // P1 REMEDIATION TESTS — Tribunal Possession Unfreeze on Execution (Finding C.1)
  // ══════════════════════════════════════════════════════════════════════════
  describe('Tribunal Possession Unfreeze on Execution (Finding C.1)', () => {
    it('clears tribunal possession freeze upon execution of TRIBUNAL order', async () => {
      const createUseCase = new CreateDisbursementOrderUseCase(repo, mockTx)
      const created = await createUseCase.execute({
        proposal_id: sampleProposalId,
        order_type: disbursementConfig.orderTypes.TRIBUNAL,
        payee_type: disbursementConfig.payeeTypes.TRIBUNAL,
        court_id: sampleCourtId,
        total_amount: 500000,
        entry_by: 'officer-1',
        lines: [
          {
            source_module: disbursementConfig.sourceModules.COMPENSATION_PAYROLL,
            payroll_id: 'm4-trib-pay',
            payroll_line_id: 'm4-trib-line',
            claim_id: 'claim-trib-1',
            covers_land: true,
            plots: [{ schedule_id: 'sched-100', plot_no: 'P-100', area: 1.5 }],
            amount: 500000,
          },
        ],
      })

      const orderId = (created as any).value.order_id
      // Advance to RELEASED
      await repo.updateOrderStatus(orderId, disbursementConfig.orderStatuses.RELEASED)

      const formDLedgerService = new FormDLedgerService(repo)
      const settleUseCase = new SettleDisbursementBatchUseCase(repo, formDLedgerService, mockTx)
      const result = await settleUseCase.execute({
        batch_id: orderId,
        batch_utr: 'UTR-TRIBUNAL-999',
        actor: 'finance_officer',
      })

      expect(result.isSuccess).toBe(true)
      // Finding C.1: clearTribunalPossessionFreeze MUST have been called upon execution
      expect(repo.clearedTribunalPossessionFreezes).toHaveLength(1)
      expect(repo.clearedTribunalPossessionFreezes[0].orderId).toBe(orderId)
      expect(repo.clearedTribunalPossessionFreezes[0].actor).toBe('finance_officer')
    })

    it('does NOT clear tribunal possession freeze for regular non-tribunal orders', async () => {
      const createUseCase = new CreateDisbursementOrderUseCase(repo, mockTx)
      const created = await createUseCase.execute({
        proposal_id: sampleProposalId,
        order_type: disbursementConfig.orderTypes.LAND,
        payee_type: disbursementConfig.payeeTypes.INDIVIDUAL,
        total_amount: 200000,
        entry_by: 'officer-1',
      })

      const orderId = (created as any).value.order_id
      await repo.updateOrderStatus(orderId, disbursementConfig.orderStatuses.RELEASED)

      const formDLedgerService = new FormDLedgerService(repo)
      const settleUseCase = new SettleDisbursementBatchUseCase(repo, formDLedgerService, mockTx)
      await settleUseCase.execute({
        batch_id: orderId,
        batch_utr: 'UTR-REGULAR-123',
        actor: 'finance_officer',
      })

      // Non-tribunal order must NOT call clearTribunalPossessionFreeze
      expect(repo.clearedTribunalPossessionFreezes).toHaveLength(0)
    })
  })

  // ══════════════════════════════════════════════════════════════════════════
  // P1 REMEDIATION TESTS — onDisbursementCompletedReaction (Finding G.1)
  // ══════════════════════════════════════════════════════════════════════════
  describe('onDisbursementCompletedReaction (Finding G.1)', () => {
    it('publishes CLAIM_STATE_CHANGED for lines with claim_id', async () => {
      const { EventBus } = await import('@/core/notifications/EventBus')
      vi.clearAllMocks()

      const mockNomineeRepo = {
        revokeAllForShare: vi.fn().mockResolvedValue(undefined),
      } as any

      const payload = {
        user_id: 'officer-99',
        entity_id: 'order-123',
        data: {
          order_id: 'order-123',
          rtgs_urn: 'UTR-9999',
          lines: [
            {
              line_id: 'line-claim-1',
              claim_id: 'claim-uuid-001',
              share_reg_id: 'share-001',
              monetary_in_lieu: false, // chose job → no revocation
            },
            {
              line_id: 'line-claim-2',
              claim_id: 'claim-uuid-002',
              share_reg_id: 'share-002',
              monetary_in_lieu: true, // chose money → revoke!
            },
          ],
        },
      }

      await onDisbursementCompletedReaction(payload, mockNomineeRepo)

      // Only line 2 chose cash in lieu of employment → only share-002 revoked
      expect(mockNomineeRepo.revokeAllForShare).toHaveBeenCalledTimes(1)
      expect(mockNomineeRepo.revokeAllForShare).toHaveBeenCalledWith('share-002', expect.any(String))

      // Both lines had claim_id → CLAIM_STATE_CHANGED published for both
      expect(EventBus.publish).toHaveBeenCalledWith(
        expect.objectContaining({
          event_name: 'CLAIM_STATE_CHANGED',
          entity_id: 'claim-uuid-001',
          data: expect.objectContaining({
            claim_id: 'claim-uuid-001',
            new_state: CLAIM_STATES.PAID,
          }),
        })
      )
      expect(EventBus.publish).toHaveBeenCalledWith(
        expect.objectContaining({
          event_name: 'CLAIM_STATE_CHANGED',
          entity_id: 'claim-uuid-002',
          data: expect.objectContaining({
            claim_id: 'claim-uuid-002',
            new_state: CLAIM_STATES.PAID,
          }),
        })
      )
    })
  })

  // ══════════════════════════════════════════════════════════════════════════
  // P1 REMEDIATION TESTS — Layer 2: DisbursementSecurityService
  // ══════════════════════════════════════════════════════════════════════════
  describe('DisbursementSecurityService (AES-256-GCM Bank Encryption)', () => {
    const secService = new DisbursementSecurityService()

    it('encrypts and decrypts bank details accurately', () => {
      const bankData = {
        account_number: '12345678901234',
        ifsc: 'SBIN0001234',
        bank_name: 'State Bank of India',
        branch: 'Asansol Main',
      }

      const token = secService.encryptBankDetails(bankData)
      expect(token).toBeDefined()
      expect(typeof token).toBe('string')
      expect(token.length).toBeGreaterThan(20)

      const decrypted = secService.decryptBankDetails(token)
      expect(decrypted.account_number).toBe(bankData.account_number)
      expect(decrypted.ifsc).toBe(bankData.ifsc)
      expect(decrypted.bank_name).toBe(bankData.bank_name)
      expect(decrypted.branch).toBe(bankData.branch)
    })

    it('throws error when decrypting tampered token', () => {
      const bankData = {
        account_number: '98765432109876',
        ifsc: 'PUNB0004321',
      }
      const token = secService.encryptBankDetails(bankData)
      const tampered = token.slice(0, -4) + 'AAAA'

      expect(() => secService.decryptBankDetails(tampered)).toThrow(
        /Failed to decrypt bank details/
      )
    })

    it('correctly masks account numbers', () => {
      expect(secService.maskAccountNumber('12345678901234')).toBe('XXXX-XXXX-1234')
      expect(secService.maskAccountNumber('5678')).toBe('****')
      expect(secService.maskAccountNumber('')).toBe('')
    })
  })
})
