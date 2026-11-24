/**
 * src/shared/schemas/workflow-spine.schema.ts
 *
 * Zod validation schemas for Workflow Spine endpoints (DEC-40, BR-29, BR-30).
 */

import { z } from 'zod'

export const GetProcessQuerySchema = z
  .object({
    processId: z.string().optional(),
    entityType: z.string().optional(),
    entityId: z.string().optional(),
    flowCode: z.string().optional(),
  })
  .strict()

export const CreateProcessSchema = z
  .object({
    entityType: z.string().min(1, 'validation.required'),
    entityId: z.string().min(1, 'validation.required'),
    flowCode: z.string().min(1, 'validation.required'),
    initialState: z.string().optional(),
  })
  .strict()

export const GetAvailableRoutesQuerySchema = z
  .object({
    processId: z.string().optional(),
    entityType: z.string().optional(),
    entityId: z.string().optional(),
    flowCode: z.string().optional(),
  })
  .strict()

export const ExecuteRouteSchema = z
  .object({
    processId: z.string().min(1, 'validation.required'),
    action: z.string().min(1, 'validation.required'),
    toState: z.string().min(1, 'validation.required'),
    justification: z
      .string()
      .min(20, 'validation.justification_min_20_chars')
      .refine((val) => val.trim().length >= 20, {
        message: 'validation.justification_min_20_non_whitespace',
      }),
    recommendation: z.string().nullable().optional(),
    inReplyTo: z.string().nullable().optional(),
    meta: z.record(z.string(), z.unknown()).optional(),
    attachmentFileIds: z.array(z.string()).optional(),
    attachments: z.array(z.any()).optional(),
    tasksCompleted: z.array(z.any()).optional(),
  })
  .strict()

export const CheckReadinessQuerySchema = z
  .object({
    processId: z.string().optional(),
    entityType: z.string().optional(),
    entityId: z.string().optional(),
    flowCode: z.string().optional(),
  })
  .strict()

export const SpineInboxQuerySchema = z
  .object({
    page: z.coerce.number().int().min(1).default(1),
    pageSize: z.coerce.number().int().min(1).max(100).default(20),
    moduleCode: z.string().optional(),
    state: z.string().optional(),
    claimedOnly: z.coerce.boolean().optional(),
  })
  .strict()

export const ClaimProcessSchema = z
  .object({
    processId: z.string().min(1, 'validation.required'),
    action: z.enum(['CLAIM', 'RELEASE']),
  })
  .strict()


export const WorkflowHistoryQuerySchema = z
  .object({
    processId: z.string().optional(),
    entityType: z.string().optional(),
    entityId: z.string().optional(),
    flowCode: z.string().optional(),
  })
  .strict()

export type CreateProcessInput = z.infer<typeof CreateProcessSchema>
export type ExecuteRouteInput = z.infer<typeof ExecuteRouteSchema>
export type ClaimProcessInput = z.infer<typeof ClaimProcessSchema>
export type SpineInboxQueryInput = z.infer<typeof SpineInboxQuerySchema>
