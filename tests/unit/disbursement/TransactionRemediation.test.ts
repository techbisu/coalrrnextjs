/**
 * Transaction & Rollback Remediation Unit Tests.
 *
 * Verifies:
 * 1. ITransactionManager and PrismaTransactionManager configuration.
 * 2. CreateDisbursementOrderUseCase transactional atomicity.
 * 3. ExecuteDisbursementPaymentUseCase transactional atomicity and rollback on XOR burn failure.
 * 4. ProcessMonthlyAnnuitiesUseCase per-installment atomic transaction rollback.
 * 5. PrismaDisbursementRepository fail-loud behavior on ledger / query errors.
 */

import { describe, it, expect, vi, beforeEach } from 'vitest'
import { CreateDisbursementOrderUseCase } from '@/application/use-cases/disbursement/CreateDisbursementOrderUseCase'
import { SettleDisbursementBatchUseCase } from '@/application/use-cases/disbursement/SettleDisbursementBatchUseCase'
import { FormDLedgerService } from '@/modules/disbursement/services/FormDLedgerService'
import { ProcessMonthlyAnnuitiesUseCase } from '@/application/use-cases/disbursement/ProcessMonthlyAnnuitiesUseCase'
import { PrismaTransactionManager } from '@/infrastructure/persistence/PrismaTransactionManager'
import { PrismaDisbursementRepository } from '@/infrastructure/persistence/repositories/PrismaDisbursementRepository'
import { ITransactionManager, TxClient } from '@/core/database/ITransactionManager'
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

// Mock EventBus
vi.mock('@/core/notifications/EventBus', () => ({
  EventBus: { publish: vi.fn().mockResolvedValue(undefined) },
}))

// Mock db
const mockQueryRaw = vi.fn()
const mockTransaction = vi.fn()
vi.mock('@/lib/db', () => ({
  db: {
    $queryRaw: (...args: any[]) => mockQueryRaw(...args),
    $transaction: (...args: any[]) => mockTransaction(...args),
  },
}))

class MockTrackingTransactionManager implements ITransactionManager {
  activeTxCount = 0
  committedCount = 0
  rolledBackCount = 0

  async runInTransaction<T>(fn: (tx: TxClient) => Promise<T>): Promise<T> {
    this.activeTxCount++
    const mockTx = { isTx: true, txId: `tx-${this.activeTxCount}` } as unknown as TxClient
    try {
      const result = await fn(mockTx)
      this.committedCount++
      return result
    } catch (err) {
      this.rolledBackCount++
      throw err
    }
  }
}

class MockDisbursementRepositoryWithRollback implements IDisbursementRepository {
  orders = new Map<string, DisbursementOrderDTO>()
  lines = new Map<string, DisbursementOrderLineDTO[]>()
  schedules = new Map<string, AnnuityScheduleDTO>()
  installments = new Map<string, AnnuityInstallmentDTO>()

  // Track tx passed into methods
  capturedTxCalls: Record<string, any[]> = {
    createOrder: [],
    addOrderLines: [],
    recordPayment: [],
    clearTribunalPossessionFreeze: [],
    exhaustForMonetary: [],
    markInstallmentPaid: [],
    settleFormDLedgerRecord: [],
    updateClaimPaymentStatus: [],
    updateOrderStatus: [],
  }

  shouldFailAddLines = false
  shouldFailXorBurn = false
  shouldFailMarkInstallment = false

  async findOrderById(orderId: string, _tx?: TxClient): Promise<DisbursementOrderDTO | null> {
    const ord = this.orders.get(orderId)
    if (!ord) return null
    return {
      ...ord,
      lines: this.lines.get(orderId) || [],
    }
  }

  async findOrdersByProposal(): Promise<DisbursementOrderDTO[]> {
    return []
  }

