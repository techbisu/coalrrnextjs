import 'server-only';
import { db } from '@/lib/db';
import { CHECKABLE_ENTITY_TYPES, MODULE_CODES } from '@/core/config/module-codes.config';
import { Ok, Fail, type Result } from '@/core/result/Result';

export interface WorkflowRepairRequest {
  moduleCode: string;
  entityType: string;
  entityId: string;
  userId?: number;
  role?: string;
}

export interface WorkflowRepairResult {
  repaired: boolean;
  actionsTaken: string[];
  processInstanceId?: string;
}

export class WorkflowRepairService {
  /**
   * Performs controlled repair and self-healing for a workflow entity:
   * 1. Initializes missing process_instance for supported entities (e.g. acq_proposal, paf_family).
   * 2. Replenishes tasks if an active instance has 0 tasks during an initial phase.
   * 3. Auto-completes pending prerequisite tasks if corresponding data already exists in DB.
   */
  async repairWorkflow(request: WorkflowRepairRequest): Promise<Result<WorkflowRepairResult>> {
    const { moduleCode, entityType, entityId, userId } = request;
    const actionsTaken: string[] = [];
    let repaired = false;

    try {
      let instance = await db.process_instance.findFirst({
        where: { entity_type: entityType, entity_id: entityId, status: 'ACTIVE' },
      });

      // 1. Missing Process Instance initialization
      if (!instance) {
        if (
          moduleCode === MODULE_CODES.LAND_SCHEDULE ||
          moduleCode === 'LAND_SCHEDULE' ||
          entityType === CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE ||
          entityType === 'acq_land_schedule'
        ) {
          const proposal = await db.acq_proposal.findUnique({
            where: { proposal_id: entityId },
            select: { proposal_id: true, acq_mode_id: true },
          }).catch(() => null);

          if (proposal) {
            const { LandAcqWorkflowService } = await import('@/modules/land-acquisition/services/LandAcqWorkflowService');
            const landAcqSvc = new LandAcqWorkflowService();
            const acqModeId = proposal.acq_mode_id ? Number(proposal.acq_mode_id) : 1;
            const res = await landAcqSvc.initProposalWorkflow(entityId, acqModeId, userId || 1);
            if (res.isSuccess) {
              actionsTaken.push('INITIALIZED_PROPOSAL_WORKFLOW');
              repaired = true;
            }
          }
        } else if (moduleCode === 'PAF_CENSUS' || entityType === 'paf_family') {
          const { PafWorkflowService } = await import('@/modules/paf/services/PafWorkflowService');
          const pafSvc = new PafWorkflowService();
          const res = await pafSvc.initPafWorkflow(entityId, String(userId || 1));
          if (res.isSuccess) {
            actionsTaken.push('INITIALIZED_PAF_WORKFLOW');
            repaired = true;
          }
        }

        instance = await db.process_instance.findFirst({
          where: { entity_type: entityType, entity_id: entityId, status: 'ACTIVE' },
        });
      }

      if (!instance) {
        return Ok({
          repaired,
          actionsTaken,
        });
      }

      // 2. Fetch Tasks
      let tasks = await db.workflow_task.findMany({
        where: { process_instance_id: instance.id },
        orderBy: { entry_ts: 'asc' },
      });

      // 3. Heal 0-task phase in initial drafting phases
      const hasCurrentPhaseTasks = tasks.some(t => t.phase_code === instance.current_phase);
      const isInitialPhase = ['INITIATION', 'CBA_PREPARATION', 'DP_PREPARATION', 'RFCTLARR_PREPARATION', 'DocketPrep'].includes(instance.current_phase);
      if (
        !hasCurrentPhaseTasks &&
        (moduleCode === MODULE_CODES.LAND_SCHEDULE ||
          moduleCode === 'LAND_SCHEDULE' ||
          entityType === CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE ||
          entityType === 'acq_land_schedule') &&
        isInitialPhase
      ) {
        const proposal = await db.acq_proposal.findUnique({
          where: { proposal_id: entityId },
          select: { proposal_id: true, acq_mode_id: true },
        }).catch(() => null);

        if (proposal) {
          const { LandAcqWorkflowService } = await import('@/modules/land-acquisition/services/LandAcqWorkflowService');
          const landAcqSvc = new LandAcqWorkflowService();
          const acqModeId = proposal.acq_mode_id ? Number(proposal.acq_mode_id) : 1;
          const res = await landAcqSvc.initProposalWorkflow(entityId, acqModeId, userId || 1);
          if (res.isSuccess) {
            actionsTaken.push('SPAWNED_INITIAL_TASKS');
            repaired = true;
            tasks = await db.workflow_task.findMany({
              where: { process_instance_id: instance.id },
              orderBy: { entry_ts: 'asc' },
            });
          }
        }
      }

      // 4. Auto-complete pending stage tasks if data is already present in DB
      if (
        entityType === CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE ||
        entityType === 'acq_land_schedule' ||
        moduleCode === MODULE_CODES.LAND_SCHEDULE ||
        moduleCode === 'LAND_SCHEDULE'
      ) {
        const proposal = await db.acq_proposal.findUnique({
          where: { proposal_id: entityId },
          select: {
            cross_colliery_cds: true,
            grand_total_cost_est: true,
            total_land_cost_est: true,
          },
        });

        if (proposal) {
          const { LandAcqWorkflowService } = await import('@/modules/land-acquisition/services/LandAcqWorkflowService');
          const landAcqSvc = new LandAcqWorkflowService();

          // Adjacent mines
          const crossCollieries = Array.isArray(proposal.cross_colliery_cds)
            ? (proposal.cross_colliery_cds as any[])
            : [];
          if (crossCollieries.length > 0) {
            const hasPendingAdjacentTask = tasks.some(
              t => t.status === 'PENDING' && (t.metadata_json as any)?.action_code === 'ADJACENT_MINES_SELECTED'
            );
            if (hasPendingAdjacentTask) {
              const res = await landAcqSvc.onAdjacentMinesSelected(entityId, userId || 1);
              if (res.isSuccess) {
                actionsTaken.push('COMPLETED_ADJACENT_MINES_TASK');
                repaired = true;
              }
            }
          }

          // Cost calculation
          const grandTotal = Number(proposal.grand_total_cost_est || 0);
          const totalLandCost = Number(proposal.total_land_cost_est || 0);
          if (grandTotal > 0 || totalLandCost > 0) {
            const hasPendingCostTask = tasks.some(
              t =>
                t.status === 'PENDING' &&
                (((t.metadata_json as any)?.action_code === 'COST_CALC_SUBMITTED') ||
                  t.task_type === 'COST_CALC' ||
                  (t.task_label && /cost/i.test(t.task_label)))
            );
            if (hasPendingCostTask) {
              const res = await landAcqSvc.onCostCalcSubmitted(entityId, userId || 1);
              if (res.isSuccess) {
                actionsTaken.push('COMPLETED_COST_CALC_TASK');
                repaired = true;
              }
            }
          }
        }
      }

      return Ok({
        repaired,
        actionsTaken,
        processInstanceId: instance?.id,
      });
    } catch (err: any) {
      console.error(`[WorkflowRepairService] Failed to repair workflow for ${entityType}/${entityId}:`, err);
      return Fail(`Failed to repair workflow: ${err?.message || 'Unknown error'}`);
    }
  }
}

export const workflowRepairService = new WorkflowRepairService();
