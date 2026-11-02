/**
 * src/modules/paf/workflow/index.ts
 *
 * Module 7 (PAF Census) Workflow Plugin Export.
 */

import { MODULE_CODES } from '@/core/config/module-codes.config'
import type { WorkflowModulePlugin } from '@/core/workflow/spine/types'
import { pafCensusFlow } from '@/core/workflow/flows/paf.flow'
import { pafGuards } from './paf.guards'

export * from './paf.guards'

export const pafCensusPlugin: WorkflowModulePlugin = {
  moduleCode: MODULE_CODES.PAF_CENSUS,
  flowCode: 'PAF_CENSUS',
  flow: pafCensusFlow,
  guards: pafGuards,
}
