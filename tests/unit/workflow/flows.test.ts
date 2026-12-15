/**
 * tests/unit/workflow/flows.test.ts
 *
 * Unit tests for 10-Module Flow Definitions & Central Registry:
 * - 11 discrete state machines / regimes with exactly specified state counts
 * - Valid transition edges and topological reachability (no orphaned states)
 * - Registered guards validation
 * - Deterministic resolution in Central Flow Registry (FLOWS) via resolveFlow()
 */

import { describe, it, expect } from 'vitest'
import { MODULE_CODES, ACQ_MODE_ID } from '@/core/config/module-codes.config'
import {
  projectMasterFlow,
  possessionFlow,
  disbursementFlow,
  payrollFlow,
  payrollDpFlow,
  employmentFlow,
  pafCensusFlow,
  rnrPayrollFlow,
  rnrAllotmentFlow,
  rnrColonyFlow,
  claimsFlow,
  landAcquisitionDPFlow,
  landAcquisitionRfctlarrFlow,
  landAcquisitionCbaFlow,
} from '@/core/workflow/flows'
import {
  FLOWS,
  resolveFlow,
  getStateNode,
  getAllowedTransitions,
  WorkflowFlowNotFoundError,
} from '@/core/workflow/spine/registry'
import {
  GUARDS,
  validateGuardsRegistered,
  validateEdgeDeclarations,
} from '@/core/workflow/spine/guards'
import type { FlowDefinition } from '@/core/workflow/spine/types'

const ALL_FLOWS: FlowDefinition[] = [
  projectMasterFlow,
  possessionFlow,
  disbursementFlow,
  payrollFlow,
  payrollDpFlow,
  employmentFlow,
  pafCensusFlow,
  rnrPayrollFlow,
  rnrAllotmentFlow,
  rnrColonyFlow,
  claimsFlow,
  landAcquisitionDPFlow,
  landAcquisitionRfctlarrFlow,
  landAcquisitionCbaFlow,
]

