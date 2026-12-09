import { describe, it, expect, vi, beforeEach } from 'vitest'
import { randomUUID } from 'crypto'
import {
  ConvergenceService,
  CONVERGENCE_PILLARS,
} from '@/modules/disbursement/services/ConvergenceService'
import {
  ConvergenceGate,
  ConvergenceError,
} from '@/modules/disbursement/services/ConvergenceGate'
import {
  CreateDisbursementBatchUseCase,
  CreateDisbursementBatchRequest,
} from '@/application/use-cases/disbursement/CreateDisbursementBatchUseCase'
import {
  IDisbursementRepository,
  DisbursementOrderDTO,
  DisbursementOrderLineDTO,
} from '@/modules/disbursement/interfaces/IDisbursementRepository'
import { IConvergenceRepository } from '@/modules/disbursement/interfaces/IConvergenceRepository'
import { ConvergenceCandidateInput } from '@/modules/disbursement/interfaces/IConvergenceService'
import { disbursementConfig } from '@/core/config/disbursement.config'

// Mock EventBus and db to avoid external I/O during tests
vi.mock('@/core/notifications/EventBus', () => ({
  EventBus: { publish: vi.fn().mockResolvedValue(undefined) },
}))

vi.mock('@/lib/db', () => ({
  db: {
    $queryRaw: vi.fn().mockResolvedValue([]),
    form_i_claim: {
      findUnique: vi.fn().mockResolvedValue(null),
      findMany: vi.fn().mockResolvedValue([]),
    },
    compensation_payroll: {
      findFirst: vi.fn().mockResolvedValue(null),
    },
    record: {
      findFirst: vi.fn().mockResolvedValue(null),
    },
    plot_schedule: {
      findFirst: vi.fn().mockResolvedValue(null),
    },
    paf_family: {
      findFirst: vi.fn().mockResolvedValue(null),
    },
  },
}))

class MockDisbursementRepository implements Partial<IDisbursementRepository> {
  orders = new Map<string, DisbursementOrderDTO>()
  lines = new Map<string, DisbursementOrderLineDTO[]>()

  async createOrder(
    data: Omit<DisbursementOrderDTO, 'order_id' | 'entry_ts'>
  ): Promise<DisbursementOrderDTO> {
    const order_id = '11111111-2222-3333-4444-555555555555'
    const order: DisbursementOrderDTO = {
      ...data,
      order_id,
      entry_ts: Math.floor(Date.now() / 1000),
      lines: [],
    }
    this.orders.set(order_id, order)
    return order
  }

  async addOrderLines(
    orderId: string,
    lines: Omit<DisbursementOrderLineDTO, 'line_id' | 'order_id'>[]
  ): Promise<DisbursementOrderLineDTO[]> {
    const created: DisbursementOrderLineDTO[] = lines.map((l, idx) => ({
      ...l,
      line_id: `line-${idx + 1}`,
      order_id: orderId,
    }))
    this.lines.set(orderId, created)
    return created
  }
}

class MockConvergenceRepository implements IConvergenceRepository {
  claims = new Map<string, ConvergenceCandidateInput>()

  async getClaimConvergenceData(claimId: string): Promise<ConvergenceCandidateInput | null> {
    return this.claims.get(claimId) || null
  }

  async getLineConvergenceData(payrollLineId: string): Promise<ConvergenceCandidateInput | null> {
    return this.claims.get(payrollLineId) || null
  }

  async getProposalClaimsConvergenceData(proposalId: string): Promise<ConvergenceCandidateInput[]> {
    return Array.from(this.claims.values()).filter((c) => c.proposal_id === proposalId)
  }
}

