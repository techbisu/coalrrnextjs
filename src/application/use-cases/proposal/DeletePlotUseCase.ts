import { IUseCase, Result, Fail, Ok } from '@/core';
import { IProposalRepository } from '@/domain/entities/proposal';
import { auditQueue as AuditQueue } from '@/infrastructure/di/modules/core.di';
import { jobDispatcher } from '@/core/jobs/services/JobDispatcherService';
import { MODULE_CODES, isDraftingState, resolveWorkflowCode } from '@/core/config/module-codes.config';
import { workflowStateService } from '@/core/workflow/services/WorkflowStateService';

export interface DeletePlotRequest {
  proposalId: string;
  plotNo: string;
  userId: string;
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

      const wfCode = resolveWorkflowCode(MODULE_CODES.LAND_SCHEDULE, (proposal as any).acq_mode_id ?? 1);
      const isDbEditable = await workflowStateService.allowsEdit(wfCode, proposal.current_stage_cd || proposal.overall_status);
      const isLimitBreached = proposal.overall_status === 'LimitBreached' || proposal.current_stage_cd === 'LimitBreached' || (proposal as any).is_limit_breached === true;
      const isDrafting = (isDbEditable || isDraftingState(proposal.overall_status) || isDraftingState(proposal.current_stage_cd) || isLimitBreached) && (!proposal.plots_locked || isLimitBreached);
      if (!isDrafting) {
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

      // Sync checklist context
      await jobDispatcher.dispatch('syncChecklistContext', {
        moduleCode: MODULE_CODES.LAND_SCHEDULE,
        entityId: request.proposalId
      });

      return Ok({
        success: true,
        message: 'Plot deleted successfully'
      });
    } catch (e: any) {
      return Fail(e.message || 'Failed to delete plot');
    }
  }
}
