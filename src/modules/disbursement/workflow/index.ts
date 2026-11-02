/**
 * src/modules/disbursement/workflow/index.ts
 *
 * Module 5 (Disbursement) Workflow Plugin Export.
 */

import { MODULE_CODES } from '@/core/config/module-codes.config'
import type { WorkflowModulePlugin } from '@/core/workflow/spine/types'
import { disbursementFlow } from '@/core/workflow/flows/disbursement.flow'
import { disbursementGuards } from './disbursement.guards'

export * from './disbursement.guards'

export const disbursementPlugin: WorkflowModulePlugin = {
  moduleCode: MODULE_CODES.DISBURSEMENT,
  flowCode: 'DISBURSEMENT',
  flow: disbursementFlow,
  guards: disbursementGuards,
}
