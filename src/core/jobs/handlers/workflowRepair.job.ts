import { workflowRepairService } from '@/core/workflow/services/WorkflowRepairService';

export interface WorkflowRepairJobPayload {
  moduleCode: string;
  entityType: string;
  entityId: string;
  userId?: number;
  role?: string;
}

export const workflowRepairHandler = async (payload: WorkflowRepairJobPayload): Promise<void> => {
  const { moduleCode, entityType, entityId, userId, role } = payload;
  if (!moduleCode || !entityType || !entityId) {
    console.warn('[workflowRepairHandler] Missing required fields in payload:', payload);
    return;
  }

  const result = await workflowRepairService.repairWorkflow({
    moduleCode,
    entityType,
    entityId,
    userId,
    role,
  });

  if (result.isFailure) {
    console.error(`[workflowRepairHandler] Repair failed for ${entityType}/${entityId}:`, result.error);
    throw new Error(String(result.error));
  }

  console.log(`[workflowRepairHandler] Repair completed for ${entityType}/${entityId}:`, result.value);
};
