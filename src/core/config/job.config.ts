/**
 * Job / Background Worker configuration.
 * All magic numbers related to background jobs live here.
 * Per config-management.md: never hardcode these inline.
 */
import { env } from './env'

if (env.DOCUMENT_GENERATION_LEASE_DURATION_MS <= env.BULLMQ_LOCK_DURATION_MS) {
  throw new Error('Document generation lease duration must exceed the BullMQ worker lock duration')
}

if (env.DOCUMENT_GENERATION_LEASE_RENEW_INTERVAL_MS >= env.DOCUMENT_GENERATION_LEASE_DURATION_MS) {
  throw new Error('Document generation lease renewal interval must be shorter than its duration')
}

if (env.BULLMQ_LOCK_RENEW_TIME_MS >= env.BULLMQ_LOCK_DURATION_MS) {
  throw new Error('BullMQ lock renewal time must be shorter than its lock duration')
}

export const jobConfig = {
  // Outbox poller — rows to process per poll cycle
  outboxBatchSize: Number(process.env.OUTBOX_BATCH_SIZE ?? 20),

  // Outbox — max delivery attempts before marking FAILED
  outboxMaxAttempts: Number(process.env.OUTBOX_MAX_ATTEMPTS ?? 5),

  // BullMQ queue name (matches the worker consumer)
  bullmqQueueName: process.env.BULLMQ_QUEUE_NAME ?? 'background-jobs',

  // background_job table: rows to process per JobQueue.processNext() call
  jobQueueBatchSize: Number(process.env.JOB_QUEUE_BATCH_SIZE ?? 10),

  // Prod only: BullMQ repeatable safety-net polls orphaned outbox rows every N ms
  // Primary trigger is await EventBus.publish() → dispatch('pollOutbox') — this is the fallback
  outboxSafetyNetIntervalMs: Number(process.env.OUTBOX_SAFETY_NET_INTERVAL_MS ?? 60_000),

  // BullMQ Worker concurrency (parallel jobs per worker process)
  workerConcurrency: Number(process.env.WORKER_CONCURRENCY ?? 5),

  // Database-backed document generation lease and heartbeat
  documentGenerationLeaseDurationMs: env.DOCUMENT_GENERATION_LEASE_DURATION_MS,
  documentGenerationLeaseRenewIntervalMs: env.DOCUMENT_GENERATION_LEASE_RENEW_INTERVAL_MS,
  documentGenerationLeaseRetryDelayMs:
    env.DOCUMENT_GENERATION_LEASE_DURATION_MS +
    env.BULLMQ_LOCK_DURATION_MS +
    env.BULLMQ_STALLED_INTERVAL_MS,

  // BullMQ lock/stall timing; the database lease outlives the worker lock
  workerLockDurationMs: env.BULLMQ_LOCK_DURATION_MS,
  workerLockRenewTimeMs: env.BULLMQ_LOCK_RENEW_TIME_MS,
  workerStalledIntervalMs: env.BULLMQ_STALLED_INTERVAL_MS,

  // Citizen Notification Dispatcher defaults
  citizenNotificationRetryMax: Number(process.env.CITIZEN_NOTIFICATION_RETRY_MAX ?? 3),
  citizenNotificationFailOpen: process.env.CITIZEN_NOTIFICATION_FAIL_OPEN !== 'false',
} as const
