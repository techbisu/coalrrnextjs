import { z } from 'zod';

export const AddContributionSchema = z.object({
  nominee_pan_hash: z.string().min(1, 'validation.required'),
  nominee_name: z.string().min(1, 'validation.required'),
  share_reg_id: z.string().min(1, 'validation.required'),
  form_i_claim_id: z.string().uuid('validation.invalid_uuid').optional(),
  proj_cd: z.string().min(1, 'validation.required').optional(),
  share_acres: z.string().min(1, 'validation.required').refine((val) => {
    const num = parseFloat(val);
    return !isNaN(num) && num > 0;
  }, 'validation.positive_number'),
  relationship: z.string().optional(),
  pool_id: z.string().uuid('validation.invalid_uuid').optional(),
});

export const RevokeContributionSchema = z.object({
  contribution_id: z.string().uuid('validation.invalid_uuid'),
  reason: z.string().min(1, 'validation.required'),
});

export const CheckEligibilitySchema = z.object({
  pool_id: z.string().uuid('validation.invalid_uuid'),
});

export const InternalNominateSchema = z.object({
  share_reg_id: z.string().min(1, 'validation.required'),
  nominee_pan_hash: z.string().min(1, 'validation.required'),
  nominee_name: z.string().min(1, 'validation.required'),
  proj_cd: z.string().min(1, 'validation.required').optional(),
  relationship: z.string().optional(),
});

export { AppointNomineeSchema, type AppointNomineeInput } from './employment-application.schema';

