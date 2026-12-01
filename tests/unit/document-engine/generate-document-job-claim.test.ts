import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DelayedError } from 'bullmq'
import { jobConfig } from '@/core/config/job.config'
import { GenerationLeaseBusyError } from '@/modules/document-engine/domain/GenerationLease'
import { deferGenerationLeaseRetry } from '@/core/jobs/services/deferGenerationLeaseRetry'

const {
  runLeasedGeneration,
} = vi.hoisted(() => ({
  runLeasedGeneration: vi.fn(),
}))

vi.mock('@/infrastructure/di/modules/document-engine.di', () => ({
  runLeasedDocumentGenerationUseCase: { execute: runLeasedGeneration },
}))

import { generateDocumentJob } from '@/core/jobs/handlers/generateDocument.job'

describe('generateDocumentJob lease recovery', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  beforeEach(() => {
    vi.clearAllMocks()
    runLeasedGeneration.mockResolvedValue({
      isSuccess: true,
      isFailure: false,
      value: { status: 'COMPLETED', fileId: 'file-1' },
      error: null,
    })
  })

  it('surfaces a live lease as a retryable contention instead of acknowledging the only retry', async () => {
    runLeasedGeneration.mockResolvedValue({
      isSuccess: true,
      isFailure: false,
      value: { status: 'BUSY' },
      error: null,
    })

    await expect(generateDocumentJob({ instanceId: 'inst-1' })).rejects.toBeInstanceOf(GenerationLeaseBusyError)
    expect(runLeasedGeneration).toHaveBeenCalledWith({ instanceId: 'inst-1' })
  })

  it('moves a contended BullMQ job to delayed without consuming its attempt', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-01T10:00:00.000Z'))
    const moveToDelayed = vi.fn().mockResolvedValue(undefined)

    await expect(deferGenerationLeaseRetry({
      id: 'job-1',
      token: 'bull-lock-token',
      moveToDelayed,
    })).rejects.toBeInstanceOf(DelayedError)

    expect(moveToDelayed).toHaveBeenCalledWith(
      Date.now() + jobConfig.documentGenerationLeaseRetryDelayMs,
      'bull-lock-token'
    )
  })

  it('acknowledges a completed run returned by the shared lease runner', async () => {
    runLeasedGeneration.mockResolvedValue({
      isSuccess: true,
      isFailure: false,
      value: { status: 'COMPLETED', fileId: 'file-1' },
      error: null,
    })

    await generateDocumentJob({ instanceId: 'inst-1' })
    expect(runLeasedGeneration).toHaveBeenCalledWith({ instanceId: 'inst-1' })
  })

  it('does not retry a generation failure that the lease runner marked terminal', async () => {
    runLeasedGeneration.mockResolvedValue({
      isSuccess: true,
      isFailure: false,
      value: { status: 'FAILED', error: 'Template unavailable' },
      error: null,
    })

    await generateDocumentJob({ instanceId: 'inst-1' })
    expect(runLeasedGeneration).toHaveBeenCalledWith({ instanceId: 'inst-1' })
  })

  it('does not execute an instance that is no longer claimable', async () => {
    runLeasedGeneration.mockResolvedValue({
      isSuccess: true,
      isFailure: false,
      value: { status: 'NOT_CLAIMABLE' },
      error: null,
    })

    await generateDocumentJob({ instanceId: 'inst-1' })
    expect(runLeasedGeneration).toHaveBeenCalledWith({ instanceId: 'inst-1' })
  })
})
