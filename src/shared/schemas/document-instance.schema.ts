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
