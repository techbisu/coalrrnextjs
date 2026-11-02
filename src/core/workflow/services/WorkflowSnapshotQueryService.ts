import 'server-only';
import { normalizeModuleCode, normalizeCheckableEntityType } from '@/core/config/module-codes.config';
import { workflowFallbackSnapshotService } from './WorkflowFallbackSnapshotService';
import type { WorkflowSnapshot } from '../types/snapshot.types';

export class WorkflowSnapshotQueryService {
  async getSnapshot(
    moduleCode: string,
    entityType: string,
    entityId: string,
    context: {
      userId?: number;
      userName?: string;
      userEmail?: string;
      role?: string;
      user?: any;
    },
    options?: {
      allowRepair?: boolean;
    }
  ): Promise<WorkflowSnapshot> {
    const canonicalModule = normalizeModuleCode(moduleCode);
    const canonicalEntityType = normalizeCheckableEntityType(entityType);

    if (options?.allowRepair) {
      const { workflowRepairService } = await import('./WorkflowRepairService');
      await workflowRepairService.repairWorkflow({
        moduleCode: canonicalModule,
        entityType: canonicalEntityType,
        entityId,
        userId: context.userId,
        role: context.role,
      });
    }

    return workflowFallbackSnapshotService.buildEntityFallbackSnapshot(
      canonicalModule,
      canonicalEntityType,
      entityId,
      context
    );
  }
}

export const workflowSnapshotQueryService = new WorkflowSnapshotQueryService();
