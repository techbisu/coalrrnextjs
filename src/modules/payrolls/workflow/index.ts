/**
 * src/modules/payrolls/workflow/index.ts
 *
 * Module 4 (Compensation Payroll) Workflow Plugin Export.
 */

import { MODULE_CODES } from '@/core/config/module-codes.config'
import type { WorkflowModulePlugin } from '@/core/workflow/spine/types'
import { payrollFlow } from '@/core/workflow/flows/payroll.flow'
import { payrollGuards } from './payroll.guards'

export * from './payroll.guards'

export const payrollPlugin: WorkflowModulePlugin = {
  moduleCode: MODULE_CODES.COMPENSATION_PAYROLL,
  flowCode: 'COMPENSATION_PAYROLL',
  flow: payrollFlow,
  guards: payrollGuards,
}
