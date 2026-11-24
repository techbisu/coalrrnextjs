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
   * Performs controlled repair and explicit initialization for a workflow entity:
   * 1. Requires an authenticated actor (no sentinel user ID fallbacks).
   * 2. Initializes missing process row for supported entities only when statutory
   *    regime (e.g. acq_mode_id) and authentic actor are verified.
   * 3. Fails loudly on data integrity anomalies rather than silently guessing modes or IDs.
   */
  async repairWorkflow(request: WorkflowRepairRequest): Promise<Result<WorkflowRepairResult>> {
    const { entityId, userId } = request;

    // Fail loud if actor ID is missing or invalid — never attribute repairs to sentinel userId = 1
    if (!userId || isNaN(Number(userId)) || Number(userId) <= 0) {
      return Fail('Valid authenticated actor ID is required for workflow repair.');
    }
    const validUserId = Number(userId);

    const moduleCode = normalizeModuleCode(request.moduleCode);
    const entityType = normalizeCheckableEntityType(request.entityType);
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

          // Fail loud if proposal or acquisition mode is missing — never assume mode 1 (CBA)
          if (!proposal || !proposal.acq_mode_id || isNaN(Number(proposal.acq_mode_id)) || Number(proposal.acq_mode_id) <= 0) {
            return Fail('No active workflow process found. Automatic initialization requires verified acquisition mode and authenticated actor.');
          }

          const acqModeId = Number(proposal.acq_mode_id);
          const { landAcqWorkflowService } = await import('@/modules/land-acquisition/services/LandAcqWorkflowService');
          const res = await landAcqWorkflowService.initProposalWorkflow(entityId, acqModeId, validUserId);
          if (res.isSuccess) {
            actionsTaken.push('INITIALIZED_PROPOSAL_WORKFLOW');
            repaired = true;
          } else {
            return Fail(`Failed to initialize proposal workflow: ${res.error}`);
          }
        } else if (moduleCode === MODULE_CODES.PAF_CENSUS || entityType === CHECKABLE_ENTITY_TYPES.PAF_FAMILY) {
          const { PafWorkflowService } = await import('@/modules/paf/services/PafWorkflowService');
          const pafSvc = new PafWorkflowService();
          const res = await pafSvc.initPafWorkflow(entityId, String(validUserId));
          if (res.isSuccess) {
            actionsTaken.push('INITIALIZED_PAF_WORKFLOW');
            repaired = true;
          } else {
            return Fail(`Failed to initialize PAF workflow: ${res.error}`);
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

          if (!app) {
            return Fail('No active workflow process found. Automatic initialization requires verified application record.');
          }

          if (db.process?.create) {
            instance = await db.process
              .create({
                data: {
                  entity_type: CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION,
                  entity_id: app.application_id,
                  flow_code: 'EMPLOYMENT_APP',
                  state: app.state || 'FORM_V_SUBMITTED',
                  claimed_by: validUserId,
                },
              })
              .catch(() => null);

            if (instance) {
              actionsTaken.push('INITIALIZED_EMPLOYMENT_WORKFLOW');
              repaired = true;
            }
          }
        } else {
          return Fail('No active workflow process found. Automatic initialization requires verified acquisition mode and authenticated actor.');
        }

        instance = await db.process.findFirst({
          where: { entity_type: { in: [entityType, request.entityType] }, entity_id: entityId },
        });

        if (!instance) {
          return Fail('No active workflow process found. Automatic initialization requires verified acquisition mode and authenticated actor.');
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
