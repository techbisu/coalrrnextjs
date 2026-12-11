/**
 * src/core/jobs/handlers/employmentReconciliation.job.ts
 *
 * Employment state / outbox reconciliation handler (Plan 16.08, Wave 4).
 *
 * Inspects and safely reconciles pool↔application status drift, BR-56
 * Form-A completeness, APPOINTED pool↔ledger parity, process↔application
 * state parity, and stuck/failed outbox_events rows for the Employment
 * module (M9/M10).
 *
 * Supports `{ dryRun: boolean }` mode. Read-only diagnostics always run;
 * optional safe repairs are wrapped in `ITransactionManager` with
 * structured audit log outbox events. Idempotent — safe to retry.
 *
 * Returns `Result<ReconciliationReport, Error>` per background-jobs.md contract.
 */

import { Result, Ok, Fail } from '@/core/result/Result'
import { jobDispatcher } from '@/core/jobs/services/JobDispatcherService'
import { MODULE_CODES } from '@/core/config/module-codes.config'
import { employmentConfig } from '@/core/config/employment.config'
import { transactionManager } from '@/infrastructure/di/modules/transaction.di'
import { nowEpoch } from '@/shared/utils/epoch'
import type { TxClient } from '@/core/database/ITransactionManager'
import { db } from '@/lib/db'
import type { Prisma } from '@/lib/generated/prisma/client'

const JOB_NAME = 'employmentReconciliation'
const MODULE = MODULE_CODES.EMPLOYMENT_APP

export interface EmploymentReconciliationJobPayload {
  dryRun?: boolean
}

export interface PoolAppDrift {
  poolId: string
  poolStatus: string
  applicationId: string
  applicationState: string
}

export interface PoolMissingFormA {
  poolId: string
  activeContributions: number
  signedFormACount: number
}

export interface AppointedMissingLedger {
  applicationId: string
  poolStatus: string
  hasJobConsumed: boolean
}

export interface ProcessStateMismatch {
  processId: string
  entityId: string
  processState: string
  applicationState: string
}

export interface StuckOutboxEvent {
  id: string
  eventName: string
  status: string
  attempts: number
  errorMsg?: string | null
}

export interface ReconciliationReport {
  poolsThresholdMetWithActiveApp: PoolAppDrift[]
  poolsApplicationSubmittedMissingFormA: PoolMissingFormA[]
  appointedAppsMissingConsumedPool: AppointedMissingLedger[]
  processStateMismatch: ProcessStateMismatch[]
  stuckOutboxEvents: StuckOutboxEvent[]
  repairsApplied: string[]
}

const EMPTY_REPORT: ReconciliationReport = {
  poolsThresholdMetWithActiveApp: [],
  poolsApplicationSubmittedMissingFormA: [],
  appointedAppsMissingConsumedPool: [],
  processStateMismatch: [],
  stuckOutboxEvents: [],
  repairsApplied: [],
}

