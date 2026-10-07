import { Worker } from 'bullmq'
import { jobConfig } from '@/core/config/job.config'
import { env } from '@/core/config/env'
import { jobHandlers } from './services/JobDispatcherService'
import { runWithRequestContext } from '@/core/context/RequestContext'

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
      const result = await runWithRequestContext(
        { userId: `WORKER:${job.name}` },
        async () => await handler(job.data)
      )
      console.log(`[BullMQ Worker] Completed job ID=${job.id} Name=${job.name} (${Date.now() - startTime}ms)`)
      return result
    } catch (error) {
      console.error(`[BullMQ Worker] Failed job ID=${job.id} Name=${job.name}:`, error)
      throw error
    }
  },
  {
    connection: { url: redisUrl },
    concurrency: jobConfig.workerConcurrency,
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
