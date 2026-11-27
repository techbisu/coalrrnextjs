/**
 * Disbursement & Permanent Ledger Validation Schemas — Shared Client & Server.
 *
 * Per AGENTS.md validation.md:
 * - Single source of truth using Zod.
 * - Translation keys used for all validation error messages.
 * - Enforces strict typing with .strict().
 */

import { z } from 'zod'
import { disbursementConfig } from '@/core/config/disbursement.config'

export const DisbursementOrderTypeEnum = z.enum([
  disbursementConfig.orderTypes.LAND,
  disbursementConfig.orderTypes.RNR,
  disbursementConfig.orderTypes.COMBINED,
  disbursementConfig.orderTypes.TRIBUNAL,
  disbursementConfig.orderTypes.ANNUITY,
  disbursementConfig.orderTypes.COLLECTOR_DEPOSIT,
  disbursementConfig.orderTypes.TREASURY_ESCROW,
])

export type DisbursementOrderType = z.infer<typeof DisbursementOrderTypeEnum>

export const DisbursementPayeeTypeEnum = z.enum([
  disbursementConfig.payeeTypes.INDIVIDUAL,
  disbursementConfig.payeeTypes.LEGAL_HEIR,
  disbursementConfig.payeeTypes.TRIBUNAL,
  disbursementConfig.payeeTypes.GOVERNMENT,
  disbursementConfig.payeeTypes.INSTITUTIONAL,
  disbursementConfig.payeeTypes.COLLECTOR_ESCROW,
])

export type DisbursementPayeeType = z.infer<typeof DisbursementPayeeTypeEnum>

export const DisbursementOrderStatusEnum = z.enum([
  disbursementConfig.orderStatuses.DRAFT,
  disbursementConfig.orderStatuses.CONVERGENCE_VERIFIED,
  disbursementConfig.orderStatuses.FINANCE_APPROVED,
  disbursementConfig.orderStatuses.RELEASED,
  disbursementConfig.orderStatuses.SETTLED,
  disbursementConfig.orderStatuses.EXECUTED,
  disbursementConfig.orderStatuses.RECONCILED,
  disbursementConfig.orderStatuses.FAILED_EXECUTION,
])

export type DisbursementOrderStatus = z.infer<typeof DisbursementOrderStatusEnum>

export const DisbursementSourceModuleEnum = z.enum([
  disbursementConfig.sourceModules.COMPENSATION_PAYROLL,
  disbursementConfig.sourceModules.RNR_PAYROLL,
])

export type DisbursementSourceModule = z.infer<typeof DisbursementSourceModuleEnum>

export const PlotCoverageItemSchema = z.object({
  schedule_id: z.string().optional(),
  plot_no: z.string().optional(),
  area: z.number().nonnegative('validation.disbursement.invalid_area').optional(),
}).strict()

export const AddOrderLineSchema = z.object({
  source_module: DisbursementSourceModuleEnum,
  payroll_id: z.string().min(1, 'validation.required'),
  payroll_line_id: z.string().min(1, 'validation.required'),
  share_reg_id: z.string().optional().nullable(),
  claim_id: z.string().optional().nullable(),
  paf_id: z.string().optional().nullable(),
  covers_land: z.boolean().default(true),
  plots: z.array(PlotCoverageItemSchema).optional().nullable(),
  /**
   * Form-I Field 15: true = claimant chose cash in lieu of employment (XOR burn fires on payment).
   * false = claimant exercises employment nomination eligibility (XOR burn must NOT fire).
   * Sourced from claims.form_i_claim_plot.opted_monetary_in_lieu_of_employment at order-creation.
   */
  monetary_in_lieu: z.boolean().default(false).optional(),
  amount: z.union([z.number(), z.string()]).refine((v) => {
    const n = Number(v)
    return !isNaN(n) && n >= disbursementConfig.limits.minAmount
  }, 'validation.disbursement.min_amount'),
}).strict()

