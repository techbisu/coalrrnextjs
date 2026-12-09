/**
 * Proposal Validation Schema — Shared between Client & Server
 * Per AGENTS.md validation.md rule: Single source of truth for validation rules using Zod.
 */
import { z } from 'zod';

export const CreateProposalSchema = z.object({
  proj_cd: z.string().optional(),
  project_id: z.string().optional(),
  area_cd: z.string().optional(),
  area_office: z.string().optional(),
  mine_cd: z.string().optional(),
  colliery_code: z.string().optional(),
  acq_mode_id: z.number().positive('validation.required'),
  proposal_no: z.string().optional(),
  proposal_dt: z.string().optional(),
  proposal_title: z.string().optional(),
  description: z.string().optional(),
  adjacent_colliery: z.string().optional(),
  adjacent_collieries: z.array(z.string()).optional(),
  notification_date: z.string().optional(),
  proposal_type: z.enum(['STANDARD_LAP', 'DRAFT_PR_CHECKLIST_1_4']).default('STANDARD_LAP'),
  purpose_justification: z.string().optional(),
  
  // Per-Acre Compensation Rates (INR/Acre) - Must be > 0 for STANDARD_LAP
  rate_tenancy_land_with_emp: z.number().nonnegative('validation.positive_number').default(0),
  rate_tenancy_land_no_emp: z.number().nonnegative('validation.positive_number').default(0),
  rate_govt_land: z.number().nonnegative('validation.positive_number').default(0),
  rate_forest_land: z.number().nonnegative('validation.positive_number').default(0),
  
  // Employment & SOP Flags
  employment_proposed_count: z.number().int().nonnegative('validation.positive_number').default(0),
  employment_system: z.enum(['PACKAGE_DEAL', 'TAGGED', 'NONE']).default('PACKAGE_DEAL'),
  has_debottar_land: z.boolean().default(false),
  has_tribal_land: z.boolean().default(false),
  has_forest_land: z.boolean().default(false),
  has_disputed_land: z.boolean().default(false),
  has_formal_negotiation: z.boolean().default(false),
}).refine((data) => {
  // For STANDARD_LAP, at least one rate must be > 0
  if (data.proposal_type === 'STANDARD_LAP') {
    return data.rate_tenancy_land_with_emp > 0 ||
           data.rate_tenancy_land_no_emp > 0 ||
           data.rate_govt_land > 0 ||
           data.rate_forest_land > 0
  }
  return true
}, {
  message: 'At least one compensation rate must be greater than 0 for Standard LAP proposals',
  path: ['rate_tenancy_land_with_emp']
})

export type CreateProposalInput = z.infer<typeof CreateProposalSchema>;

export const UpdateAdjacentMinesSchema = z.object({
  adjacent_collieries: z.array(z.string().trim().min(1, 'validation.required')),
}).strict();

export type UpdateAdjacentMinesInput = z.infer<typeof UpdateAdjacentMinesSchema>;

export const UpdateProposalSchema = z.object({
  proposal_title: z.string().trim().min(1, 'validation.required').max(500, 'validation.max_length').optional(),
  proposalTitle: z.string().trim().min(1, 'validation.required').max(500, 'validation.max_length').optional(),
  description: z.string().optional(),
  area_office: z.string().trim().min(1, 'validation.required').optional(),
  adjacent_collieries: z.array(z.string().trim().min(1, 'validation.required')).optional(),
  notification_date: z.string().datetime({ message: 'validation.invalid_date' }).optional(),
  rate_tenancy_land_with_emp: z.number().nonnegative('validation.positive_number').optional(),
  rate_tenancy_land_no_emp: z.number().nonnegative('validation.positive_number').optional(),
  rate_govt_land: z.number().nonnegative('validation.positive_number').optional(),
  rate_forest_land: z.number().nonnegative('validation.positive_number').optional(),
}).strict().refine(
  (data) => Object.values(data).some((v) => v !== undefined),
  { message: 'validation.at_least_one_field' }
);

export type UpdateProposalInput = z.infer<typeof UpdateProposalSchema>;

export const PlotScheduleLandTypeSchema = z.object({
  schedule_id: z.string(),
  landt_id: z.number().positive(),
  area: z.number().positive()
    .max(99999999.9999, 'Value exceeds database limit (12, 4).')
    .refine(val => /^\d+(\.\d{1,4})?$/.test(val.toString()), 'Maximum 4 decimal places allowed.'),
  area_to_acquire: z.number().positive()
    .max(99999999.9999, 'Value exceeds database limit (12, 4).')
    .refine(val => /^\d+(\.\d{1,4})?$/.test(val.toString()), 'Maximum 4 decimal places allowed.'),
});

export const InitiateProposalSchema = z.object({
  proposal: z.object({
    proposal_no: z.string().min(1, 'Proposal number is required'),
    proposal_dt: z.string().transform(str => new Date(str)),
    mine_cd: z.string().min(1, 'Mine code is required'),
    area_cd: z.string().min(1, 'Area code is required'),
    proj_cd: z.string().min(1, 'Project code is required'),
    acq_mode_id: z.number().positive('Acquisition mode ID must be positive'),
    purpose_justification: z.string().min(10, 'Justification must be at least 10 characters'),
    is_within_pr_limit: z.boolean(),
    requires_board_approval: z.boolean(),
    entry_by: z.string(),
  }),
});
export type InitiateProposalInput = z.infer<typeof InitiateProposalSchema>;

export const UpdateProposalRatesSchema = z.object({
  rate_tenancy_land_with_emp: z.number().nonnegative('validation.positive_number').optional(),
  rate_tenancy_land_no_emp: z.number().nonnegative('validation.positive_number').optional(),
  rate_govt_land: z.number().nonnegative('validation.positive_number').optional(),
  rate_forest_land: z.number().nonnegative('validation.positive_number').optional(),
});

export type UpdateProposalRatesInput = z.infer<typeof UpdateProposalRatesSchema>

export const SpecialLandFlagsSchema = z.object({
  has_debottar_land: z.boolean().optional(),
  has_tribal_land: z.boolean().optional(),
  has_forest_land: z.boolean().optional(),
  has_disputed_land: z.boolean().optional(),
  has_formal_negotiation: z.boolean().optional(),
})

export type SpecialLandFlagsInput = z.infer<typeof SpecialLandFlagsSchema>;
