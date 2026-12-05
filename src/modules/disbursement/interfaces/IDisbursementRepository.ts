/**
 * Disbursement Repository Interface.
 *
 * Clean Architecture repository interface for disbursement orders, lines,
 * Form-D permanent ledger, and entitlement interactions.
 */

import type { TxClient } from '@/core/database/ITransactionManager'

export interface DisbursementOrderLineDTO {
  line_id: string
  order_id: string
  source_module: string
  payroll_id: string
  payroll_line_id: string
  share_reg_id?: string | null
  claim_id?: string | null
  paf_id?: string | null
  covers_land: boolean
  plots?: Array<{ schedule_id?: string; plot_no?: string; area?: number }> | null
  /**
   * Form-I Field 15: true = claimant opted for monetary in lieu of employment.
   * The XOR burn (exhaustForMonetary) must ONLY fire when this is true.
   * Do NOT burn when false — claimant retains employment nomination eligibility.
   */
  monetary_in_lieu?: boolean | null
  amount: string | number
  ledger_entry_id?: string | null
}

export interface DisbursementOrderDTO {
  order_id: string
  order_no?: string | null
  proposal_id: string
  order_type: string
  payee_type: string
  payee_citizen?: string | null
  owner_id?: string | null
  payee_pan_hash?: string | null
  payee_pan_last4?: string | null
  court_id?: string | null
  payee_dept_code?: string | null
  challan_ref?: string | null
  sanction_ref?: string | null
  account_details?: {
    account_number?: string
    ifsc?: string
    bank_name?: string
    branch?: string
  } | null
  is_disputed?: boolean
  dispute_reason?: string | null
  suggested_action?: 'TRIBUNAL_DEPOSIT' | 'PROCEED'
  bank_details_enc?: string | null
  total_amount: string | number
  amount_land?: string | number | null
  amount_rnr?: string | number | null
  status: string
  rtgs_urn?: string | null
  rtgs_status?: string | null
  rtgs_ack_file_id?: string | null
  approved_by?: string | null
  approved_ts?: number | null
  executed_by?: string | null
  executed_ts?: number | null
  reconciled_ts?: number | null
  entry_by: string
  entry_ts: number
  lines?: DisbursementOrderLineDTO[]
}

export interface ConvergenceCheckResult {
  can_proceed: boolean
  order_type: string
  payee_pan: string | null
  lines_total: number
  lines_passing: number
  failures: string[]
  needs_tribunal: boolean
  tribunal_lines: number
  is_disputed?: boolean
  dispute_reason?: string | null
  suggested_action?: 'TRIBUNAL_DEPOSIT' | 'PROCEED'
}

export interface PaymentRecordResult {
  success: boolean
  order_id: string
  status: string
  rtgs_urn: string
  ledger_entries_created: number
}

export interface TribunalTransformResult {
  success: boolean
  order_id: string
  court_id: string
  previous_type: string
  skipped_claim_ids?: string[]
}

export interface ExhaustMonetaryResult {
  success: boolean
  entry_id: string | null
  already_burned: boolean
}

export interface PlotPurchaseStatusSyncResult {
  plots_synced: number
  total_acres_settled: number
}

export interface AppendLedgerEntryDTO {
  order_id: string
  payroll_line_id: string
  idempotency_key: string
  payee_type: string
  payee_pan_hash?: string | null
  payee_name: string
  amount_land: string | number
  amount_rnr: string | number
  rtgs_urn?: string | null
  rate_snapshot?: Record<string, unknown> | null
  entry_by: string
}

export interface AppendLedgerResult {
  success: boolean
  entry_id: string | null
  already_paid: boolean
}

export interface FormDLedgerRecordDTO {
  id: string
  order_id?: string | null
  proposal_id: string
  plot_id?: string | null
  plot_number?: string | null
  payee_type: string
  payee_pan_hash?: string | null
  payee_dept_code?: string | null
  payee_name?: string | null
  amount_land: string | number
  amount_rnr: string | number
  rtgs_utr_reference?: string | null
  row_hash?: string | null
  previous_hash?: string | null
  rate_snapshot?: Record<string, unknown> | null
  idempotency_key?: string | null
  paid_at: string | Date
  state: string
  entry_by: string
  entry_ts?: string | Date | null
}

export interface CreateFormDRecordDTO {
  id?: string
  order_id: string
  proposal_id: string
  line_id?: string | null
  claim_id?: string | null
  plot_id?: string | null
  payee_type: string
  payee_pan_hash?: string | null
  payee_name?: string | null
  amount_land: string | number
  amount_rnr: string | number
  idempotency_key: string
  state?: string
  entry_by: string
}

export interface AnnuityInstallmentDTO {
  installment_id: string
  schedule_id: string
  seq: number
  due_date: string | Date
  order_id?: string | null
  status: string
}

