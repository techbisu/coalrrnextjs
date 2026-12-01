import { Worker } from 'bullmq'
import { jobConfig } from '@/core/config/job.config'
import { env } from '@/core/config/env'
import { jobHandlers } from './services/JobDispatcherService'
import { runWithRequestContext } from '@/core/context/RequestContext'
import type { TenantTransactionContext } from '@/core/database/ITransactionManager'
import { GenerationLeaseBusyError, GenerationLeaseLostError } from '@/modules/document-engine/domain/GenerationLease'
import { deferGenerationLeaseRetry } from './services/deferGenerationLeaseRetry'

const redisUrl = env.REDIS_URL || 'redis://localhost:6379'

console.log(`[BullMQ Worker] Initializing worker for queue: "${jobConfig.bullmqQueueName}"`)
console.log(`[BullMQ Worker] Connecting to Redis at: "${redisUrl}"`)

export const worker = new Worker(
  jobConfig.bullmqQueueName,
  async (job) => {
    const handler = jobHandlers[job.name]
    if (!handler) {
      console.warn(`[BullMQ Worker] Unknown job name "${job.name}", skipping.`)
      return
    }

    console.log(`[BullMQ Worker] Processing job ID=${job.id} Name=${job.name}`)
    const startTime = Date.now()

    try {
      const rawContext = job.data && typeof job.data === 'object' ? job.data.__tenant_context : undefined
      const executionScope = job.data && typeof job.data === 'object' ? job.data.__execution_scope : undefined
      if (executionScope !== 'tenant' && executionScope !== 'system') {
        throw new Error(`Missing or invalid execution scope for job ${job.name}`)
      }
      const tenantContext = rawContext as TenantTransactionContext | undefined
      const rawAccessMode = tenantContext?.access_mode
      if (tenantContext && (typeof tenantContext.tenant_id !== 'string' || typeof tenantContext.user_id !== 'string' || (rawAccessMode !== 'user' && rawAccessMode !== 'worker' && rawAccessMode !== 'admin'))) {
        throw new Error(`Invalid tenant context for job ${job.name}`)
      }
      if (executionScope === 'tenant' && !tenantContext) {
        throw new Error(`Tenant-scoped job ${job.name} is missing tenant context`)
      }
      if (executionScope === 'system' && tenantContext) {
        throw new Error(`System-scoped job ${job.name} must not carry tenant context`)
      }
      const accessMode = tenantContext?.access_mode ?? 'worker'
      const handlerPayload = job.data && typeof job.data === 'object'
        ? Object.fromEntries(Object.entries(job.data).filter(([key]) => key !== '__tenant_context' && key !== '__execution_scope'))
        : job.data
      const result = await runWithRequestContext(
        {
          userId: tenantContext?.user_id ?? `SYSTEM:${job.name}`,
          tenantId: tenantContext?.tenant_id,
          accessMode,
        },
        async () => await handler(handlerPayload)
      )
      console.log(`[BullMQ Worker] Completed job ID=${job.id} Name=${job.name} (${Date.now() - startTime}ms)`)
      return result
    } catch (error) {
      if (error instanceof GenerationLeaseBusyError || error instanceof GenerationLeaseLostError) {
        await deferGenerationLeaseRetry(job)
      }

      console.error(`[BullMQ Worker] Failed job ID=${job.id} Name=${job.name}:`, error)
      throw error
    }
  },
  {
    connection: { url: redisUrl },
    concurrency: jobConfig.workerConcurrency,
    lockDuration: jobConfig.workerLockDurationMs,
    lockRenewTime: jobConfig.workerLockRenewTimeMs,
    stalledInterval: jobConfig.workerStalledIntervalMs,
  }
)

worker.on('ready', () => {
  console.log(`[BullMQ Worker] Worker is active and listening for jobs (concurrency=${jobConfig.workerConcurrency}).`)
})

worker.on('failed', (job, err) => {
  console.error(`[BullMQ Worker] Job ${job?.id} failed with error:`, err)
})

worker.on('error', (err) => {
  console.error('[BullMQ Worker] Worker encountered error:', err)
})

const shutdown = async (signal: string) => {
  console.log(`[BullMQ Worker] Received ${signal}. Closing worker gracefully...`)
  try {
    await worker.close()
    console.log('[BullMQ Worker] Closed successfully.')
    process.exit(0)
  } catch (err) {
    console.error('[BullMQ Worker] Error during shutdown:', err)
    process.exit(1)
  }
}

process.on('SIGTERM', () => shutdown('SIGTERM'))
process.on('SIGINT', () => shutdown('SIGINT'))
