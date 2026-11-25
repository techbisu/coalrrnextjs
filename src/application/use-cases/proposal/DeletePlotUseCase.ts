import { IUseCase, Result, Fail, Ok } from '@/core';
import { IProposalRepository } from '@/domain/entities/proposal';
import { auditQueue as AuditQueue } from '@/infrastructure/di/modules/core.di';
import { jobDispatcher } from '@/core/jobs/services/JobDispatcherService';
import { MODULE_CODES, resolveWorkflowCode, isDraftingState } from '@/core/config/module-codes.config';
import { resolveCurrentState } from '@/core/workflow/services/resolveCurrentState';
import { getTenantTransactionContext, runWithRequestContext } from '@/core/context/RequestContext';
import type { TenantTransactionContext } from '@/core/database/ITransactionManager';

export interface DeletePlotRequest {
  proposalId: string;
  plotNo: string;
  userId: string;
  tenantId?: string | null;
  tenantContext?: TenantTransactionContext;
}

export interface DeletePlotResponse {
  success: boolean;
  message: string;
}

export class DeletePlotUseCase implements IUseCase<DeletePlotRequest, DeletePlotResponse> {
  constructor(private readonly proposalRepo: IProposalRepository) {}

  async execute(request: DeletePlotRequest): Promise<Result<DeletePlotResponse>> {
    try {
      const proposal = await this.proposalRepo.getProposalById(request.proposalId);
      if (!proposal) {
        return Fail('Proposal not found');
      }

      const wfCode = resolveWorkflowCode(MODULE_CODES.LAND_SCHEDULE, proposal.acq_mode_id);
      const state = await resolveCurrentState(request.proposalId).catch(() => proposal.overall_status);
      const isEditable = isDraftingState(state);
      if (Boolean(proposal.plots_locked) || !isEditable) {
        return Fail('Plot schedule is locked. Plot modifications are strictly restricted to the Drafting state.');
      }

      await this.proposalRepo.deletePlot(request.proposalId, request.plotNo);

      // Audit log
      AuditQueue.push({
        event_type: 'DELETE_PLOT_FROM_PROPOSAL',
        entity_name: 'plot_schedule',
        entity_id: request.proposalId,
        user_id: request.userId,
        remarks: `Deleted plot ${request.plotNo}`
      });

      // Dispatch SECTION_COMPLETED for live workspace badges
      const { EventBus } = await import('@/core/notifications/EventBus');
      const { CHECKABLE_ENTITY_TYPES } = await import('@/core/config/module-codes.config');
      const { nowEpoch } = await import('@/shared/utils/epoch');

      const remainingPlots = typeof this.proposalRepo.getPlotsByProposalId === 'function'
        ? await this.proposalRepo.getPlotsByProposalId(request.proposalId).catch(() => [])
        : [];
      await EventBus.publish({
        event_name: 'SECTION_COMPLETED',
        module: MODULE_CODES.LAND_SCHEDULE,
        entity_id: request.proposalId,
        user_id: request.userId,
        data: {
          entity_type: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
          entity_id: request.proposalId,
          section_key: 'PLOT_SCHEDULE',
          is_complete: Array.isArray(remainingPlots) && remainingPlots.length > 0,
          completed_at: Number(nowEpoch()),
        },
      }).catch((e) => console.warn('[DeletePlotUseCase] EventBus.publish warning:', e));

      // Sync checklist context
      const activeTenantContext = request.tenantContext ?? getTenantTransactionContext();
      const resolvedTenantContext: TenantTransactionContext = {
        tenant_id: activeTenantContext?.tenant_id || request.tenantId || (request as any).tenant_id || 'DEFAULT_TENANT',
        user_id: activeTenantContext?.user_id || String(request.userId ?? 'system'),
        access_mode: activeTenantContext?.access_mode || 'worker',
      };

      const dispatchSync = async () => {
        await jobDispatcher.dispatchTenant('syncChecklistContext', {
          entityId: request.proposalId
        }, { ...resolvedTenantContext, access_mode: 'worker' });
      };

      if (!activeTenantContext?.tenant_id) {
        await runWithRequestContext(
          {
            tenantId: resolvedTenantContext.tenant_id,
            userId: resolvedTenantContext.user_id,
            accessMode: 'worker',
          },
          dispatchSync
        );
      } else {
        await dispatchSync();
      }

      return Ok({
        success: true,
        message: 'Plot deleted successfully'
      });
    } catch (e: any) {
      return Fail(e.message || 'Failed to delete plot');
    }
  }
}
