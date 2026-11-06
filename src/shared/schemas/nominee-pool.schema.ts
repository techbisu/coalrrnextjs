import { z } from 'zod';
import { Decimal } from 'decimal.js';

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

export const ContributionPledgeItemSchema = z.object({
  share_reg_id: z.string().min(1, 'validation.required'),
  share_acres: z.union([z.string(), z.number(), z.instanceof(Decimal)]).refine((val) => {
    try {
      const d = new Decimal(val.toString());
      return !d.isNaN() && d.gt(0);
    } catch {
      return false;
    }
  }, 'validation.positive_number'),
  owner_id: z.string().uuid('validation.invalid_uuid').optional(),
  plot_id: z.string().optional(),
  form_i_claim_id: z.string().uuid('validation.invalid_uuid').optional(),
});

export type ContributionPledgeItem = z.infer<typeof ContributionPledgeItemSchema>;

export const CreateNomineePoolSchema = z.object({
  nominee_name: z.string().min(1, 'validation.required'),
  nominee_pan: z.string().optional(),
  nominee_pan_hash: z.string().optional(),
  nominee_dob: z.string().optional(),
  nominee_age: z.number().int().min(1, 'validation.positive_number').optional(),
  relationship_with_landloser: z.string().min(1, 'validation.required'),
  proj_cd: z.string().min(1, 'validation.required'),
  owner_id: z.string().uuid('validation.invalid_uuid').optional(),
  contributions: z.array(ContributionPledgeItemSchema).min(1, 'validation.required'),
}).refine((data) => Boolean(data.nominee_pan || data.nominee_pan_hash), {
  message: 'validation.required',
  path: ['nominee_pan'],
});

export type CreateNomineePoolInput = z.infer<typeof CreateNomineePoolSchema>;

export const VerifyNomineePoolSchema = z.object({
  remarks: z.string().optional(),
});

export type VerifyNomineePoolInput = z.infer<typeof VerifyNomineePoolSchema>;

export const NomineePoolQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(10),
  status: z.string().optional(),
  proj_cd: z.string().optional(),
  search: z.string().optional(),
});

export type NomineePoolQueryInput = z.infer<typeof NomineePoolQuerySchema>;

export { AppointNomineeSchema, type AppointNomineeInput } from './employment-application.schema';
