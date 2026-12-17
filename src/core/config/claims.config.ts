import { ROLE_NAMES } from '@/core/config/rbac.config'
import { WORKFLOW_STATES } from '@/core/workflow/config/workflow-states.config'

/**
 * src/core/config/claims.config.ts
 *
 * Module-wise configuration for the Form-I Claims module (M3).
 * All state / status literals used by claims intake, adjudication, rejection and UI
 * MUST be imported from here — never re-typed inline.
 */

// ... [Keep existing CLAIM_MATCH_STATUS, CLAIM_OWNERSHIP_SOURCES, CLAIM_STATES, CLAIM_INACTIVE_STATES, CLAIM_REJECTION_REASONS, etc. intact]

/**
 * Canonical mode->state registries for statutory claim eligibility & vesting.
 */

export const STATUTORY_CLAIMS_NOTIFIED_STATES_BY_MODE: Record<number, readonly string[]> = {
  1: [WORKFLOW_STATES.LAND_SCHEDULE_CBA.GAZETTE_S9_PUBLISHED, WORKFLOW_STATES.LAND_SCHEDULE_CBA.GAZETTE_S11_PENDING, WORKFLOW_STATES.LAND_SCHEDULE_CBA.GAZETTE_S11_PUBLISHED, WORKFLOW_STATES.LAND_SCHEDULE_CBA.MUTATION_PENDING, WORKFLOW_STATES.LAND_SCHEDULE_CBA.PUBLISHED, 'APPROVED', 'NOTIFIED'],
  2: [WORKFLOW_STATES.LAND_SCHEDULE_RFCTLARR.SEC19_PUBLISHED, WORKFLOW_STATES.LAND_SCHEDULE_RFCTLARR.MUTATION_PENDING, WORKFLOW_STATES.LAND_SCHEDULE_RFCTLARR.PUBLISHED, 'APPROVED', 'NOTIFIED'],
  3: [WORKFLOW_STATES.LAND_SCHEDULE_DP.DEED_EXECUTED, WORKFLOW_STATES.LAND_SCHEDULE_DP.COMPENSATION_PENDING, WORKFLOW_STATES.LAND_SCHEDULE_DP.MUTATION_PENDING, WORKFLOW_STATES.LAND_SCHEDULE_DP.PUBLISHED, 'APPROVED', 'NOTIFIED'],
  4: [WORKFLOW_STATES.LAND_SCHEDULE_DP.DEED_EXECUTED, WORKFLOW_STATES.LAND_SCHEDULE_DP.COMPENSATION_PENDING, WORKFLOW_STATES.LAND_SCHEDULE_DP.MUTATION_PENDING, WORKFLOW_STATES.LAND_SCHEDULE_DP.PUBLISHED, 'APPROVED', 'NOTIFIED'],
  5: [WORKFLOW_STATES.LAND_SCHEDULE_DP.DEED_EXECUTED, WORKFLOW_STATES.LAND_SCHEDULE_DP.COMPENSATION_PENDING, WORKFLOW_STATES.LAND_SCHEDULE_DP.MUTATION_PENDING, WORKFLOW_STATES.LAND_SCHEDULE_DP.PUBLISHED, 'APPROVED', 'NOTIFIED'],
  6: [WORKFLOW_STATES.LAND_SCHEDULE_DP.DEED_EXECUTED, WORKFLOW_STATES.LAND_SCHEDULE_DP.COMPENSATION_PENDING, WORKFLOW_STATES.LAND_SCHEDULE_DP.MUTATION_PENDING, WORKFLOW_STATES.LAND_SCHEDULE_DP.PUBLISHED, 'APPROVED', 'NOTIFIED'],
}