describe('10-Module Flow Definitions Topology & State Invariants', () => {
  it('defines all discrete state machines with exact expected state counts', () => {
    expect(Object.keys(projectMasterFlow.states)).toHaveLength(5)
    expect(Object.keys(possessionFlow.states)).toHaveLength(7)
    expect(Object.keys(disbursementFlow.states)).toHaveLength(7)
    expect(Object.keys(payrollFlow.states)).toHaveLength(8)
    expect(Object.keys(payrollDpFlow.states)).toHaveLength(5)
    expect(Object.keys(employmentFlow.states)).toHaveLength(10)
    expect(Object.keys(pafCensusFlow.states)).toHaveLength(11)
    expect(Object.keys(rnrPayrollFlow.states)).toHaveLength(8)
    expect(Object.keys(rnrAllotmentFlow.states)).toHaveLength(10)
    expect(Object.keys(rnrColonyFlow.states)).toHaveLength(6)
    expect(Object.keys(claimsFlow.states)).toHaveLength(8)
    expect(Object.keys(landAcquisitionDPFlow.states)).toHaveLength(18)
    expect(Object.keys(landAcquisitionRfctlarrFlow.states)).toHaveLength(16)
    expect(Object.keys(landAcquisitionCbaFlow.states)).toHaveLength(22)

    // Total across all discrete machines
    const totalStates = ALL_FLOWS.reduce(
      (sum, flow) => sum + Object.keys(flow.states).length,
      0
    )
    expect(totalStates).toBe(141)
  })

  it('verifies that each machine has valid initial and terminal states', () => {
    for (const flow of ALL_FLOWS) {
      expect(flow.initialState).toBeDefined()
      expect(flow.states[flow.initialState]).toBeDefined()
      expect(flow.states[flow.initialState].isInitial).toBe(true)

      const terminalStates = Object.values(flow.states).filter((s) => s.isTerminal)
      expect(terminalStates.length).toBeGreaterThanOrEqual(1)
    }
  })

  it('verifies that every transition edge connects existing states in the flow', () => {
    for (const flow of ALL_FLOWS) {
      for (const edge of flow.transitions) {
        expect(
          flow.states[edge.from],
          `In flow ${flow.flowCode}, from state "${edge.from}" does not exist`
        ).toBeDefined()
        expect(
          flow.states[edge.to],
          `In flow ${flow.flowCode}, to state "${edge.to}" does not exist`
        ).toBeDefined()
        expect(edge.action).toBeDefined()
        expect(edge.action.length).toBeGreaterThan(0)
      }
    }
  })

  it('asserts that every state is reachable from the initial state (no unreachable islands)', () => {
    for (const flow of ALL_FLOWS) {
      const visited = new Set<string>()
      const queue: string[] = [flow.initialState]
      visited.add(flow.initialState)

      while (queue.length > 0) {
        const current = queue.shift()!
        const outboundEdges = flow.transitions.filter((t) => t.from === current)
        for (const edge of outboundEdges) {
          if (!visited.has(edge.to)) {
            visited.add(edge.to)
            queue.push(edge.to)
          }
        }
      }

      const allStateCodes = Object.keys(flow.states)
      for (const stateCode of allStateCodes) {
        expect(
          visited.has(stateCode),
          `In flow ${flow.flowCode}, state "${stateCode}" is unreachable from initial state "${flow.initialState}"`
        ).toBe(true)
      }
    }
  })

  it('validates that all referenced guards across all flows are registered in GUARDS', () => {
    // Should not throw
    expect(() => validateGuardsRegistered(ALL_FLOWS)).not.toThrow()

    for (const flow of ALL_FLOWS) {
      for (const edge of flow.transitions) {
        if (edge.guards) {
          for (const guardName of edge.guards) {
            expect(GUARDS[guardName], `Guard "${guardName}" must be in GUARDS`).toBeDefined()
          }
        }
      }
    }
  })

  it('validates all edge declarations across all flows and marks sealRequired on apex land acquisition states', () => {
    expect(() => validateEdgeDeclarations(ALL_FLOWS)).not.toThrow()

    for (const flow of [
      landAcquisitionCbaFlow,
      landAcquisitionDPFlow,
      landAcquisitionRfctlarrFlow,
    ]) {
      expect(flow.states.DIRECTOR_CONSENT_PENDING.sealRequired).toBe(true)
      expect(flow.states.CMD_SANCTION_PENDING.sealRequired).toBe(true)
      expect(flow.states.ADMINISTRATIVE_APPROVAL.sealRequired).toBe(true)
      expect(flow.states.BOARD_ESCALATION.sealRequired).toBe(true)
    }
  })

  it('registers ChecklistFullySatisfiedGuard and attaches all C6 domain guards to flow edges', () => {
    expect(GUARDS.ChecklistFullySatisfiedGuard).toBeTypeOf('function')

    const c6Guards = [
      'milestoneRecorded',
      'plotsValidated',
      'medicalPassed',
      'draftingRequirementsCleared',
      'formViiCleared',
      'pafPanVerified',
      'pafMembersVerified',
    ]

    const attachedGuards = new Set<string>()
    for (const flow of ALL_FLOWS) {
      for (const edge of flow.transitions) {
        for (const g of edge.guards ?? []) {
          attachedGuards.add(g)
        }
      }
    }

    for (const guardName of c6Guards) {
      expect(GUARDS[guardName], `Guard "${guardName}" must be defined in GUARDS`).toBeTypeOf('function')
      expect(
        attachedGuards.has(guardName),
        `Guard "${guardName}" must be attached to at least one flow transition edge`
      ).toBe(true)
    }
  })
})

