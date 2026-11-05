import { describe, it, expect, vi } from 'vitest'
import { loadEntityScope } from '@/core/workflow/services/TransitionRouter'
import { CHECKABLE_ENTITY_TYPES } from '@/core/config/module-codes.config'
import { rnrPayrollFlow, RNR_PAYROLL_STATES } from '@/core/workflow/flows/rnr.flow'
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
})