export type AddOrderLineInput = z.infer<typeof AddOrderLineSchema>

export const CreateDisbursementOrderSchema = z.object({
  proposal_id: z.string().uuid('validation.disbursement.invalid_uuid'),
  order_type: DisbursementOrderTypeEnum,
  payee_type: DisbursementPayeeTypeEnum,
  payee_citizen: z.string().uuid('validation.disbursement.invalid_uuid').optional().nullable(),
  owner_id: z.string().uuid('validation.disbursement.invalid_uuid').optional().nullable(),
  payee_pan_hash: z.string().length(64, 'validation.disbursement.invalid_pan_hash').optional().nullable(),
  payee_pan_last4: z.string().length(4, 'validation.disbursement.invalid_pan_last4').optional().nullable(),
  court_id: z.string().uuid('validation.disbursement.invalid_uuid').optional().nullable(),
  // Institutional / Government routing fields (Mode 4 Forest / CAMPA)
  payee_dept_code: z.string().optional().nullable(),
  challan_ref: z.string().optional().nullable(),
  sanction_ref: z.string().optional().nullable(),
  account_details: z.object({
    account_number: z.string().optional(),
    ifsc: z.string().optional(),
    bank_name: z.string().optional(),
    branch: z.string().optional(),
  }).optional().nullable(),
  // Automated dispute transformation flag
  auto_transform_disputed: z.boolean().optional(),
  total_amount: z.union([z.number(), z.string()]).refine((v) => {
    const n = Number(v)
    return !isNaN(n) && n >= disbursementConfig.limits.minAmount
  }, 'validation.disbursement.min_amount'),
  amount_land: z.union([z.number(), z.string()]).optional().nullable(),
  amount_rnr: z.union([z.number(), z.string()]).optional().nullable(),
  lines: z.array(AddOrderLineSchema).max(
    disbursementConfig.limits.maxOrderLinesPerOrder,
    'validation.disbursement.max_order_lines_exceeded'
  ).optional(),
}).strict()

export type CreateDisbursementOrderInput = z.infer<typeof CreateDisbursementOrderSchema>

export const CheckConvergenceSchema = z.object({
  order_id: z.string().uuid('validation.disbursement.invalid_uuid'),
}).strict()

export type CheckConvergenceInput = z.infer<typeof CheckConvergenceSchema>

export const VerifyDisbursementConvergenceSchema = z.object({
  order_id: z.string().uuid('validation.disbursement.invalid_uuid'),
  skip_possession_override: z.boolean().optional(),
}).strict()

export type VerifyDisbursementConvergenceInput = z.infer<typeof VerifyDisbursementConvergenceSchema>

export const RecordPaymentExecutionSchema = z.object({
  order_id: z.string().uuid('validation.disbursement.invalid_uuid'),
  rtgs_urn: z.string().min(3, 'validation.disbursement.invalid_rtgs_urn'),
  rtgs_ack_file_id: z.string().optional().nullable(),
  executed_at: z.string().optional(),
}).strict()

export type RecordPaymentExecutionInput = z.infer<typeof RecordPaymentExecutionSchema>

export const TransformToTribunalSchema = z.object({
  order_id: z.string().uuid('validation.disbursement.invalid_uuid'),
  court_id: z.string().uuid('validation.disbursement.invalid_uuid'),
  reason: z.string().min(5, 'validation.disbursement.reason_required').optional().default('Active title dispute referred to Judicial Tribunal'),
}).strict()

export type TransformToTribunalInput = z.input<typeof TransformToTribunalSchema>

export const AppendLedgerEntrySchema = z.object({
  order_id: z.string().uuid('validation.disbursement.invalid_uuid'),
  payroll_line_id: z.string().min(1, 'validation.required'),
  idempotency_key: z.string().min(1, 'validation.required'),
  payee_type: DisbursementPayeeTypeEnum,
  payee_pan_hash: z.string().length(64, 'validation.disbursement.invalid_pan_hash').optional().nullable(),
  payee_name: z.string().min(1, 'validation.required'),
  amount_land: z.union([z.number(), z.string()]),
  amount_rnr: z.union([z.number(), z.string()]),
  rtgs_urn: z.string().optional().nullable(),
  rate_snapshot: z.record(z.string(), z.unknown()).optional().nullable(),
}).strict()