export interface AnnuityScheduleDTO {
  schedule_id: string
  award_line_id: string
  monthly_amount: string | number
  total_months: number
  start_date: string | Date
  current_payee_citizen?: string | null
  current_payee_pan_hash?: string | null
  successor_resolution?: Record<string, unknown> | null
  status: string
  entry_by: string
  entry_ts: number
  installments?: AnnuityInstallmentDTO[]
}

export interface CreateAnnuityScheduleDTO {
  award_line_id: string
  monthly_amount: number
  total_months: number
  start_date: string
  current_payee_citizen?: string | null
  current_payee_pan_hash?: string | null
  entry_by: string
}

export interface IDisbursementRepository {
  findOrderById(orderId: string, tx?: TxClient): Promise<DisbursementOrderDTO | null>
  findOrdersByProposal(proposalId: string, status?: string): Promise<DisbursementOrderDTO[]>
  createOrder(data: Omit<DisbursementOrderDTO, 'order_id' | 'entry_ts'>, tx?: TxClient): Promise<DisbursementOrderDTO>
  addOrderLines(orderId: string, lines: Omit<DisbursementOrderLineDTO, 'line_id' | 'order_id'>[], tx?: TxClient): Promise<DisbursementOrderLineDTO[]>
  updateOrderStatus(orderId: string, status: string, metadata?: Record<string, unknown>, tx?: TxClient): Promise<boolean>
  approveOrder(orderId: string, approver: string, remarks?: string): Promise<DisbursementOrderDTO>
  checkConvergence(orderId: string): Promise<ConvergenceCheckResult>
  recordPayment(orderId: string, rtgsUrn: string, actor: string, rtgsAckFileId?: string | null, tx?: TxClient): Promise<PaymentRecordResult>
  transformToTribunal(orderId: string, courtId: string, reason: string, actor: string): Promise<TribunalTransformResult>
  clearTribunalPossessionFreeze(orderId: string, actor: string, tx?: TxClient): Promise<void>
  exhaustForMonetary(shareRegId: string, payrollLineId: string, payeePanHash: string, actor: string, tx?: TxClient): Promise<ExhaustMonetaryResult>
  appendLedgerEntry(data: AppendLedgerEntryDTO, tx?: TxClient): Promise<AppendLedgerResult>
  findFormDLedgerEntries(proposalId?: string, limit?: number, offset?: number): Promise<FormDLedgerRecordDTO[]>
  findFormDLedgerByBatchId?(batchId: string, tx?: TxClient): Promise<FormDLedgerRecordDTO[]>
  findFormDLedgerByIdempotencyKey?(idempotencyKey: string, tx?: TxClient): Promise<FormDLedgerRecordDTO | null>
  createFormDLedgerRecord?(data: CreateFormDRecordDTO, tx?: TxClient): Promise<FormDLedgerRecordDTO>
  settleFormDLedgerRecord?(entryId: string, utr: string, actor: string, tx?: TxClient): Promise<boolean>
  updateClaimPaymentStatus?(claimId: string, state: string, actor: string, tx?: TxClient): Promise<boolean>
  syncSettledBatchToPurchaseStatus?(orderId: string, actor: string, tx?: TxClient): Promise<PlotPurchaseStatusSyncResult>
  countFormDLedgerEntries(proposalId?: string): Promise<number>
  verifyLedgerChain(): Promise<ChainVerificationResult>

  // Annuity Subsystem (H.1)
  createAnnuitySchedule(data: CreateAnnuityScheduleDTO): Promise<AnnuityScheduleDTO>
  findAnnuitySchedules(proposalId?: string, payeeCitizen?: string): Promise<AnnuityScheduleDTO[]>
  getPendingAnnuityInstallments(scheduleId?: string): Promise<AnnuityInstallmentDTO[]>
  transferAnnuitySuccessor(
    scheduleId: string,
    newCitizenId: string,
    reason: string,
    actor: string,
    metadata?: { board_reference?: string; successor_pan_hash?: string }
  ): Promise<AnnuityScheduleDTO>
  markInstallmentPaid(installmentId: string, orderId: string, actor: string, tx?: TxClient): Promise<AnnuityInstallmentDTO>
  claimInstallment(installmentId: string, tx?: TxClient): Promise<boolean>

  // Bank Reconciliation & Form-D Cryptographic Reversals (I.1)
  reconcileOrder(orderId: string, bankScrollRef: string, actor: string): Promise<DisbursementOrderDTO>
  reverseLedgerEntry(
    data: { entry_id: string; reversal_reason: string },
    actor: string
  ): Promise<AppendLedgerResult>
}

export interface ChainVerificationResult {
  valid: boolean
  total_entries: number
  verified_count: number
  broken_at_entry_id: string | null
  broken_at_index: number | null
}
