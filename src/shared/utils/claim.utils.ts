/**
 * src/shared/utils/claim.utils.ts
 *
 * Shared helpers for claims.form_i_claim status handling.
 * Used by intake, adjudication, rejection and (later) the claims UI — never re-implemented locally.
 */

import { CLAIM_INACTIVE_STATES, CLAIM_MATCH_STATUS, CLAIM_STATES } from '@/core/config/claims.config'
import { WORKFLOW_STAGE } from '@/core/config/workflow-stages'

const CLAIM_DRAFT_STATE_KEYS = new Set<string>([
  CLAIM_STATES.DRAFTING,
  WORKFLOW_STAGE.DRAFT,
  WORKFLOW_STAGE.DRAFTING,
])

/**
 * True when the claim is still in an unsubmitted draft state where staged
 * file_attachment rows must never masquerade as a submitted signed Form-I.
 */
export function isClaimDraftState(state?: string | null): boolean {
  const upper = String(state || '').trim().toUpperCase()
  return upper.length === 0 || CLAIM_DRAFT_STATE_KEYS.has(upper)
}

/**
 * Resolves the authoritative submitted signed Form-I file ID for a claim.
 * Always prioritizes `claims.form_i_claim.signed_form_i_doc_id` and only falls
 * back to `file_attachment` (`SIGNED_FORM_I`) once the claim has left draft state.
 */
export function resolveSignedFormIDocId(
  claim: { signed_form_i_doc_id?: string | null; state?: string | null } | null | undefined,
  attachmentFileId?: string | null
): string | null {
  const persisted = claim?.signed_form_i_doc_id
  if (persisted && String(persisted).trim().length > 0) {
    return String(persisted).trim()
  }
  if (!isClaimDraftState(claim?.state) && attachmentFileId && String(attachmentFileId).trim().length > 0) {
    return String(attachmentFileId).trim()
  }
  return null
}

/** Parses claims.form_i_claim.match_detail (Json column, may be string in legacy rows). */
export function parseClaimMatchDetail(value: unknown): Record<string, any> {
  if (!value) return {}
  if (typeof value === 'object') return { ...(value as Record<string, any>) }
  if (typeof value === 'string') {
    try {
      const parsed = JSON.parse(value)
      return parsed && typeof parsed === 'object' ? parsed : {}
    } catch {
      return {}
    }
  }
  return {}
}

/** Shallow-merges a provenance patch into an existing match_detail payload. */
export function mergeClaimMatchDetail(
  existing: unknown,
  patch: Record<string, any>
): Record<string, any> {
  return { ...parseClaimMatchDetail(existing), ...patch }
}

/** True when the claim is filed by a claimant absent from the share register. */
export function isClaimUnverified(matchStatus?: string | null): boolean {
  return String(matchStatus || '').trim().toUpperCase() === CLAIM_MATCH_STATUS.UNVERIFIED
}

/**
 * Canonical comparison key for claims.form_i_claim.state.
 *
 * Collapses case and separators so the canonical UPPER_SNAKE vocabulary
 * ('PAYMENT_ELIGIBLE') and the legacy PascalCase values still stored on
 * pre-normalization rows ('PaymentEligible') compare equal.
 */
