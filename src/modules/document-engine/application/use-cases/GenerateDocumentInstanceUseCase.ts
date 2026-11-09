import { IUseCase } from '@/core/interfaces/UseCase.interface'
import { Result, Ok, Fail } from '@/core/result/Result'
import { IDocumentInstanceRepository } from '../../domain/IDocumentInstanceRepository'
import type { JobDispatcherService } from '@/core/jobs/services/JobDispatcherService'
import { getTenantTransactionContext } from '@/core/context/RequestContext'

export interface GenerateDocumentInstanceDTO {
  instanceId: string
}

export interface GenerateDocumentInstanceResult {
  instanceId: string
  status: string
  alreadyInProgress: boolean
  message?: string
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
          return Ok({
            instanceId,
            status: claimResult.currentStatus || 'QUEUED',
            alreadyInProgress: true,
            message: 'Document generation is already in progress'
          })
        }
      }

      // 2. Dispatch background generation job via JobDispatcherService
      try {
        const tenantContext = getTenantTransactionContext()
        if (!tenantContext) return Fail('Tenant context is required for document generation')
        await this.jobDispatcher.dispatchTenant('generateDocument', { instanceId }, {
          ...tenantContext,
          access_mode: 'worker',
        })
      } catch (dispatchErr: any) {
        console.error(`[GenerateDocumentInstanceUseCase] Dispatch failed for ${instanceId}:`, dispatchErr)
        // Rollback ONLY if still QUEUED (do not overwrite if worker already moved to GENERATING)
        await this.instanceRepository.rollbackGenerationClaim(instanceId)
        return Fail(`Failed to queue document generation: ${dispatchErr.message}`)
      }

      // 3. Return immediately without waiting for DOCX rendering
      return Ok({
        instanceId,
        status: 'QUEUED',
        alreadyInProgress: false
      })
    } catch (error: any) {
      console.error('[GenerateDocumentInstanceUseCase] Error:', error)
      return Fail(error.message || 'Failed to queue document generation')
    }
  }
}
