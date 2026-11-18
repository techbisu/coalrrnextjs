import { IUseCase, Result, Fail, Ok } from '@/core';
import { IProposalRepository, PlotScheduleDTO, PlotScheduleLandTypeDTO } from '@/domain/entities/proposal';
import { auditQueue as AuditQueue } from '@/infrastructure/di/modules/core.di';
import { jobDispatcher } from '@/core/jobs/services/JobDispatcherService';
import { MODULE_CODES, resolveWorkflowCode, isDraftingState } from '@/core/config/module-codes.config';
import { resolveCurrentState } from '@/core/workflow/services/resolveCurrentState';
import { getTenantTransactionContext, runWithRequestContext } from '@/core/context/RequestContext';
import type { TenantTransactionContext } from '@/core/database/ITransactionManager';

export interface UpdatePlotRequest {
  proposalId: string;
  plotNo: string;
  plotData: PlotScheduleDTO;
  landTypesData: PlotScheduleLandTypeDTO[];
  userId: string;
  tenantId?: string | null;
  tenantContext?: TenantTransactionContext;
}

export interface UpdatePlotResponse {
  success: boolean;
  message: string;
}

export class UpdatePlotUseCase implements IUseCase<UpdatePlotRequest, UpdatePlotResponse> {
  constructor(private readonly proposalRepo: IProposalRepository) {}

  async execute(request: UpdatePlotRequest): Promise<Result<UpdatePlotResponse>> {
    try {
      const proposal = await this.proposalRepo.getProposalById(request.proposalId);
      if (!proposal) {
        return Fail('Proposal not found');
      }

      const wfCode = resolveWorkflowCode(MODULE_CODES.LAND_SCHEDULE, proposal.acq_mode_id);
      const state = await resolveCurrentState(request.proposalId).catch(() => proposal.overall_status);
      const isEditable = isDraftingState(state);
      if ((proposal as any).plots_locked || !isEditable) {
        return Fail('Plot schedule is locked. Plot modifications are strictly restricted to the Drafting state.');
      }

      // Check if updating the plot_no to something that already exists elsewhere
      if (request.plotNo !== request.plotData.plot_no) {
        const hasDuplicates = await this.proposalRepo.checkDuplicatePlots([request.plotData.plot_no], request.plotData.mouza_lgd, request.proposalId);
        if (hasDuplicates) {
          return Fail('The target plot number is already part of an active proposal.');
        }
      }

      await this.proposalRepo.updatePlot(request.proposalId, request.plotNo, request.plotData, request.landTypesData);

      // Audit log
      AuditQueue.push({
        event_type: 'UPDATE_PLOT_IN_PROPOSAL',
        entity_name: 'plot_schedule',
        entity_id: request.proposalId,
        user_id: request.userId,
        remarks: `Updated plot ${request.plotNo}`
      });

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
        message: 'Plot updated successfully'
      });
    } catch (e: any) {
      return Fail(e.message || 'Failed to update plot');
    }
  }
}
