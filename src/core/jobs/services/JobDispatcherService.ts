import { jobConfig } from '@/core/config/job.config'
import { env } from '@/core/config/env'
import type { TenantTransactionContext } from '@/core/database/ITransactionManager'
import { getRequestContext } from '@/core/context/RequestContext'

// Import Handlers
import { auditLogHandler } from '../handlers/auditLog.job'
import { expireCaptchasHandler } from '../handlers/expireCaptchas.job'
import { employmentAppointedJob } from '../handlers/employmentAppointed.job'
import { processNotificationEvent } from '../handlers/processNotificationEvent.job'
import { dispatchNotification } from '../handlers/dispatchNotification.job'
import { pollOutboxHandler } from '../handlers/pollOutbox.job'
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
import { rfctlarrLapsingSweepJob } from '../handlers/rfctlarrLapsingSweep.job'
import { grievanceEscalationSweepJob } from '../handlers/grievanceEscalationSweep.job'
import { unclaimedShareSweepJob } from '../handlers/unclaimedShareSweep.job'
import { employmentReconciliationJob } from '../handlers/employmentReconciliation.job'

// Job Registry — add new handlers here, never use magic strings at call sites
export const jobHandlers: Record<string, (payload: any) => Promise<any>> = {
  auditLog:                auditLogHandler,
  expireCaptchas:          expireCaptchasHandler,
  employmentAppointed:     employmentAppointedJob,
  processNotificationEvent: processNotificationEvent,
  dispatchNotification:    dispatchNotification,
  pollOutbox:              pollOutboxHandler,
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
  rfctlarrLapsingSweep:    rfctlarrLapsingSweepJob,
  grievanceEscalationSweep: grievanceEscalationSweepJob,
  unclaimedShareSweep:     unclaimedShareSweepJob,
  employmentReconciliation: employmentReconciliationJob,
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

export const SYSTEM_SCOPED_JOBS = new Set([
  'expireCaptchas',
  'pollOutbox',
  'form3WindowExpirySweep',
  'checklistDeadlineSweep',
  'compensationWindowSweep',
  'monthlyAnnuitySweep',
  'employmentPublicationSweep',
  'workflowRepair',
  'rfctlarrLapsingSweep',
  'grievanceEscalationSweep',
  'unclaimedShareSweep',
  'employmentReconciliation',
])

export class JobDispatcherService {
  private static readonly TENANT_CONTEXT_KEY = '__tenant_context'
  private static readonly EXECUTION_SCOPE_KEY = '__execution_scope'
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
    options?: { priority?: number; tenantContext?: TenantTransactionContext; executionScope?: 'tenant' | 'system' }
  ): Promise<void> {
    const handler = jobHandlers[jobName]
    if (!handler) {
      console.warn(`[JobDispatcherService] No handler registered for job: ${jobName}`)
      return
    }

    if (payload && typeof payload === 'object' && !Array.isArray(payload)) {
      if (Object.prototype.hasOwnProperty.call(payload, JobDispatcherService.TENANT_CONTEXT_KEY) ||
          Object.prototype.hasOwnProperty.call(payload, JobDispatcherService.EXECUTION_SCOPE_KEY)) {
        throw new Error('Reserved job metadata cannot be supplied in the business payload')
      }
    }
    const activeContext = getRequestContext()
    const inheritedTenantContext = options?.tenantContext ?? (
      activeContext.tenantId && activeContext.userId
        ? {
            tenant_id: activeContext.tenantId,
            user_id: activeContext.userId,
            access_mode: activeContext.accessMode ?? 'user',
          }
        : undefined
    )
    const executionScope = options?.executionScope ?? (
      inheritedTenantContext
        ? 'tenant'
        : (SYSTEM_SCOPED_JOBS.has(jobName) || jobName === 'auditLog' ? 'system' : undefined)
    )
    if (!executionScope) {
      throw new Error(`Job '${jobName}' requires explicit tenant or system execution scope`)
    }
    const jobPayload = payload && typeof payload === 'object' && !Array.isArray(payload)
      ? {
          ...payload,
          [JobDispatcherService.EXECUTION_SCOPE_KEY]: executionScope,
          ...(inheritedTenantContext
            ? { [JobDispatcherService.TENANT_CONTEXT_KEY]: inheritedTenantContext }
            : {}),
        }
      : payload

    if (env.NODE_ENV !== 'production' || !env.REDIS_URL) {
      // Option C: immediate in-process execution — no Redis required
      console.log(`[JobDispatcherService] Executing '${jobName}' synchronously (dev)`)
      try {
        const { runWithRequestContext } = await import('@/core/context/RequestContext')
        const tenantContext = JobDispatcherService.readTenantContext(jobPayload)
        const scope = JobDispatcherService.readExecutionScope(jobPayload)
        const { getRequestContext } = await import('@/core/context/RequestContext')
        const activeContext = getRequestContext()
        await runWithRequestContext({
          ...activeContext,
          userId: tenantContext?.user_id ?? activeContext.userId ?? 'SYSTEM:JOB:' + jobName,
          tenantId: tenantContext?.tenant_id ?? activeContext.tenantId,
          accessMode: tenantContext?.access_mode ?? (scope === 'system' ? 'admin' : activeContext.accessMode ?? 'worker'),
        }, async () => {
          await handler(JobDispatcherService.stripTenantContext(jobPayload))
        })
      } catch (error) {
        if ((error as { name?: string })?.name === 'GenerationLeaseBusyError') {
          console.info(`[JobDispatcherService] Job '${jobName}' skipped: active generation lease already running`)
          return
        }
        console.error(`[JobDispatcherService] Job '${jobName}' failed:`, error)
      }
    } else {
      // Option B: enqueue to BullMQ (Redis-backed) in production
      const queue = await this.getOrCreateQueue()
      const { tenantContext: _tenantContext, executionScope: _executionScope, ...queueOptions } = options ?? {}
      await queue.add(jobName, jobPayload, queueOptions)
    }
  }

  async dispatchTenant(
    jobName: string,
    payload: Record<string, unknown>,
    tenantContext: TenantTransactionContext,
    options?: { priority?: number }
  ): Promise<void> {
    await this.dispatch(jobName, payload, { ...options, tenantContext })
  }

  async dispatchSystem(jobName: string, payload: Record<string, unknown>, options?: { priority?: number }): Promise<void> {
    await this.dispatch(jobName, payload, { ...options, executionScope: 'system' })
  }

  private static readTenantContext(payload: unknown): TenantTransactionContext | undefined {
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return undefined
    const value = (payload as Record<string, unknown>)[JobDispatcherService.TENANT_CONTEXT_KEY]
    if (!value || typeof value !== 'object') return undefined
    const context = value as Record<string, unknown>
    if (typeof context.tenant_id !== 'string' || typeof context.user_id !== 'string') return undefined
    const access_mode = context.access_mode
    if (access_mode !== 'user' && access_mode !== 'worker' && access_mode !== 'admin') return undefined
    return { tenant_id: context.tenant_id, user_id: context.user_id, access_mode }
  }

  private static stripTenantContext(payload: unknown): unknown {
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return payload
    const {
      [JobDispatcherService.TENANT_CONTEXT_KEY]: _context,
      [JobDispatcherService.EXECUTION_SCOPE_KEY]: _scope,
      ...handlerPayload
    } = payload as Record<string, unknown>
    return handlerPayload
  }

  private static readExecutionScope(payload: unknown): 'tenant' | 'system' {
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
      throw new Error('Missing job execution scope')
    }
    const scope = (payload as Record<string, unknown>)[JobDispatcherService.EXECUTION_SCOPE_KEY]
    if (scope !== 'tenant' && scope !== 'system') throw new Error('Invalid job execution scope')
    if (scope === 'tenant' && !JobDispatcherService.readTenantContext(payload)) {
      throw new Error('Tenant-scoped job is missing valid tenant context')
    }
    return scope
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
          { [JobDispatcherService.EXECUTION_SCOPE_KEY]: 'system' },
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