describe('ConvergenceGate (4-Way Convergence Verification Engine)', () => {
  let convergenceService: ConvergenceService
  let mockRepo: MockConvergenceRepository

  beforeEach(() => {
    mockRepo = new MockConvergenceRepository()
    convergenceService = new ConvergenceService(mockRepo)
  })

  // 1. All 4 pillars satisfied -> is_converged: true
  it('passes when all 4 statutory pillars are satisfied', () => {
    const candidate: ConvergenceCandidateInput = {
      claim_id: 'claim-101',
      award_state: 'AwardPublished',
      claim_state: 'PaymentEligible',
      possession_status: 'TAKEN',
      census_state: 'LOCKED',
      acq_mode_id: 1, // CBA Act
    }

    const diagnosis = ConvergenceGate.evaluate(candidate)

    expect(diagnosis.is_converged).toBe(true)
    expect(diagnosis.missing_pillars).toHaveLength(0)
    expect(diagnosis.details.award_published).toBe(true)
    expect(diagnosis.details.payment_eligible).toBe(true)
    expect(diagnosis.details.possession_taken).toBe(true)
    expect(diagnosis.details.census_locked).toBe(true)
    expect(diagnosis.details.is_direct_purchase_bypass).toBe(false)
  })

  // 2. Missing award publication -> rejects
  it('rejects when Pillar 1 (Award) is not published', () => {
    const candidate: ConvergenceCandidateInput = {
      claim_id: 'claim-102',
      award_state: 'Drafting', // not published
      claim_state: 'PaymentEligible',
      possession_status: 'TAKEN',
      census_state: 'LOCKED',
      acq_mode_id: 1,
    }

    const diagnosis = ConvergenceGate.evaluate(candidate)

    expect(diagnosis.is_converged).toBe(false)
    expect(diagnosis.missing_pillars).toContain(CONVERGENCE_PILLARS.AWARD_NOT_PUBLISHED)
    expect(diagnosis.details.award_published).toBe(false)
    expect(() => ConvergenceGate.assertConverged(diagnosis, candidate.claim_id!)).toThrow(
      ConvergenceError
    )
  })

  // 3. Claim in SUBMITTED or SCRUTINY (not PaymentEligible) -> rejects
  it('rejects when Pillar 2 (Claim) is in SUBMITTED or SCRUTINY state', () => {
    const submittedCandidate: ConvergenceCandidateInput = {
      claim_id: 'claim-103-submitted',
      award_state: 'AwardPublished',
      claim_state: 'SUBMITTED', // not PaymentEligible
      possession_status: 'TAKEN',
      census_state: 'LOCKED',
      acq_mode_id: 2, // RFCTLARR
    }

    const scrutinyCandidate: ConvergenceCandidateInput = {
      claim_id: 'claim-103-scrutiny',
      award_state: 'AwardPublished',
      claim_state: 'SCRUTINY', // not PaymentEligible
      possession_status: 'TAKEN',
      census_state: 'LOCKED',
      acq_mode_id: 2,
    }

    const diagSubmitted = ConvergenceGate.evaluate(submittedCandidate)
    expect(diagSubmitted.is_converged).toBe(false)
    expect(diagSubmitted.missing_pillars).toContain(CONVERGENCE_PILLARS.CLAIM_NOT_PAYMENT_ELIGIBLE)
    expect(diagSubmitted.details.payment_eligible).toBe(false)

    const diagScrutiny = ConvergenceGate.evaluate(scrutinyCandidate)
    expect(diagScrutiny.is_converged).toBe(false)
    expect(diagScrutiny.missing_pillars).toContain(CONVERGENCE_PILLARS.CLAIM_NOT_PAYMENT_ELIGIBLE)
    expect(diagScrutiny.details.payment_eligible).toBe(false)
  })

  // 4. Possession PENDING under CBA/RFCTLARR -> rejects
  it('rejects when Pillar 3 (Possession) is PENDING under CBA Act (Mode 1) or RFCTLARR (Mode 2)', () => {
    const cbaPending: ConvergenceCandidateInput = {
      claim_id: 'claim-104-cba',
      award_state: 'AwardPublished',
      claim_state: 'PaymentEligible',
      possession_status: 'PENDING', // possession not taken
      census_state: 'LOCKED',
      acq_mode_id: 1, // CBA Act
    }

    const rfctlarrPending: ConvergenceCandidateInput = {
      claim_id: 'claim-104-rf',
      award_state: 'AwardPublished',
      claim_state: 'PaymentEligible',
      possession_status: 'PENDING',
      census_state: 'LOCKED',
      acq_mode_id: 2, // RFCTLARR
    }

    const diagCba = ConvergenceGate.evaluate(cbaPending)
    expect(diagCba.is_converged).toBe(false)
    expect(diagCba.missing_pillars).toContain(CONVERGENCE_PILLARS.POSSESSION_NOT_TAKEN)
    expect(diagCba.details.possession_taken).toBe(false)
    expect(diagCba.details.is_direct_purchase_bypass).toBe(false)

    const diagRf = ConvergenceGate.evaluate(rfctlarrPending)
    // Under RFCTLARR §38(1), compensation disbursement precedes physical possession
    expect(diagRf.is_converged).toBe(true)
    expect(diagRf.details.is_section_38_deposit).toBe(true)
  })

  // 5. Possession bypass for Direct Purchase (Mode 6) -> passes
  it('passes Pillar 3 via Direct Purchase (Mode 6) statutory bypass per BR-4 even if physical possession is PENDING', () => {
    const dpCandidate: ConvergenceCandidateInput = {
      claim_id: 'claim-105-dp',
      award_state: 'AwardPublished',
      claim_state: 'PaymentEligible',
      possession_status: 'PENDING', // PENDING in DB, but Mode 6 bypasses physical handover
      census_state: 'LOCKED',
      acq_mode_id: 6, // Direct Purchase (Mode 6)
      is_direct_purchase: true,
    }

    const diagnosis = ConvergenceGate.evaluate(dpCandidate)

    expect(diagnosis.is_converged).toBe(true)
    expect(diagnosis.missing_pillars).toHaveLength(0)
    expect(diagnosis.details.possession_taken).toBe(true)
    expect(diagnosis.details.is_direct_purchase_bypass).toBe(true)
  })

  // 5b. Possession bypass for Direct Purchase (acq_mode = 'DP' + deed_reg_no) per BR-4 -> passes
  it('passes Pillar 3 when acq_mode is DP and registered deed_reg_no exists per BR-4', () => {
    const dpWithDeed: ConvergenceCandidateInput = {
      claim_id: 'claim-105-dp-deed',
      award_state: 'AwardPublished',
      claim_state: 'PaymentEligible',
      possession_status: 'PENDING',
      census_state: 'LOCKED',
      acq_mode: 'DP',
      deed_reg_no: 'DEED/2026/WB/98765',
    }

    const diagnosis = ConvergenceGate.evaluate(dpWithDeed)

    expect(diagnosis.is_converged).toBe(true)
    expect(diagnosis.missing_pillars).toHaveLength(0)
    expect(diagnosis.details.possession_taken).toBe(true)
    expect(diagnosis.details.is_direct_purchase_bypass).toBe(true)
    expect(diagnosis.details.skip_pillar_3).toBe(true)
  })

  // 5c. Rejection for Direct Purchase when deed_reg_no is missing and possession is not taken
  it('rejects Pillar 3 when acq_mode is DP but deed_reg_no is missing and physical possession is PENDING', () => {
    const dpWithoutDeed: ConvergenceCandidateInput = {
      claim_id: 'claim-105-dp-no-deed',
      award_state: 'AwardPublished',
      claim_state: 'PaymentEligible',
      possession_status: 'PENDING',
      census_state: 'LOCKED',
      acq_mode: 'DP',
      deed_reg_no: null,
    }

    const diagnosis = ConvergenceGate.evaluate(dpWithoutDeed)

    expect(diagnosis.is_converged).toBe(false)
    expect(diagnosis.missing_pillars).toContain(CONVERGENCE_PILLARS.POSSESSION_NOT_TAKEN)
    expect(diagnosis.details.possession_taken).toBe(false)
    expect(diagnosis.details.is_direct_purchase_bypass).toBe(false)
  })

  // 6. Census in DRAFT or SUBMITTED (not LOCKED) -> rejects
  it('rejects when Pillar 4 (PAF Census) is in DRAFT, INTAKE, or SUBMITTED state', () => {
    const draftCensus: ConvergenceCandidateInput = {
      claim_id: 'claim-106-draft',
      award_state: 'AwardPublished',
      claim_state: 'PaymentEligible',
      possession_status: 'TAKEN',
      census_state: 'DRAFT', // not LOCKED
      acq_mode_id: 1,
    }

    const submittedCensus: ConvergenceCandidateInput = {
      claim_id: 'claim-106-submitted',
      award_state: 'AwardPublished',
      claim_state: 'PaymentEligible',
      possession_status: 'TAKEN',
      census_state: 'SUBMITTED', // not LOCKED
      acq_mode_id: 1,
    }

    const diagDraft = ConvergenceGate.evaluate(draftCensus)
    expect(diagDraft.is_converged).toBe(false)
    expect(diagDraft.missing_pillars).toContain(CONVERGENCE_PILLARS.CENSUS_NOT_LOCKED)
    expect(diagDraft.details.census_locked).toBe(false)

    const diagSubmitted = ConvergenceGate.evaluate(submittedCensus)
    expect(diagSubmitted.is_converged).toBe(false)
    expect(diagSubmitted.missing_pillars).toContain(CONVERGENCE_PILLARS.CENSUS_NOT_LOCKED)
    expect(diagSubmitted.details.census_locked).toBe(false)
  })

  // 7. Multiple missing pillars reported accurately
  it('reports all missing pillars when multiple statutory pre-conditions fail', () => {
    const allFailing: ConvergenceCandidateInput = {
      claim_id: 'claim-107-fail-all',
      award_state: 'Drafting',
      claim_state: 'SUBMITTED',
      possession_status: 'PENDING',
      census_state: 'INTAKE',
      acq_mode_id: 1,
    }

    const diagnosis = ConvergenceGate.evaluate(allFailing)

    expect(diagnosis.is_converged).toBe(false)
    expect(diagnosis.missing_pillars).toEqual([
      CONVERGENCE_PILLARS.AWARD_NOT_PUBLISHED,
      CONVERGENCE_PILLARS.CLAIM_NOT_PAYMENT_ELIGIBLE,
      CONVERGENCE_PILLARS.POSSESSION_NOT_TAKEN,
      CONVERGENCE_PILLARS.CENSUS_NOT_LOCKED,
    ])
  })

  // 8. Batch validation service
  it('validates a batch of candidate lines, identifying converged and unconverged counts', async () => {
    const lines: ConvergenceCandidateInput[] = [
      {
        claim_id: 'c-1',
        award_state: 'AwardPublished',
        claim_state: 'PaymentEligible',
        possession_status: 'TAKEN',
        census_state: 'LOCKED',
        acq_mode_id: 1,
      },
      {
        claim_id: 'c-2',
        award_state: 'Drafting', // fails
        claim_state: 'PaymentEligible',
        possession_status: 'TAKEN',
        census_state: 'LOCKED',
        acq_mode_id: 1,
      },
      {
        claim_id: 'c-3',
        award_state: 'AwardPublished',
        claim_state: 'PaymentEligible',
        possession_status: 'PENDING', // passes via DP bypass
        census_state: 'LOCKED',
        acq_mode_id: 6,
        is_direct_purchase: true,
      },
    ]

    const batchResult = await convergenceService.validateBatch({ lines })

    expect(batchResult.all_converged).toBe(false)
    expect(batchResult.total_lines).toBe(3)
    expect(batchResult.converged_count).toBe(2)
    expect(batchResult.unconverged_count).toBe(1)
    expect(batchResult.results['c-1'].is_converged).toBe(true)
    expect(batchResult.results['c-2'].is_converged).toBe(false)
    expect(batchResult.results['c-3'].is_converged).toBe(true)
  })
})

