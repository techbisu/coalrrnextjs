import { describe, it, expect, vi, beforeEach } from 'vitest'
import { AddPayrollLineUseCase } from '@/application/use-cases/payrolls/AddPayrollLineUseCase'
import { POST as shareRegisterPopulate } from '@/app/api/claims/share-register/route'
import { ACQ_MODE_ID } from '@/core/config/module-codes.config'
import { db } from '@/lib/db'
import type { NextRequest } from 'next/server'
import type { IPayrollsRepository } from '@/modules/payrolls/interfaces/IPayrollsRepository'

vi.mock('@/core/authorization/middleware/authorize', () => ({
  authorizeApi: vi.fn().mockResolvedValue({
    success: true,
    user: { id: 'usr-admin-1', roles: ['Admin'] },
  }),
}))

/**
 * Two-Sided Invariant Contract Tests (DEC-26 §6.1)
 *
 * Tests contracts C2, C4, C6, C7 across the M2 -> M3 -> M4 boundary.
 * Each contract has both a positive (allow) and negative (fail-closed) test.
 */

describe('Contract C2: M2 -> M3 Share Register Population (Plot Usability)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('NEGATIVE: rejects population of DROPPED plots (Gate 1)', async () => {
    ;(db as any).acq_proposal = {
      findUnique: vi.fn().mockResolvedValue({
        proposal_id: 'prop-cba-dropped',
        acq_mode_id: ACQ_MODE_ID.CBA,
        overall_status: 'GazetteS9Published',
      }),
    }
    ;(db as any).plot_schedule = {
      findMany: vi.fn().mockResolvedValue([
        {
          schedule_id: BigInt(1),
          plot_id: BigInt(101),
          proposal_id: 'prop-cba-dropped',
          available_area: 5.0,
          to_be_acquired_area: 5.0,
          annexure_state: 'A',
          acq_status: 'DROPPED',
        },
      ]),
    }
    ;(db as any).share_register = {
      findFirst: vi.fn().mockResolvedValue(null),
      create: vi.fn(),
    }
    ;(db as any).khatian = { findMany: vi.fn().mockResolvedValue([]) }

    const req = {
      json: async () => ({ action: 'populate', proposal_id: 'prop-cba-dropped' }),
    } as unknown as NextRequest

    const res = await shareRegisterPopulate(req)
    const data = await res.json()

    expect(res.status).toBe(400)
    expect(data.error).toContain('No plot schedules found')
    expect((db as any).share_register.create).not.toHaveBeenCalled()
  })

  it('NEGATIVE: rejects population of Annexure B plots (fully purchased)', async () => {
    ;(db as any).acq_proposal = {
      findUnique: vi.fn().mockResolvedValue({
        proposal_id: 'prop-cba-annexb',
        acq_mode_id: ACQ_MODE_ID.CBA,
        overall_status: 'GazetteS9Published',
      }),
    }
    ;(db as any).plot_schedule = {
      findMany: vi.fn().mockResolvedValue([
        {
          schedule_id: BigInt(2),
          plot_id: BigInt(102),
          proposal_id: 'prop-cba-annexb',
          available_area: 0,
          to_be_acquired_area: 0,
          annexure_state: 'B',
          acq_status: 'CLOSED',
        },
      ]),
    }
    ;(db as any).share_register = {
      findFirst: vi.fn().mockResolvedValue(null),
      create: vi.fn(),
    }
    ;(db as any).khatian = { findMany: vi.fn().mockResolvedValue([]) }

    const req = {
      json: async () => ({ action: 'populate', proposal_id: 'prop-cba-annexb' }),
    } as unknown as NextRequest

    const res = await shareRegisterPopulate(req)
    const data = await res.json()

    expect(res.status).toBe(400)
    expect(data.error).toContain('No plot schedules found')
    expect((db as any).share_register.create).not.toHaveBeenCalled()
  })

  it('POSITIVE: allows population of active non-Annexure-B plots with available_area > 0', async () => {
    ;(db as any).acq_proposal = {
      findUnique: vi.fn().mockResolvedValue({
        proposal_id: 'prop-cba-active',
        acq_mode_id: ACQ_MODE_ID.CBA,
        overall_status: 'GazetteS9Published',
      }),
    }
    ;(db as any).plot_schedule = {
      findMany: vi.fn().mockResolvedValue([
        {
          schedule_id: BigInt(3),
          plot_id: BigInt(103),
          proposal_id: 'prop-cba-active',
          available_area: 2.5,
          to_be_acquired_area: 2.5,
          annexure_state: 'A',
          acq_status: 'NOTIFIED',
        },
      ]),
    }
    ;(db as any).share_register = {
      findFirst: vi.fn().mockResolvedValue(null),
      create: vi.fn().mockResolvedValue({ share_reg_id: 'SRG-001' }),
    }
    ;(db as any).khatian = { findMany: vi.fn().mockResolvedValue([]) }

    const req = {
      json: async () => ({ action: 'populate', proposal_id: 'prop-cba-active' }),
    } as unknown as NextRequest

    const res = await shareRegisterPopulate(req)
    const data = await res.json()

    expect(res.status).toBe(200)
    expect(data.success).toBe(true)
    expect((db as any).share_register.create).toHaveBeenCalledTimes(1)
  })
})

