/**
 * Compensation Payroll Validation Schemas — Shared Client & Server
 * Per AGENTS.md validation.md: Single source of truth using Zod.
 *
 * Two-way validation contract: UI forms parse with these schemas BEFORE submit
 * (inline field errors) and use cases parse again server-side (single source of
 * truth). `flattenZodErrors` produces `{ fieldName: messageKey }` maps for the
 * inline rendering.
 */
import { z } from 'zod';

// ─── Statutory constants (no magic numbers — AGENTS.md config-management) ────

/** RFCTLARR 2013 First Schedule: Multiplication Factor 1.0 (urban) – 2.0 (rural). */
export const MULTIPLICATION_FACTOR_MIN = 1.0;
export const MULTIPLICATION_FACTOR_MAX = 2.0;

/** Masked PAN display length (Income Tax PAN last-4 digits). */
export const PAN_LAST4_LENGTH = 4;

export const MULTIPLICATION_FACTOR_MESSAGE =
  'Multiplication factor must be between 1.0 and 2.0 per RFCTLARR 2013 First Schedule';

const MF_STATUTORY_RANGE_MESSAGE =
  'Multiplication factor must be between 1.0 and 2.0 per RFCTLARR 2013 First Schedule';

// ─── Enumerations ─────────────────────────────────────────────────────────────

import { WORKFLOW_STATES } from '@/core/workflow/config/workflow-states.config';

export const CompensationPayrollStateEnum = z.enum([
  WORKFLOW_STATES.COMPENSATION_PAYROLL.DRAFTING,
  WORKFLOW_STATES.COMPENSATION_PAYROLL.UNIT_SUBMITTED,
  WORKFLOW_STATES.COMPENSATION_PAYROLL.AREA_VETTING,
  WORKFLOW_STATES.COMPENSATION_PAYROLL.HQ_VETTING,
  WORKFLOW_STATES.COMPENSATION_PAYROLL.DIRECTOR_CONSENT,
  WORKFLOW_STATES.COMPENSATION_PAYROLL.CMD_SANCTION,
  WORKFLOW_STATES.COMPENSATION_PAYROLL.AWARD_PUBLISHED,
  'AWARD_GENERATED',
  'PUBLISHED',
  WORKFLOW_STATES.COMPENSATION_PAYROLL.REJECTED,
]);

export type CompensationPayrollState = z.infer<typeof CompensationPayrollStateEnum>;

export const PayeeTypeEnum = z.enum([
  'INDIVIDUAL',
  'LEGAL_HEIR',
  'TRIBUNAL',
  'GOVERNMENT',
]);

export type PayeeType = z.infer<typeof PayeeTypeEnum>;

// ─── Create Payroll (batch header) ────────────────────────────────────────────

export const CreatePayrollSchema = z.object({
  // Nullable FK: standalone batches (no acquisition proposal) legitimately omit it —
  // never coerce a nil-UUID sentinel into a uuid column.
  proposal_id: z.string().uuid('validation.invalid_uuid').optional().nullable(),
  project_id: z.string().min(1, 'validation.required'),
  acq_mode_id: z.number().int().positive('validation.required'),
  // Statutory 1.0–2.0 bound (RFCTLARR 2013 First Schedule). The wizard spinner's
  // min/max attrs do NOT constrain typed input — only this schema does.
  multiplication_factor: z
    .number()
    .min(MULTIPLICATION_FACTOR_MIN, MULTIPLICATION_FACTOR_MESSAGE)
    .max(MULTIPLICATION_FACTOR_MAX, MULTIPLICATION_FACTOR_MESSAGE)
    .default(1.0), // Statutory 1.0–2.0 bound: RFCTLARR 2013 First Schedule
  is_s14_agreed: z.boolean().default(false),
  meta: z.string().optional(),
});

export type CreatePayrollInput = z.infer<typeof CreatePayrollSchema>;

// ─── Add Payroll Line (payee claim) ───────────────────────────────────────────