export const STATUTORY_VESTING_WINDOW_STATES_BY_MODE: Record<number, readonly string[]> = {
  1: [WORKFLOW_STATES.LAND_SCHEDULE_CBA.GAZETTE_S11_PUBLISHED, WORKFLOW_STATES.LAND_SCHEDULE_CBA.MUTATION_PENDING, WORKFLOW_STATES.LAND_SCHEDULE_CBA.PUBLISHED],
  2: [WORKFLOW_STATES.LAND_SCHEDULE_RFCTLARR.SEC19_PUBLISHED, WORKFLOW_STATES.LAND_SCHEDULE_RFCTLARR.MUTATION_PENDING, WORKFLOW_STATES.LAND_SCHEDULE_RFCTLARR.PUBLISHED],
  3: [WORKFLOW_STATES.LAND_SCHEDULE_DP.DEED_EXECUTED, WORKFLOW_STATES.LAND_SCHEDULE_DP.COMPENSATION_PENDING, WORKFLOW_STATES.LAND_SCHEDULE_DP.MUTATION_PENDING, WORKFLOW_STATES.LAND_SCHEDULE_DP.PUBLISHED],
  4: [WORKFLOW_STATES.LAND_SCHEDULE_DP.DEED_EXECUTED, WORKFLOW_STATES.LAND_SCHEDULE_DP.COMPENSATION_PENDING, WORKFLOW_STATES.LAND_SCHEDULE_DP.MUTATION_PENDING, WORKFLOW_STATES.LAND_SCHEDULE_DP.PUBLISHED],
  5: [WORKFLOW_STATES.LAND_SCHEDULE_DP.DEED_EXECUTED, WORKFLOW_STATES.LAND_SCHEDULE_DP.COMPENSATION_PENDING, WORKFLOW_STATES.LAND_SCHEDULE_DP.MUTATION_PENDING, WORKFLOW_STATES.LAND_SCHEDULE_DP.PUBLISHED],
  6: [WORKFLOW_STATES.LAND_SCHEDULE_DP.DEED_EXECUTED, WORKFLOW_STATES.LAND_SCHEDULE_DP.COMPENSATION_PENDING, WORKFLOW_STATES.LAND_SCHEDULE_DP.MUTATION_PENDING, WORKFLOW_STATES.LAND_SCHEDULE_DP.PUBLISHED],
}

export const STATUTORY_VESTING_STATES: ReadonlySet<string> = new Set(
  Object.values(STATUTORY_VESTING_WINDOW_STATES_BY_MODE).flat()
)

export const M3_CLAIMS_TRIGGER_ROLES = [
  ROLE_NAMES.AREA_LAND_OFFICER,
  ROLE_NAMES.AREA_GENERAL_MANAGER,
  ROLE_NAMES.SUPER_ADMINISTRATOR,
] as const

export function getClaimsNotifiedStatesForMode(modeId: number): readonly string[] {
  return STATUTORY_CLAIMS_NOTIFIED_STATES_BY_MODE[modeId] ?? []
}

export function getVestingWindowStatesForMode(modeId: number): readonly string[] {
  return STATUTORY_VESTING_WINDOW_STATES_BY_MODE[modeId] ?? []
}

export function isStatutoryVestingState(modeId: number, state?: string | null): boolean {
  if (!state) return false
  return getVestingWindowStatesForMode(modeId).includes(state)
}

/**
 * UNVERIFIED is the discriminator for the claim-without-register-slice track.
 */
export const CLAIM_MATCH_STATUS = {
  MATCH: 'MATCH',
  PENDING_REVIEW: 'PENDING_REVIEW',
  MISMATCH: 'MISMATCH',
  UNVERIFIED: 'UNVERIFIED',
  REJECTED: 'REJECTED',
} as const

export type ClaimMatchStatus = (typeof CLAIM_MATCH_STATUS)[keyof typeof CLAIM_MATCH_STATUS]

/** claims.form_i_claim.ownership_source values. */
export const CLAIM_OWNERSHIP_SOURCES = {
  RECORDED_OWNER: 'RECORDED_OWNER',
  INHERITED: 'INHERITED',
  POST_NOTIFICATION_TRANSFEREE: 'POST_NOTIFICATION_TRANSFEREE',
  /** Citizen not present in the ROR-derived share register — adjudication required. */
  UNREGISTERED_CLAIMANT: 'UNREGISTERED_CLAIMANT',
} as const

export type ClaimOwnershipSource =
  (typeof CLAIM_OWNERSHIP_SOURCES)[keyof typeof CLAIM_OWNERSHIP_SOURCES]

