import { IUseCase } from '@/core/interfaces/UseCase.interface'
import { Result, Ok, Fail } from '@/core/result/Result'
import { IDocumentInstanceRepository } from '../../domain/IDocumentInstanceRepository'
import type { JobDispatcherService } from '@/core/jobs/services/JobDispatcherService'
import { getTenantTransactionContext, runWithRequestContext } from '@/core/context/RequestContext'
import type { TenantTransactionContext } from '@/core/database/ITransactionManager'
import { CHECKABLE_ENTITY_TYPES } from '@/core/config/module-codes.config'
import {
  WorkflowFreezeService,
  workflowFreezeService,
} from '@/core/workflow/services/WorkflowFreezeService'
import {
  resolveDocumentEntityType,
  safeAssertEntityUnfrozen,
} from '../utils/freezeGate'

export interface GenerateDocumentInstanceDTO {
  instanceId: string
  tenantId?: string | null
  tenantContext?: TenantTransactionContext
  userId?: string
  entityType?: string
  moduleCode?: string
}

export interface GenerateDocumentInstanceResult {
  instanceId: string
  status: string
  alreadyInProgress: boolean
  message?: string
}

export class GenerateDocumentInstanceUseCase implements IUseCase<GenerateDocumentInstanceDTO, GenerateDocumentInstanceResult> {
  private readonly hasCustomFreezeService: boolean
  private readonly freezeService: WorkflowFreezeService

  constructor(
    private readonly instanceRepository: IDocumentInstanceRepository,
    private readonly jobDispatcher: JobDispatcherService,
    freezeService?: WorkflowFreezeService
  ) {
    this.hasCustomFreezeService = Boolean(freezeService)
    this.freezeService = freezeService ?? workflowFreezeService
  }

  async execute(request: GenerateDocumentInstanceDTO): Promise<Result<GenerateDocumentInstanceResult>> {
    try {
      const { instanceId } = request

      if (!instanceId) {
        return Fail('instanceId is required')
      }

      const activeTenantContext = getTenantTransactionContext()
      const tenantContext: TenantTransactionContext = request.tenantContext || (
        activeTenantContext?.tenant_id
          ? activeTenantContext
          : {
              tenant_id: request.tenantId ?? (request as any)?.tenant_id ?? 'DEFAULT_TENANT',
              user_id: String(request.userId || activeTenantContext?.user_id || 'system'),
              access_mode: 'worker',
            }
      )

      if (!activeTenantContext?.tenant_id) {
        return runWithRequestContext(
          {
            tenantId: tenantContext.tenant_id,
            userId: tenantContext.user_id,
            accessMode: tenantContext.access_mode ?? 'worker',
          },
          () => this.executeInternal(request, tenantContext)
        )
      }

      return this.executeInternal(request, tenantContext)
    } catch (error: any) {
      console.error('[GenerateDocumentInstanceUseCase] Error:', error)
      return Fail(error.message || 'Failed to queue document generation')
    }
  }

  private async executeInternal(
    request: GenerateDocumentInstanceDTO,
    tenantContext: TenantTransactionContext
  ): Promise<Result<GenerateDocumentInstanceResult>> {
    const { instanceId } = request
    try {
      // 0. Guard: do not re-dispatch generation for already-completed instances
      const existing = await this.instanceRepository.findById(instanceId)
      if (!existing) {
        return Fail('Document instance not found')
      }

      // 0b. Generic workflow freeze gate before claiming generation lease or queuing
      const resolvedEntityType = resolveDocumentEntityType({
        instance: existing,
        explicitEntityType: request.entityType,
        explicitModuleCode: request.moduleCode,
        fallbackEntityType: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
      })
      if (resolvedEntityType && existing.application_id) {
        const freezeGate = await safeAssertEntityUnfrozen(
          this.freezeService,
          this.hasCustomFreezeService,
          resolvedEntityType,
          existing.application_id
        )
        if (freezeGate.isFailure) {
          return Fail(freezeGate.error)
        }
      }

      if (existing.status === 'COMPLETED' || existing.status === 'FAILED') {
        return Ok({
          instanceId,
          status: existing.status,
          alreadyInProgress: true,
          message: `Document generation already ${existing.status.toLowerCase()}`,
        })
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
