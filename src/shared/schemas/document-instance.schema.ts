import { z } from 'zod'

/**
 * Validation schema for listing document instances query parameters.
 * Follows .agents/rules/validation.md (Server + Client single source of truth).
 */
export const getDocumentInstancesQuerySchema = z.object({
  template_code: z.string().min(1, 'validation.required'),
  application_id: z.string().optional(),
  context_id: z.string().optional(),
})

export type GetDocumentInstancesQueryInput = z.infer<typeof getDocumentInstancesQuerySchema>

export const getDocumentInstanceStatusQuerySchema = z.object({
  document_instance_id: z.string().trim().min(1, 'validation.required'),
  application_id: z.string().trim().min(1, 'validation.required'),
}).strict()

export type GetDocumentInstanceStatusQueryInput = z.infer<typeof getDocumentInstanceStatusQuerySchema>
