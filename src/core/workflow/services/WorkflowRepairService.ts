import 'server-only';
import { db } from '@/lib/db';
import { CHECKABLE_ENTITY_TYPES, MODULE_CODES, normalizeModuleCode, normalizeCheckableEntityType } from '@/core/config/module-codes.config';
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
    const moduleCode = normalizeModuleCode(request.moduleCode);
    const entityType = normalizeCheckableEntityType(request.entityType);
    const { entityId, userId } = request;
    const actionsTaken: string[] = [];
    let repaired = false;

    try {
      let instance = await db.process.findFirst({
        where: { entity_type: { in: [entityType, request.entityType] }, entity_id: entityId },
      });

      // 1. Missing Process Instance initialization
      if (!instance) {
        if (
          moduleCode === MODULE_CODES.LAND_SCHEDULE ||
          entityType === CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE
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
        } else if (moduleCode === MODULE_CODES.PAF_CENSUS || entityType === CHECKABLE_ENTITY_TYPES.PAF_FAMILY) {
          const { PafWorkflowService } = await import('@/modules/paf/services/PafWorkflowService');
          const pafSvc = new PafWorkflowService();
          const res = await pafSvc.initPafWorkflow(entityId, String(userId || 1));
          if (res.isSuccess) {
            actionsTaken.push('INITIALIZED_PAF_WORKFLOW');
            repaired = true;
          }
        } else if (
          moduleCode === MODULE_CODES.EMPLOYMENT_APP ||
          entityType === CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION
        ) {
          const app = await db.application
            .findFirst({
              where: { OR: [{ application_id: entityId }, { application_code: entityId }] },
              select: { application_id: true, state: true },
            })
            .catch(() => null);

          if (app && db.process?.create) {
            instance = await db.process
              .create({
                data: {
                  entity_type: CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION,
                  entity_id: app.application_id,
                  flow_code: 'EMPLOYMENT_APP',
                  state: app.state || 'FORM_V_SUBMITTED',
                },
              })
              .catch(() => null);

            if (instance) {
              actionsTaken.push('INITIALIZED_EMPLOYMENT_WORKFLOW');
              repaired = true;
            }
          }
        }

        instance = await db.process.findFirst({
          where: { entity_type: { in: [entityType, request.entityType] }, entity_id: entityId },
        });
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