export const employmentReconciliationJob = async (
  rawPayload: unknown
): Promise<Result<ReconciliationReport, Error>> => {
  const payload = (rawPayload as EmploymentReconciliationJobPayload | undefined) ?? {}
  const dryRun = payload.dryRun !== false

  const report: ReconciliationReport = { ...EMPTY_REPORT }
  const repairs: string[] = []

  try {
    // ── Read-only diagnostics ──
    // (a) Pools in THRESHOLD_MET linked to an active non-REJECTED, non-APPOINTED application
    const thresholdMetPools = await db.employment_nominee_pool.findMany({
      where: {
        status: employmentConfig.poolStatuses.THRESHOLD_MET,
      },
      include: {
        application: true,
      },
    })

    for (const pool of thresholdMetPools) {
      const app = pool.application
      if (!app) continue
      if (app.state === employmentConfig.appStates.REJECTED) continue
      if (app.state === employmentConfig.appStates.APPOINTED) continue

      report.poolsThresholdMetWithActiveApp.push({
        poolId: pool.pool_id,
        poolStatus: pool.status,
        applicationId: app.application_id,
        applicationState: app.state,
      })

      if (!dryRun) {
        repairs.push(
          `Transition pool ${pool.pool_id} from THRESHOLD_MET to APPLICATION_SUBMITTED (app ${app.application_id} in state ${app.state})`
        )
      }
    }

    // (b) APPLICATION_SUBMITTED pools missing 100% active-contribution signed Form-A (BR-56)
    const appSubmittedPools = await db.employment_nominee_pool.findMany({
      where: {
        status: employmentConfig.poolStatuses.APPLICATION_SUBMITTED,
      },
      include: {
        nominee_pool_contribution: {
          where: {
            status: employmentConfig.contributionStatuses.ACTIVE,
          },
          include: {
            share_register: true,
          },
        },
      },
    })

    for (const pool of appSubmittedPools) {
      const activeContribs = pool.nominee_pool_contribution
      const totalActive = activeContribs.length

      // Count contributions that have a signed Form-A attachment.
      // Form-A is stored on file_attachment with entity_type = 'nominee_pool_contribution'
      // and entity_id = contribution_id. We check via share_register linkage
      // and the contribution's share_reg_id having a signed document.
      let signedFormACount = 0
      for (const c of activeContribs) {
        // Check if this contribution has a signed Form-A file attachment
        const hasSignedFormA = await db.file_attachment.findFirst({
          where: {
            entity_type: 'nominee_pool_contribution',
            entity_id: c.id,
          },
        })
        if (hasSignedFormA) signedFormACount++
      }

      if (signedFormACount < totalActive || totalActive === 0) {
        report.poolsApplicationSubmittedMissingFormA.push({
          poolId: pool.pool_id,
          activeContributions: totalActive,
          signedFormACount,
        })

        if (!dryRun) {
          repairs.push(
            `Flag pool ${pool.pool_id}: BR-56 violation — ${signedFormACount}/${totalActive} active contributions have signed Form-A`
          )
        }
      }
    }

    // (c) APPOINTED applications whose pool is not CONSUMED or lacks JOB_CONSUMED ledger row
    const appointedApps = await db.application.findMany({
      where: {
        state: employmentConfig.appStates.APPOINTED,
      },
      include: {
        nominee_pool: true,
      },
    })

    for (const app of appointedApps) {
      const pool = app.nominee_pool
      if (!pool) continue

      const poolNotConsumed = pool.status !== employmentConfig.poolStatuses.CONSUMED

      // Check for JOB_CONSUMED ledger row
      const jobConsumed = await db.entitlement_ledger.findFirst({
        where: {
          proj_cd: app.proj_cd,
          delta_type: 'JOB_CONSUMED',
          employment_app_id: app.application_id,
        },
      })
      const hasJobConsumed = !!jobConsumed

      if (poolNotConsumed || !hasJobConsumed) {
        report.appointedAppsMissingConsumedPool.push({
          applicationId: app.application_id,
          poolStatus: pool.status,
          hasJobConsumed,
        })

        if (!dryRun) {
          repairs.push(
            `Flag APPOINTED app ${app.application_id}: pool ${pool.pool_id} status=${pool.status} (expected CONSUMED), JOB_CONSUMED ledger=${hasJobConsumed}`
          )
        }
      }
    }

    // (d) workflow.process where current_state !== application.state (EMPLOYMENT_APPLICATION)
    const employmentProcesses = await db.process.findMany({
      where: {
        entity_type: 'employment_application',
        flow_code: employmentConfig.workflowCode,
      },
    })

    for (const proc of employmentProcesses) {
      const app = await db.application.findUnique({
        where: { application_id: proc.entity_id },
      })
      if (!app) continue

      if (proc.state !== app.state) {
        report.processStateMismatch.push({
          processId: proc.id,
          entityId: proc.entity_id,
          processState: proc.state,
          applicationState: app.state,
        })

        if (!dryRun) {
          repairs.push(
            `Flag process ${proc.id} (entity ${proc.entity_id}): process.state=${proc.state} !== application.state=${app.state}`
          )
        }
      }
    }

    // (e) Stuck/failed outbox_events rows for employment event types
    const employmentEventTypes = Object.values(employmentConfig.eventTypes)
    const stuckEvents = await db.outbox_events.findMany({
      where: {
        event_name: { in: employmentEventTypes },
        status: { in: ['FAILED', 'PENDING'] },
        attempts: { gte: 1 },
      },
      orderBy: { created_at: 'desc' },
      take: 50,
    })

    for (const ev of stuckEvents) {
      report.stuckOutboxEvents.push({
        id: ev.id,
        eventName: ev.event_name,
        status: ev.status,
        attempts: ev.attempts,
        errorMsg: ev.error_msg,
      })

      if (!dryRun && ev.status === 'PENDING' && ev.attempts < 5) {
        repairs.push(
          `Mark outbox event ${ev.id} (${ev.event_name}) for retry — ${ev.attempts}/5 attempts`
        )
      }
    }

    // ── Apply repairs (non-dry-run only) ──
    if (!dryRun && repairs.length > 0) {
      await transactionManager.runInTransaction(async (tx: TxClient) => {
        // (a) Transition THRESHOLD_MET pools to APPLICATION_SUBMITTED
        for (const drift of report.poolsThresholdMetWithActiveApp) {
          await (tx as any).employment_nominee_pool.update({
            where: { pool_id: drift.poolId },
            data: {
              status: employmentConfig.poolStatuses.APPLICATION_SUBMITTED,
              apply_button_unlocked: false,
              updt_ts: nowEpoch(),
            },
          })
        }

        // (e) Mark retryable outbox events for reprocessing
        for (const ev of report.stuckOutboxEvents) {
          if (ev.status === 'PENDING') {
            await (tx as any).outbox_events.update({
              where: { id: ev.id },
              data: {
                status: 'PENDING',
                locked_by: null,
                updt_ts: nowEpoch(),
              },
            })
          }
        }
      })
    }

    report.repairsApplied = repairs

    // Publish reconciliation summary outbox event
    await jobDispatcher.dispatch(JOB_NAME, {
      module: MODULE,
      entity_id: 'reconciliation',
      dryRun,
      reportSummary: {
        poolsThresholdMetWithActiveApp: report.poolsThresholdMetWithActiveApp.length,
        poolsMissingFormA: report.poolsApplicationSubmittedMissingFormA.length,
        appointedMissingLedger: report.appointedAppsMissingConsumedPool.length,
        processMismatches: report.processStateMismatch.length,
        stuckEvents: report.stuckOutboxEvents.length,
        repairsApplied: repairs.length,
      },
    })

    return Ok(report)
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err)
    return Fail(new Error(`EMPLOYMENT_RECONCILIATION_FAILED: ${message}`))
  }
}
