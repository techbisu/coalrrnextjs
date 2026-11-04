import { IUseCase } from '@/core/interfaces/UseCase.interface'
import { Result, Ok, Fail } from '@/core/result/Result'
import { IDocumentInstanceRepository } from '../../domain/IDocumentInstanceRepository'
import type { JobDispatcherService } from '@/core/jobs/services/JobDispatcherService'

export interface GenerateDocumentInstanceDTO {
  instanceId: string
  userId?: string | number
}

export interface GenerateDocumentInstanceResult {
  instanceId: string
  status: string
  alreadyInProgress: boolean
  message?: string
  pdfStatus?: string | null
  fileId?: string | null
}

export class GenerateDocumentInstanceUseCase implements IUseCase<GenerateDocumentInstanceDTO, GenerateDocumentInstanceResult> {
  constructor(
    private readonly instanceRepository: IDocumentInstanceRepository,
    private readonly jobDispatcher: JobDispatcherService
  ) {}

  async execute(request: GenerateDocumentInstanceDTO): Promise<Result<GenerateDocumentInstanceResult>> {
    try {
      const { instanceId } = request

      if (!instanceId) {
        return Fail('instanceId is required')
      }

      // 1. Atomic claim & duplicate click protection
      const claimResult = await this.instanceRepository.claimForGeneration(instanceId)

      if (!claimResult.claimed) {
        if (claimResult.notFound) {
          return Fail('Document instance not found')
        }
        if (['QUEUED', 'GENERATING'].includes(claimResult.currentStatus || '')) {
          const inProgress = await this.instanceRepository.findById(instanceId)
          return Ok({
            instanceId,
            status: claimResult.currentStatus || 'QUEUED',
            pdfStatus: (inProgress as any)?.pdf_status || null,
            fileId: (inProgress as any)?.pdf_file_id || inProgress?.generated_docx_path || null,
            alreadyInProgress: true,
            message: 'Document generation is already in progress'
          })
        }
      }

      // 2. Dispatch background generation job via JobDispatcherService
      try {
        await this.jobDispatcher.dispatch('generateDocument', {
          instanceId,
          userId: request.userId,
        })
      } catch (dispatchErr: any) {
        console.error(`[GenerateDocumentInstanceUseCase] Dispatch failed for ${instanceId}:`, dispatchErr)
        // Rollback ONLY if still QUEUED (do not overwrite if worker already moved to GENERATING)
        await this.instanceRepository.rollbackGenerationClaim(instanceId)
        return Fail(`Failed to queue document generation: ${dispatchErr.message}`)
      }

      // 3. Fetch refreshed instance to capture synchronously completed jobs (e.g. dev mode)
      const refreshed = await this.instanceRepository.findById(instanceId)

      return Ok({
        instanceId,
        status: refreshed?.status || 'QUEUED',
        pdfStatus: (refreshed as any)?.pdf_status || null,
        fileId: (refreshed as any)?.pdf_file_id || refreshed?.generated_docx_path || null,
        alreadyInProgress: false,
      })
    } catch (error: any) {
      console.error('[GenerateDocumentInstanceUseCase] Error:', error)
      return Fail(error.message || 'Failed to queue document generation')
    }
  }
}
