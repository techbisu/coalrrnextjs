import { IUseCase } from '@/core/interfaces/UseCase.interface'
import { Ok, Result } from '@/core/result/Result'
import { jobConfig } from '@/core/config/job.config'
import type { IDocumentInstanceGenerationRepository } from '../../domain/IDocumentInstanceRepository'
import { GenerationLeaseLostError } from '../../domain/GenerationLease'
import type { GenerateDocumentUseCase } from './GenerateDocumentUseCase'

export interface RunLeasedDocumentGenerationRequest {
  instanceId: string
  allowRegeneration?: boolean
}

export interface RunLeasedDocumentGenerationResponse {
  status: 'BUSY' | 'NOT_CLAIMABLE' | 'FAILED' | 'COMPLETED'
  error?: string
  fileId?: string | null
  pdfFileId?: string | null
}

export class RunLeasedDocumentGenerationUseCase implements
  IUseCase<RunLeasedDocumentGenerationRequest, RunLeasedDocumentGenerationResponse>
{
  constructor(
    private readonly instanceRepository: IDocumentInstanceGenerationRepository,
    private readonly generateDocumentUseCase: Pick<GenerateDocumentUseCase, 'execute'>
  ) {}

  async execute(
    request: RunLeasedDocumentGenerationRequest
  ): Promise<Result<RunLeasedDocumentGenerationResponse>> {
    const claim = await this.instanceRepository.claimGenerationLease(
      request.instanceId,
      request.allowRegeneration === true
    )

    if (claim.status !== 'CLAIMED') {
      return Ok({ status: claim.status })
    }

    let heartbeatError: unknown
    let renewalInFlight: Promise<void> | undefined
    let rejectHeartbeatFailure: (error: unknown) => void = () => undefined
    const heartbeatFailure = new Promise<never>((_resolve, reject) => {
      rejectHeartbeatFailure = reject
    })

    const heartbeat = setInterval(() => {
      if (renewalInFlight) return

      renewalInFlight = this.instanceRepository
        .renewGenerationLease(request.instanceId, claim.token)
        .then((renewed) => {
          if (!renewed) {
            throw new GenerationLeaseLostError(request.instanceId)
          }
        })
        .catch((error: unknown) => {
          heartbeatError = error
          rejectHeartbeatFailure(error)
        })
        .finally(() => {
          renewalInFlight = undefined
        })
    }, jobConfig.documentGenerationLeaseRenewIntervalMs)
    heartbeat.unref?.()

    let result: Awaited<ReturnType<GenerateDocumentUseCase['execute']>>
    try {
      result = await Promise.race([
        this.generateDocumentUseCase.execute({
          instanceId: request.instanceId,
          generation_lease_token: claim.token,
        }),
        heartbeatFailure,
      ])
    } finally {
      clearInterval(heartbeat)
      if (renewalInFlight) {
        await renewalInFlight
      }
    }

    if (heartbeatError) {
      throw heartbeatError
    }

    if (result.isFailure) {
      const error = String(result.error)
      await this.instanceRepository.failGenerationLease(request.instanceId, claim.token)
      return Ok({ status: 'FAILED', error })
    }

    const events = result.value?.generation_lease_events
    if (!Array.isArray(events)) {
      throw new Error(`Generation for ${request.instanceId} completed without fenced completion events`)
    }

    await this.instanceRepository.completeGenerationLease(
      request.instanceId,
      claim.token,
      result.value.status,
      events
    )

    return Ok({
      status: 'COMPLETED',
      fileId: result.value.fileId,
      pdfFileId: result.value.pdfFileId,
    })
  }
}
