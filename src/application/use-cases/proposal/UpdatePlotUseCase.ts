import { IUseCase, Result, Fail, Ok } from '@/core';
import { IProposalRepository, PlotScheduleDTO, PlotScheduleLandTypeDTO } from '@/domain/entities/proposal';
import { auditQueue as AuditQueue } from '@/infrastructure/di/modules/core.di';
import { jobDispatcher } from '@/core/jobs/services/JobDispatcherService';
import { MODULE_CODES, isDraftingState, resolveWorkflowCode } from '@/core/config/module-codes.config';
import { workflowStateService } from '@/core/workflow/services/WorkflowStateService';

export interface UpdatePlotRequest {
  proposalId: string;
  plotNo: string;
  plotData: PlotScheduleDTO;
  landTypesData: PlotScheduleLandTypeDTO[];
  userId: string;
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

      const wfCode = resolveWorkflowCode(MODULE_CODES.LAND_SCHEDULE, (proposal as any).acq_mode_id ?? 1);
      const isDbEditable = await workflowStateService.allowsEdit(wfCode, proposal.current_stage_cd || proposal.overall_status);
      const isLimitBreached = proposal.overall_status === 'LimitBreached' || proposal.current_stage_cd === 'LimitBreached' || (proposal as any).is_limit_breached === true;
      const isDrafting = (isDbEditable || isDraftingState(proposal.overall_status) || isDraftingState(proposal.current_stage_cd) || isLimitBreached) && (!proposal.plots_locked || isLimitBreached);
      if (!isDrafting) {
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
      await jobDispatcher.dispatch('syncChecklistContext', {
        moduleCode: MODULE_CODES.LAND_SCHEDULE,
        entityId: request.proposalId
      });

      return Ok({
        success: true,
        message: 'Plot updated successfully'
      });
    } catch (e: any) {
      return Fail(e.message || 'Failed to update plot');
    }
  }
}
