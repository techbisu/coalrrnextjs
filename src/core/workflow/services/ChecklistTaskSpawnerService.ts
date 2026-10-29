import 'server-only';
import { db } from '@/lib/db';
import { transitionRouter } from './TransitionRouter';
import {
  getStatutoryStagesForModule,
  mapRuleToStatutoryStage,
} from '@/core/checklist/usecases/GetChecklistStatusUseCase';

export interface SpawnChecklistTasksParams {
  processInstanceId: string;
  moduleCode: string;
  checkableType: string;
  checkableId: string;
  phaseCode: string;
  stageCode?: string;
  actorUserId?: string | number;
}

export class ChecklistTaskSpawnerService {
  /**
   * Spawns desk review/action tasks in public.workflow_task for mandatory checklist
   * items that have `input_schema.required_role` configured (DEC-16).
   *
   * Idempotency is guaranteed via `uq_workflow_task_phase_spawn` check:
   * (process_instance_id, phase_code, task_label, task_type='CHECKLIST', status='PENDING').
   */
  async spawnTasksForChecklistStage(params: SpawnChecklistTasksParams): Promise<{
    spawned: number;
    tasks: any[];
  }> {
    const { processInstanceId, moduleCode, checkableType, checkableId, phaseCode } = params;

    // 1. Fetch mandatory active checklist rules for this module
    const rules = await db.checklist_requirement_rule.findMany({
      where: {
        module_code: moduleCode,
        is_mandatory: true,
        is_active: true,
      },
      orderBy: { display_order: 'asc' },
    });

    if (rules.length === 0) {
      return { spawned: 0, tasks: [] };
    }

    // 2. Resolve statutory stage mapping
    let acqModeId: number | undefined;
    try {
      const proposal = await db.acq_proposal.findUnique({
        where: { proposal_id: checkableId },
        select: { acq_mode_id: true },
      });
      if (proposal?.acq_mode_id != null) {
        acqModeId = Number(proposal.acq_mode_id);
      }
    } catch {
      // Ignore if not a proposal or not found
    }

    const stages = getStatutoryStagesForModule(moduleCode, acqModeId);
    const targetStageCode = params.stageCode || phaseCode;

    const spawnedTasks: any[] = [];

    // 3. Evaluate each rule
    for (const rule of rules) {
      if (!rule.is_mandatory || !rule.is_active) {
        continue;
      }

      const inputSchema = (
        typeof rule.input_schema === 'string'
          ? JSON.parse(rule.input_schema)
          : rule.input_schema
      ) as Record<string, any> | null;

      const requiredRole = inputSchema?.required_role;
      if (!requiredRole || typeof requiredRole !== 'string') {
        continue;
      }

      // Map rule to its statutory stage
      const ruleStage = mapRuleToStatutoryStage(rule, stages, acqModeId);
      const isStageMatch =
        !targetStageCode ||
        ruleStage.code.toUpperCase() === targetStageCode.toUpperCase() ||
        phaseCode.toUpperCase().includes(ruleStage.code.toUpperCase()) ||
        ruleStage.code.toUpperCase().includes(targetStageCode.toUpperCase());

      if (!isStageMatch) {
        continue;
      }

      // 4. Idempotency guard: avoid duplicate pending tasks for same phase and label
      const existing = await db.workflow_task.findFirst({
        where: {
          process_instance_id: processInstanceId,
          phase_code: phaseCode,
          task_label: rule.title,
          task_type: 'CHECKLIST',
          status: 'PENDING',
        },
      });
      if (existing) {
        continue;
      }

      // 5. Resolve desk routing via TransitionRouter
      const desk = await transitionRouter.resolveDeskForRole({
        role: requiredRole,
        entityId: checkableId,
        entityType: checkableType,
      });

      const assignedUserId = desk.assignees.length > 0 ? desk.assignees[0].userId : null;

      // 6. Spawn workflow_task
      const task = await db.workflow_task.create({
        data: {
          process_instance_id: processInstanceId,
          task_type: 'CHECKLIST',
          task_label: rule.title,
          assigned_role: requiredRole,
          assigned_user_id: assignedUserId,
          assignment_scope: {
            level: desk.scope.level,
            areaCd: desk.scope.areaCd,
            mineCd: desk.scope.mineCd,
            vacant: desk.vacant,
          },
          phase_code: phaseCode,
          is_blocking: true,
          metadata_json: {
            chk_id: rule.chk_id,
            chk_code: rule.chk_code,
            stage_code: params.stageCode || ruleStage.code,
            required_role: requiredRole,
          },
          status: 'PENDING',
          entry_ts: new Date(),
          updt_ts: new Date(),
        },
      });

      spawnedTasks.push(task);
    }

    return {
      spawned: spawnedTasks.length,
      tasks: spawnedTasks,
    };
  }
}

export const checklistTaskSpawnerService = new ChecklistTaskSpawnerService();
