import { db } from '@/lib/db'
import { Result } from '@/core/result/Result'
import { employmentConfig } from '@/core/config/employment.config'
import { Audit } from '@/core/audit/services/AuditService'
import { CHECKABLE_ENTITY_TYPES } from '@/core/config/module-codes.config'
import { nowEpoch } from '@/shared/utils/epoch'
import { workflowFreezeService } from '@/core/workflow/services/WorkflowFreezeService'
import { findUnresolvedEmploymentGrievances } from '@/modules/employment/workflow/employment.guards'
import { PrismaTransactionManager } from '@/infrastructure/persistence/PrismaTransactionManager'

export interface EmploymentPublicationSweepResult {
  swept_count: number
  cleared_application_ids: string[]
  blocked_by_grievance_ids: string[]
}

/**
 * Employment Publication Sweep Background Job (M10)
 *
 * Scans for applications in 21-day public notice window:
 * 1. Checks disbursement.workflow_freeze for ACTIVE records with freeze_type = 'EMPLOYMENT_FROZEN'
 *    (or entity_type = 'employment_application').
 * 2. If the statutory 21-day window has expired (or publication_expires_ts <= nowEpoch()):
 *    - Checks `claims.grievance` (`resolved_at: null`, `capa_status` not resolved) for objections
 *      linked to the application or its contributing claims/claim plots; skips clearing if unresolved.
 *    - Clears the freeze via `workflowFreezeService`: status = 'CLEARED', cleared_ts = nowEpoch(), cleared_reason recorded.
 *    - Updates employment.application publication_data with publication_cleared = true.
 *    - Creates audit log entries.
 *
 * Follows background-jobs.md, DEC-7 (`nowEpoch()`), and Result<T,E> pattern.
 */
export async function employmentPublicationSweepJob(
  payload?: { as_of_ts?: number }
): Promise<Result<EmploymentPublicationSweepResult>> {
  try {
    const currentEpoch = payload?.as_of_ts ?? Number(nowEpoch())
    const windowSeconds = employmentConfig.publicationWindowDays * 86400

    // Find all active employment freezes
    const activeFreezes = await db.workflow_freeze.findMany({
      where: {
        status: 'ACTIVE',
        OR: [
          { freeze_type: employmentConfig.freezeType },
          { entity_type: CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION },
        ],
      },
    })

    const clearedApplicationIds: string[] = []
    const blockedByGrievanceIds: string[] = []

    for (const freeze of activeFreezes) {
      const createdTs = Number(freeze.created_ts)
      const isExpiredByTime = currentEpoch >= createdTs + windowSeconds

      // Also check application-level publication_expires_ts if present
      let app: any = null
      if (typeof db.application?.findUnique === 'function') {
        app = await db.application.findUnique({
          where: { application_id: freeze.entity_id },
          include: {
            nominee_pool: {
              include: {
                nominee_pool_contribution: {
                  where: { status: { in: ['ACTIVE', 'CONSUMED', 'APPROVED'] } },
                  include: {
                    share_register: {
                      select: { claim_id: true },
                    },
                  },
                },
              },
            },
          },
        })
      }

      const isExpiredByAppTs = app?.publication_expires_ts
        ? currentEpoch >= Number(app.publication_expires_ts)
        : false

      if (!isExpiredByTime && !isExpiredByAppTs) {
        continue
      }

      // Check for unresolved claims.grievance objections before clearing
      const grievances = await findUnresolvedEmploymentGrievances(
        db,
        freeze.entity_id,
        app
      )
      if (grievances.count > 0) {
        blockedByGrievanceIds.push(freeze.entity_id)
        await Audit.logCustomAction({
          activity: `EMPLOYMENT_PUBLICATION_BLOCKED: 21-day window elapsed for application ${freeze.entity_id} but ${grievances.count} unresolved grievance(s) exist`,
          userId: 'SYSTEM',
        })
        continue
      }

      const clearFreezeAndApp = async (client: any) => {
        await workflowFreezeService.clearFreeze(
          freeze.freeze_id,
          BigInt(currentEpoch),
          'Statutory 21-day public notice window completed without unresolved objections',
          client
        )

        if (app && typeof client.application?.update === 'function') {
          const currentPubData =
            app.publication_data && typeof app.publication_data === 'object'
              ? (app.publication_data as Record<string, unknown>)
              : {}

          await client.application.update({
            where: { application_id: app.application_id },
            data: {
              publication_data: {
                ...currentPubData,
                publication_cleared: true,
                window_cleared_ts: currentEpoch,
                cleared_at: new Date(currentEpoch * 1000).toISOString(),
                cleared_by: 'SYSTEM:employmentPublicationSweep',
              },
              updt_ts: BigInt(currentEpoch),
              updt_by: 'SYSTEM:employmentPublicationSweep',
            },
          })
        }
      }

      const txManager = new PrismaTransactionManager()
      await txManager.runInTransaction(async (tx) => clearFreezeAndApp(tx))

      await Audit.logCustomAction({
        activity: `EMPLOYMENT_PUBLICATION_CLEARED: 21-day objection window expired for application ${freeze.entity_id}`,
        userId: 'SYSTEM',
      })

      clearedApplicationIds.push(freeze.entity_id)
    }

    return Result.ok({
      swept_count: clearedApplicationIds.length,
      cleared_application_ids: clearedApplicationIds,
      blocked_by_grievance_ids: blockedByGrievanceIds,
    })
  } catch (error) {
    console.error('[employmentPublicationSweepJob] Error during sweep:', error)
    return Result.fail(error instanceof Error ? error.message : String(error))
  }
}
