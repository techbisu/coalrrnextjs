/**
 * 4-Way Convergence Service Interface (Module 8 / C8 / BR-4 / BR-5).
 *
 * Statutory 4-Way Convergence Formula (C8):
 * Convergence <=> AwardPublished /\ PaymentEligible /\ Possession TAKEN (or DP bypass) /\ Census LOCKED
 */

export interface ConvergenceDetails {
  award_published: boolean
  payment_eligible: boolean
  possession_taken: boolean
  census_locked: boolean
  is_direct_purchase_bypass: boolean
  is_section_38_deposit?: boolean
  skip_pillar_3?: boolean
  encroachment_free?: boolean
  deed_registered?: boolean
  pillar_3_possession_locked?: boolean
  pillar_3_reason?: string
  claim_unverified?: boolean
}

export interface ConvergenceDiagnosis {
  is_converged: boolean
  missing_pillars: string[]
  details: ConvergenceDetails
}

export interface ConvergenceCandidateInput {
  claim_id?: string | null
  payroll_line_id?: string | null
  payroll_id?: string | null
  proposal_id?: string | null
  paf_id?: string | null
  plot_id?: string | null
  acq_mode_id?: number | bigint | null
  acq_mode?: string | null
  order_type?: string | null
  is_section_38_deposit?: boolean | null
  deed_reg_no?: string | null
  skip_pillar_3?: boolean | null
  // Pre-resolved pillar states for testing or candidate evaluation
  award_state?: string | null
  claim_state?: string | null
  match_status?: string | null
  possession_status?: string | null
  census_state?: string | null
  is_direct_purchase?: boolean | null
  has_active_encroachments?: boolean | null
  encroachment_count?: number | null
  active_encroachments?: string[] | null
  encroachments?: Array<{ eviction_status: string; [key: string]: any }> | null
}

export interface ConvergenceBatchResult {
  all_converged: boolean
  total_lines: number
  converged_count: number
  unconverged_count: number
  results: Record<string, ConvergenceDiagnosis>
}

export interface IConvergenceService {
  evaluateCandidate(candidate: ConvergenceCandidateInput): ConvergenceDiagnosis
  checkClaim(claimId: string): Promise<ConvergenceDiagnosis>
  checkLine(payrollLineId: string): Promise<ConvergenceDiagnosis>
  validateBatch(input: {
    proposal_id?: string
    lines?: ConvergenceCandidateInput[]
    claim_ids?: string[]
  }): Promise<ConvergenceBatchResult>
}
