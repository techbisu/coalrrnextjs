/**
 * src/shared/schemas/workflow-action.schema.ts
 *
 * Single Source of Truth Zod schema for workflow routing actions (BR-29, DEC-40).
 * Enforces mandatory >=20 non-whitespace character justifications across all actions.
 */

import { z } from 'zod'

export const WORKFLOW_ACTION_TYPES = [
  'FORWARD',
  'RETURN',
  'CLAIM',
  'UNCLAIM',
  'REQUEST_REVIEW',
  'ADVISORY_RESPONSE',
] as const

export type WorkflowActionType = (typeof WORKFLOW_ACTION_TYPES)[number]

export const WorkflowActionSchema = z.object({
  processId: z.string().uuid('validation.invalid_uuid'),
  action: z.enum(WORKFLOW_ACTION_TYPES, {
    message: 'validation.invalid_workflow_action',
  }),
  toState: z.string().min(1, 'validation.required'),
  targetUserId: z.number().positive('validation.positive_number').optional(),
  targetRole: z.string().optional(),
  comments: z.string().trim().min(20, 'validation.workflow_justification_min_20_chars'),
  supportingFileId: z.string().uuid('validation.invalid_uuid').optional().or(z.literal('')),
  supportingFileIds: z.array(z.string().uuid('validation.invalid_uuid')).optional(),
  attachmentFileIds: z.array(z.string()).optional(),
  attachments: z.array(z.record(z.string(), z.unknown())).optional(),
})

export type WorkflowActionInput = z.infer<typeof WorkflowActionSchema>
