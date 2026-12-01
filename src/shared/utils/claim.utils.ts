/**
 * src/shared/utils/claim.utils.ts
 *
 * Shared helpers for claims.form_i_claim status handling.
 * Used by intake, adjudication, rejection and (later) the claims UI — never re-implemented locally.
 */

import { CLAIM_INACTIVE_STATES, CLAIM_MATCH_STATUS } from '@/core/config/claims.config'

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
 * True when the claim no longer blocks re-filing and no longer occupies its
 * share-register slice (mirrors uq_form_i_claim_active_share_reg).
 */
export function isClaimInactive(state?: string | null): boolean {
  return (CLAIM_INACTIVE_STATES as readonly string[]).includes(String(state || '').trim())
}
