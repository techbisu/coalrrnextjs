import { describe, it, expect, vi } from 'vitest'
import { loadEntityScope } from '@/core/workflow/services/TransitionRouter'
import { CHECKABLE_ENTITY_TYPES } from '@/core/config/module-codes.config'
import { rnrPayrollFlow, RNR_PAYROLL_STATES } from '@/core/workflow/flows/rnr.flow'
import { pafFamilyFlow, PAF_FAMILY_STATES } from '@/core/workflow/flows/paf.flow'
import { employmentFlow, EMPLOYMENT_STATES } from '@/core/workflow/flows/employment.flow'
import { db } from '@/lib/db'

vi.mock('@/lib/db', () => ({
  db: {
    payroll: {
      findUnique: vi.fn(),
    },
    paf_family: {
      findUnique: vi.fn(),
    },
    application: {
      findUnique: vi.fn(),
    },
    acq_proposal: {
      findUnique: vi.fn(),
    },
    project_mine: {
      findFirst: vi.fn(),
    },
  },
}))

describe('Multi-Entity Scope Resolution & R&R Flow Harmonization', () => {
  it('resolves scope for RNR_PAYROLL using acq_proposal', async () => {
    vi.mocked(db.payroll.findUnique).mockResolvedValueOnce({
      id: 'rnr-001',
      proposal_id: 'prop-123',
      acq_proposal: { area_cd: 'AREA-01', mine_cd: 'MINE-02', cross_colliery_cds: ['M99'] },
    } as any)

    const scope = await loadEntityScope('rnr-001', CHECKABLE_ENTITY_TYPES.RNR_PAYROLL)
    expect(scope).toEqual({
      areaCd: 'AREA-01',
      mineCd: 'MINE-02',
      crossCollieryCds: ['M99'],
    })
  })

  it('resolves scope for PAF_FAMILY using proj_cd -> project_mine', async () => {
    vi.mocked(db.paf_family.findUnique).mockResolvedValueOnce({
      paf_id: 'paf-777',
      proj_cd: 'PRJ-101',
      proposal_id: null,
    } as any)

    vi.mocked(db.project_mine.findFirst).mockResolvedValueOnce({
      proj_cd: 'PRJ-101',
      mine: { area_cd: 'AREA-05', mine_cd: 'MINE-10' },
    } as any)

    const scope = await loadEntityScope('paf-777', CHECKABLE_ENTITY_TYPES.PAF_FAMILY)
    expect(scope).toEqual({
      areaCd: 'AREA-05',
      mineCd: 'MINE-10',
      crossCollieryCds: [],
    })
  })

  it('resolves scope for EMPLOYMENT_APPLICATION using proj_cd', async () => {
    vi.mocked(db.application.findUnique).mockResolvedValueOnce({
      application_id: 'app-999',
      proj_cd: 'PRJ-202',
    } as any)

    vi.mocked(db.project_mine.findFirst).mockResolvedValueOnce({
      proj_cd: 'PRJ-202',
      mine: { area_cd: 'AREA-HQ', mine_cd: 'MINE-99' },
    } as any)

    const scope = await loadEntityScope('app-999', CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION)
    expect(scope).toEqual({
      areaCd: 'AREA-HQ',
      mineCd: 'MINE-99',
      crossCollieryCds: [],
    })
  })

  it('verifies rnrPayrollFlow has 8 statutory states and forward/return transitions', () => {
    expect(rnrPayrollFlow.initialState).toBe(RNR_PAYROLL_STATES.DRAFTING)
    expect(Object.keys(rnrPayrollFlow.states)).toEqual(
      expect.arrayContaining([
        RNR_PAYROLL_STATES.DRAFTING,
        RNR_PAYROLL_STATES.UNIT_SUBMITTED,
        RNR_PAYROLL_STATES.AREA_VETTING,
        RNR_PAYROLL_STATES.HQ_VETTING,
        RNR_PAYROLL_STATES.DIRECTOR_CONSENT,
        RNR_PAYROLL_STATES.CMD_SANCTION,
        RNR_PAYROLL_STATES.RNR_AWARD_APPROVED,
        RNR_PAYROLL_STATES.REJECTED,
      ])
    )

    // Verify forward edge
    const forwardEdge = rnrPayrollFlow.transitions.find(
      (t) => t.from === RNR_PAYROLL_STATES.DRAFTING && t.to === RNR_PAYROLL_STATES.UNIT_SUBMITTED
    )
    expect(forwardEdge).toBeDefined()

    // Verify return edge from AreaVetting to UnitSubmitted
    const returnEdge = rnrPayrollFlow.transitions.find(
      (t) => t.from === RNR_PAYROLL_STATES.AREA_VETTING && t.to === RNR_PAYROLL_STATES.UNIT_SUBMITTED && t.action === 'RETURN'
    )
    expect(returnEdge).toBeDefined()

    // Verify return edge from CmdSanction to DirectorConsent
    const returnFromCmd = rnrPayrollFlow.transitions.find(
      (t) => t.from === RNR_PAYROLL_STATES.CMD_SANCTION && t.to === RNR_PAYROLL_STATES.DIRECTOR_CONSENT && t.action === 'RETURN'
    )
    expect(returnFromCmd).toBeDefined()
  })

  it('verifies pafFamilyFlow has forward and return transitions', () => {
    // Forward from INTAKE to FIELDSURVEY
    const forwardIntake = pafFamilyFlow.transitions.find(
      (t) => t.from === PAF_FAMILY_STATES.INTAKE && t.to === PAF_FAMILY_STATES.FIELDSURVEY && t.action === 'FORWARD'
    )
    expect(forwardIntake).toBeDefined()

    // Return from FIELDSURVEY to INTAKE
    const returnToIntake = pafFamilyFlow.transitions.find(
      (t) => t.from === PAF_FAMILY_STATES.FIELDSURVEY && t.to === PAF_FAMILY_STATES.INTAKE && t.action === 'RETURN'
    )
    expect(returnToIntake).toBeDefined()

    // Return from VERIFICATION to FIELDSURVEY
    const returnToSurvey = pafFamilyFlow.transitions.find(
      (t) => t.from === PAF_FAMILY_STATES.VERIFICATION && t.to === PAF_FAMILY_STATES.FIELDSURVEY && t.action === 'RETURN'
    )
    expect(returnToSurvey).toBeDefined()
  })

  it('verifies employmentFlow has forward and return transitions across tiers', () => {
    // Forward from PROPOSAL_DRAFTED to AREA_VERIFICATION
    const fwdProposal = employmentFlow.transitions.find(
      (t) => t.from === EMPLOYMENT_STATES.PROPOSAL_DRAFTED && t.to === EMPLOYMENT_STATES.AREA_VERIFICATION && t.action === 'FORWARD'
    )
    expect(fwdProposal).toBeDefined()

    // Return from AREA_VERIFICATION to PROPOSAL_DRAFTED
    const retArea = employmentFlow.transitions.find(
      (t) => t.from === EMPLOYMENT_STATES.AREA_VERIFICATION && t.to === EMPLOYMENT_STATES.PROPOSAL_DRAFTED && t.action === 'RETURN'
    )
    expect(retArea).toBeDefined()

    // Return from HQ_SCREENING to AREA_VERIFICATION
    const retHq = employmentFlow.transitions.find(
      (t) =>
        t.from === EMPLOYMENT_STATES.HQ_SCREENING &&
        t.to === EMPLOYMENT_STATES.AREA_VERIFICATION &&
        t.action === 'RETURN'
    )
    expect(retHq).toBeDefined()

    // Return from WEBSITE_PUBLICATION to HQ_SCREENING
    const retNotice = employmentFlow.transitions.find(
      (t) =>
        t.from === EMPLOYMENT_STATES.WEBSITE_PUBLICATION &&
        t.to === EMPLOYMENT_STATES.HQ_SCREENING &&
        t.action === 'RETURN'
    )
    expect(retNotice).toBeDefined()
  })
})
