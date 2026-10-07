import { IUseCase, Result, Ok, Fail } from '@/core'
import {
  IWorkflowTaskRepository,
  InboxFilterDto,
  PaginatedWorkflowTasksDto,
  InboxStatsDto,
} from '@/domain/repositories/IWorkflowTaskRepository'

export interface GetWorkflowInboxRequest {
  filter: InboxFilterDto
}

export interface GetWorkflowInboxResponse extends PaginatedWorkflowTasksDto {
  stats: InboxStatsDto
}

export class GetWorkflowInboxUseCase implements IUseCase<GetWorkflowInboxRequest, GetWorkflowInboxResponse> {
  constructor(private readonly workflowTaskRepository: IWorkflowTaskRepository) {}

  async execute(request: GetWorkflowInboxRequest): Promise<Result<GetWorkflowInboxResponse>> {
    try {
      const [paginatedTasks, stats] = await Promise.all([
        this.workflowTaskRepository.findTasks(request.filter),
        this.workflowTaskRepository.getInboxStats({
          userId: request.filter.userId,
          roles: request.filter.roles,
          scope: request.filter.scope,
        }),
      ])

      return Ok({
        ...paginatedTasks,
        stats,
      })
    } catch (error: any) {
      console.error('GetWorkflowInboxUseCase error:', error)
      return Fail(error.message ?? 'Failed to retrieve workflow inbox')
    }
  }
}
