import { jobConfig } from '@/core/config/job.config'
import { env } from '@/core/config/env'

// Import Handlers
import { auditLogHandler } from '../handlers/auditLog.job'
import { expireCaptchasHandler } from '../handlers/expireCaptchas.job'
import { processNotificationEvent } from '../handlers/processNotificationEvent.job'
import { dispatchNotification } from '../handlers/dispatchNotification.job'
import { pollOutboxHandler } from '../handlers/pollOutbox.job'
import { createReviewTasksHandler } from '../handlers/createReviewTasks.job'
import { syncChecklistContextHandler } from '../handlers/syncChecklistContext.job'
import { generateDocumentJob } from '../handlers/generateDocument.job'
import { processDomainEventHandler } from '../handlers/processDomainEvent.job'
import { poolThresholdCheckJob } from '../handlers/poolThresholdCheck.job'
import { compensationWindowSweepJob } from '../handlers/compensationWindowSweep.job'
import { monthlyAnnuitySweepJob } from '../handlers/monthlyAnnuitySweep.job'
import { importAgencyCensusJob } from '../handlers/importAgencyCensus.job'
import { employmentPublicationSweepJob } from '../handlers/employmentPublicationSweep.job'
import { workflowRepairHandler } from '../handlers/workflowRepair.job'
import { sendCitizenNotificationJob } from '../handlers/sendCitizenNotification.job'
import { checklistDeadlineSweepJob } from '../handlers/checklistDeadlineSweep.job'
import { form3WindowExpirySweepJob } from '../handlers/form3WindowExpirySweep.job'

// Job Registry — add new handlers here, never use magic strings at call sites
export const jobHandlers: Record<string, (payload: any) => Promise<any>> = {
  auditLog:                auditLogHandler,
  expireCaptchas:          expireCaptchasHandler,
  processNotificationEvent: processNotificationEvent,
  dispatchNotification:    dispatchNotification,
  pollOutbox:              pollOutboxHandler,
  createReviewTasks:       createReviewTasksHandler,
  syncChecklistContext:    syncChecklistContextHandler,
  generateDocument:        generateDocumentJob,
  processDomainEvent:      processDomainEventHandler,
  poolThresholdCheck:      poolThresholdCheckJob,
  compensationWindowSweep: compensationWindowSweepJob,
  monthlyAnnuitySweep:     monthlyAnnuitySweepJob,
  importAgencyCensus:      importAgencyCensusJob,
  employmentPublicationSweep: employmentPublicationSweepJob,
  workflowRepair:          workflowRepairHandler,
  sendCitizenNotification: sendCitizenNotificationJob,
  checklistDeadlineSweep:  checklistDeadlineSweepJob,
  form3WindowExpirySweep:  form3WindowExpirySweepJob,
}

import type { Queue } from 'bullmq'

/**
 * globalThis guard — one BullMQ Queue connection per process, not per cold
 * start / hot-reload. Safe in serverless and traditional Node environments.
 */
const globalForQueue = globalThis as unknown as {
  _bullmqQueue:           Queue | undefined
  _bullmqSafetyNetSeeded: boolean | undefined
}

export class JobDispatcherService {
  /**
   * Dispatches a job via the appropriate backend.
   *
   * NODE_ENV=development  → executes the handler synchronously in-process (Option C).
   * NODE_ENV=production   → enqueues to BullMQ / Redis (Option B).
   *
   * Callers never check NODE_ENV — that branching lives here only.
   */
  async dispatch(
    jobName: string,
    payload: any,
    options?: { priority?: number }
  ): Promise<void> {
    const handler = jobHandlers[jobName]
    if (!handler) {
      console.warn(`[JobDispatcherService] No handler registered for job: ${jobName}`)
      return
    }

    if (env.NODE_ENV !== 'production' || !env.REDIS_URL) {
      // Option C: immediate in-process execution — no Redis required
      console.log(`[JobDispatcherService] Executing '${jobName}' synchronously (dev)`)
      try {
        const { runWithRequestContext } = await import('@/core/context/RequestContext')
        await runWithRequestContext({ userId: 'JOB: ' + jobName }, async () => {
          await handler(payload)
        })
      } catch (error) {
        console.error(`[JobDispatcherService] Job '${jobName}' failed:`, error)
      }
    } else {
      // Option B: enqueue to BullMQ (Redis-backed) in production
      const queue = await this.getOrCreateQueue()
      await queue.add(jobName, payload, options)
    }
  }

  /**
   * Returns the shared BullMQ Queue, creating it once per process.
   * Also registers a 60-second repeatable safety-net `pollOutbox` job the
   * first time the queue is initialised in production — catches any orphaned
   * outbox rows that were not polled by their trigger dispatch.
   */
  private async getOrCreateQueue(): Promise<Queue> {
    if (!globalForQueue._bullmqQueue) {
      const { Queue } = await import('bullmq')

      globalForQueue._bullmqQueue = new Queue(jobConfig.bullmqQueueName, {
        connection: { url: env.REDIS_URL ?? 'redis://localhost:6379' },
      })

      // Safety-net repeatable job: poll orphaned outbox rows every 60s
      if (!globalForQueue._bullmqSafetyNetSeeded) {
        await globalForQueue._bullmqQueue.add(
          'pollOutbox',
          {},
          {
            repeat: { every: jobConfig.outboxSafetyNetIntervalMs },
            jobId: 'pollOutbox-safety-net',  // stable ID prevents duplicate repeats
          }
        )
        globalForQueue._bullmqSafetyNetSeeded = true
        console.log('[JobDispatcherService] Registered pollOutbox safety-net repeatable job')
      }
    }

    return globalForQueue._bullmqQueue!
  }
}

export const jobDispatcher = new JobDispatcherService()
