import { z } from 'zod'

export const WorkflowInboxQuerySchema = z.object({
  status: z.string().optional().default('PENDING'),
  task_type: z.string().optional(),
  taskType: z.string().optional(),
  search: z.string().trim().max(100, 'validation.max_length_exceeded').optional(),
  page: z.coerce.number().int('validation.integer').min(1, 'validation.positive_number').optional().default(1),
  page_size: z.coerce.number().int('validation.integer').min(1, 'validation.positive_number').max(100, 'validation.max_limit_exceeded').optional(),
  pageSize: z.coerce.number().int('validation.integer').min(1, 'validation.positive_number').max(100, 'validation.max_limit_exceeded').optional(),
  sort_by: z.enum(['entry_ts', 'due_at', 'task_label', 'status', 'task_type']).optional().default('entry_ts'),
  sortBy: z.enum(['entry_ts', 'due_at', 'task_label', 'status', 'task_type']).optional(),
  sort_order: z.enum(['asc', 'desc']).optional().default('desc'),
  sortOrder: z.enum(['asc', 'desc']).optional(),
  scope: z.enum(['my', 'all']).optional().default('my'),
}).transform((data) => ({
  status: data.status,
  taskType: data.taskType ?? data.task_type,
  search: data.search,
  page: data.page,
  pageSize: data.pageSize ?? data.page_size ?? 10,
  sortBy: data.sortBy ?? data.sort_by,
  sortOrder: data.sortOrder ?? data.sort_order,
  scope: data.scope,
}))

export type WorkflowInboxQueryInput = z.infer<typeof WorkflowInboxQuerySchema>

export const CompleteWorkflowTaskSchema = z.object({
  taskId: z.string().min(1, 'validation.required'),
  remarks: z.string().trim().max(2000, 'validation.max_length_exceeded').optional(),
  decision: z.enum(['APPROVED', 'REJECTED', 'QUERY_RAISED', 'SIGNED', 'COMPLETED']).optional(),
  metadata: z.record(z.string(), z.unknown()).optional(),
})

export type CompleteWorkflowTaskInput = z.infer<typeof CompleteWorkflowTaskSchema>

