import { describe, it, expect, vi, beforeEach } from 'vitest'
import { EdxOutcomeGuard } from '@/core/workflow/guards/EdxOutcomeGuard'
import { EdxFactsLoader, EdxFact } from '@/core/workflow/loaders/EdxFactsLoader'

// Group-code → macro-state resolution probe (walk-hardened guard).
vi.mock('@/lib/db', () => ({
  db: {
    process_step_group: {
      findFirst: vi.fn(async ({ where }: any) =>
        where.group_code === 'Section4Hq' ? { workflow_state_code: 'GazetteS4Pending' } : null),
    },
  },
}))

describe('EdxOutcomeGuard', () => {
  let mockLoader: EdxFactsLoader
  let guard: EdxOutcomeGuard
  let factsStore: Record<string, EdxFact>

  beforeEach(() => {
    factsStore = {}
    mockLoader = {
      loadFacts: vi.fn().mockImplementation(async () => factsStore),
    } as unknown as EdxFactsLoader
    guard = new EdxOutcomeGuard(mockLoader)
  })

  it('allows phases that do not have statutory EDX exchange requirements', async () => {
    const result = await guard.checkPhaseEdxRequirement('acq_land_schedule', 'prop-1', 'Drafting')
    expect(result.isSuccess).toBe(true)
    expect(result.value).toBe(true)
    expect(mockLoader.loadFacts).not.toHaveBeenCalled()
  })

  it('resolves a MICRO group code to its MACRO state requirement (walk finding)', async () => {
    // 'Section4Hq' is a step group anchored to GazetteS4Pending — the
    // statutory gate must apply even when the caller passes the group code.
    factsStore = {}
    const result = await guard.checkPhaseEdxRequirement('acq_land_schedule', 'prop-1', 'Section4Hq')
    expect(result.isSuccess).toBe(false)
    expect(result.error).toContain('MOC_GAZETTE_S4')
  })

  it('blocks GazetteS4Pending when MOC_GAZETTE_S4 exchange is missing', async () => {
    factsStore = {}
    const result = await guard.checkPhaseEdxRequirement('acq_land_schedule', 'prop-1', 'GazetteS4Pending')
    expect(result.isSuccess).toBe(false)
    expect(result.error).toContain('statutory exchange "MOC_GAZETTE_S4" requires status "RECORDED"')
    expect(result.error).toContain('Current status: NOT_DISPATCHED')
  })

  it('blocks GazetteS4Pending when MOC_GAZETTE_S4 exchange is only DISPATCHED', async () => {
    factsStore = {
      MOC_GAZETTE_S4: {
        status: 'DISPATCHED',
        outcomeCode: null,
      },
    }
    const result = await guard.checkPhaseEdxRequirement('acq_land_schedule', 'prop-1', 'GazetteS4Pending')
    expect(result.isSuccess).toBe(false)
    expect(result.error).toContain('Current status: DISPATCHED')
  })

  it('blocks GazetteS4Pending when outcome is REJECTED instead of APPROVED/PUBLISHED/NOTIFIED', async () => {
    factsStore = {
      MOC_GAZETTE_S4: {
        status: 'RECORDED',
        outcomeCode: 'REJECTED',
      },
    }
    const result = await guard.checkPhaseEdxRequirement('acq_land_schedule', 'prop-1', 'GazetteS4Pending')
    expect(result.isSuccess).toBe(false)
    expect(result.error).toContain('outcome in [APPROVED, PUBLISHED, NOTIFIED]')
    expect(result.error).toContain('outcome: REJECTED')
  })

  it('allows GazetteS4Pending when MOC_GAZETTE_S4 is RECORDED with PUBLISHED', async () => {
    factsStore = {
      MOC_GAZETTE_S4: {
        status: 'RECORDED',
        outcomeCode: 'PUBLISHED',
      },
    }
    const result = await guard.checkPhaseEdxRequirement('acq_land_schedule', 'prop-1', 'GazetteS4Pending')
    expect(result.isSuccess).toBe(true)
    expect(result.value).toBe(true)
  })

  it('allows GazetteS4Pending when MOC_GAZETTE_S4 is RECORDED with APPROVED', async () => {
    factsStore = {
      MOC_GAZETTE_S4: {
        status: 'RECORDED',
        outcomeCode: 'APPROVED',
      },
    }
    const result = await guard.checkPhaseEdxRequirement('acq_land_schedule', 'prop-1', 'GazetteS4Pending')
    expect(result.isSuccess).toBe(true)
    expect(result.value).toBe(true)
  })

  it('allows return transition (recall dispatch) even if exchange is missing', async () => {
    factsStore = {}
    const result = await guard.checkPhaseEdxRequirement(
      'acq_land_schedule',
      'prop-1',
      'GazetteS4Pending',
      'AdministrativeApproval'
    )
    expect(result.isSuccess).toBe(true)
    expect(result.value).toBe(true)
    expect(mockLoader.loadFacts).not.toHaveBeenCalled()
  })

  it('allows return_to_previous targetPhase without checking statutory exchange', async () => {
    factsStore = {}
    const result = await guard.checkPhaseEdxRequirement(
      'acq_land_schedule',
      'prop-1',
      'GazetteS9Pending',
      'return_to_previous'
    )
    expect(result.isSuccess).toBe(true)
    expect(result.value).toBe(true)
  })

  it('enforces CMD_SANCTION on CmdSanctionPending and CmdSanction aliases', async () => {
    factsStore = {
      CMD_SANCTION: {
        status: 'RECORDED',
        outcomeCode: 'SANCTIONED',
      },
    }
    const res1 = await guard.checkPhaseEdxRequirement('acq_land_schedule', 'prop-1', 'CmdSanctionPending')
    expect(res1.isSuccess).toBe(true)

    const res2 = await guard.checkPhaseEdxRequirement('compensation_payroll', 'pay-1', 'CmdSanction')
    expect(res2.isSuccess).toBe(true)
  })

  it('enforces DIRECTOR_CONSENT on DirectorConsent and DirectorConsentPending', async () => {
    factsStore = {
      DIRECTOR_CONSENT: {
        status: 'RECORDED',
        outcomeCode: 'APPROVED',
      },
    }
    const res1 = await guard.checkPhaseEdxRequirement('acq_land_schedule', 'prop-1', 'DirectorConsentPending')
    expect(res1.isSuccess).toBe(true)

    const res2 = await guard.checkPhaseEdxRequirement('compensation_payroll', 'pay-1', 'DirectorConsent')
    expect(res2.isSuccess).toBe(true)
  })

  it('validates transition via checkTransitionEdxRequirement', async () => {
    factsStore = {
      MOC_GAZETTE_S9: {
        status: 'RECORDED',
        outcomeCode: 'PUBLISHED',
      },
    }
    const res = await guard.checkTransitionEdxRequirement(
      'acq_land_schedule',
      'prop-1',
      'GazetteS9Pending',
      'GazetteS9Published'
    )
    expect(res.isSuccess).toBe(true)
    expect(res.value).toBe(true)
  })

  it('exposes getRequirement for phase requirement introspection', () => {
    const s4Req = guard.getRequirement('GazetteS4Pending')
    expect(s4Req).toBeDefined()
    expect(s4Req?.exchangeType).toBe('MOC_GAZETTE_S4')
    expect(s4Req?.allowedOutcomes).toContain('NOTIFIED')

    const unknownReq = guard.getRequirement('NonExistentPhase')
    expect(unknownReq).toBeUndefined()
  })

  it('bypasses EDX outcome verification when EDX_BYPASS_GUARDS is true', async () => {
    const origEnv = process.env.EDX_BYPASS_GUARDS
    try {
      process.env.EDX_BYPASS_GUARDS = 'true'
      factsStore = {} // No exchanges recorded
      const res = await guard.checkPhaseEdxRequirement('acq_land_schedule', 'prop-1', 'GazetteS4Pending')
      expect(res.isSuccess).toBe(true)
      expect(res.value).toBe(true)
    } finally {
      process.env.EDX_BYPASS_GUARDS = origEnv
    }
  })
})

