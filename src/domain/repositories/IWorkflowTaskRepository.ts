export type WorkflowTaskType = 'SIGNATURE' | 'CHECKLIST' | 'DATA_ENTRY' | 'REVIEW' | 'APPROVAL' | string
export type WorkflowTaskStatus = 'PENDING' | 'COMPLETED' | 'SKIPPED' | 'CANCELLED' | string

export interface WorkflowTaskProcessInstanceSummary {
  id: string
  entity_type: string
  entity_id: string
  current_phase: string
  status: string
  business_context?: any
  process_definition?: {
    id: string
    process_code: string
    name: string
    module_code: string
  } | null
}

export interface WorkflowTaskProposalSummary {
  proposal_id: string
  proposal_no: string
  proj_cd: string
  project_name?: string | null
}

export interface WorkflowTaskItemDto {
  id: string
  workflow_task_id: string
  process_instance_id: string
  task_type: WorkflowTaskType
  assigned_user_id: number | null
  assigned_role: string | null
  assignment_scope: any
  status: WorkflowTaskStatus
  due_at: string | null
  started_at: string | null
  completed_at: string | null
  completed_by: number | null
  phase_code: string
  task_label: string
  is_blocking: boolean
  metadata_json: any
  justification: string | null
  entry_ts: string
  updt_ts: string
  process_instance?: WorkflowTaskProcessInstanceSummary | null
  proposal?: WorkflowTaskProposalSummary | null
}

export interface InboxFilterDto {
  userId?: number
  roles?: string[]
  status?: string
  taskType?: string
  search?: string
  page?: number
  pageSize?: number
  sortBy?: 'entry_ts' | 'due_at' | 'task_label' | 'status' | 'task_type'
  sortOrder?: 'asc' | 'desc'
  scope?: 'my' | 'all'
}

export interface InboxStatsDto {
  totalPending: number
  totalCompleted: number
  byType: Record<string, number>
  byStatus: Record<string, number>
}

export interface PaginatedWorkflowTasksDto {
  items: WorkflowTaskItemDto[]
  total: number
  page: number
  pageSize: number
  totalPages: number
}

export interface IWorkflowTaskRepository {
  findTasks(filter: InboxFilterDto): Promise<PaginatedWorkflowTasksDto>
  getInboxStats(filter?: Pick<InboxFilterDto, 'userId' | 'roles' | 'scope'>): Promise<InboxStatsDto>
  findById(taskId: string): Promise<WorkflowTaskItemDto | null>
  getDistinctRolesForPhase(processInstanceId: string, phaseCode: string): Promise<string[]>
}
