/**
 * src/modules/possession/workflow/index.ts
 *
 * Module 8 (Physical Possession) Workflow Plugin Export.
 */

import { MODULE_CODES } from '@/core/config/module-codes.config'
import type { WorkflowModulePlugin } from '@/core/workflow/spine/types'
import { possessionFlow } from '@/core/workflow/flows/possession.flow'
import { possessionGuards } from './possession.guards'

export * from './possession.guards'

export const possessionPlugin: WorkflowModulePlugin = {
  moduleCode: MODULE_CODES.POSSESSION,
  flowCode: 'POSSESSION',
  flow: possessionFlow,
  guards: possessionGuards,
}
