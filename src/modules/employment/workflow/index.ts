/**
 * src/modules/employment/workflow/index.ts
 *
 * Module 6 (Employment Entitlement) Workflow Plugin Export.
 * Synchronizes domain projection table (`employment.application.state`) with
 * the single-writer workflow spine on every transition.
 */

import { MODULE_CODES, CHECKABLE_ENTITY_TYPES } from '@/core/config/module-codes.config'
import type {
  WorkflowModulePlugin,
  WorkflowActionDTO,
  GuardContext,
  WorkflowTaskCompleted,
} from '@/core/workflow/spine/types'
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

export async function handleEmploymentCustomTasks(
  ctx: GuardContext
): Promise<WorkflowTaskCompleted[]> {
  const tx = (ctx.tx as any) || db
  const tasks: WorkflowTaskCompleted[] = []

  try {
    if (typeof tx.application?.findFirst === 'function') {
      const app = await tx.application.findFirst({
        where: {
          OR: [
            { application_id: ctx.entityId },
            { application_code: ctx.entityId },
          ],
        },
        include: {
          nominee_pool: {
            include: {
              nominee_pool_contribution: {
                where: { status: { in: ['ACTIVE', 'CONSUMED', 'APPROVED'] } },
              },
            },
          },
        },
      })

      if (app) {
        const pool = app.nominee_pool
        const contribs = pool?.nominee_pool_contribution || []
        const totalPledged = contribs.reduce(
          (acc: number, c: any) => acc + Number(c.contributed_area || 0),
          0
        )
        const contributorCount = new Set(
          contribs.map((c: any) => c.owner_id || c.share_reg_id)
        ).size

        tasks.push({
          id: `nominee_share_pledge_${app.application_id}`,
          taskType: 'CUSTOM',
          title: `Nominee Pool Share Aggregation: ${totalPledged.toFixed(4)} acres pledged across ${contributorCount} landowner contribution(s) (Nominee: ${app.nominee_name})`,
          status: totalPledged >= 2.0 ? 'THRESHOLD_MET' : 'AGGREGATED',
          metadata: {
            applicationCode: app.application_code,
            nomineeName: app.nominee_name,
            totalPledgedAcres: totalPledged,
            contributorCount,
            nomineeCategory: app.nominee_category,
          },
        })
      }
    }
  } catch (err: any) {
    console.error('[EmploymentPlugin] Error getting custom tasks:', err)
  }

  return tasks
}

export const employmentPlugin: WorkflowModulePlugin = {
  moduleCode: MODULE_CODES.EMPLOYMENT_APP,
  flowCode: 'EMPLOYMENT_APP',
  flow: employmentFlow,
  guards: employmentGuards,
  getCustomTasks: handleEmploymentCustomTasks,
  onTransition: handleEmploymentTransition,
}
