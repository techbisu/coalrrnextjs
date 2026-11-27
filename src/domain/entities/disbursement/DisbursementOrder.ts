/**
 * Disbursement Order Domain Entity & Statutory Invariants (Module 8).
 *
 * Captures core business invariants:
 * - BR-4: Possession-Before-Payment Sequence & Direct Purchase deed_reg_no bypass
 * - Statutory RFCTLARR 2013 §38(1): Pre-possession deposit into Collector/Treasury Escrow
 * - BR-5: Per-Payee Convergence Isolation
 * - 6-State Order State Machine
 */

import { disbursementConfig } from '@/core/config/disbursement.config'
import { ACQ_MODE_ID } from '@/core/config/module-codes.config'

export interface OrderLineProps {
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
  monetary_in_lieu?: boolean | null
  amount: string | number
  ledger_entry_id?: string | null
}

export interface DisbursementOrderProps {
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
  lines?: OrderLineProps[]
}

export class DisbursementOrder {
  constructor(private readonly props: DisbursementOrderProps) {}

  get orderId(): string {
    return this.props.order_id
  }

  get proposalId(): string {
    return this.props.proposal_id
  }

  get orderType(): string {
    return this.props.order_type
  }

  get payeeType(): string {
    return this.props.payee_type
  }

  get status(): string {
    return this.props.status
  }

  get totalAmount(): number {
    return Number(this.props.total_amount)
  }

  get lines(): OrderLineProps[] {
    return this.props.lines ?? []
  }

  get isDisputed(): boolean {
    return Boolean(this.props.is_disputed)
  }

  get disputeReason(): string | null {
    return this.props.dispute_reason ?? null
  }

  get suggestedAction(): 'TRIBUNAL_DEPOSIT' | 'PROCEED' {
    return this.props.suggested_action ?? (this.isDisputed ? 'TRIBUNAL_DEPOSIT' : 'PROCEED')
  }

  /**
   * Dual institutional routing check for Forest / CAMPA / Government departments
   */
  isInstitutional(): boolean {
    return (
      this.props.payee_type === disbursementConfig.payeeTypes.GOVERNMENT ||
      this.props.payee_type === disbursementConfig.payeeTypes.INSTITUTIONAL
    )
  }

  /**
   * 6-State Machine check: convergence check is permissible only in DRAFT status.
   */
  canCheckConvergence(): boolean {
    return this.props.status === disbursementConfig.orderStatuses.DRAFT
  }

  /**
   * RFCTLARR 2013 §38(1) Statutory Advance Disbursement Invariant:
   * For RFCTLARR (Mode 2), full compensation and R&R entitlements must be paid
   * or deposited before physical possession can be taken — applicable to both
   * Collector/Treasury Escrow deposits and direct individual compensation/R&R orders.
   */
  isSection38StatutoryDeposit(acqModeId: number | bigint): boolean {
    const mode = Number(acqModeId)
    return mode === ACQ_MODE_ID.RFCTLARR
  }

  /**
   * BR-4 Direct Purchase Sale Deed Bypass Invariant:
   * In Direct Purchase (Mode 6), physical possession gate is bypassed via consensual
   * Bipartite Sale Deed Registration (deed_reg_no).
   */
  static isDirectPurchaseBypassValid(
    acqModeId: number | bigint,
    deedRegNo?: string | null
  ): { valid: boolean; reason?: string } {
    const mode = Number(acqModeId)
    if (mode !== ACQ_MODE_ID.DIRECT_PURCHASE) {
      return { valid: false }
    }

    const hasDeed = Boolean(deedRegNo && deedRegNo.trim().length > 0)
    if (hasDeed) {
      return { valid: true }
    }

    return {
      valid: false,
      reason: 'DEED_NOT_REGISTERED: Direct Purchase requires deed_reg_no before payment release',
    }
  }

  /**
   * Validates if transition to target status is permitted.
   */
  canTransitionTo(targetStatus: string): boolean {
    const allowed = (disbursementConfig.validOrderTransitions as Record<string, readonly string[]>)[
      this.props.status
    ]
    return allowed ? allowed.includes(targetStatus) : false
  }

  toDTO(): DisbursementOrderProps {
    return { ...this.props }
  }
}
