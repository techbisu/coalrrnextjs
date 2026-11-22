/**
 * src/modules/employment/workflow/index.ts
 *
 * Module 6 (Employment Entitlement) Workflow Plugin Export.
 * Synchronizes domain projection table (`employment.application.state`) with
 * the single-writer workflow spine on every transition.
 */

import { MODULE_CODES, CHECKABLE_ENTITY_TYPES } from '@/core/config/module-codes.config'
import type { WorkflowModulePlugin, WorkflowActionDTO } from '@/core/workflow/spine/types'
import { employmentFlow, EMPLOYMENT_STATES } from '@/core/workflow/flows/employment.flow'
import { employmentGuards } from './employment.guards'
import { db } from '@/lib/db'

export * from './employment.guards'

/**
 * Universal transition handler for Employment Entitlement (Module 6).
 * Synchronizes `employment.application.state` and terminal metadata/milestones
 * whether routed via AdvanceEmploymentWorkflowUseCase or universal WorkflowSpineEngine.route().
 */
export async function handleEmploymentTransition(
  actionDTO: WorkflowActionDTO,
  tx: unknown
): Promise<void> {
  const client = (tx as any) || db

  let applicationId = String(
    actionDTO.entityId ||
    actionDTO.meta?.application_id ||
    actionDTO.meta?.entity_id ||
    ''
  )

  if (!applicationId && client.process?.findUnique) {
    try {
      const proc = await client.process.findUnique({
        where: { id: actionDTO.processId },
        select: { entity_id: true },
      })
      if (proc?.entity_id) {
        applicationId = proc.entity_id
      }
    } catch {}
  }

  if (!applicationId) {
    applicationId = actionDTO.processId
  }

  if (!applicationId) return

  const toState = actionDTO.toState
  const actor = String(actionDTO.actorId || 'system')
  const nowEpoch = BigInt(Math.floor(Date.now() / 1000))

  try {
    if (client.application?.update) {
      await client.application.update({
        where: { application_id: applicationId },
        data: {
          state: toState,
          updt_ts: nowEpoch,
          updt_by: actor,
          ...(actionDTO.meta?.job_serial_code ? { job_serial_code: String(actionDTO.meta.job_serial_code) } : {}),
        },
      })
    }
  } catch (err) {
    console.warn('[employmentPlugin] onTransition application.update warning:', err)
  }

  // Terminal state: APPOINTED - create milestone if manual_milestone is present
  if (toState === EMPLOYMENT_STATES.APPOINTED) {
    try {
      if (client.manual_milestone?.create) {
        await client.manual_milestone.create({
          data: {
            entity_type: CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION,
            entity_id: applicationId,
            milestone_type: 'APPOINTED',
            outcome: 'ACHIEVED',
            reference_no: actionDTO.meta?.job_serial_code
              ? String(actionDTO.meta.job_serial_code)
              : `APT-${applicationId}`,
            entry_by: actor,
          },
        })
      }
    } catch {}
  }
}

export const employmentPlugin: WorkflowModulePlugin = {
  moduleCode: MODULE_CODES.EMPLOYMENT_APP,
  flowCode: 'EMPLOYMENT_APP',
  flow: employmentFlow,
  guards: employmentGuards,
  onTransition: handleEmploymentTransition,
}
