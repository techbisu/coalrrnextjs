/**
 * Resettlement Colony Validation Schema — Shared Client & Server
 * Per AGENTS.md validation.md: Single source of truth using Zod.
 * Translation keys used for all validation error messages.
 */
import { z } from 'zod';

export const CreateColonySchema = z.object({
  colony_code: z
    .string({ message: 'validation.required' })
    .min(1, 'validation.required')
    .min(3, 'validation.colony_code_min_length')
    .max(30, 'validation.colony_code_max_length')
    .regex(/^[A-Z0-9_-]+$/, 'validation.invalid_colony_code'),

  colony_name: z
    .string({ message: 'validation.required' })
    .min(1, 'validation.required')
    .min(3, 'validation.colony_name_min_length')
    .max(100, 'validation.colony_name_max_length'),

  proj_cd: z
    .string({ message: 'validation.required' })
    .min(1, 'validation.required'),

  mouza_lgd: z.union([
    z
      .number({ message: 'validation.required' })
      .int('validation.integer')
      .min(1, 'validation.positive_integer'),
    z
      .string({ message: 'validation.required' })
      .trim()
      .min(1, 'validation.required')
      .regex(/^[1-9]\d*$/, 'validation.positive_integer')
      .transform((val) => parseInt(val, 10)),
  ]),

  total_plots: z
    .number({ message: 'validation.required' })
    .int('validation.integer')
    .min(1, 'validation.min_plots')
    .max(2000, 'validation.max_plots')
    .default(50),

  is_urban: z.boolean().default(false),
});

export type CreateColonyInput = z.input<typeof CreateColonySchema>;
export type CreateColonyOutput = z.output<typeof CreateColonySchema>;

export const PopulateResettlementCandidatesSchema = z.object({
  payroll_id: z.string().trim().min(1, 'validation.required'),
  proposal_id: z.string().uuid('validation.invalid_uuid').optional(),
  proj_cd: z.string().trim().min(1, 'validation.required').optional(),
  award_no: z.string().trim().min(1, 'validation.required').optional(),
  actor_id: z.string().trim().optional(),
});

export type PopulateResettlementCandidatesInput = z.input<
  typeof PopulateResettlementCandidatesSchema
>;

export const GetEligibleColonyPafsSchema = z.object({
  colony_code: z.string().trim().min(1, 'validation.required'),
  search: z.string().trim().max(120).optional(),
});

export type GetEligibleColonyPafsInput = z.input<typeof GetEligibleColonyPafsSchema>;

export const AdvanceColonyWorkflowSchema = z
  .object({
    action: z.string({ message: 'validation.required' }).trim().min(1, 'validation.required'),
    toState: z.string({ message: 'validation.required' }).trim().min(1, 'validation.required'),
    justification: z
      .string({ message: 'validation.required' })
      .trim()
      .min(20, 'validation.justification_min_20_chars'),
    recommendation: z.string().trim().optional(),
    meta: z.record(z.string(), z.unknown()).optional(),
    processId: z.string().trim().optional(),
  })
  .strict();

export type AdvanceColonyWorkflowInput = z.input<typeof AdvanceColonyWorkflowSchema>;

export const CertifyColonyAmenitiesSchema = z
  .object({
    remarks: z.string().trim().max(500).optional(),
    certificate_ref: z.string().trim().max(120).optional(),
    proof_file_id: z.string().trim().optional(),
  })
  .strict();

export type CertifyColonyAmenitiesInput = z.input<typeof CertifyColonyAmenitiesSchema>;

export {
  AdvanceRnrAllotmentSchema,
  type AdvanceRnrAllotmentInput,
  type AdvanceRnrAllotmentOutput,
} from './rnr-payroll.schema';

