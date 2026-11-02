/**
 * src/modules/project-master/workflow/index.ts
 *
 * Module 1 (Project Master) Workflow Plugin Export.
 */

import { MODULE_CODES } from '@/core/config/module-codes.config'
import type { WorkflowModulePlugin } from '@/core/workflow/spine/types'
import { projectMasterFlow } from '@/core/workflow/flows/projectMaster.flow'
import { projectMasterGuards } from './projectMaster.guards'

export * from './projectMaster.guards'

export const projectMasterPlugin: WorkflowModulePlugin = {
  moduleCode: MODULE_CODES.PROJECT_MASTER,
  flowCode: 'PROJECT_MASTER',
  flow: projectMasterFlow,
  guards: projectMasterGuards,
}