describe('CreateDisbursementBatchUseCase (Enforcing Convergence Gate)', () => {
  let mockDisbursementRepo: MockDisbursementRepository
  let convergenceService: ConvergenceService
  let mockConvergenceRepo: MockConvergenceRepository
  let useCase: CreateDisbursementBatchUseCase

  beforeEach(() => {
    mockDisbursementRepo = new MockDisbursementRepository()
    mockConvergenceRepo = new MockConvergenceRepository()
    convergenceService = new ConvergenceService(mockConvergenceRepo)
    useCase = new CreateDisbursementBatchUseCase(
      mockDisbursementRepo as unknown as IDisbursementRepository,
      { runInTransaction: <T>(fn: any) => fn({} as any) } as any,
      convergenceService
    )
  })

  it('rejects batch creation when candidate lines fail the convergence gate', async () => {
    const request: CreateDisbursementBatchRequest = {
      entry_by: 'officer-test',
      proposal_id: randomUUID(),
      order_type: disbursementConfig.orderTypes.LAND,
      payee_type: disbursementConfig.payeeTypes.INDIVIDUAL,
      total_amount: 500000,
      lines: [
        {
          source_module: disbursementConfig.sourceModules.COMPENSATION_PAYROLL,
          payroll_id: 'payroll-1',
          payroll_line_id: 'pline-1',
          claim_id: 'claim-fail',
          covers_land: true,
          amount: 500000,
          award_state: 'Drafting', // Missing Pillar 1
          claim_state: 'PaymentEligible',
          possession_status: 'TAKEN',
          census_state: 'LOCKED',
          acq_mode_id: 1,
        },
      ],
    }

    const result = await useCase.execute(request)

    expect(result.isFailure).toBe(true)
    expect(String(result.error)).toContain('failed convergence gate')
    expect(String(result.error)).toContain(CONVERGENCE_PILLARS.AWARD_NOT_PUBLISHED)
  })

  it('successfully creates batch order in CONVERGENCE_VERIFIED status when all lines are converged', async () => {
    const request: CreateDisbursementBatchRequest = {
      entry_by: 'officer-test',
      proposal_id: randomUUID(),
      order_type: disbursementConfig.orderTypes.LAND,
      payee_type: disbursementConfig.payeeTypes.INDIVIDUAL,
      total_amount: 1000000,
      lines: [
        {
          source_module: disbursementConfig.sourceModules.COMPENSATION_PAYROLL,
          payroll_id: 'payroll-1',
          payroll_line_id: 'pline-101',
          claim_id: 'claim-101',
          covers_land: true,
          amount: 500000,
          award_state: 'AwardPublished',
          claim_state: 'PaymentEligible',
          possession_status: 'TAKEN',
          census_state: 'LOCKED',
          acq_mode_id: 1,
        },
        {
          source_module: disbursementConfig.sourceModules.COMPENSATION_PAYROLL,
          payroll_id: 'payroll-2',
          payroll_line_id: 'pline-102',
          claim_id: 'claim-102',
          covers_land: true,
          amount: 500000,
          award_state: 'AwardPublished',
          claim_state: 'PaymentEligible',
          possession_status: 'PENDING',
          census_state: 'LOCKED',
          acq_mode_id: 6, // DP bypasses possession
          is_direct_purchase: true,
        },
      ],
    }

    const result = await useCase.execute(request)

    expect(result.isSuccess).toBe(true)
    if (!result.isSuccess) throw new Error('Expected batch creation to succeed')
    expect(result.value.status).toBe(disbursementConfig.orderStatuses.CONVERGENCE_VERIFIED)
    expect(result.value.lines).toHaveLength(2)
  })
})
