import { DelayedError, type Job } from 'bullmq'
import { jobConfig } from '@/core/config/job.config'

export const deferGenerationLeaseRetry = async (
  job: Pick<Job, 'id' | 'token' | 'moveToDelayed'>
): Promise<never> => {
  if (!job.token) {
    throw new Error(`Cannot safely defer document generation job ${job.id} without its BullMQ lock token`)
  }

  await job.moveToDelayed(
    Date.now() + jobConfig.documentGenerationLeaseRetryDelayMs,
    job.token
  )

  throw new DelayedError()
}