export type AppendLedgerEntryInput = z.infer<typeof AppendLedgerEntrySchema>

export const ApproveDisbursementOrderSchema = z.object({
  order_id: z.string().uuid('validation.disbursement.invalid_uuid'),
  remarks: z.string().max(500, 'validation.disbursement.remarks_too_long').optional(),
}).strict()

export type ApproveDisbursementOrderInput = z.infer<typeof ApproveDisbursementOrderSchema>

export const CreateAnnuityScheduleSchema = z.object({
  award_line_id: z.string().min(1, 'validation.required'),
  monthly_amount: z.number().positive('validation.disbursement.positive_amount'),
  total_months: z.number().int().min(
    disbursementConfig.limits.annuityMinMonths,
    'validation.disbursement.min_months'
  ).max(
    disbursementConfig.limits.annuityMaxMonths,
    'validation.disbursement.max_months'
  ),
  start_date: z.string().min(1, 'validation.required'),
  current_payee_citizen: z.string().uuid('validation.disbursement.invalid_uuid').optional().nullable(),
  current_payee_pan_hash: z.string().length(64, 'validation.disbursement.invalid_pan_hash').optional().nullable(),
}).strict()

export type CreateAnnuityScheduleInput = z.infer<typeof CreateAnnuityScheduleSchema>

export const TransferAnnuitySuccessorSchema = z.object({
  schedule_id: z.string().uuid('validation.disbursement.invalid_uuid'),
  successor_citizen_id: z.string().uuid('validation.disbursement.invalid_uuid'),
  successor_pan_hash: z.string().length(64, 'validation.disbursement.invalid_pan_hash').optional().nullable(),
  board_reference: z.string().min(1, 'validation.required'),
  reason: z.string().min(5, 'validation.disbursement.reason_required'),
}).strict()

export type TransferAnnuitySuccessorInput = z.infer<typeof TransferAnnuitySuccessorSchema>

export const ReconcileDisbursementOrderSchema = z.object({
  order_id: z.string().uuid('validation.disbursement.invalid_uuid'),
  bank_scroll_ref: z.string().min(3, 'validation.disbursement.invalid_bank_scroll_ref'),
  reconciled_at: z.string().optional(),
}).strict()

export type ReconcileDisbursementOrderInput = z.infer<typeof ReconcileDisbursementOrderSchema>

export const ReverseLedgerEntrySchema = z.object({
  entry_id: z.string().min(1, 'validation.required'),
  reversal_reason: z.string().min(5, 'validation.disbursement.reason_required'),
}).strict()

export type ReverseLedgerEntryInput = z.infer<typeof ReverseLedgerEntrySchema>

// ─── 4-Way Convergence & Batch Creation Schemas ──────────────────────────────

export const ConvergenceCandidateSchema = z.object({
  claim_id: z.string().optional().nullable(),
  payroll_line_id: z.string().optional().nullable(),
  payroll_id: z.string().optional().nullable(),
  proposal_id: z.string().uuid('validation.disbursement.invalid_uuid').optional().nullable(),
  paf_id: z.string().optional().nullable(),
  acq_mode_id: z.number().optional().nullable(),
  acq_mode: z.string().optional().nullable(),
  order_type: z.string().optional().nullable(),
  is_section_38_deposit: z.boolean().optional().nullable(),
  deed_reg_no: z.string().optional().nullable(),
  skip_pillar_3: z.boolean().optional().nullable(),
  award_state: z.string().optional().nullable(),
  claim_state: z.string().optional().nullable(),
  possession_status: z.string().optional().nullable(),
  census_state: z.string().optional().nullable(),
  is_direct_purchase: z.boolean().optional().nullable(),
}).strict()

