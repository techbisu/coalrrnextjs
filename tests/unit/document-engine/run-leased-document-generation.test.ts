import { afterEach, describe, expect, it, vi } from 'vitest'
import { jobConfig } from '@/core/config/job.config'
import { Fail, Ok } from '@/core/result/Result'
import type { IDocumentInstanceGenerationRepository } from '@/modules/document-engine/domain/IDocumentInstanceRepository'
import { GenerationLeaseLostError, type GenerationLeaseEvent } from '@/modules/document-engine/domain/GenerationLease'
import { RunLeasedDocumentGenerationUseCase } from '@/modules/document-engine/application/use-cases/RunLeasedDocumentGenerationUseCase'

describe('RunLeasedDocumentGenerationUseCase', () => {
  afterEach(() => {
    vi.useRealTimers()
  })

  const createUseCase = () => {
    const repository: IDocumentInstanceGenerationRepository = {
      claimQueuedForGeneration: vi.fn(),
      claimGenerationLease: vi.fn(),
      renewGenerationLease: vi.fn().mockResolvedValue(true),
      assertGenerationLease: vi.fn(),
      completeGenerationLease: vi.fn().mockResolvedValue(undefined),
      failGenerationLease: vi.fn().mockResolvedValue(undefined),
    }
    const generator = { execute: vi.fn() }
    return {
      repository,
      generator,
      useCase: new RunLeasedDocumentGenerationUseCase(repository, generator),
    }
  }

  it('does not execute or mutate when another worker owns the lease', async () => {
    const { repository, generator, useCase } = createUseCase()
    vi.mocked(repository.claimGenerationLease).mockResolvedValue({ status: 'BUSY' })

    await expect(useCase.execute({ instanceId: 'instance-1' })).resolves.toMatchObject({
      value: { status: 'BUSY' },
    })
    expect(generator.execute).not.toHaveBeenCalled()
    expect(repository.completeGenerationLease).not.toHaveBeenCalled()
    expect(repository.failGenerationLease).not.toHaveBeenCalled()
  })

  it('completes under the claimed token and commits the use case events with status', async () => {
    const { repository, generator, useCase } = createUseCase()
    const events: GenerationLeaseEvent[] = [{
      event_name: 'DOCUMENT_GENERATED',
      module: 'DOCUMENT_ENGINE',
      entity_id: 'application-1',
      data: { instanceId: 'instance-1' },
    }]
    vi.mocked(repository.claimGenerationLease).mockResolvedValue({
      status: 'CLAIMED',
      token: 'lease-token',
    })
    generator.execute.mockResolvedValue(Ok({
      status: 'COMPLETED',
      fileId: 'file-1',
      pdfFileId: 'pdf-file-1',
      generation_lease_events: events,
    }))

    await expect(useCase.execute({ instanceId: 'instance-1' })).resolves.toMatchObject({
      value: { status: 'COMPLETED', fileId: 'file-1', pdfFileId: 'pdf-file-1' },
    })

    expect(generator.execute).toHaveBeenCalledWith({
      instanceId: 'instance-1',
      generation_lease_token: 'lease-token',
    })
    expect(repository.completeGenerationLease).toHaveBeenCalledWith(
      'instance-1',
      'lease-token',
      'COMPLETED',
      events
    )
    expect(repository.failGenerationLease).not.toHaveBeenCalled()
  })

  it('releases the current lease as failed when generation returns a failure result', async () => {
    const { repository, generator, useCase } = createUseCase()
    vi.mocked(repository.claimGenerationLease).mockResolvedValue({
      status: 'CLAIMED',
      token: 'lease-token',
    })
    generator.execute.mockResolvedValue(Fail('Template unavailable'))

    await expect(useCase.execute({ instanceId: 'instance-1' })).resolves.toMatchObject({
      value: { status: 'FAILED', error: 'Template unavailable' },
    })
    expect(repository.failGenerationLease).toHaveBeenCalledWith('instance-1', 'lease-token')
    expect(repository.completeGenerationLease).not.toHaveBeenCalled()
  })

  it('passes regeneration intent to the atomic claim', async () => {
    const { repository, useCase } = createUseCase()
    vi.mocked(repository.claimGenerationLease).mockResolvedValue({ status: 'NOT_CLAIMABLE' })

    await useCase.execute({ instanceId: 'instance-1', allowRegeneration: true })

    expect(repository.claimGenerationLease).toHaveBeenCalledWith('instance-1', true)
  })

  it('renews the lease while generation is still running', async () => {
    vi.useFakeTimers()
    const { repository, generator, useCase } = createUseCase()
    vi.mocked(repository.claimGenerationLease).mockResolvedValue({
      status: 'CLAIMED',
      token: 'lease-token',
    })

    let finishGeneration: (result: ReturnType<typeof Ok>) => void = () => undefined
    generator.execute.mockReturnValue(new Promise((resolve) => {
      finishGeneration = resolve
    }))

    const running = useCase.execute({ instanceId: 'instance-1' })
    await vi.advanceTimersByTimeAsync(jobConfig.documentGenerationLeaseRenewIntervalMs)
    expect(repository.renewGenerationLease).toHaveBeenCalledWith('instance-1', 'lease-token')

    finishGeneration(Ok({
      status: 'COMPLETED',
      fileId: 'file-1',
      pdfFileId: 'pdf-file-1',
      generation_lease_events: [],
    }))
    await expect(running).resolves.toMatchObject({ value: { status: 'COMPLETED' } })
  })

  it('surfaces a lost renewal as a retryable lease-loss error', async () => {
    vi.useFakeTimers()
    const { repository, generator, useCase } = createUseCase()
    vi.mocked(repository.claimGenerationLease).mockResolvedValue({
      status: 'CLAIMED',
      token: 'lease-token',
    })
    vi.mocked(repository.renewGenerationLease).mockResolvedValue(false)
    generator.execute.mockReturnValue(new Promise(() => undefined))

    const running = useCase.execute({ instanceId: 'instance-1' })
    const rejection = expect(running).rejects.toBeInstanceOf(GenerationLeaseLostError)
    await vi.advanceTimersByTimeAsync(jobConfig.documentGenerationLeaseRenewIntervalMs)

    await rejection
    expect(repository.completeGenerationLease).not.toHaveBeenCalled()
    expect(repository.failGenerationLease).not.toHaveBeenCalled()
  })
})
