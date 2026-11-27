import { z } from 'zod'

export const GRIEVANCE_GROUNDS = [
  'BOUNDARY_DISPUTE',
  'SHARE_TITLE_DISPUTE',
  'VALUATION_COMPENSATION',
  'RECORD_OMISSION',
] as const

export type GrievanceGround = (typeof GRIEVANCE_GROUNDS)[number]

export const GRIEVANCE_TIERS = [
  'COLLIERY',
  'AREA',
  'HQ',
  'TRIBUNAL',
] as const

export type GrievanceTier = (typeof GRIEVANCE_TIERS)[number]

export const submitGrievanceSchema = z.object({
  grounds: z.enum(GRIEVANCE_GROUNDS),
  tier: z.enum(GRIEVANCE_TIERS),
  claim_id: z.string().trim().optional().nullable(),
  form_i_claim_plot_id: z.string().trim().max(36).optional().nullable(),
  publication_id: z.string().uuid().optional().nullable(),
  description: z.string().trim().min(10, { message: 'validation.grievance.description_min' }).max(2000, { message: 'validation.grievance.description_max' }),
  document_url: z.string().trim().url({ message: 'validation.grievance.invalid_document_url' }).optional().nullable(),
})

export type SubmitGrievanceInput = z.infer<typeof submitGrievanceSchema>

export const updateGrievanceStatusSchema = z.object({
  capa_status: z.enum(['OPEN', 'UNDER_REVIEW', 'ESCALATED', 'RESOLVED', 'REJECTED', 'WITHDRAWN'] as const),
  resolution_type: z.enum(['CORRECTION', 'REVALUATION', 'REJECTION', 'MUTATION', 'ESCALATED'] as const).optional().nullable(),
  resolution_note: z.string().trim().max(2000).optional().nullable(),
})

export type UpdateGrievanceStatusInput = z.infer<typeof updateGrievanceStatusSchema>