  async createOrder(
    data: Omit<DisbursementOrderDTO, 'order_id' | 'entry_ts'>,
    tx?: TxClient
  ): Promise<DisbursementOrderDTO> {
    this.capturedTxCalls.createOrder.push({ data, tx })
    const order_id = `order-${this.orders.size + 1}`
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
    linesToAdd: Omit<DisbursementOrderLineDTO, 'line_id' | 'order_id'>[],
    tx?: TxClient
  ): Promise<DisbursementOrderLineDTO[]> {
    this.capturedTxCalls.addOrderLines.push({ orderId, linesToAdd, tx })
    if (this.shouldFailAddLines) {
      throw new Error('Database constraint violation inserting order lines')
    }
    const created: DisbursementOrderLineDTO[] = linesToAdd.map((l, i) => ({
      line_id: `line-${i + 1}`,
      order_id: orderId,
      ...l,
    }))
    this.lines.set(orderId, created)
    return created
  }

  async updateOrderStatus(orderId: string, status: string, metadata?: Record<string, unknown>, tx?: TxClient): Promise<boolean> {
    this.capturedTxCalls.updateOrderStatus.push({ orderId, status, metadata, tx })
    const ord = this.orders.get(orderId)
    if (ord) {
      ord.status = status
    }
    return true
  }

  async settleFormDLedgerRecord(entryId: string, utr: string, actor: string, tx?: TxClient): Promise<boolean> {
    this.capturedTxCalls.settleFormDLedgerRecord.push({ entryId, utr, actor, tx })
    return true
  }

  async updateClaimPaymentStatus(claimId: string, state: string, actor: string, tx?: TxClient): Promise<boolean> {
    this.capturedTxCalls.updateClaimPaymentStatus.push({ claimId, state, actor, tx })
    return true
  }

  async approveOrder(): Promise<DisbursementOrderDTO> {
    throw new Error('Not implemented')
  }

  async checkConvergence(): Promise<ConvergenceCheckResult> {
    throw new Error('Not implemented')
  }

  async recordPayment(
    orderId: string,
    rtgsUrn: string,
    actor: string,
    _ack?: string | null,
    tx?: TxClient
  ): Promise<PaymentRecordResult> {
    this.capturedTxCalls.recordPayment.push({ orderId, rtgsUrn, actor, tx })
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
      ledger_entries_created: 1,
    }
  }

  async transformToTribunal(): Promise<TribunalTransformResult> {
    throw new Error('Not implemented')
  }

  async clearTribunalPossessionFreeze(orderId: string, actor: string, tx?: TxClient): Promise<void> {
    this.capturedTxCalls.clearTribunalPossessionFreeze.push({ orderId, actor, tx })
  }

  async exhaustForMonetary(
    shareRegId: string,
    payrollLineId: string,
    payeePanHash: string,
    actor: string,
    tx?: TxClient
  ): Promise<ExhaustMonetaryResult> {
    this.capturedTxCalls.exhaustForMonetary.push({ shareRegId, payrollLineId, payeePanHash, actor, tx })
    if (this.shouldFailXorBurn) {
      return { success: false, entry_id: null, already_burned: false }
    }
    return { success: true, entry_id: 'ent-1', already_burned: false }
  }

  async appendLedgerEntry(): Promise<AppendLedgerResult> {
    return { success: true, entry_id: 'led-1', already_paid: false }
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

  async createAnnuitySchedule(): Promise<AnnuityScheduleDTO> {
    throw new Error('Not implemented')
  }

  async findAnnuitySchedules(): Promise<AnnuityScheduleDTO[]> {
    return Array.from(this.schedules.values())
  }

  async getPendingAnnuityInstallments(): Promise<AnnuityInstallmentDTO[]> {
    return Array.from(this.installments.values())
  }

  async transferAnnuitySuccessor(): Promise<AnnuityScheduleDTO> {
    throw new Error('Not implemented')
  }

  async markInstallmentPaid(
    installmentId: string,
    orderId: string,
    actor: string,
    tx?: TxClient
  ): Promise<AnnuityInstallmentDTO> {
    this.capturedTxCalls.markInstallmentPaid.push({ installmentId, orderId, actor, tx })
    if (this.shouldFailMarkInstallment) {
      throw new Error('Failed to update installment status: deadlock detected')
    }
    const inst = this.installments.get(installmentId)
    if (inst) {
      inst.status = disbursementConfig.installmentStatuses.PAID
      inst.order_id = orderId
    }
    return {
      installment_id: installmentId,
      schedule_id: 'sch-1',
      seq: 1,
      due_date: '2026-01-01',
      order_id: orderId,
      status: disbursementConfig.installmentStatuses.PAID,
    }
  }

  async reconcileOrder(): Promise<DisbursementOrderDTO> {
    throw new Error('Not implemented')
  }

  async reverseLedgerEntry(): Promise<AppendLedgerResult> {
    throw new Error('Not implemented')
  }

  async claimInstallment(installmentId: string): Promise<boolean> {
    return false
  }
}

