import { db } from '@/lib/db'
import { Result } from '@/core/result/Result'
import { employmentConfig } from '@/core/config/employment.config'
import { Audit } from '@/core/audit/services/AuditService'
import { CHECKABLE_ENTITY_TYPES } from '@/core/config/module-codes.config'

export interface EmploymentPublicationSweepResult {
  swept_count: number
  cleared_application_ids: string[]
}

/**
 * Employment Publication Sweep Background Job (M10)
 *
 * Scans for applications in 21-day public notice window:
 * 1. Checks disbursement.workflow_freeze for ACTIVE records with freeze_type = 'EMPLOYMENT_FROZEN'
 *    (or entity_type = 'employment_application').
 * 2. If the statutory 21-day window has expired (or publication_expires_ts <= nowEpoch):
 *    - Clears the freeze: status = 'CLEARED', cleared_ts = now, cleared_reason recorded.
 *    - Updates employment.application publication_data with publication_cleared = true.
 *    - Creates audit log entries.
 *
 * Follows background-jobs.md and Result<T,E> pattern.
 */
export async function employmentPublicationSweepJob(
  payload?: { as_of_ts?: number }
): Promise<Result<EmploymentPublicationSweepResult>> {
  try {
    const nowEpoch = payload?.as_of_ts ?? Math.floor(Date.now() / 1000)
    const windowSeconds = employmentConfig.publicationWindowDays * 86400

    // Find all active employment freezes
    const activeFreezes = await db.workflow_freeze.findMany({
      where: {
        status: 'ACTIVE',
        OR: [
          { freeze_type: 'EMPLOYMENT_FROZEN' },
          { entity_type: CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION },
        ],
      },
    })

    const clearedApplicationIds: string[] = []

    for (const freeze of activeFreezes) {
      const createdTs = Number(freeze.created_ts)
      const isExpiredByTime = nowEpoch >= createdTs + windowSeconds

      // Also check application-level publication_expires_ts if present
      const app = await db.application.findUnique({
        where: { application_id: freeze.entity_id },
      })

      const isExpiredByAppTs = app?.publication_expires_ts
        ? nowEpoch >= Number(app.publication_expires_ts)
        : false

      if (isExpiredByTime || isExpiredByAppTs) {
        // Clear workflow freeze
        await db.workflow_freeze.update({
          where: { freeze_id: freeze.freeze_id },
          data: {
            status: 'CLEARED',
            cleared_ts: BigInt(nowEpoch),
            cleared_reason: 'Statutory 21-day public notice window completed without unresolved objections',
          },
        })

        // Update application publication_data
        if (app) {
          const currentPubData = (app.publication_data && typeof app.publication_data === 'object')
            ? (app.publication_data as Record<string, unknown>)
            : {}

          await db.application.update({
            where: { application_id: app.application_id },
            data: {
              publication_data: {
                ...currentPubData,
                publication_cleared: true,
                window_cleared_ts: nowEpoch,
                cleared_at: new Date(nowEpoch * 1000).toISOString(),
                cleared_by: 'SYSTEM:employmentPublicationSweep',
              },
              updt_ts: BigInt(nowEpoch),
              updt_by: 'SYSTEM:employmentPublicationSweep',
            },
          })
        }

        await Audit.logCustomAction({
          activity: `EMPLOYMENT_PUBLICATION_CLEARED: 21-day objection window expired for application ${freeze.entity_id}`,
          userId: 'SYSTEM',
        })

        clearedApplicationIds.push(freeze.entity_id)
      }
    }

    return Result.ok({
      swept_count: clearedApplicationIds.length,
      cleared_application_ids: clearedApplicationIds,
    })
  } catch (error) {
    console.error('[employmentPublicationSweepJob] Error during sweep:', error)
    return Result.fail(error instanceof Error ? error.message : String(error))
  }
}