describe('Central Flow Registry (FLOWS) & resolveFlow() Resolver', () => {
  it('exposes all module state machines in FLOWS registry', () => {
    expect(FLOWS[MODULE_CODES.PROJECT_MASTER]).toBe(projectMasterFlow)
    expect(FLOWS[MODULE_CODES.POSSESSION]).toBe(possessionFlow)
    expect(FLOWS[MODULE_CODES.DISBURSEMENT]).toBe(disbursementFlow)
    expect(FLOWS[MODULE_CODES.COMPENSATION_PAYROLL]).toBe(payrollFlow)
    expect(FLOWS[MODULE_CODES.COMPENSATION_PAYROLL_DP]).toBe(payrollDpFlow)
    expect(FLOWS[MODULE_CODES.EMPLOYMENT_APP]).toBe(employmentFlow)
    expect(FLOWS[MODULE_CODES.PAF_CENSUS]).toBe(pafCensusFlow)
    expect(FLOWS[MODULE_CODES.RNR_PAYROLL]).toBe(rnrPayrollFlow)
    expect(FLOWS[MODULE_CODES.RNR_ALLOTMENT]).toBe(rnrAllotmentFlow)
    expect(FLOWS[MODULE_CODES.RNR_COLONY]).toBe(rnrColonyFlow)
    expect(FLOWS[MODULE_CODES.FORM_I_CLAIM]).toBe(claimsFlow)
    expect(FLOWS[MODULE_CODES.LAND_SCHEDULE_DP]).toBe(landAcquisitionDPFlow)
    expect(FLOWS[MODULE_CODES.LAND_SCHEDULE_RFCTLARR]).toBe(landAcquisitionRfctlarrFlow)
    expect(FLOWS[MODULE_CODES.LAND_SCHEDULE_CBA]).toBe(landAcquisitionCbaFlow)
  })

  it('resolves flows by module code deterministically', () => {
    expect(resolveFlow(MODULE_CODES.POSSESSION)).toBe(possessionFlow)
    expect(resolveFlow(MODULE_CODES.DISBURSEMENT)).toBe(disbursementFlow)
    expect(resolveFlow(MODULE_CODES.COMPENSATION_PAYROLL)).toBe(payrollFlow)
    expect(resolveFlow(MODULE_CODES.COMPENSATION_PAYROLL, { acqModeId: ACQ_MODE_ID.CBA })).toBe(payrollFlow)
    expect(resolveFlow(MODULE_CODES.COMPENSATION_PAYROLL, { acqModeId: ACQ_MODE_ID.DIRECT_PURCHASE })).toBe(payrollDpFlow)
    expect(resolveFlow(MODULE_CODES.COMPENSATION_PAYROLL_DP)).toBe(payrollDpFlow)
    expect(resolveFlow(MODULE_CODES.EMPLOYMENT_APP)).toBe(employmentFlow)
    expect(resolveFlow(MODULE_CODES.PAF_CENSUS)).toBe(pafCensusFlow)
    expect(resolveFlow(MODULE_CODES.RNR_PAYROLL)).toBe(rnrPayrollFlow)
    expect(resolveFlow(MODULE_CODES.RNR_ALLOTMENT)).toBe(rnrAllotmentFlow)
    expect(resolveFlow(MODULE_CODES.RNR_COLONY)).toBe(rnrColonyFlow)
    expect(resolveFlow(MODULE_CODES.FORM_I_CLAIM)).toBe(claimsFlow)
    expect(resolveFlow(MODULE_CODES.PROJECT)).toBe(projectMasterFlow)
  })

  it('resolves LAND_SCHEDULE flows according to statutory acqModeId', () => {
    // Mode 1: CBA Act 1957
    const cba = resolveFlow(MODULE_CODES.LAND_SCHEDULE, { acqModeId: ACQ_MODE_ID.CBA })
    expect(cba).toBe(landAcquisitionCbaFlow)
    expect(cba.flowCode).toBe('LAND_SCHEDULE_CBA')

    // Mode 2: RFCTLARR Act 2013
    const rf = resolveFlow(MODULE_CODES.LAND_SCHEDULE, { acqModeId: ACQ_MODE_ID.RFCTLARR })
    expect(rf).toBe(landAcquisitionRfctlarrFlow)
    expect(rf.flowCode).toBe('LAND_SCHEDULE_RFCTLARR')

    // Mode 6: Direct Purchase
    const dp = resolveFlow(MODULE_CODES.LAND_SCHEDULE, { acqModeId: ACQ_MODE_ID.DIRECT_PURCHASE })
    expect(dp).toBe(landAcquisitionDPFlow)
    expect(dp.flowCode).toBe('LAND_SCHEDULE_DP')

    // Modes 3-5 also resolve to DP flow
    expect(resolveFlow(MODULE_CODES.LAND_SCHEDULE, { acqModeId: ACQ_MODE_ID.GOVT_TRANSFER })).toBe(landAcquisitionDPFlow)
    expect(resolveFlow(MODULE_CODES.LAND_SCHEDULE, { acqModeId: ACQ_MODE_ID.LEASE_GOVT })).toBe(landAcquisitionDPFlow)
    expect(resolveFlow(MODULE_CODES.LAND_SCHEDULE, { acqModeId: ACQ_MODE_ID.FOREST_DIVERSION })).toBe(landAcquisitionDPFlow)
  })

  it('throws WorkflowFlowNotFoundError when resolving LAND_SCHEDULE without acqModeId', () => {
    expect(() => resolveFlow(MODULE_CODES.LAND_SCHEDULE)).toThrow(WorkflowFlowNotFoundError)
  })

  it('throws WorkflowFlowNotFoundError for unknown or invalid module code', () => {
    expect(() => resolveFlow('NON_EXISTENT_MODULE_XYZ')).toThrow(WorkflowFlowNotFoundError)
    expect(() => resolveFlow('')).toThrow(WorkflowFlowNotFoundError)
  })

  it('retrieves state node correctly with getStateNode()', () => {
    const node = getStateNode(possessionFlow, 'SIGNED_LOCKED')
    expect(node).toBeDefined()
    expect(node?.code).toBe('SIGNED_LOCKED')
    expect(node?.isTerminal).toBe(true)

    const invalid = getStateNode(possessionFlow, 'NonExistentState')
    expect(invalid).toBeUndefined()
  })

  it('enforces the canonical 7-state SOP §9 machine on possessionFlow with zero retired 9-state codes', () => {
    const stateKeys = Object.keys(possessionFlow.states)
    expect(stateKeys).toEqual([
      'AWAITING_DISPATCH',
      'DISPATCHED',
      'CAPTURED',
      'GEOTAG_VERIFIED',
      'SIGNED_LOCKED',
      'INCOMPLETE',
      'REJECTED',
    ])
    expect(possessionFlow.initialState).toBe('AWAITING_DISPATCH')
    expect(possessionFlow.states.INCOMPLETE.isTerminal).toBeFalsy()
    expect(possessionFlow.states.REJECTED.isTerminal).toBeFalsy()
    expect(possessionFlow.states.SIGNED_LOCKED.isTerminal).toBe(true)

    const actions = new Set(possessionFlow.transitions.map((t) => t.action))
    expect(Array.from(actions)).toEqual(
      expect.arrayContaining([
        'DISPATCH_TEAM',
        'SUBMIT_FIELD_CAPTURE',
        'VERIFY_GEOTAG',
        'SIGN_AND_LOCK',
        'FLAG_INCOMPLETE',
        'RE_CAPTURE_FROM_INCOMPLETE',
        'REJECT_GEOTAG',
        'RE_CAPTURE_FROM_REJECTED',
      ])
    )
  })

  it('retrieves allowed transitions correctly with getAllowedTransitions()', () => {
    const edges = getAllowedTransitions(projectMasterFlow, 'REVIEW_PENDING')
    expect(edges).toHaveLength(2)
    expect(edges.map((e) => e.action)).toEqual(expect.arrayContaining(['FORWARD', 'RETURN']))
  })
})