describe('Contract C4: M3 -> M4 Claim State Verification (PaymentEligible)', () => {
  let mockRepo: IPayrollsRepository

  const basePayload = {
    payroll_id: 'payroll-1',
    claim_id: 'claim-1',
    share_reg_id: 'SRG-001',
    owner_id: 'OWNER-001',
    own_share_acres: 1.0,
    base_market_value: 100000,
    asset_value: 0,
    plot_no: 'PLOT-101',
    khatian_no: 'KHAT-1',
    mouza_lgd: 1,
    escalation_from: new Date().toISOString(),
    years_since_notification: 0,
  }

  beforeEach(() => {
    mockRepo = {
      findPayrollById: vi.fn().mockResolvedValue({
        payroll_id: 'payroll-1',
        state: 'Drafting',
        proposal_id: 'prop-1',
        acq_mode_id: ACQ_MODE_ID.CBA,
        multiplication_factor: 1,
        is_s14_agreed: false,
        total_award: 0,
        mst_project: null,
        project_id: null,
      }),
      findClaimStateForCompensation: vi.fn(),
      findPlotSchedule: vi.fn(),
      findRateConfig: vi.fn().mockResolvedValue({}),
      findProjectById: vi.fn(),
      createPayrollLine: vi.fn().mockResolvedValue({ id: 'line-1' }),
      findPayrollLines: vi.fn().mockResolvedValue([]),
      updatePayrollTotals: vi.fn().mockResolvedValue({}),
      checkDoubleAward: vi.fn().mockResolvedValue({ is_duplicated: false }),
    } as any
  })

  it('NEGATIVE: rejects payroll line when claim state is not PaymentEligible', async () => {
    ;(mockRepo.findClaimStateForCompensation as any).mockResolvedValue({
      claim_id: 'claim-1',
      claim_code: 'FORM1-2026-1234',
      state: 'UNDER_REVIEW',
    })

    const useCase = new AddPayrollLineUseCase(mockRepo)
    const result = await useCase.execute({ ...basePayload })

    expect(result.isFailure).toBe(true)
    expect(result.error).toContain('PAY-CLAIM-NOT-ELIGIBLE')
    expect(result.error).toContain('expected PaymentEligible')
  })

  it('POSITIVE: allows payroll line when claim state is PaymentEligible', async () => {
    ;(mockRepo.findClaimStateForCompensation as any).mockResolvedValue({
      claim_id: 'claim-1',
      claim_code: 'FORM1-2026-1234',
      state: 'PaymentEligible',
    })

    const useCase = new AddPayrollLineUseCase(mockRepo)
    const result = await useCase.execute({ ...basePayload })

    expect(result.isSuccess).toBe(true)
  })

  it('NEGATIVE: fails closed when repository lacks findClaimStateForCompensation', async () => {
    const repoWithoutMethod = {
      ...mockRepo,
      findClaimStateForCompensation: undefined,
    } as any

    const useCase = new AddPayrollLineUseCase(repoWithoutMethod)
    const result = await useCase.execute({ ...basePayload })

    expect(result.isFailure).toBe(true)
    expect(result.error).toContain('Contract C4 (M3 -> M4) cannot be enforced')
  })
})

