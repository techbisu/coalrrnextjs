/**
 * src/core/workflow/spine/registry.ts
 *
 * Central Flow Registry (FLOWS) and Dynamic Flow Resolver (DEC-40).
 * Maps platform module codes and acquisition regimes to static FlowDefinitions.
 */

import { MODULE_CODES, ACQ_MODE_ID, normalizeModuleCode } from '@/core/config/module-codes.config'
import type {
  FlowDefinition,
  StateDefinition,
  TransitionEdge,
  WorkflowStateMachine,
  WorkflowModulePlugin,
} from './types'
import {
  projectMasterFlow,
  possessionFlow,
  disbursementFlow,
  payrollFlow,
  payrollDpFlow,
  employmentFlow,
  pafCensusFlow,
  pafFamilyFlow,
  PAF_FAMILY_FLOW_CODE,
  rnrPayrollFlow,
  rnrAllotmentFlow,
  rnrColonyFlow,
  claimsFlow,
  landAcquisitionDPFlow,
  landAcquisitionRfctlarrFlow,
  landAcquisitionCbaFlow,
} from '../flows'
import { projectMasterPlugin } from '@/modules/project-master/workflow'
import { possessionPlugin } from '@/modules/possession/workflow'
import { disbursementPlugin } from '@/modules/disbursement/workflow'
import { payrollPlugin, payrollDpPlugin } from '@/modules/payrolls/workflow'
import { employmentPlugin } from '@/modules/employment/workflow'
import { pafCensusPlugin, pafFamilyPlugin } from '@/modules/paf/workflow'
import { rnrPayrollPlugin, rnrAllotmentPlugin, rnrColonyPlugin } from '@/modules/rnr-payrolls/workflow'
import { claimsPlugin } from '@/modules/claims/workflow'
import { landAcquisitionPlugins } from '@/modules/land-acquisition/workflow'

export class WorkflowFlowNotFoundError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'WorkflowFlowNotFoundError'
  }
}

/**
 * Universal Registry of all 10 Module Plugins.
 */
export const MODULE_PLUGINS: readonly WorkflowModulePlugin[] = [
  projectMasterPlugin,
  possessionPlugin,
  disbursementPlugin,
  payrollPlugin,
  payrollDpPlugin,
  employmentPlugin,
  pafCensusPlugin,
  pafFamilyPlugin,
  rnrPayrollPlugin,
  rnrAllotmentPlugin,
  rnrColonyPlugin,
  claimsPlugin,
  ...landAcquisitionPlugins,
]

/**
 * Universal Central Flow Registry mapping module codes and machine identifiers
 * directly to compile-time validated FlowDefinitions.
 */
export const FLOWS: Readonly<Record<string, WorkflowStateMachine>> = {
  [MODULE_CODES.PROJECT_MASTER]: projectMasterFlow,
  [MODULE_CODES.PROJECT]: projectMasterFlow,
  [MODULE_CODES.POSSESSION]: possessionFlow,
  [MODULE_CODES.DISBURSEMENT]: disbursementFlow,
  [MODULE_CODES.COMPENSATION_PAYROLL]: payrollFlow,
  [MODULE_CODES.COMPENSATION_PAYROLL_DP]: payrollDpFlow,
  [MODULE_CODES.EMPLOYMENT_APP]: employmentFlow,
  [MODULE_CODES.PAF_CENSUS]: pafCensusFlow,
  [PAF_FAMILY_FLOW_CODE]: pafFamilyFlow,
  PAF_FAMILY: pafFamilyFlow,
  [MODULE_CODES.RNR_PAYROLL]: rnrPayrollFlow,
  [MODULE_CODES.RNR_ALLOTMENT]: rnrAllotmentFlow,
  [MODULE_CODES.RNR_COLONY]: rnrColonyFlow,
  [MODULE_CODES.FORM_I_CLAIM]: claimsFlow,
  [MODULE_CODES.LAND_SCHEDULE_DP]: landAcquisitionDPFlow,
  [MODULE_CODES.LAND_SCHEDULE_RFCTLARR]: landAcquisitionRfctlarrFlow,
  [MODULE_CODES.LAND_SCHEDULE_CBA]: landAcquisitionCbaFlow,
}


export interface ResolveFlowContext {
  acqModeId?: number
}

/**
 * Resolves the state machine flow definition deterministically for any module code.
 * For LAND_SCHEDULE, inspects context.acqModeId (1=CBA, 2=RFCTLARR, 3-6=DP).
 * Throws WorkflowFlowNotFoundError if module or mode cannot be resolved (fail-loud).
 */
export function resolveFlow(
  moduleCode: string,
  context?: ResolveFlowContext
): WorkflowStateMachine {
  if (!moduleCode) {
    throw new WorkflowFlowNotFoundError('Cannot resolve workflow flow: moduleCode is required')
  }

  const trimmed = moduleCode.trim()
  const upper = trimmed.toUpperCase()

  // 1. Dynamic Mode Resolution for modules partitioned by acquisition regime
  if (upper === 'COMPENSATION_PAYROLL' || upper === 'PAYROLL') {
    const mode = context?.acqModeId
    if (mode === ACQ_MODE_ID.DIRECT_PURCHASE) {
      return payrollDpFlow
    }
    return payrollFlow
  }

  // 2. Handle Land Acquisition regime resolution
  if (upper === 'LAND_SCHEDULE' || upper === 'ACQ_LAND_SCHEDULE' || upper === 'LAND_ACQUISITION') {
    const mode = context?.acqModeId
    if (mode === undefined || mode === null) {
      throw new WorkflowFlowNotFoundError(
        `Cannot resolve LAND_SCHEDULE flow: context.acqModeId is required (1=CBA, 2=RFCTLARR, 6=DP)`
      )
    }

    if (mode === ACQ_MODE_ID.CBA) {
      return landAcquisitionCbaFlow
    }
    if (mode === ACQ_MODE_ID.RFCTLARR) {
      return landAcquisitionRfctlarrFlow
    }
    if (
      mode === ACQ_MODE_ID.DIRECT_PURCHASE ||
      mode === ACQ_MODE_ID.GOVT_TRANSFER ||
      mode === ACQ_MODE_ID.LEASE_GOVT ||
      mode === ACQ_MODE_ID.FOREST_DIVERSION
    ) {
      return landAcquisitionDPFlow
    }

    throw new WorkflowFlowNotFoundError(
      `Unsupported acquisition mode acqModeId=${mode} for LAND_SCHEDULE flow resolution`
    )
  }

  // 3. Direct match in registry (exact flow code or specific machine code)
  if (FLOWS[trimmed]) {
    return FLOWS[trimmed]
  }

  if (FLOWS[upper]) {
    return FLOWS[upper]
  }

  // 4. Try canonical module code normalization
  try {
    const canonical = normalizeModuleCode(trimmed)
    if (canonical && FLOWS[canonical]) {
      return FLOWS[canonical]
    }
  } catch {
    // ignore
  }

  throw new WorkflowFlowNotFoundError(
    `WorkflowFlowNotFoundError: No workflow flow registered for module "${moduleCode}"`
  )
}

/**
 * Retrieves the state definition node for a given flow and state code.
 */
export function getStateNode(
  flow: FlowDefinition,
  stateCode: string
): StateDefinition | undefined {
  return flow.states[stateCode]
}

/**
 * Returns all allowed outbound transition edges from the current state in a flow.
 */
export function getAllowedTransitions(
  flow: FlowDefinition,
  currentState: string
): TransitionEdge[] {
  return flow.transitions.filter((t) => t.from === currentState)
}
