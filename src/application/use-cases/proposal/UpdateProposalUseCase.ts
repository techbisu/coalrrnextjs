/**
 * Update Proposal Use Case - Application service for updating proposal details.
 */
import { MODULE_CODES } from '@/core/config/module-codes.config'
import { IUseCase, Result, Fail, Ok } from '@/core'
import { IProposalRepository } from '@/domain/entities/proposal'
import { EventBus } from '@/core/notifications/EventBus'
import { auditQueue as AuditQueue } from '@/infrastructure/di/modules/core.di'
import { NotFoundException } from '@/core/errors'
import { LandAcqWorkflowService, landAcqWorkflowService } from '@/modules/land-acquisition/services/LandAcqWorkflowService'
import { getTenantTransactionContext, runWithRequestContext } from '@/core/context/RequestContext'
import type { TenantTransactionContext } from '@/core/database/ITransactionManager'

export interface UpdateProposalRequest {
  proposalId: string
  proposalTitle?: string
  description?: string
  area_office?: string
  adjacent_collieries?: string[]
  notification_date?: Date
  rate_tenancy_land_with_emp?: number
  rate_tenancy_land_no_emp?: number
  rate_govt_land?: number
  rate_forest_land?: number
  user_id: string
  userId?: string
  tenantId?: string | null
  tenantContext?: TenantTransactionContext
}

export interface UpdateProposalResponse {
  id: string
  savedAt: string
  message: string
}

export class UpdateProposalUseCase implements IUseCase<UpdateProposalRequest, UpdateProposalResponse> {
  private readonly landAcqWorkflowService: LandAcqWorkflowService

  constructor(
    private readonly proposalRepository: IProposalRepository,
    workflowService?: LandAcqWorkflowService
  ) {
    this.landAcqWorkflowService = workflowService ?? landAcqWorkflowService
  }

  async execute(request: UpdateProposalRequest): Promise<Result<UpdateProposalResponse>> {
    // 1. Find proposal
    const proposal = await this.proposalRepository.findById(request.proposalId)
    if (!proposal) {
      return Fail('Proposal not found')
    }

    // 2. Execute business behavior (includes state validation)
    const hasNonAdjacentFields =
      request.proposalTitle !== undefined ||
      request.description !== undefined ||
      request.area_office !== undefined ||
      request.notification_date !== undefined ||
      request.rate_tenancy_land_with_emp !== undefined ||
      request.rate_tenancy_land_no_emp !== undefined ||
      request.rate_govt_land !== undefined ||
      request.rate_forest_land !== undefined

    const updateResult =
      !hasNonAdjacentFields && request.adjacent_collieries !== undefined && typeof proposal.updateAdjacentCollieries === 'function'
        ? proposal.updateAdjacentCollieries(request.adjacent_collieries)
        : proposal.update({
            proposalTitle: request.proposalTitle,
            description: request.description,
            areaOffice: request.area_office,
            adjacentCollieries: request.adjacent_collieries,
            notificationDate: request.notification_date,
            rateTenancyWithEmp: request.rate_tenancy_land_with_emp,
            rateTenancyNoEmp: request.rate_tenancy_land_no_emp,
            rateGovtLand: request.rate_govt_land,
            rateForestLand: request.rate_forest_land,
          })

    if (updateResult.isFailure) {
      return Fail(String(updateResult.error!))
    }

    // 3. Persist aggregate state
    await this.proposalRepository.save(proposal)
    
    // 4. Publish events (if any state changed that requires an event)
    const domainEvents = proposal.clearDomainEvents()
    for (const event of domainEvents) { await EventBus.publish({
        event_name: event.event_type,
        module: 'land-acquisition',
        user_id: request.user_id,
        entity_id: event.aggregateId,
        data: event.payload,
      })
    }

    // 5. Audit logging
    AuditQueue.push({
      event_type: 'UPDATE_PROPOSAL',
      entity_name: MODULE_CODES.LAND_SCHEDULE,
      entity_id: proposal.id,
      user_id: request.user_id,
      remarks: 'Proposal details updated',
    })

    // 5.5 Dispatch Checklist Context Sync (to catch adjacent collieries flag updates)
    const { jobDispatcher } = await import('@/core/jobs/services/JobDispatcherService')
    const activeTenantContext = request.tenantContext ?? getTenantTransactionContext()
    const resolvedTenantContext: TenantTransactionContext = {
      tenant_id: activeTenantContext?.tenant_id || request.tenantId || (request as any).tenant_id || 'DEFAULT_TENANT',
      user_id: activeTenantContext?.user_id || String(request.user_id ?? request.userId ?? 'system'),
      access_mode: activeTenantContext?.access_mode || 'worker',
    }

    const dispatchSync = async () => {
      await jobDispatcher.dispatchTenant('syncChecklistContext', { entityId: proposal.id }, {
        ...resolvedTenantContext,
        access_mode: 'worker',
      })
    }

    if (!activeTenantContext?.tenant_id) {
      await runWithRequestContext(
        {
          tenantId: resolvedTenantContext.tenant_id,
          userId: resolvedTenantContext.user_id,
          accessMode: 'worker',
        },
        dispatchSync
      )
    } else {
      await dispatchSync()
    }

    // 5.6 Auto-complete adjacent mines workflow task if adjacent collieries were provided
    if (request.adjacent_collieries !== undefined) {
      const parsedActorId = Number(request.user_id)
      if (Number.isInteger(parsedActorId) && parsedActorId > 0) {
        await this.landAcqWorkflowService.onAdjacentMinesSelected(proposal.id, parsedActorId)
      }
    }

    // 6. Return response
    return Ok({
      id: proposal.id,
      savedAt: new Date().toISOString(),
      message: 'Proposal updated successfully.',
    })
  }
}
