/**
 * R&R Asset Payroll Validation Schemas — Shared Client & Server
 * Per AGENTS.md validation.md: Single source of truth using Zod.
 * Translation keys used for all validation errors.
 */
import { z } from 'zod';
import { rnrConfig } from '@/core/config/rnr.config';

/**
 * Canonical R&R payroll state enum — DERIVED from rnrConfig.payrollStates
 * (the DB-seeded RNR_PAYROLL machine), never hand-listed (CR4 / M7-9).
 * Legacy M37 vocabulary (Submitted/UnderReview/Approved/Returned/Cancelled/
 * Published) is intentionally rejected: those states violate the
 * rnr.payroll.state CHECK constraint and would bypass the stage machine.
 */
export const RnrPayrollStateEnum = z.enum(rnrConfig.payrollStateValues);

export type RnrPayrollState = z.infer<typeof RnrPayrollStateEnum>;

export const RnrLineKindEnum = z.enum([
  'ASSET',
  'SHIFTING',
  'SUBSISTENCE',
  'VULNERABLE',
  'HOUSE_CASH_IN_LIEU',
  'CATTLE_SHED',
  'ANNUITY_CONVERSION',
]);

export type RnrLineKind = z.infer<typeof RnrLineKindEnum>;

export const RnrVulnerabilityFlagEnum = z.enum([
  'FEMALE_HEADED',
  'DISABLED_MEMBER',
  'SC_ST',
  'BPL',
]);

export type RnrVulnerabilityFlag = z.infer<typeof RnrVulnerabilityFlagEnum>;

export const CreateRnrPayrollSchema = z.object({
  proposal_id: z.string().uuid('validation.invalid_uuid'),
  payroll_code: z.string().optional(),
  is_rfctlarr_mode: z.boolean().optional().nullable(),
  acq_mode_id: z.number().int().positive('validation.required').optional().nullable(),
  meta: z.string().optional().nullable(),
});

export type CreateRnrPayrollInput = z.input<typeof CreateRnrPayrollSchema>;
export type CreateRnrPayrollOutput = z.output<typeof CreateRnrPayrollSchema>;

export const AddRnrLineSchema = z.object({
  payroll_id: z.string().min(1, 'validation.required'),
  line_kind: RnrLineKindEnum.default('ASSET'),
  paf_id: z.string().optional(),
  paf_asset_id: z.string().optional().nullable(),
  payee_name: z.string().optional(),
  beneficiary_name: z.string().optional(),
  entitlement_type: z.string().optional(),
  payee_pan: z.string().optional().nullable(),
  payee_pan_hash: z.string().length(64, 'validation.invalid_hash').optional().nullable(),
  payee_pan_last4: z.string().length(4, 'validation.invalid_pan_last4').optional().nullable(),
  quantity: z.union([z.number(), z.string()]).optional().default(1),
  unit: z.string().optional().default('unit'),
  sor_rate_code: z.string().optional().nullable(),
  rate_per_unit: z.union([z.number(), z.string()]).optional().nullable(),
  expert_amount: z.union([z.number(), z.string()]).optional().nullable(),
  valuation_amount: z.union([z.number(), z.string()]).optional().nullable(),
  pwd_rate_reference: z.string().optional().nullable(),
  valuation_cert_file_ids: z.array(z.string()).default([]),
  vulnerability_flag: RnrVulnerabilityFlagEnum.optional().nullable(),
}).superRefine((data, ctx) => {
  if (!data.payee_name && !data.beneficiary_name) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: 'validation.required',
      path: ['payee_name'],
    });
  }
  if (data.line_kind === 'ASSET' && (!data.paf_asset_id || data.paf_asset_id.trim() === '')) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: 'validation.asset_id_required',
      path: ['paf_asset_id'],
    });
  }
  if (data.line_kind !== 'ASSET' && data.paf_asset_id) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: 'validation.asset_id_forbidden_for_family_line',
      path: ['paf_asset_id'],
    });
  }
});