describe('Database Transaction & Rollback Remediation Tests', () => {
  let repo: MockDisbursementRepositoryWithRollback
  let txManager: MockTrackingTransactionManager

  beforeEach(() => {
    repo = new MockDisbursementRepositoryWithRollback()
    txManager = new MockTrackingTransactionManager()
    vi.clearAllMocks()
  })

  describe('PrismaTransactionManager', () => {
    it('configures db.$transaction with 15000ms timeout and 5000ms maxWait', async () => {
      mockTransaction.mockImplementation(async (callback: any, options: any) => {
        expect(options).toEqual({ timeout: 15000, maxWait: 5000 })
        const dummyTx = { dummy: true }
        return callback(dummyTx)
      })

      const manager = new PrismaTransactionManager()
      const result = await manager.runInTransaction(async (tx) => {
        expect((tx as any).dummy).toBe(true)
        return 'transaction-success'
      })

      expect(result).toBe('transaction-success')
      expect(mockTransaction).toHaveBeenCalledTimes(1)
    })
  })

  describe('CreateDisbursementOrderUseCase Transactional Atomicity', () => {
    const validPanHash = 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855'

    it('propagates tx client to both createOrder and addOrderLines', async () => {
      const useCase = new CreateDisbursementOrderUseCase(repo, txManager)
      const res = await useCase.execute({
        proposal_id: '22222222-2222-4222-8222-222222222222',
        order_type: disbursementConfig.orderTypes.COMBINED,
        payee_type: disbursementConfig.payeeTypes.INDIVIDUAL,
        payee_pan_hash: validPanHash,
        total_amount: 1000,
        amount_land: 500,
        amount_rnr: 500,
        entry_by: 'officer-1',
        lines: [
          {
            source_module: disbursementConfig.sourceModules.COMPENSATION_PAYROLL,
            payroll_id: 'p1',
            payroll_line_id: 'pl1',
            amount: 500,
            covers_land: true,
          },
        ],
      })

      expect(res.isSuccess).toBe(true)
      expect(txManager.committedCount).toBe(1)
      expect(txManager.rolledBackCount).toBe(0)

      // Verify tx client was propagated
      expect(repo.capturedTxCalls.createOrder[0].tx).toBeDefined()
      expect(repo.capturedTxCalls.addOrderLines[0].tx).toBeDefined()
      expect(repo.capturedTxCalls.createOrder[0].tx).toBe(repo.capturedTxCalls.addOrderLines[0].tx)
    })

    it('rolls back transaction when addOrderLines fails', async () => {
      repo.shouldFailAddLines = true
      const useCase = new CreateDisbursementOrderUseCase(repo, txManager)
      const res = await useCase.execute({
        proposal_id: '22222222-2222-4222-8222-222222222222',
        order_type: disbursementConfig.orderTypes.COMBINED,
        payee_type: disbursementConfig.payeeTypes.INDIVIDUAL,
        payee_pan_hash: validPanHash,
        total_amount: 1000,
        entry_by: 'officer-1',
        lines: [
          {
            source_module: disbursementConfig.sourceModules.COMPENSATION_PAYROLL,
            payroll_id: 'p1',
            payroll_line_id: 'pl1',
            amount: 1000,
            covers_land: true,
          },
        ],
      })

      expect(res.isFailure).toBe(true)
      expect(res.error).toContain('Database constraint violation')
      expect(txManager.rolledBackCount).toBe(1)
      expect(txManager.committedCount).toBe(0)
    })
  })

  describe('SettleDisbursementBatchUseCase Transactional Atomicity', () => {
    const validPanHash = 'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855'

    it('executes settleTransaction, claim update, XOR burn, and EventBus inside one transaction', async () => {
      const orderId = '11111111-1111-4111-8111-111111111111'
      repo.orders.set(orderId, {
        order_id: orderId,
        proposal_id: '22222222-2222-4222-8222-222222222222',
        order_type: disbursementConfig.orderTypes.COMBINED,
        payee_type: disbursementConfig.payeeTypes.INDIVIDUAL,
        total_amount: 5000,
        status: disbursementConfig.orderStatuses.RELEASED,
        payee_pan_hash: validPanHash,
        entry_by: 'officer-1',
        entry_ts: 1000,
      })
      repo.lines.set(orderId, [
        {
          line_id: 'l1',
          order_id: orderId,
          source_module: 'm4',
          payroll_id: 'pay-1',
          payroll_line_id: 'line-1',
          share_reg_id: 'share-1',
          claim_id: 'claim-1',
          covers_land: true,
          monetary_in_lieu: true,
          amount: 5000,
        },
      ])

      const formDLedgerService = new FormDLedgerService(repo)
      const useCase = new SettleDisbursementBatchUseCase(repo, formDLedgerService, txManager)
      const res = await useCase.execute({
        batch_id: orderId,
        batch_utr: 'RTGS1234567890',
        actor: 'finance-officer',
      })

      expect(res.isSuccess).toBe(true)
      expect(txManager.committedCount).toBe(1)

      // Confirm tx client passed to settleFormDLedgerRecord, updateClaimPaymentStatus, exhaustForMonetary, updateOrderStatus
      const settleTx = repo.capturedTxCalls.settleFormDLedgerRecord[0].tx
      expect(settleTx).toBeDefined()
      expect(repo.capturedTxCalls.updateClaimPaymentStatus[0].tx).toBe(settleTx)
      expect(repo.capturedTxCalls.exhaustForMonetary[0].tx).toBe(settleTx)
      expect(repo.capturedTxCalls.updateOrderStatus[0].tx).toBe(settleTx)

      // Confirm EventBus.publish was called with same tx
      const { EventBus } = await import('@/core/notifications/EventBus')
      expect(EventBus.publish).toHaveBeenCalledWith(
        expect.objectContaining({ event_name: 'DISBURSEMENT_SETTLED' }),
        settleTx
      )
    })

    it('rolls back transaction if XOR burn fails', async () => {
      const orderId = '22222222-2222-4222-8222-222222222222'
      repo.orders.set(orderId, {
        order_id: orderId,
        proposal_id: '22222222-2222-4222-8222-222222222222',
        order_type: disbursementConfig.orderTypes.COMBINED,
        payee_type: disbursementConfig.payeeTypes.INDIVIDUAL,
        total_amount: 5000,
        status: disbursementConfig.orderStatuses.RELEASED,
        payee_pan_hash: validPanHash,
        entry_by: 'officer-1',
        entry_ts: 1000,
      })
      repo.lines.set(orderId, [
        {
          line_id: 'l1',
          order_id: orderId,
          source_module: 'm4',
          payroll_id: 'pay-1',
          payroll_line_id: 'line-1',
          share_reg_id: 'share-1',
          claim_id: 'claim-1',
          covers_land: true,
          monetary_in_lieu: true,
          amount: 5000,
        },
      ])

      repo.shouldFailXorBurn = true
      const formDLedgerService = new FormDLedgerService(repo)
      const useCase = new SettleDisbursementBatchUseCase(repo, formDLedgerService, txManager)
      const res = await useCase.execute({
        batch_id: orderId,
        batch_utr: 'RTGS1234567890',
        actor: 'finance-officer',
      })

      expect(res.isFailure).toBe(true)
      expect(res.error).toContain('XOR burn failed')
      expect(txManager.rolledBackCount).toBe(1)
      expect(txManager.committedCount).toBe(0)
    })
  })

  describe('ProcessMonthlyAnnuitiesUseCase Per-Installment Transactional Atomicity', () => {
    it('rolls back single installment transaction when markInstallmentPaid throws', async () => {
      const scheduleId = 'sch-annuity-1'
      repo.schedules.set(scheduleId, {
        schedule_id: scheduleId,
        award_line_id: 'award-1',
        monthly_amount: 3000,
        total_months: 12,
        start_date: '2026-01-01',
        status: disbursementConfig.annuityStatuses.ACTIVE,
        entry_by: 'system',
        entry_ts: 1000,
      })

      repo.installments.set('inst-1', {
        installment_id: 'inst-1',
        schedule_id: scheduleId,
        seq: 1,
        due_date: '2026-01-01',
        status: disbursementConfig.installmentStatuses.PENDING,
      })

      repo.shouldFailMarkInstallment = true
      const useCase = new ProcessMonthlyAnnuitiesUseCase(repo, txManager)
      const res = await useCase.execute({
        actor: 'sweep-bot',
      })

      expect(res.isFailure).toBe(true)
      expect(res.error).toContain('Failed to update installment status')
      expect(txManager.rolledBackCount).toBe(1)
      expect(txManager.committedCount).toBe(0)
    })
  })

  describe('PrismaDisbursementRepository Fail-Loud Behavior', () => {
    it('recordPayment throws loudly when append_ledger_entry returns failure', async () => {
      // Mock db queries: update order succeeds, find order returns order with lines, append ledger fails
      mockQueryRaw
        .mockResolvedValueOnce([]) // UPDATE order
        .mockResolvedValueOnce([   // SELECT order (findOrderById)
          {
            order_id: '11111111-1111-4111-8111-111111111111',
            proposal_id: '22222222-2222-4222-8222-222222222222',
            order_type: 'LAND',
            payee_type: 'INDIVIDUAL',
            total_amount: 500,
            status: 'EXECUTED',
            entry_by: 'user',
            entry_ts: 1000,
            lines: [
              {
                line_id: 'l1',
                payroll_line_id: 'pl-failed',
                source_module: 'compensation',
                amount: 500,
              },
            ],
          },
        ])
        .mockResolvedValueOnce([{ rate_snapshot: null }]) // SELECT rate_snapshot
        .mockResolvedValueOnce([{ success: false, already_paid: false }]) // append_ledger_entry fails

      const repoImpl = new PrismaDisbursementRepository()
      await expect(
        repoImpl.recordPayment('11111111-1111-4111-8111-111111111111', 'URN123', 'actor')
      ).rejects.toThrow('Failed to append Form-D ledger entry')
    })

    it('markInstallmentPaid throws loudly when DB update fails', async () => {
      mockQueryRaw.mockRejectedValueOnce(new Error('Connection lost to database'))

      const repoImpl = new PrismaDisbursementRepository()
      await expect(
        repoImpl.markInstallmentPaid(
          '11111111-1111-4111-8111-111111111111',
          '22222222-2222-4222-8222-222222222222',
          'actor'
        )
      ).rejects.toThrow('Connection lost to database')
    })
  })
})
