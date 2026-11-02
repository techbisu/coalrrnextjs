import {
  IWorkflowTaskRepository,
  InboxFilterDto,
  PaginatedWorkflowTasksDto,
  InboxStatsDto,
  WorkflowTaskItemDto,
} from '@/domain/repositories/IWorkflowTaskRepository'

/**
 * PrismaWorkflowTaskRepository (Decommissioned Legacy Adapter)
 *
 * The legacy public.workflow_task table has been dropped in M81 (Phase 7 Wave 6).
 * All workflow task and process inspection now routes through the single-writer
 * workflow spine (public.process and GetInboxUseCase).
 *
 * This repository is maintained as a safe no-op stub for backward compatibility.
 */
export class PrismaWorkflowTaskRepository implements IWorkflowTaskRepository {
  async findTasks(filter: InboxFilterDto): Promise<PaginatedWorkflowTasksDto> {
    const page = Math.max(1, filter.page ?? 1)
    const pageSize = Math.max(1, Math.min(100, filter.pageSize ?? 10))
    return {
      items: [],
      total: 0,
      page,
      pageSize,
      totalPages: 0,
    }
  }

  async getInboxStats(_filter?: Pick<InboxFilterDto, 'userId' | 'roles' | 'scope'>): Promise<InboxStatsDto> {
    return {
      byStatus: {},
      byType: {},
      totalPending: 0,
      totalCompleted: 0,
    }
  }

  async findById(_taskId: string): Promise<WorkflowTaskItemDto | null> {
    return null
  }

  async getDistinctRolesForPhase(_processInstanceId: string, _phaseCode: string): Promise<string[]> {
    return []
  }
}
