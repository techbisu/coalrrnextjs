import { db } from '@/lib/db';
import { Result, Ok, Fail } from '@/core';

export interface CreateTaskDTO {
  processInstanceId: string;
  workflowCycleId?: string;
  workflowBranchId?: string;
  stateCode: string;
  taskType?: string;
  assignedUserId?: number;
  assignedRole?: string;
  assignmentScope?: Record<string, unknown>;
  dueAt?: Date;
}

export class WorkflowTaskService {
  async createTask(dto: CreateTaskDTO): Promise<Result<any>> {
    try {
      const task = await (db.workflow_task as any).create({
        data: {
          process_instance_id: dto.processInstanceId,
          workflow_cycle_id: dto.workflowCycleId,
          workflow_branch_id: dto.workflowBranchId,
          state_code: dto.stateCode,
          task_type: dto.taskType ?? 'REVIEW',
          assigned_user_id: dto.assignedUserId,
          assigned_role: dto.assignedRole,
          assignment_scope: dto.assignmentScope ?? {},
          due_at: dto.dueAt,
          status: 'PENDING',
        },
      });
      return Ok(task);
    } catch (e: any) {
      console.error('WorkflowTaskService.createTask error:', e);
      return Fail(e.message ?? 'Failed to create workflow task');
    }
  }

  async completeTask(taskId: string, userId: number): Promise<Result<any>> {
    try {
      const updated = await db.workflow_task.update({
        where: { workflow_task_id: taskId },
        data: {
          status: 'COMPLETED',
          completed_at: new Date(),
          completed_by: userId,
        },
      });
      return Ok(updated);
    } catch (e: any) {
      console.error('WorkflowTaskService.completeTask error:', e);
      return Fail(e.message ?? 'Failed to complete workflow task');
    }
  }

  async getOpenTasksForUser(userId: number, roles: string[] = []): Promise<Result<any[]>> {
    try {
      const tasks = await db.workflow_task.findMany({
        where: {
          status: 'PENDING',
          OR: [
            { assigned_user_id: userId },
            { assigned_role: { in: roles } },
          ],
        },
        orderBy: { entry_ts: 'desc' },
      });
      return Ok(tasks);
    } catch (e: any) {
      console.error('WorkflowTaskService.getOpenTasksForUser error:', e);
      return Fail(e.message ?? 'Failed to query open tasks');
    }
  }

  async completeSignatureTaskForEntity(params: {
    entityId: string;
    templateCode: string;
    userId: number;
    userName: string;
  }): Promise<void> {
    try {
      const processInstance = await db.process_instance.findFirst({
        where: { entity_id: params.entityId, status: 'ACTIVE' },
      });

      if (processInstance) {
        const matchingTask = await db.workflow_task.findFirst({
          where: {
            process_instance_id: processInstance.id,
            status: 'PENDING',
            task_type: { in: ['SIGNATURE', 'DOCUMENT_SIGNATURE'] },
            metadata_json: { path: ['template_code'], equals: params.templateCode },
            OR: [
              { assigned_user_id: params.userId },
              { assigned_user_id: null, assigned_role: { not: null } },
            ],
          },
          orderBy: { entry_ts: 'asc' },
        });

        if (matchingTask) {
          const { TaskWorkflowEngine } = await import('@/core/workflow/TaskWorkflowEngine');
          const taskWorkflowEngine = new TaskWorkflowEngine();
          await taskWorkflowEngine.completeTask({
            taskId: matchingTask.workflow_task_id,
            completedBy: params.userId,
            justification: `${params.templateCode || 'Document'} digitally signed by ${params.userName}`,
          });
        }
      }
    } catch (err) {
      console.warn('[WorkflowTaskService] completeSignatureTaskForEntity error:', err);
    }
  }
}

export const workflowTaskService = new WorkflowTaskService();
