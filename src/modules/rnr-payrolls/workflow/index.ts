/**
 * src/modules/rnr-payrolls/workflow/index.ts
 *
 * Module 9 (R&R Entitlements & Allotment) Workflow Plugin Exports.
 */

import { MODULE_CODES } from '@/core/config/module-codes.config'
import type { WorkflowModulePlugin } from '@/core/workflow/spine/types'
import { rnrPayrollFlow, rnrAllotmentFlow } from '@/core/workflow/flows/rnr.flow'
import { rnrGuards } from './rnr.guards'

export * from './rnr.guards'

export const rnrPayrollPlugin: WorkflowModulePlugin = {
  moduleCode: MODULE_CODES.RNR_PAYROLL,
  flowCode: 'RNR_PAYROLL',
  flow: rnrPayrollFlow,
  guards: rnrGuards,
}

export const rnrAllotmentPlugin: WorkflowModulePlugin = {
  moduleCode: MODULE_CODES.RNR_ALLOTMENT,
  flowCode: 'RNR_ALLOTMENT',
  flow: rnrAllotmentFlow,
  guards: rnrGuards,
}