export const AddPayrollLineSchema = z.object({
  payroll_id: z.string().min(1, 'validation.required'),
  // Register linkage is OPTIONAL: standalone batches (no acquisition proposal)
  // have no Land Share Register to pick from — demanding share_reg_id would make
  // the statutory "add payee" flow impossible for them (M4 review fix C5 follow-up).
  share_reg_id: z.string().min(1, 'validation.required').optional().nullable(),
  claim_id: z.string().optional().nullable(),
  form_i_claim_plot_id: z.string().optional().nullable(),
  // Owner reference: VARCHAR(64) column; the M38 register emits SYNTHETIC ids
  // (`OWNER_<schedule_id>` / citizen_id_hash) — a uuid() rule would reject every
  // register-sourced line. min(1) matches the real persistence contract.
  owner_id: z.string().min(1, 'validation.required'),
  landowner_name: z.string().optional().nullable(),
  payee_pan_hash: z.string().length(64, 'validation.invalid_hash').optional().nullable(),
  payee_pan_last4: z
    .string()
    .regex(/^\d{4}$/, 'validation.invalid_pan_last4')
    .optional()
    .nullable(),
  payee_type: PayeeTypeEnum.default('INDIVIDUAL'),
  monetary_in_lieu: z.boolean().default(false),
  /** Absentee landlord flag — when true, compensation is routed to escrow (tribunal payee) instead of direct payout */
  absentee_landlord: z.boolean().default(false),
  /** Escrow account / tribunal reference for absentee landlord compensation */
  escrow_account: z.string().optional().nullable(),
  plot_no: z.string().min(1, 'validation.required'),
  khatian_no: z.string().optional().nullable(),
  mouza_lgd: z.number().optional().nullable(),
  own_share_acres: z.number().positive('validation.positive_number'),
  base_market_value: z.number().nonnegative('validation.positive_number'),
  asset_value: z.number().nonnegative('validation.positive_number').default(0),
  // Whole statutory years — the UI input must send integers (step="1").
  years_since_notification: z.number().int().nonnegative('validation.positive_number').default(0),
  escalation_from: z.string().min(1, 'validation.required').optional().nullable(),
  valuation_cert_file_ids: z.array(z.string()).default([]),
});

export type AddPayrollLineInput = z.input<typeof AddPayrollLineSchema>;

// ─── Update Multiplication Factor ─────────────────────────────────────────────

export const UpdatePayrollFactorSchema = z.object({
  multiplication_factor: z
    .number()
    .min(MULTIPLICATION_FACTOR_MIN, MULTIPLICATION_FACTOR_MESSAGE)
    .max(MULTIPLICATION_FACTOR_MAX, MULTIPLICATION_FACTOR_MESSAGE), // RFCTLARR 2013 First Schedule
});

export type UpdatePayrollFactorInput = z.infer<typeof UpdatePayrollFactorSchema>;

export const AntiDuplicationSignSchema = z.object({
  payroll_id: z.string().min(1, 'validation.required'),
  role: z.enum(['SURVEYOR', 'LAND_OFFICER', 'MINE_MANAGER', 'PROJECT_OFFICER']),
  comments: z.string().optional().nullable(),
  signature_date: z.string().min(1, 'validation.required'),
  /** Authenticated principal identity — captured server-side, never from client input. */
  signed_by: z.string().min(1, 'validation.required'),
});

export type AntiDuplicationSignInput = z.infer<typeof AntiDuplicationSignSchema>;

export const PublishAwardSchema = z.object({
  payroll_id: z.string().min(1, 'validation.required'),
  /** Authenticated principal identity — captured server-side, never from client input. */
  published_by: z.string().min(1, 'validation.required'),
  website_url: z.string().url('validation.invalid_url').optional().nullable(),
  newspaper_references: z.array(z.string()).default([]),
  village_pasting_confirmed: z.boolean().default(false),
});

export type PublishAwardInput = z.infer<typeof PublishAwardSchema>;

export const CalculateProposalCompensationSchema = z.object({
  proposal_id: z.string().uuid('validation.invalid_uuid'),
  multiplication_factor: z.union([z.number(), z.string()]).optional(),
  is_s14_agreed: z.boolean().default(false),
  created_by: z.string().optional(),
});

export type CalculateProposalCompensationInput = z.input<typeof CalculateProposalCompensationSchema>;

export const GenerateFormXXIIAwardSchema = z.object({
  proposal_id: z.string().uuid('validation.invalid_uuid').optional(),
  payroll_id: z.string().optional(),
  published_by: z.string().optional(),
  comments: z.string().optional(),
  website_url: z.string().url('validation.invalid_url').optional().nullable(),
  newspaper_references: z.array(z.string()).default([]),
  village_pasting_confirmed: z.boolean().default(false),
});

export type GenerateFormXXIIAwardInput = z.input<typeof GenerateFormXXIIAwardSchema>;

// ─── Helpers ──────────────────────────────────────────────────────────────────

/**
 * Flattens a ZodError into `{ fieldName: message }` for inline form rendering.
 * Fields without an issue are absent — treat absent as valid. Nested paths are
 * joined with dots; root-level issues land under `_form`.
 */
export function flattenZodErrors(error: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = issue.path.length > 0 ? issue.path.join('.') : '_form';
    if (!out[key]) out[key] = issue.message;
  }
  return out;
}

/** Expose the statutory range message for UI hint text. */
export { MF_STATUTORY_RANGE_MESSAGE };