export function normalizeClaimStateKey(state?: string | null): string {
  return String(state || '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
}

const PAYMENT_ELIGIBLE_CLAIM_STATE_KEYS = new Set(
  [
    CLAIM_STATES.PAYMENT_ELIGIBLE,
    CLAIM_STATES.PAID,
    CLAIM_STATES.TRIBUNAL_DEPOSITED,
  ].map(normalizeClaimStateKey)
)

/**
 * True when a claim state means money may be released against it
 * (Convergence Pillar 2). Tolerates legacy PascalCase rows, never accepts empty.
 */
export function isPaymentEligibleClaimState(state?: string | null): boolean {
  const key = normalizeClaimStateKey(state)
  return key.length > 0 && PAYMENT_ELIGIBLE_CLAIM_STATE_KEYS.has(key)
}

/**
 * True when the claim no longer blocks re-filing and no longer occupies its
 * share-register slice (mirrors uq_form_i_claim_active_share_reg).
 */
export function isClaimInactive(state?: string | null): boolean {
  return (CLAIM_INACTIVE_STATES as readonly string[]).includes(String(state || '').trim())
}

const PUBLIC_NOTICE_CLAIM_STATE_KEYS = new Set(
  [
    CLAIM_STATES.PUBLISHED,
    CLAIM_STATES.PAYMENT_ELIGIBLE,
    CLAIM_STATES.APPROVED_FOR_COMPENSATION,
    CLAIM_STATES.PAID,
    CLAIM_STATES.TRIBUNAL_DEPOSITED,
    WORKFLOW_STAGE.AWARD_PUBLISHED,
  ].map(normalizeClaimStateKey)
)

/**
 * True only after Form-III / statutory award notice has been published (BR-8).
 * Newly submitted Form-I claims (DRAFTING / UNIT_SUBMITTED / TITLE_SCRUTINY) have
 * not yet been verified, approved, or published, so the 21-day SLA window must stay hidden.
 */
export function isClaimPublicNoticePublished(state?: string | null): boolean {
  const key = normalizeClaimStateKey(state)
  return key.length > 0 && PUBLIC_NOTICE_CLAIM_STATE_KEYS.has(key)
}

const PUBLISHED_PAYROLL_AWARD_STATES = new Set<string>([
  WORKFLOW_STAGE.AWARD_PUBLISHED,
  WORKFLOW_STAGE.PUBLISHED,
  WORKFLOW_STAGE.SANCTION_APPROVED,
  WORKFLOW_STAGE.APPROVED,
  WORKFLOW_STAGE.PAYMENT_READY,
  WORKFLOW_STAGE.PAYMENT_COMPLETED,
  WORKFLOW_STAGE.SETTLED,
  WORKFLOW_STAGE.RELEASED,
])

/**
 * True when a compensation payroll header has reached an approved/published award state
 * so citizen-facing payment progress may be displayed.
 */
export function isPublishedPayrollAwardState(state?: string | null): boolean {
  const upper = String(state || '').trim().toUpperCase()
  return upper.length > 0 && PUBLISHED_PAYROLL_AWARD_STATES.has(upper)
}

export interface CitizenClaimOwnershipActor {
  id?: string | null
  panHash?: string | null
  panHashes?: readonly string[]
  ownerId?: string | null
}

/**
 * Builds a normalized ownership actor from a citizen auth session user.
 * Accepts an optional PAN-hashing function so this shared utility stays free of Node-only imports.
 */
export function buildCitizenClaimActor(
  user: {
    id?: string | number | null
    pan_hash?: string | null
    pan_number?: string | null
    owner_id?: string | null
  },
  hashPan?: (pan: string) => string | null
): CitizenClaimOwnershipActor {
  const panHashes = new Set<string>()
  if (user.pan_hash) {
    const h = user.pan_hash.toLowerCase().trim()
    if (h) panHashes.add(h)
  }
  if (user.pan_number && hashPan) {
    const canonical = hashPan(user.pan_number.trim().toUpperCase())
    if (canonical) panHashes.add(canonical.toLowerCase().trim())
  }
  return {
    id: user.id != null ? String(user.id) : null,
    panHash: user.pan_hash ?? null,
    panHashes: Array.from(panHashes),
    ownerId: user.owner_id ?? null,
  }
}

/**
 * Canonical ownership predicate for citizen-realm access to `claims.form_i_claim`.
 * Reused across GET/PATCH/PUT `/api/claims/[id]`, `/api/claims`, and `UpdateDraftClaimUseCase`.
 * Compares normalized non-empty identifiers strictly by equality (never substring).
 */
export function isCitizenClaimOwner(
  claim: {
    citizen_id?: string | null
    citizen_id_hash?: string | null
    entry_by?: string | null
    owner_id?: string | null
    meta?: unknown
  } | null | undefined,
  actor: CitizenClaimOwnershipActor | null | undefined
): boolean {
  if (!claim || !actor) return false

  const norm = (v?: string | null) => String(v || '').trim().toLowerCase()
  const actorId = norm(actor.id)
  const actorOwnerId = norm(actor.ownerId)
  const allowedHashes = new Set<string>()
  const primaryHash = norm(actor.panHash)
  if (primaryHash) allowedHashes.add(primaryHash)
  for (const h of actor.panHashes ?? []) {
    const nh = norm(h)
    if (nh) allowedHashes.add(nh)
  }

  const claimCitizenId = norm(claim.citizen_id)
  const claimEntryBy = norm(claim.entry_by)
  const claimOwnerId = norm(claim.owner_id)
  const claimPanHash = norm(claim.citizen_id_hash)

  if (claimPanHash && allowedHashes.has(claimPanHash)) return true
  if (actorId && (claimCitizenId === actorId || claimEntryBy === actorId)) return true
  if (actorOwnerId && claimOwnerId && claimOwnerId === actorOwnerId) return true

  return false
}

/**
 * Strips plaintext PAN, bank account number, and encrypted identity blobs from
 * a claim DTO before returning it to a citizen-realm caller (BR-14 / DPDP minimization).
 */
export function sanitizeClaimForCitizen<T extends Record<string, any>>(
  claim: T,
  fallbackPanLast4?: string | null
): T {
  const rawBankAcct = String(claim.bank_account_number || claim.account_number || '')
  const rawPan = String(claim.pan_number || claim.panNumber || '')
  const panLast4 =
    claim.pan_last4 || (rawPan ? rawPan.slice(-4) : fallbackPanLast4 || '')
  const acctLast4 = rawBankAcct ? rawBankAcct.slice(-4) : ''

  const sanitized: Record<string, any> = {
    ...claim,
    pan_number_masked: panLast4 ? `•••• ${panLast4}` : (claim.pan_number_masked || ''),
    account_number_mask: acctLast4 ? `•••• ${acctLast4}` : null,
    bank_account_number_mask: acctLast4 ? `•••• ${acctLast4}` : null,
  }

  delete sanitized.pan_number
  delete sanitized.panNumber
  delete sanitized.bank_account_number
  delete sanitized.account_number
  delete sanitized.pan_number_enc
  delete sanitized.epic_no_enc
  delete sanitized.epic_no

  if (sanitized.citizen_account && typeof sanitized.citizen_account === 'object') {
    const { pan_number_enc: _p, mobile_number_enc: _m, ...safeAcc } = sanitized.citizen_account
    sanitized.citizen_account = safeAcc
  }

  if (sanitized.land_owner && typeof sanitized.land_owner === 'object') {
    const {
      pan_number_enc: _p,
      epic_no_enc: _e,
      bank_account_number: _b,
      ...safeOwner
    } = sanitized.land_owner
    sanitized.land_owner = safeOwner
  }

  if (sanitized.meta && typeof sanitized.meta === 'string') {
    try {
      const metaObj = JSON.parse(sanitized.meta)
      if (metaObj && typeof metaObj === 'object' && 'pan' in metaObj) {
        delete metaObj.pan
        sanitized.meta = JSON.stringify(metaObj)
      }
    } catch (err) {
      console.warn('[claim.utils] Malformed meta JSON encountered while sanitizing claim:', {
        claimId: claim.id,
        error: err instanceof Error ? err.message : String(err),
      })
      sanitized.meta = null
    }
  } else if (sanitized.meta && typeof sanitized.meta === 'object' && 'pan' in sanitized.meta) {
    const { pan: _pan, ...restMeta } = sanitized.meta
    sanitized.meta = restMeta
  }

  return sanitized as T
}