describe('Contract C6: M2 -> M4 Plot Schedule Capacity & Annexure Wall', () => {
  let mockRepo: IPayrollsRepository

  const basePayload = {
    payroll_id: 'payroll-1',
    claim_id: 'claim-1',
    share_reg_id: 'SRG-001',
    owner_id: 'OWNER-001',
    own_share_acres: 1.0,
    base_market_value: 100000,
    asset_value: 0,
    plot_no: 'PLOT-101',
    khatian_no: 'KHAT-1',
    mouza_lgd: 1,
    escalation_from: new Date().toISOString(),
    years_since_notification: 0,
  }

  beforeEach(() => {
    mockRepo = {
      findPayrollById: vi.fn().mockResolvedValue({
        payroll_id: 'payroll-1',
        state: 'Drafting',
        proposal_id: 'prop-1',
        acq_mode_id: ACQ_MODE_ID.CBA,
        multiplication_factor: 1,
        is_s14_agreed: false,
        total_award: 0,
        mst_project: null,
        project_id: null,
      }),
      findClaimStateForCompensation: vi.fn().mockResolvedValue({
        claim_id: 'claim-1',
        state: 'PaymentEligible',
      }),
      findPlotSchedule: vi.fn(),
      findRateConfig: vi.fn().mockResolvedValue({}),
      findProjectById: vi.fn(),
      createPayrollLine: vi.fn().mockResolvedValue({ id: 'line-1' }),
      findPayrollLines: vi.fn().mockResolvedValue([]),
      updatePayrollTotals: vi.fn().mockResolvedValue({}),
      checkDoubleAward: vi.fn().mockResolvedValue({ is_duplicated: false }),
    } as any
  })

  it('NEGATIVE: rejects Annexure B plot — PAY-ALREADY-PURCHASED', async () => {
    ;(mockRepo.findPlotSchedule as any).mockResolvedValue({
      plot_no: 'PLOT-101',
      previously_purchased_area: 5.0,
      total_ror_area: 5.0,
      annexure_state: 'B',
      acq_status: 'CLOSED',
    })

    const useCase = new AddPayrollLineUseCase(mockRepo)
    const result = await useCase.execute({ ...basePayload })

    expect(result.isFailure).toBe(true)
    expect(result.error).toContain('PAY-ALREADY-PURCHASED')
  })

  it('NEGATIVE: rejects compensation exceeding available_area — PAY-EXCEEDS-AVAILABLE-AREA', async () => {
    ;(mockRepo.findPlotSchedule as any).mockResolvedValue({
      plot_no: 'PLOT-101',
      previously_purchased_area: 1.0,
      total_ror_area: 5.0,
      annexure_state: 'C',
      acq_status: 'NOTIFIED',
      available_area: 2.0,
    })

    const useCase = new AddPayrollLineUseCase(mockRepo)
    const result = await useCase.execute({
      ...basePayload,
      own_share_acres: 3.0,
    })

    expect(result.isFailure).toBe(true)
    expect(result.error).toContain('PAY-EXCEEDS-AVAILABLE-AREA')
  })

  it('POSITIVE: allows compensation within available_area on Annexure C plot', async () => {
    ;(mockRepo.findPlotSchedule as any).mockResolvedValue({
      plot_no: 'PLOT-101',
      previously_purchased_area: 1.0,
      total_ror_area: 5.0,
      annexure_state: 'C',
      acq_status: 'NOTIFIED',
      available_area: 2.0,
    })

    const useCase = new AddPayrollLineUseCase(mockRepo)
    const result = await useCase.execute({
      ...basePayload,
      own_share_acres: 1.5,
    })

    expect(result.isSuccess).toBe(true)
  })
})

describe('Contract C7: M3 -> M4 Share Register Status Eligibility', () => {
  let mockRepo: IPayrollsRepository

  const basePayload = {
    payroll_id: 'payroll-1',
    claim_id: 'claim-1',
    owner_id: 'OWNER-001',
    own_share_acres: 1.0,
    base_market_value: 100000,
    asset_value: 0,
    plot_no: 'PLOT-101',
    khatian_no: 'KHAT-1',
    mouza_lgd: 1,
    escalation_from: new Date().toISOString(),
    years_since_notification: 0,
  }

  beforeEach(() => {
    mockRepo = {
      findPayrollById: vi.fn().mockResolvedValue({
        payroll_id: 'payroll-1',
        state: 'Drafting',
        proposal_id: 'prop-1',
        acq_mode_id: ACQ_MODE_ID.CBA,
        multiplication_factor: 1,
        is_s14_agreed: false,
        total_award: 0,
        mst_project: null,
        project_id: null,
      }),
      findClaimStateForCompensation: vi.fn().mockResolvedValue({
        claim_id: 'claim-1',
        state: 'PaymentEligible',
      }),
      findPlotSchedule: vi.fn().mockResolvedValue({
        plot_no: 'PLOT-101',
        previously_purchased_area: 0,
        total_ror_area: 5.0,
        annexure_state: 'A',
        acq_status: 'NOTIFIED',
        available_area: 5.0,
      }),
      findRateConfig: vi.fn().mockResolvedValue({}),
      findProjectById: vi.fn(),
      createPayrollLine: vi.fn().mockResolvedValue({ id: 'line-1' }),
      findPayrollLines: vi.fn().mockResolvedValue([]),
      updatePayrollTotals: vi.fn().mockResolvedValue({}),
      checkDoubleAward: vi.fn().mockResolvedValue({ is_duplicated: false }),
    } as any
  })

  it('POSITIVE: allows payroll line for CLAIMED share status', async () => {
    const useCase = new AddPayrollLineUseCase(mockRepo)
    const result = await useCase.execute({
      ...basePayload,
      share_reg_id: 'SRG-CLAIMED',
    })

    expect(result.isSuccess).toBe(true)
  })

  it('POSITIVE: allows payroll line for CONFIRMED share status', async () => {
    const useCase = new AddPayrollLineUseCase(mockRepo)
    const result = await useCase.execute({
      ...basePayload,
      share_reg_id: 'SRG-CONFIRMED',
    })

    expect(result.isSuccess).toBe(true)
  })

  it('NEGATIVE: anti-double-award blocks already-awarded share', async () => {
    ;(mockRepo.checkDoubleAward as any).mockResolvedValue({
      is_duplicated: true,
      prior_payroll_id: 'payroll-0',
      prior_payroll_state: 'AwardPublished',
      prior_award_no: 'AWD/2026/001',
    })

    const useCase = new AddPayrollLineUseCase(mockRepo)
    const result = await useCase.execute({
      ...basePayload,
      share_reg_id: 'SRG-ALREADY-AWARDED',
    })

    expect(result.isFailure).toBe(true)
    expect(result.error).toContain('PAY-ALREADY-AWARDED')
  })
})
