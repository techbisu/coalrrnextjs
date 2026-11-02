/**
 * src/modules/claims/workflow/index.ts
 *
 * Module 3 (Form-I Citizen Claims) Workflow Plugin Export.
 */

import { MODULE_CODES } from '@/core/config/module-codes.config'
import type { WorkflowModulePlugin } from '@/core/workflow/spine/types'
import { claimsFlow } from '@/core/workflow/flows/claims.flow'
import { claimsGuards } from './claims.guards'

export * from './claims.guards'

export const claimsPlugin: WorkflowModulePlugin = {
  moduleCode: MODULE_CODES.FORM_I_CLAIM,
  flowCode: 'FORM_I_CLAIM',
  flow: claimsFlow,
  guards: claimsGuards,
}
