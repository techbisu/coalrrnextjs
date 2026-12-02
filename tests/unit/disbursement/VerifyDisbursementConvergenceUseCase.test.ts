/**
 * Unit Tests for VerifyDisbursementConvergenceUseCase (Module 8 / RFCTLARR §38 & Mode 6).
 */

import { describe, it, expect, beforeEach, vi } from 'vitest'
import { VerifyDisbursementConvergenceUseCase } from '@/application/use-cases/disbursement/VerifyDisbursementConvergenceUseCase'
import { CheckConvergenceUseCase } from '@/application/use-cases/disbursement/CheckConvergenceUseCase'
import {
  IDisbursementRepository,
  DisbursementOrderDTO,
  ConvergenceCheckResult,
} from '@/modules/disbursement/interfaces/IDisbursementRepository'
import { disbursementConfig } from '@/core/config/disbursement.config'
import { ACQ_MODE_ID } from '@/core/config/module-codes.config'
import { CLAIM_STATES } from '@/core/config/claims.config'
import {
  ConvergenceService,
  CONVERGENCE_PILLARS,
} from '@/modules/disbursement/services/ConvergenceService'
import { db } from '@/lib/db'

vi.mock('@/lib/db', () => ({
  db: {
    acq_proposal: {
      findUnique: vi.fn(),
    },
    order: {
      findFirst: vi.fn(),
    },
    compensation_payroll: {
      findFirst: vi.fn(),
    },
    form_i_claim: {
      findFirst: vi.fn(),
    },
    grievance: {
      count: vi.fn(),
    },
    exchange: {
      findFirst: vi.fn().mockResolvedValue(null),
    },
    $queryRaw: vi.fn(),
  },
}))