export type ConvergenceCandidateInputSchema = z.infer<typeof ConvergenceCandidateSchema>

export const ValidateConvergenceBatchSchema = z.object({
  proposal_id: z.string().uuid('validation.disbursement.invalid_uuid').optional(),
  lines: z.array(ConvergenceCandidateSchema).optional(),
  claim_ids: z.array(z.string().min(1, 'validation.required')).optional(),
}).strict()

export type ValidateConvergenceBatchInput = z.infer<typeof ValidateConvergenceBatchSchema>

export const CreateDisbursementBatchLineSchema = AddOrderLineSchema.extend({
  award_state: z.string().optional().nullable(),
  claim_state: z.string().optional().nullable(),
  possession_status: z.string().optional().nullable(),
  census_state: z.string().optional().nullable(),
  is_direct_purchase: z.boolean().optional().nullable(),
  acq_mode_id: z.number().optional().nullable(),
})

export type CreateDisbursementBatchLineInput = z.infer<typeof CreateDisbursementBatchLineSchema>

export const CreateDisbursementBatchSchema = z.object({
  proposal_id: z.string().uuid('validation.disbursement.invalid_uuid'),
  order_type: DisbursementOrderTypeEnum,
  payee_type: DisbursementPayeeTypeEnum,
  payee_citizen: z.string().uuid('validation.disbursement.invalid_uuid').optional().nullable(),
  owner_id: z.string().uuid('validation.disbursement.invalid_uuid').optional().nullable(),
  payee_pan_hash: z.string().length(64, 'validation.disbursement.invalid_pan_hash').optional().nullable(),
  payee_pan_last4: z.string().length(4, 'validation.disbursement.invalid_pan_last4').optional().nullable(),
  court_id: z.string().uuid('validation.disbursement.invalid_uuid').optional().nullable(),
  total_amount: z.union([z.number(), z.string()]).refine((v) => {
    const n = Number(v)
    return !isNaN(n) && n >= disbursementConfig.limits.minAmount
  }, 'validation.disbursement.min_amount'),
  amount_land: z.union([z.number(), z.string()]).optional().nullable(),
  amount_rnr: z.union([z.number(), z.string()]).optional().nullable(),
  lines: z.array(CreateDisbursementBatchLineSchema).min(1, 'validation.disbursement.batch_empty').max(
    disbursementConfig.limits.maxOrderLinesPerOrder,
    'validation.disbursement.max_order_lines_exceeded'
  ),
}).strict()

export type CreateDisbursementBatchInput = z.infer<typeof CreateDisbursementBatchSchema>

// ─── Wave 3: Form-D Release & Settlement Schemas ─────────────────────────────

export const ReleaseDisbursementBatchSchema = z.object({
  batch_id: z.string().uuid('validation.disbursement.invalid_uuid'),
  remarks: z.string().max(500, 'validation.disbursement.remarks_too_long').optional(),
}).strict()

export type ReleaseDisbursementBatchInput = z.infer<typeof ReleaseDisbursementBatchSchema>

export const SettleLineRecordSchema = z.object({
  line_id: z.string().min(1, 'validation.required'),
  utr_reference: z.string().min(3, 'validation.disbursement.invalid_rtgs_urn'),
  claim_id: z.string().optional().nullable(),
}).strict()

export type SettleLineRecordInput = z.infer<typeof SettleLineRecordSchema>

export const SettleDisbursementBatchSchema = z.object({
  batch_id: z.string().uuid('validation.disbursement.invalid_uuid'),
  batch_utr: z.string().optional().nullable(),
  utr_records: z.array(SettleLineRecordSchema).optional().nullable(),
  remarks: z.string().max(500, 'validation.disbursement.remarks_too_long').optional(),
}).strict()

export type SettleDisbursementBatchInput = z.infer<typeof SettleDisbursementBatchSchema>