export type AddRnrLineInput = z.input<typeof AddRnrLineSchema>;
export type AddRnrLineOutput = z.output<typeof AddRnrLineSchema>;

export const UpdateRnrPayrollLineSchema = z.object({
  payroll_id: z.string().min(1, 'validation.required'),
  lineId: z.string().min(1, 'validation.required'),
  beneficiary_name: z.string().optional(),
  entitlement_type: z.string().optional(),
  valuation_amount: z.union([z.number(), z.string()]).optional(),
  pwd_rate_reference: z.string().optional().nullable(),
  formula_snapshot: z.string().optional(),
});

export type UpdateRnrPayrollLineInput = z.input<typeof UpdateRnrPayrollLineSchema>;
export type UpdateRnrPayrollLineOutput = z.output<typeof UpdateRnrPayrollLineSchema>;

export const UpdateRnrPayrollStateSchema = z.object({
  id: z.string().min(1, 'validation.required').optional(),
  state: RnrPayrollStateEnum,
  reason: z.string().optional().nullable(),
  rr_award_no: z.string().optional().nullable(),
});

export type UpdateRnrPayrollStateInput = z.input<typeof UpdateRnrPayrollStateSchema>;
export type UpdateRnrPayrollStateOutput = z.output<typeof UpdateRnrPayrollStateSchema>;

export const PublishRnrAwardSchema = z.object({
  payroll_id: z.string().min(1, 'validation.required'),
  published_by: z.string().min(1, 'validation.required'),
  website_url: z.string().url('validation.invalid_url').optional().nullable(),
  village_pasting_confirmed: z.boolean().default(false),
});

export type PublishRnrAwardInput = z.input<typeof PublishRnrAwardSchema>;
export type PublishRnrAwardOutput = z.output<typeof PublishRnrAwardSchema>;

export const PopulateRnrPayrollLinesSchema = z.object({
  payroll_id: z.string().min(1, 'validation.required'),
});

export type PopulateRnrPayrollLinesInput = z.input<typeof PopulateRnrPayrollLinesSchema>;
export type PopulateRnrPayrollLinesOutput = z.output<typeof PopulateRnrPayrollLinesSchema>;

export const ColonyPlotAllotmentSchema = z.object({
  paf_id: z.string().min(1, 'validation.required'),
  colony_code: z.string().min(1, 'validation.required'),
  plot_no: z.string().min(1, 'validation.required').optional(),
  allotted_by: z.string().optional(),
  year: z.number().int().optional(),
});

export type ColonyPlotAllotmentInput = z.input<typeof ColonyPlotAllotmentSchema>;
export type ColonyPlotAllotmentOutput = z.output<typeof ColonyPlotAllotmentSchema>;

export const AdvanceRnrAllotmentSchema = z
  .object({
    action: z.string({ message: 'validation.required' }).trim().min(1, 'validation.required'),
    toState: z.string({ message: 'validation.required' }).trim().min(1, 'validation.required'),
    justification: z
      .string({ message: 'validation.required' })
      .trim()
      .min(20, 'validation.min_20_chars'),
    recommendation: z.string().trim().max(1000).optional(),
    colony_code: z.string().trim().optional(),
    plot_no: z.string().trim().optional(),
    deed_reg_no: z.string().trim().max(100).optional(),
    deed_reg_date: z.string().trim().optional(),
    meta: z.record(z.string(), z.unknown()).optional(),
    processId: z.string().trim().optional(),
  })
  .strict()
  .superRefine((data, ctx) => {
    if (data.toState === 'CLOSED') {
      const topDeed = (data.deed_reg_no ?? '').trim();
      const metaDeed =
        typeof data.meta?.deed_reg_no === 'string' ? data.meta.deed_reg_no.trim() : '';
      if (!topDeed && !metaDeed) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'validation.deed_reg_no_required',
          path: ['deed_reg_no'],
        });
      }
    }
  });

export type AdvanceRnrAllotmentInput = z.input<typeof AdvanceRnrAllotmentSchema>;
export type AdvanceRnrAllotmentOutput = z.output<typeof AdvanceRnrAllotmentSchema>;