describe('VerifyDisbursementConvergenceUseCase & Statutory Mode Enhancements', () => {
  let mockRepo: Partial<IDisbursementRepository>
  let verifyUseCase: VerifyDisbursementConvergenceUseCase
  let checkUseCase: CheckConvergenceUseCase
  let sampleOrder: DisbursementOrderDTO

  const sampleOrderId = '11111111-1111-4111-8111-111111111111'
  const sampleProposalId = '22222222-2222-4222-8222-222222222222'

  beforeEach(() => {
    vi.clearAllMocks()

    sampleOrder = {
      order_id: sampleOrderId,
      proposal_id: sampleProposalId,
      order_type: disbursementConfig.orderTypes.LAND,
      payee_type: disbursementConfig.payeeTypes.INDIVIDUAL,
      total_amount: 500000,
      status: disbursementConfig.orderStatuses.DRAFT,
      entry_by: 'officer-1',
      entry_ts: Date.now(),
    }

    mockRepo = {
      findOrderById: vi.fn().mockImplementation(async (id: string) => {
        if (id === sampleOrderId) return sampleOrder
        return null
      }),
      updateOrderStatus: vi.fn().mockImplementation(async (id: string, status: string) => {
        if (id === sampleOrderId) {
          sampleOrder.status = status
          return sampleOrder
        }
        return null
      }),
      checkConvergence: vi.fn().mockResolvedValue({
        can_proceed: true,
        order_type: disbursementConfig.orderTypes.LAND,
        payee_pan: 'ABC1',
        lines_total: 1,
        lines_passing: 1,
        failures: [],
        needs_tribunal: false,
        tribunal_lines: 0,
      } as ConvergenceCheckResult),
    }

    verifyUseCase = new VerifyDisbursementConvergenceUseCase(mockRepo as IDisbursementRepository)
    checkUseCase = new CheckConvergenceUseCase(mockRepo as IDisbursementRepository)
  })

  // ══════════════════════════════════════════════════════════════════════════
  // 1. STATUTORY RFCTLARR 2013 §38(1) ADVANCE DEPOSIT TESTS (MODE 2)
  // ══════════════════════════════════════════════════════════════════════════
  describe('Mode 2 RFCTLARR 2013 §38 Pre-Possession Statutory Deposit', () => {
    it('allows convergence for COLLECTOR_DEPOSIT order without requiring physical possession', async () => {
      // Set proposal to Mode 2 (RFCTLARR)
      ;(db.acq_proposal.findUnique as any).mockResolvedValue({
        acq_mode_id: BigInt(ACQ_MODE_ID.RFCTLARR),
        deed_reg_no: null,
      })

      // Order is an advance deposit into Collector / Treasury Escrow under §38
      sampleOrder.order_type = disbursementConfig.orderTypes.COLLECTOR_DEPOSIT
      sampleOrder.payee_type = disbursementConfig.payeeTypes.GOVERNMENT

      // Repository check reports possession not yet proven in field
      ;(mockRepo.checkConvergence as any).mockResolvedValue({
        can_proceed: false,
        order_type: disbursementConfig.orderTypes.COLLECTOR_DEPOSIT,
        payee_pan: null,
        lines_total: 1,
        lines_passing: 0,
        failures: ['POSSESSION_NOT_PROVEN: line line-01'],
        needs_tribunal: false,
        tribunal_lines: 0,
      })

      const result = await verifyUseCase.execute({ order_id: sampleOrderId })

      expect(result.isSuccess).toBe(true)
      if (result.isSuccess) {
        // Physical possession failure is waived for statutory advance deposit
        expect(result.value.can_proceed).toBe(true)
        expect(result.value.is_section_38_deposit).toBe(true)
        expect(result.value.failures).toHaveLength(0)
      }

      // Order transitioned to CONVERGENCE_VERIFIED
      expect(mockRepo.updateOrderStatus).toHaveBeenCalledWith(
        sampleOrderId,
        disbursementConfig.orderStatuses.CONVERGENCE_VERIFIED
      )
    })

    it('allows convergence for TREASURY_ESCROW order under RFCTLARR Mode 2', async () => {
      ;(db.acq_proposal.findUnique as any).mockResolvedValue({
        acq_mode_id: BigInt(ACQ_MODE_ID.RFCTLARR),
        deed_reg_no: null,
      })

      sampleOrder.order_type = disbursementConfig.orderTypes.TREASURY_ESCROW
      sampleOrder.payee_type = disbursementConfig.payeeTypes.COLLECTOR_ESCROW

      ;(mockRepo.checkConvergence as any).mockResolvedValue({
        can_proceed: false,
        order_type: disbursementConfig.orderTypes.TREASURY_ESCROW,
        payee_pan: null,
        lines_total: 1,
        lines_passing: 0,
        failures: ['POSSESSION_NOT_PROVEN: line line-01'],
        needs_tribunal: false,
        tribunal_lines: 0,
      })

      const result = await verifyUseCase.execute({ order_id: sampleOrderId })

      expect(result.isSuccess).toBe(true)
      if (result.isSuccess) {
        expect(result.value.can_proceed).toBe(true)
        expect(result.value.is_section_38_deposit).toBe(true)
      }
    })

    it('allows regular Mode 2 individual payout prior to SIGNED_LOCKED possession under RFCTLARR §38 inversion', async () => {
      ;(db.acq_proposal.findUnique as any).mockResolvedValue({
        acq_mode_id: BigInt(ACQ_MODE_ID.RFCTLARR),
        deed_reg_no: null,
      })

      // Standard individual payout under Mode 2 precedes physical possession per §38
      sampleOrder.order_type = disbursementConfig.orderTypes.LAND
      sampleOrder.payee_type = disbursementConfig.payeeTypes.INDIVIDUAL

      ;(mockRepo.checkConvergence as any).mockResolvedValue({
        can_proceed: false,
        order_type: disbursementConfig.orderTypes.LAND,
        payee_pan: 'XYZ1',
        lines_total: 1,
        lines_passing: 0,
        failures: ['POSSESSION_NOT_PROVEN: line line-01'],
        needs_tribunal: false,
        tribunal_lines: 0,
      })

      const result = await verifyUseCase.execute({ order_id: sampleOrderId })

      expect(result.isSuccess).toBe(true)
      if (result.isSuccess) {
        expect(result.value.can_proceed).toBe(true)
        expect(result.value.is_section_38_deposit).toBe(true)
        expect(result.value.failures).toHaveLength(0)
      }

      // Order transitions cleanly to CONVERGENCE_VERIFIED
      expect(mockRepo.updateOrderStatus).toHaveBeenCalledWith(
        sampleOrderId,
        disbursementConfig.orderStatuses.CONVERGENCE_VERIFIED
      )
    })

    it('still blocks Mode 2 individual payout when ENCROACHMENT_ACTIVE_BLOCKER is present', async () => {
      ;(db.acq_proposal.findUnique as any).mockResolvedValue({
        acq_mode_id: BigInt(ACQ_MODE_ID.RFCTLARR),
        deed_reg_no: null,
      })

      sampleOrder.order_type = disbursementConfig.orderTypes.LAND
      sampleOrder.payee_type = disbursementConfig.payeeTypes.INDIVIDUAL

      ;(mockRepo.checkConvergence as any).mockResolvedValue({
        can_proceed: false,
        order_type: disbursementConfig.orderTypes.LAND,
        payee_pan: 'XYZ1',
        lines_total: 1,
        lines_passing: 0,
        failures: ['ENCROACHMENT_ACTIVE_BLOCKER: active encroachment on plot'],
        needs_tribunal: false,
        tribunal_lines: 0,
      })

      const result = await verifyUseCase.execute({ order_id: sampleOrderId })

      expect(result.isSuccess).toBe(true)
      if (result.isSuccess) {
        expect(result.value.can_proceed).toBe(false)
        expect(result.value.failures).toContain('ENCROACHMENT_ACTIVE_BLOCKER: active encroachment on plot')
      }

      expect(mockRepo.updateOrderStatus).not.toHaveBeenCalled()
    })
  })

  // ══════════════════════════════════════════════════════════════════════════
  // 2. STATUTORY BR-4 DIRECT PURCHASE (MODE 6) DEED VERIFICATION TESTS
  // ══════════════════════════════════════════════════════════════════════════
  describe('Mode 6 Direct Purchase BR-4 Deed Verification', () => {
    it('honors deed_reg_no and bypasses physical possession gate for Direct Purchase', async () => {
      ;(db.acq_proposal.findUnique as any).mockResolvedValue({
        acq_mode_id: BigInt(ACQ_MODE_ID.DIRECT_PURCHASE),
        deed_reg_no: 'DEED/BUR/2026/099',
      })

      sampleOrder.order_type = disbursementConfig.orderTypes.LAND
      sampleOrder.payee_type = disbursementConfig.payeeTypes.INDIVIDUAL

      ;(mockRepo.checkConvergence as any).mockResolvedValue({
        can_proceed: false,
        order_type: disbursementConfig.orderTypes.LAND,
        payee_pan: 'PAN9',
        lines_total: 1,
        lines_passing: 0,
        failures: ['POSSESSION_NOT_PROVEN: line line-01'],
        needs_tribunal: false,
        tribunal_lines: 0,
      })

      const result = await verifyUseCase.execute({ order_id: sampleOrderId })

      expect(result.isSuccess).toBe(true)
      if (result.isSuccess) {
        expect(result.value.can_proceed).toBe(true)
        expect(result.value.is_direct_purchase_bypass).toBe(true)
        expect(result.value.deed_reg_no).toBe('DEED/BUR/2026/099')
        expect(result.value.failures).toHaveLength(0)
      }

      expect(mockRepo.updateOrderStatus).toHaveBeenCalledWith(
        sampleOrderId,
        disbursementConfig.orderStatuses.CONVERGENCE_VERIFIED
      )
    })

    it('fails closed when deed_reg_no is missing on Direct Purchase proposal', async () => {
      ;(db.acq_proposal.findUnique as any).mockResolvedValue({
        acq_mode_id: BigInt(ACQ_MODE_ID.DIRECT_PURCHASE),
        deed_reg_no: null, // No registered sale deed
      })

      sampleOrder.order_type = disbursementConfig.orderTypes.LAND

      ;(mockRepo.checkConvergence as any).mockResolvedValue({
        can_proceed: false,
        order_type: disbursementConfig.orderTypes.LAND,
        payee_pan: 'PAN9',
        lines_total: 1,
        lines_passing: 0,
        failures: [],
        needs_tribunal: false,
        tribunal_lines: 0,
      })

      const result = await verifyUseCase.execute({ order_id: sampleOrderId })

      expect(result.isSuccess).toBe(true)
      if (result.isSuccess) {
        expect(result.value.can_proceed).toBe(false)
        expect(result.value.failures.some((f) => f.includes('DEED_NOT_REGISTERED'))).toBe(true)
      }

      expect(mockRepo.updateOrderStatus).not.toHaveBeenCalled()
    })
  })

  // ══════════════════════════════════════════════════════════════════════════
  // 3. STATUTORY CBA ACT 1957 (MODE 1) TESTS
  // ══════════════════════════════════════════════════════════════════════════
  describe('Mode 1 CBA Act 1957 Possession Sequence', () => {
    it('requires physical possession and does not bypass without signed lock', async () => {
      ;(db.acq_proposal.findUnique as any).mockResolvedValue({
        acq_mode_id: BigInt(ACQ_MODE_ID.CBA),
        deed_reg_no: null,
      })

      ;(mockRepo.checkConvergence as any).mockResolvedValue({
        can_proceed: false,
        order_type: disbursementConfig.orderTypes.LAND,
        payee_pan: 'CBA1',
        lines_total: 1,
        lines_passing: 0,
        failures: ['POSSESSION_NOT_PROVEN: line line-01'],
        needs_tribunal: false,
        tribunal_lines: 0,
      })

      const result = await verifyUseCase.execute({ order_id: sampleOrderId })

      expect(result.isSuccess).toBe(true)
      if (result.isSuccess) {
        expect(result.value.can_proceed).toBe(false)
        expect(result.value.failures).toContain('POSSESSION_NOT_PROVEN: line line-01')
      }
    })
  })

  // ══════════════════════════════════════════════════════════════════════════
  // 4. CHECKCONVERGENCEUSECASE ALIGNMENT TESTS
  // ══════════════════════════════════════════════════════════════════════════
  describe('CheckConvergenceUseCase delegation', () => {
    it('delegates to verifyUseCase and performs statutory checks seamlessly', async () => {
      ;(db.acq_proposal.findUnique as any).mockResolvedValue({
        acq_mode_id: BigInt(ACQ_MODE_ID.DIRECT_PURCHASE),
        deed_reg_no: 'DEED-12345',
      })

      ;(mockRepo.checkConvergence as any).mockResolvedValue({
        can_proceed: false,
        order_type: disbursementConfig.orderTypes.LAND,
        payee_pan: 'PAN9',
        lines_total: 1,
        lines_passing: 0,
        failures: ['POSSESSION_NOT_PROVEN: line line-01'],
        needs_tribunal: false,
        tribunal_lines: 0,
      })

      const result = await checkUseCase.execute({ order_id: sampleOrderId })

      expect(result.isSuccess).toBe(true)
      if (result.isSuccess) {
        expect(result.value.can_proceed).toBe(true)
      }
    })
  })

  // ══════════════════════════════════════════════════════════════════════════
  // 5. 6-STATE MACHINE VALIDATION
  // ══════════════════════════════════════════════════════════════════════════
  describe('6-State Machine Enforcements', () => {
    it('fails when order is not in DRAFT status', async () => {
      sampleOrder.status = disbursementConfig.orderStatuses.CONVERGENCE_VERIFIED

      const result = await verifyUseCase.execute({ order_id: sampleOrderId })

      expect(result.isFailure).toBe(true)
      expect(result.error).toBe('validation.disbursement.order_not_draft')
    })

    it('fails when order does not exist', async () => {
      const result = await verifyUseCase.execute({
        order_id: '99999999-9999-4999-8999-999999999999',
      })

      expect(result.isFailure).toBe(true)
      expect(result.error).toBe('validation.disbursement.order_not_found')
    })
  })

  // ══════════════════════════════════════════════════════════════════════════
  // 6. CONVERGENCESERVICE EVALUATECANDIDATE UNIT TESTS
  // ══════════════════════════════════════════════════════════════════════════
  describe('ConvergenceService.evaluateCandidate statutory branching', () => {
    const service = new ConvergenceService()

    it('bypasses Pillar 3 for RFCTLARR Mode 2 with order_type = COLLECTOR_DEPOSIT', () => {
      const candidate = {
        claim_id: 'claim-s38',
        acq_mode_id: 2,
        order_type: 'COLLECTOR_DEPOSIT',
        award_state: 'AWARD_PUBLISHED',
        claim_state: CLAIM_STATES.PAYMENT_ELIGIBLE,
        possession_status: 'PENDING',
        census_state: 'LOCKED',
      }

      const diagnosis = service.evaluateCandidate(candidate)

      expect(diagnosis.is_converged).toBe(true)
      expect(diagnosis.details.possession_taken).toBe(true)
      expect(diagnosis.details.is_section_38_deposit).toBe(true)
      expect(diagnosis.missing_pillars).toHaveLength(0)
    })

    it('bypasses Pillar 3 for Mode 6 Direct Purchase with registered deed_reg_no', () => {
      const candidate = {
        claim_id: 'claim-dp-pass',
        acq_mode_id: 6,
        deed_reg_no: 'DEED-98765',
        award_state: 'AWARD_PUBLISHED',
        claim_state: CLAIM_STATES.PAYMENT_ELIGIBLE,
        possession_status: 'PENDING',
        census_state: 'LOCKED',
      }

      const diagnosis = service.evaluateCandidate(candidate)

      expect(diagnosis.is_converged).toBe(true)
      expect(diagnosis.details.is_direct_purchase_bypass).toBe(true)
      expect(diagnosis.details.deed_registered).toBe(true)
    })

    it('fails closed for Mode 6 Direct Purchase with deed_reg_no explicitly null', () => {
      const candidate = {
        claim_id: 'claim-dp-fail',
        acq_mode_id: 6,
        deed_reg_no: null,
        award_state: 'AWARD_PUBLISHED',
        claim_state: CLAIM_STATES.PAYMENT_ELIGIBLE,
        possession_status: 'PENDING',
        census_state: 'LOCKED',
      }

      const diagnosis = service.evaluateCandidate(candidate)

      expect(diagnosis.is_converged).toBe(false)
      expect(diagnosis.missing_pillars).toContain(CONVERGENCE_PILLARS.DEED_NOT_REGISTERED)
    })
  })

  // ══════════════════════════════════════════════════════════════════════════
  // 7. MODULE 9 POSSESSION UNLOCK GATE (§38 INTERLOCK)
  // ══════════════════════════════════════════════════════════════════════════
  describe('Module 9 Possession Unlock Gate (§38 statutory prerequisite)', () => {
    it('blocks RFCTLARR possession if §38 statutory deposit is pending', async () => {
      const { PrismaPossessionRepository } = await import(
        '@/infrastructure/persistence/repositories/PrismaPossessionRepository'
      )
      const possRepo = new PrismaPossessionRepository()

      // Mock proposal
      ;(db.acq_proposal.findUnique as any).mockResolvedValue({
        acq_mode_id: BigInt(ACQ_MODE_ID.RFCTLARR),
        gazette_s11_dt: null,
        deed_reg_dt: null,
      })

      // Award published
      ;(db.compensation_payroll.findFirst as any).mockResolvedValue({ id: 'p-1', state: 'AWARD_PUBLISHED' })
      // Window cleared
      ;(db.form_i_claim.findFirst as any).mockResolvedValue(null)
      // No grievances
      ;(db.grievance.count as any).mockResolvedValue(0)
      // No payment recorded yet!
      ;(db.order.findFirst as any).mockResolvedValue(null)

      // Fallback evaluation
      const status = await (possRepo as any).evaluateUnlockGateFallback(sampleProposalId)

      expect(status.can_dispatch).toBe(false)
      expect(status.blockers).toContain('SECTION_38_DEPOSIT_PENDING')
    })

    it('unlocks RFCTLARR possession when §38 statutory deposit is settled', async () => {
      const { PrismaPossessionRepository } = await import(
        '@/infrastructure/persistence/repositories/PrismaPossessionRepository'
      )
      const possRepo = new PrismaPossessionRepository()

      ;(db.acq_proposal.findUnique as any).mockResolvedValue({
        acq_mode_id: BigInt(ACQ_MODE_ID.RFCTLARR),
        gazette_s11_dt: null,
        deed_reg_dt: null,
      })

      ;(db.compensation_payroll.findFirst as any).mockResolvedValue({ id: 'p-1', state: 'AWARD_PUBLISHED' })
      ;(db.form_i_claim.findFirst as any).mockResolvedValue(null)
      ;(db.grievance.count as any).mockResolvedValue(0)
      // Payment or §38 deposit is SETTLED!
      ;(db.order.findFirst as any).mockResolvedValue({ order_id: 'ord-1', status: 'SETTLED' })

      const status = await (possRepo as any).evaluateUnlockGateFallback(sampleProposalId)

      expect(status.can_dispatch).toBe(true)
      expect(status.blockers).not.toContain('SECTION_38_DEPOSIT_PENDING')
      expect(status.payment_recorded).toBe(true)
    })
  })
})
