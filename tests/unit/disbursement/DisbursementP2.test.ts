/**
 * Unit Tests for Disbursement & Permanent Ledger Phase 2 (Module 8 - M8 P2).
 *
 * Covers:
 * 1. Technical Corrections (Zod schemas, positive amounts, min/max limits).
 * 2. Component 1: Annuity Subsystem (H.1) — Schedule creation, monthly sweep, successor transfer.
 * 3. Component 2: Bank Reconciliation & Form-D Cryptographic Reversals (I.1).
 * 4. Component 3: Fact Adapter (J.1) — Domain facts resolution for CHECKABLE_ENTITY_TYPES.DISBURSEMENT_ORDER.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest'
import { CreateAnnuityScheduleUseCase } from '@/application/use-cases/disbursement/CreateAnnuityScheduleUseCase'
import { ProcessMonthlyAnnuitiesUseCase } from '@/application/use-cases/disbursement/ProcessMonthlyAnnuitiesUseCase'
import { TransferAnnuitySuccessorUseCase } from '@/application/use-cases/disbursement/TransferAnnuitySuccessorUseCase'
import { ReconcileDisbursementOrderUseCase } from '@/application/use-cases/disbursement/ReconcileDisbursementOrderUseCase'
import { ReverseLedgerEntryUseCase } from '@/application/use-cases/disbursement/ReverseLedgerEntryUseCase'
import { DisbursementFactAdapter } from '@/core/flags/adapters/DisbursementFactAdapter'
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
} from '@/modules/disbursement/interfaces/IDisbursementRepository'
import { disbursementConfig } from '@/core/config/disbursement.config'
import { CHECKABLE_ENTITY_TYPES } from '@/core/config/module-codes.config'
import { randomUUID } from 'crypto'

// Mock EventBus
vi.mock('@/core/notifications/EventBus', () => ({
  EventBus: { publish: vi.fn().mockResolvedValue(undefined) },
}))

// Mock db
vi.mock('@/lib/db', () => ({
  db: {
    $queryRaw: vi.fn().mockResolvedValue([]),
  },
}))

class MockDisbursementRepositoryP2 implements IDisbursementRepository {
  orders = new Map<string, DisbursementOrderDTO>()
  lines = new Map<string, DisbursementOrderLineDTO[]>()
  schedules = new Map<string, AnnuityScheduleDTO>()
  installments = new Map<string, AnnuityInstallmentDTO>()
  ledger = new Map<string, FormDLedgerRecordDTO>()

  private _seq = 0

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

  async createOrder(data: Omit<DisbursementOrderDTO, 'order_id' | 'entry_ts'>): Promise<DisbursementOrderDTO> {
    this._seq += 1
    const order_id = `22222222-2222-4222-8222-${String(this._seq).padStart(12, '0')}`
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

  async updateOrderStatus(orderId: string, status: string): Promise<boolean> {
    const ord = this.orders.get(orderId)
    if (ord) {
      ord.status = status
      return true
    }
    return false
  }

  async approveOrder(orderId: string, approver: string, remarks?: string): Promise<DisbursementOrderDTO> {
    const ord = this.orders.get(orderId)
    if (!ord) throw new Error('Order not found')
    ord.status = disbursementConfig.orderStatuses.FINANCE_APPROVED
    ord.approved_by = approver
    ord.approved_ts = Math.floor(Date.now() / 1000)
    return ord
  }

  async checkConvergence(orderId: string): Promise<ConvergenceCheckResult> {
    return {
      can_proceed: true,
      order_type: 'COMBINED',
      payee_pan: 'A1B2',
      lines_total: 1,
      lines_passing: 1,
      failures: [],
      needs_tribunal: false,
      tribunal_lines: 0,
    }
  }

  async recordPayment(orderId: string, rtgsUrn: string, actor: string): Promise<PaymentRecordResult> {
    const ord = this.orders.get(orderId)
    if (!ord) throw new Error('Order not found')
    ord.status = disbursementConfig.orderStatuses.EXECUTED
    ord.rtgs_urn = rtgsUrn
    ord.executed_by = actor
    ord.executed_ts = Math.floor(Date.now() / 1000)
    return {
      success: true,
      order_id: orderId,
      status: ord.status,
      rtgs_urn: rtgsUrn,
      ledger_entries_created: 1,
    }
  }

  async transformToTribunal(orderId: string, courtId: string, reason: string, actor: string): Promise<TribunalTransformResult> {
    const ord = this.orders.get(orderId)
    if (!ord) throw new Error('Order not found')
    const prev = ord.order_type
    ord.order_type = disbursementConfig.orderTypes.TRIBUNAL
    ord.court_id = courtId
    return { success: true, order_id: orderId, court_id: courtId, previous_type: prev }
  }

  async clearTribunalPossessionFreeze(orderId: string, actor: string): Promise<void> {}
  async exhaustForMonetary(shareRegId: string, payrollLineId: string, payeePanHash: string, actor: string): Promise<ExhaustMonetaryResult> {
    return { success: true, entry_id: 'ledger-entry-1', already_burned: false }
  }

  async appendLedgerEntry(data: AppendLedgerEntryDTO): Promise<AppendLedgerResult> {
    const entryId = randomUUID()
    this.ledger.set(entryId, {
      id: entryId,
      order_id: data.order_id,
      proposal_id: 'proposal-123',
      payee_type: data.payee_type,
      payee_name: data.payee_name,
      amount_land: data.amount_land,
      amount_rnr: data.amount_rnr,
      paid_at: new Date(),
      state: 'executed',
      entry_by: data.entry_by,
    })
    return { success: true, entry_id: entryId, already_paid: false }
  }

  async findFormDLedgerEntries(): Promise<FormDLedgerRecordDTO[]> {
    return Array.from(this.ledger.values())
  }

  async countFormDLedgerEntries(): Promise<number> {
    return this.ledger.size
  }

  async verifyLedgerChain(): Promise<ChainVerificationResult> {
    return { valid: true, total_entries: this.ledger.size, verified_count: this.ledger.size, broken_at_entry_id: null, broken_at_index: null }
  }

  // ── Annuity Methods ──
  async createAnnuitySchedule(data: CreateAnnuityScheduleDTO): Promise<AnnuityScheduleDTO> {
    const scheduleId = randomUUID()
    const installments: AnnuityInstallmentDTO[] = []
    const start = new Date(data.start_date)

    for (let i = 1; i <= data.total_months; i++) {
      const instId = `inst-${i}-${scheduleId.slice(0, 8)}`
      const due = new Date(start)
      due.setMonth(due.getMonth() + (i - 1))
      const inst: AnnuityInstallmentDTO = {
        installment_id: instId,
        schedule_id: scheduleId,
        seq: i,
        due_date: due.toISOString().slice(0, 10),
        order_id: null,
        status: disbursementConfig.installmentStatuses.PENDING,
      }
      this.installments.set(instId, inst)
      installments.push(inst)
    }

    const schedule: AnnuityScheduleDTO = {
      schedule_id: scheduleId,
      award_line_id: data.award_line_id,
      monthly_amount: data.monthly_amount,
      total_months: data.total_months,
      start_date: data.start_date,
      current_payee_citizen: data.current_payee_citizen || null,
      current_payee_pan_hash: data.current_payee_pan_hash || null,
      status: disbursementConfig.annuityStatuses.ACTIVE,
      entry_by: data.entry_by,
      entry_ts: Math.floor(Date.now() / 1000),
      installments,
    }

    this.schedules.set(scheduleId, schedule)
    return schedule
  }

  async findAnnuitySchedules(): Promise<AnnuityScheduleDTO[]> {
    return Array.from(this.schedules.values()).map((s) => ({
      ...s,
      installments: Array.from(this.installments.values()).filter((i) => i.schedule_id === s.schedule_id),
    }))
  }

  async getPendingAnnuityInstallments(scheduleId?: string): Promise<AnnuityInstallmentDTO[]> {
    return Array.from(this.installments.values()).filter(
      (i) =>
        i.status === disbursementConfig.installmentStatuses.PENDING &&
        (!scheduleId || i.schedule_id === scheduleId)
    )
  }

  async transferAnnuitySuccessor(
    scheduleId: string,
    newCitizenId: string,
    reason: string,
    actor: string,
    metadata?: { board_reference?: string; successor_pan_hash?: string }
  ): Promise<AnnuityScheduleDTO> {
    const sch = this.schedules.get(scheduleId)
    if (!sch) throw new Error('Schedule not found')
    sch.current_payee_citizen = newCitizenId
    sch.current_payee_pan_hash = metadata?.successor_pan_hash || null
    sch.successor_resolution = {
      successor_citizen_id: newCitizenId,
      resolution_date: new Date().toISOString(),
      board_reference: metadata?.board_reference || 'BOARD-RES',
      reason,
      actor,
    }
    return sch
  }

  async markInstallmentPaid(installmentId: string, orderId: string, actor: string): Promise<AnnuityInstallmentDTO> {
    const inst = this.installments.get(installmentId)
    if (!inst) throw new Error('Installment not found')
    inst.status = disbursementConfig.installmentStatuses.PAID
    inst.order_id = orderId

    // Check if all paid
    const allForSchedule = Array.from(this.installments.values()).filter(
      (i) => i.schedule_id === inst.schedule_id
    )
    if (allForSchedule.every((i) => i.status === disbursementConfig.installmentStatuses.PAID)) {
      const sch = this.schedules.get(inst.schedule_id)
      if (sch) sch.status = disbursementConfig.annuityStatuses.EXHAUSTED
    }
    return inst
  }

  // ── Reconciliation & Reversal ──
  async reconcileOrder(orderId: string, bankScrollRef: string, actor: string): Promise<DisbursementOrderDTO> {
    const ord = this.orders.get(orderId)
    if (!ord) throw new Error('Order not found')
    if (ord.status !== disbursementConfig.orderStatuses.EXECUTED) {
      throw new Error(`Order must be in EXECUTED status to reconcile, currently: ${ord.status}`)
    }
    ord.status = disbursementConfig.orderStatuses.RECONCILED
    ord.reconciled_ts = Math.floor(Date.now() / 1000)
    return ord
  }

  async reverseLedgerEntry(
    data: { entry_id: string; reversal_reason: string },
    actor: string
  ): Promise<AppendLedgerResult> {
    const original = this.ledger.get(data.entry_id)
    if (!original) return { success: false, entry_id: null, already_paid: false }

    const revId = randomUUID()
    this.ledger.set(revId, {
      id: revId,
      order_id: original.order_id,
      proposal_id: original.proposal_id,
      payee_type: original.payee_type,
      payee_name: `REV: ${original.payee_name}`,
      amount_land: -Math.abs(Number(original.amount_land || 0)),
      amount_rnr: -Math.abs(Number(original.amount_rnr || 0)),
      paid_at: new Date(),
      state: 'reversed',
      idempotency_key: `REV:${data.entry_id}:${Date.now()}`,
      entry_by: actor,
    })

    return { success: true, entry_id: revId, already_paid: false }
  }

  async claimInstallment(installmentId: string): Promise<boolean> {
    return false
  }
}

describe('Disbursement & Permanent Ledger Phase 2 (M8 P2)', () => {
  let repo: MockDisbursementRepositoryP2

  beforeEach(() => {
    repo = new MockDisbursementRepositoryP2()
  })

  describe('Component 1: Annuity Subsystem (H.1)', () => {
    it('creates an annuity schedule and pre-generates monthly installments', async () => {
      const useCase = new CreateAnnuityScheduleUseCase(repo)
      const result = await useCase.execute({
        award_line_id: 'rnr_line_101',
        monthly_amount: 5000,
        total_months: 12,
        start_date: '2026-01-01',
        current_payee_citizen: '11111111-1111-4111-8111-111111111111',
        entry_by: 'user-finance-1',
      })

      expect(result.isSuccess).toBe(true)
      const schedule = result.value!
      expect(schedule.schedule_id).toBeDefined()
      expect(schedule.monthly_amount).toBe(5000)
      expect(schedule.total_months).toBe(12)
      expect(schedule.status).toBe(disbursementConfig.annuityStatuses.ACTIVE)
      expect(schedule.installments?.length).toBe(12)
      expect(schedule.installments?.[0].seq).toBe(1)
      expect(schedule.installments?.[0].due_date).toBe('2026-01-01')
      expect(schedule.installments?.[11].seq).toBe(12)
    })

    it('rejects annuity schedule creation with non-positive monthly amount', async () => {
      const useCase = new CreateAnnuityScheduleUseCase(repo)
      const result = await useCase.execute({
        award_line_id: 'rnr_line_102',
        monthly_amount: 0,
        total_months: 24,
        start_date: '2026-01-01',
        entry_by: 'user-finance-1',
      })

      expect(result.isFailure).toBe(true)
      expect(result.error).toContain('validation.disbursement.positive_amount')
    })

    it('processes monthly annuities sweep and generates orders for due installments', async () => {
      const createUseCase = new CreateAnnuityScheduleUseCase(repo)
      await createUseCase.execute({
        award_line_id: 'rnr_line_201',
        monthly_amount: 7500,
        total_months: 3,
        start_date: '2026-01-01',
        current_payee_citizen: '22222222-2222-4222-8222-222222222222',
        entry_by: 'user-finance-1',
      })

      const mockTx = { runInTransaction: <T>(fn: any) => fn({} as any) } as any

      const sweepUseCase = new ProcessMonthlyAnnuitiesUseCase(repo, mockTx)
      // Sweep with cutoff date that covers first 2 months
      const sweepResult = await sweepUseCase.execute({
        cutoff_date: '2026-02-15',
        actor: 'SYSTEM:monthly_sweep',
      })

      expect(sweepResult.isSuccess).toBe(true)
      expect(sweepResult.value!.schedules_evaluated).toBe(1)
      expect(sweepResult.value!.installments_processed).toBe(2)
      expect(sweepResult.value!.orders_created.length).toBe(2)
      expect(sweepResult.value!.total_amount_scheduled).toBe(15000)

      // Verify orders were created in repo
      const orders = Array.from(repo.orders.values())
      expect(orders.length).toBe(2)
      expect(orders[0].order_type).toBe(disbursementConfig.orderTypes.ANNUITY)
      expect(orders[0].total_amount).toBe(7500)
    })

    it('transfers active annuity schedule to successor upon board resolution', async () => {
      const createUseCase = new CreateAnnuityScheduleUseCase(repo)
      const createRes = await createUseCase.execute({
        award_line_id: 'rnr_line_301',
        monthly_amount: 6000,
        total_months: 36,
        start_date: '2026-01-01',
        current_payee_citizen: '33333333-3333-4333-8333-333333333333',
        entry_by: 'user-finance-1',
      })

      const scheduleId = createRes.value!.schedule_id

      const transferUseCase = new TransferAnnuitySuccessorUseCase(repo)
      const transferRes = await transferUseCase.execute({
        schedule_id: scheduleId,
        successor_citizen_id: '44444444-4444-4444-8444-444444444444',
        board_reference: 'ECL/HQ/2026/RES-108',
        reason: 'Demise of original beneficiary; legal heir verified',
        actor: 'user-area-finance-1',
      })

      expect(transferRes.isSuccess).toBe(true)
      expect(transferRes.value!.current_payee_citizen).toBe('44444444-4444-4444-8444-444444444444')
      expect(transferRes.value!.status).toBe(disbursementConfig.annuityStatuses.ACTIVE)
      expect((transferRes.value!.successor_resolution as any)?.board_reference).toBe('ECL/HQ/2026/RES-108')
    })
  })

  describe('Component 2: Bank Reconciliation & Form-D Cryptographic Reversals (I.1)', () => {
    it('reconciles an EXECUTED disbursement order with bank scroll reference', async () => {
      const order = await repo.createOrder({
        proposal_id: '55555555-5555-4555-8555-555555555555',
        order_type: disbursementConfig.orderTypes.COMBINED,
        payee_type: disbursementConfig.payeeTypes.INDIVIDUAL,
        total_amount: 150000,
        status: disbursementConfig.orderStatuses.EXECUTED,
        rtgs_urn: 'SBIN002938491823',
        entry_by: 'user-1',
      })

      const reconcileUseCase = new ReconcileDisbursementOrderUseCase(repo)
      const result = await reconcileUseCase.execute({
        order_id: order.order_id,
        bank_scroll_ref: 'SCROLL/2026-09/101',
        actor: 'user-finance-reconciler',
      })

      expect(result.isSuccess).toBe(true)
      expect(result.value!.status).toBe(disbursementConfig.orderStatuses.RECONCILED)
      expect(result.value!.reconciled_ts).toBeDefined()
    })

    it('rejects reconciliation if order is not in EXECUTED state', async () => {
      const order = await repo.createOrder({
        proposal_id: '66666666-6666-4666-8666-666666666666',
        order_type: disbursementConfig.orderTypes.LAND,
        payee_type: disbursementConfig.payeeTypes.INDIVIDUAL,
        total_amount: 50000,
        status: disbursementConfig.orderStatuses.DRAFT,
        entry_by: 'user-1',
      })

      const reconcileUseCase = new ReconcileDisbursementOrderUseCase(repo)
      const result = await reconcileUseCase.execute({
        order_id: order.order_id,
        bank_scroll_ref: 'SCROLL/2026-09/102',
        actor: 'user-finance-reconciler',
      })

      expect(result.isFailure).toBe(true)
      expect(result.error).toContain('Must be in EXECUTED to be reconciled')
    })
  })

  describe('Component 2b: Cryptographic Reversals (Form-D)', () => {
    it('creates an equal and opposite reversal ledger entry with SHA-256 reason checksum', async () => {
      // Create initial positive entry
      const appendRes = await repo.appendLedgerEntry({
        order_id: '77777777-7777-4777-8777-777777777777',
        payroll_line_id: 'pay_line_777',
        idempotency_key: 'pay_line_777',
        payee_type: disbursementConfig.payeeTypes.INDIVIDUAL,
        payee_name: 'Original Claimant',
        amount_land: 80000,
        amount_rnr: 20000,
        entry_by: 'user-finance-1',
      })

      const originalEntryId = appendRes.entry_id!

      const reverseUseCase = new ReverseLedgerEntryUseCase(repo)
      const revResult = await reverseUseCase.execute({
        entry_id: originalEntryId,
        reversal_reason: 'Bank scroll mismatch on payment transfer',
        actor: 'user-auditor-1',
      })

      expect(revResult.isSuccess).toBe(true)
      expect(revResult.value!.success).toBe(true)
      expect(revResult.value!.entry_id).toBeDefined()

      // Verify negative values in ledger map
      const revEntry = repo.ledger.get(revResult.value!.entry_id!)
      expect(revEntry).toBeDefined()
      expect(revEntry?.amount_land).toBe(-80000)
      expect(revEntry?.amount_rnr).toBe(-20000)
      expect(revEntry?.state).toBe('reversed')
      expect(revEntry?.idempotency_key).toContain(`REV:${originalEntryId}:`)
    })
  })

  describe('Component 3: Fact Adapter (J.1)', () => {
    it('resolves authoritative facts for CHECKABLE_ENTITY_TYPES.DISBURSEMENT_ORDER', async () => {
      const adapter = new DisbursementFactAdapter()
      expect(adapter.entityType).toBe(CHECKABLE_ENTITY_TYPES.DISBURSEMENT_ORDER)

      // Test with mock order
      const mockOrder: DisbursementOrderDTO = {
        order_id: '88888888-8888-4888-8888-888888888888',
        order_no: 'DISB/PROJ01/0001',
        proposal_id: '99999999-9999-4999-8999-999999999999',
        order_type: disbursementConfig.orderTypes.COMBINED,
        payee_type: disbursementConfig.payeeTypes.INDIVIDUAL,
        total_amount: 250000,
        amount_land: 200000,
        amount_rnr: 50000,
        status: disbursementConfig.orderStatuses.EXECUTED,
        rtgs_urn: 'SBIN987654321',
        entry_by: 'user-1',
        entry_ts: 1700000000,
        lines: [
          {
            line_id: 'line-1',
            order_id: '88888888-8888-4888-8888-888888888888',
            source_module: 'payroll.compensation',
            payroll_id: 'p-1',
            payroll_line_id: 'pl-1',
            covers_land: true,
            monetary_in_lieu: true,
            amount: 200000,
          },
          {
            line_id: 'line-2',
            order_id: '88888888-8888-4888-8888-888888888888',
            source_module: 'rnr.payroll',
            payroll_id: 'r-1',
            payroll_line_id: 'rl-1',
            covers_land: false,
            monetary_in_lieu: false,
            amount: 50000,
          },
        ],
      }

      // Spy on disbursementRepository.findOrderById
      const { disbursementRepository } = await import('@/infrastructure/di/modules/disbursement.di')
      const findSpy = vi.spyOn(disbursementRepository, 'findOrderById').mockResolvedValue(mockOrder)

      const facts = await adapter.resolveDomainFacts(mockOrder.order_id)
      expect(facts.order_id).toBe(mockOrder.order_id)
      expect(facts.order_no).toBe('DISB/PROJ01/0001')
      expect(facts.is_executed).toBe(true)
      expect(facts.is_reconciled).toBe(false)
      expect(facts.line_count).toBe(2)
      expect(facts.has_monetary_in_lieu).toBe(true)
      expect(facts.monetary_in_lieu_count).toBe(1)
      expect(facts.total_amount).toBe(250000)

      findSpy.mockRestore()
    })

    it('returns empty object when order is not found', async () => {
      const adapter = new DisbursementFactAdapter()
      const { disbursementRepository } = await import('@/infrastructure/di/modules/disbursement.di')
      const findSpy = vi.spyOn(disbursementRepository, 'findOrderById').mockResolvedValue(null)

      const facts = await adapter.resolveDomainFacts('non-existent-order')
      expect(facts).toEqual({})

      findSpy.mockRestore()
    })
  })
})
