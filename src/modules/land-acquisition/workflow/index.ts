/**
 * src/modules/land-acquisition/workflow/index.ts
 *
 * Module 2 (Land Acquisition Proposals) Workflow Plugin Exports.
 */

import { MODULE_CODES } from '@/core/config/module-codes.config'
import type { WorkflowModulePlugin } from '@/core/workflow/spine/types'
import {
  landAcquisitionCbaFlow,
  landAcquisitionDPFlow,
  landAcquisitionRfctlarrFlow,
} from '@/core/workflow/flows/landAcquisition.flow'
import { landAcquisitionGuards } from './landAcquisition.guards'

export * from './landAcquisition.guards'

export const landAcquisitionCbaPlugin: WorkflowModulePlugin = {
  moduleCode: MODULE_CODES.LAND_SCHEDULE_CBA,
  flowCode: 'LAND_SCHEDULE_CBA',
  flow: landAcquisitionCbaFlow,
  guards: landAcquisitionGuards,
}

export const landAcquisitionDpPlugin: WorkflowModulePlugin = {
  moduleCode: MODULE_CODES.LAND_SCHEDULE_DP,
  flowCode: 'LAND_SCHEDULE_DP',
  flow: landAcquisitionDPFlow,
  guards: landAcquisitionGuards,
}

export const landAcquisitionRfctlarrPlugin: WorkflowModulePlugin = {
  moduleCode: MODULE_CODES.LAND_SCHEDULE_RFCTLARR,
  flowCode: 'LAND_SCHEDULE_RFCTLARR',
  flow: landAcquisitionRfctlarrFlow,
  guards: landAcquisitionGuards,
}

export const landAcquisitionPlugins = [
  landAcquisitionCbaPlugin,
  landAcquisitionDpPlugin,
  landAcquisitionRfctlarrPlugin,
]