/**
 * Values persisted (and compared) in claims.form_i_claim.state.
 *
 * CONVENTION: every claim stage code is UPPER_SNAKE_CASE. They are persisted, compared
 * and indexed as-is, and are always brought in from this module — never re-typed inline.
 * This vocabulary is distinct from `public.workflow_states.state_code` (a global table
 * shared by every module) and from other modules' state columns, which may legitimately
 * use PascalCase values that look the same (e.g. payroll 'Drafting', proposal 'Published').
 */
export const CLAIM_STATES = {
  DRAFTING: 'DRAFTING',
  UNIT_SUBMITTED: 'UNIT_SUBMITTED',
  /** Legacy pre-adjudication label. No longer written; retained for reading old rows. */
  TITLE_SCRUTINY: 'TITLE_SCRUTINY',
  TITLE_CLEARED: 'TITLE_CLEARED',
  FORM_II_SIGNED: 'FORM_II_SIGNED',
  PUBLISHED: 'PUBLISHED',
  PAYMENT_ELIGIBLE: 'PAYMENT_ELIGIBLE',
  APPROVED_FOR_COMPENSATION: 'APPROVED_FOR_COMPENSATION',
  PAID: 'PAID',
  TRIBUNAL_DEPOSITED: 'TRIBUNAL_DEPOSITED',
  REJECTED: 'REJECTED',
  WITHDRAWN: 'WITHDRAWN',
  CANCELLED: 'CANCELLED',
} as const

/**
 * States in which a claim no longer occupies its share-register slice and no longer
 * blocks a fresh Form-I for the same citizen + plot.
 *
 * BINDING: this list mirrors the partial unique index predicate
 * `uq_form_i_claim_active_share_reg` in the database
 * (WHERE share_reg_id IS NOT NULL AND state <> ALL ('Rejected','Withdrawn','CANCELLED')).
 * Keep both in sync.
 */
export const CLAIM_INACTIVE_STATES = [
  CLAIM_STATES.REJECTED,
  CLAIM_STATES.WITHDRAWN,
  CLAIM_STATES.CANCELLED,
] as const

export type ClaimInactiveState = (typeof CLAIM_INACTIVE_STATES)[number]

/**
 * Officer-facing rejection reason codes. Values are i18n keys resolved by the UI.
 */
export const CLAIM_REJECTION_REASONS = {
  TITLE_DEFECT: 'claims.rejection_reason_title_defect',
  NOT_REGISTER_HOLDER: 'claims.rejection_reason_not_register_holder',
  DUPLICATE_CLAIM: 'claims.rejection_reason_duplicate_claim',
  SLICE_ALREADY_CLAIMED: 'claims.rejection_reason_slice_already_claimed',
  INSUFFICIENT_TITLE_PROOF: 'claims.rejection_reason_insufficient_title_proof',
} as const

export type ClaimRejectionReason =
  (typeof CLAIM_REJECTION_REASONS)[keyof typeof CLAIM_REJECTION_REASONS]

export function isValidClaimRejectionReason(reasonCode: string): boolean {
  return Object.prototype.hasOwnProperty.call(CLAIM_REJECTION_REASONS, reasonCode)
}

/** Maximum number of simultaneously open UNVERIFIED claims per PAN per proposal. */
export const CLAIM_UNVERIFIED_OPEN_QUOTA = 3

/** Optional cap on re-files after a rejection. null = bounded only by proposal state. */
export const CLAIM_REFILE_MAX_ATTEMPTS: number | null = null

/** Documents a claimant files when their name is absent from the share register. */
export const CLAIM_UNVERIFIED_PROOF_DOCS = [
  'title_deed_doc_id',
  'magistrate_affidavit_doc_id',
  'passbook_doc_id',
  'photo_doc_id',
] as const

/** Acreage tolerance (acres) when a declared share is matched against a register slice. */
export const CLAIM_ADJUDICATION_AREA_TOLERANCE = 0.0001

/** Statutory declaration question number appended for the UNVERIFIED track. */
export const CLAIM_FALSE_CLAIM_DECLARATION_Q_NO = 16
