import { ACQ_MODE_ID, resolveWorkflowCode } from '@/core/config/module-codes.config'

/** Statutory entitlement framework applied for an acquisition mode. */
export type AcqModeAlias = 'CBA' | 'RFCTLARR' | 'DP'

const LAND_SCHEDULE_PREFIX = 'LAND_SCHEDULE_'

/**
 * Resolves the entitlement framework alias from a `master.acquisition_mode` id
 * (numeric, bigint or mode name). Reuses the canonical LAND_SCHEDULE workflow
 * machine resolver so the mode→framework mapping lives in exactly one place.
 * Throws fail-loud when the mode cannot be resolved — never guesses CBA.
 */
export function resolveAcqModeAlias(
  acqModeIdOrCode?: string | number | bigint | null
): AcqModeAlias {
  if (acqModeIdOrCode === null || acqModeIdOrCode === undefined || acqModeIdOrCode === '') {
    throw new Error(
      'ACQ_MODE_UNRESOLVED: acquisition mode is required to resolve statutory entitlements'
    )
  }

  const machine = resolveWorkflowCode('LAND_SCHEDULE', acqModeIdOrCode)

  if (machine === `${LAND_SCHEDULE_PREFIX}CBA`) return 'CBA'
  if (machine === `${LAND_SCHEDULE_PREFIX}RFCTLARR`) return 'RFCTLARR'
  return 'DP'
}

/** Mode evidence carried by an R&R payroll row, reconciled against its proposal. */
export interface PayrollAcqModeInput {
  /** `acquisition.acq_proposal.acq_mode_id` — the statutory source of truth. */
  proposal_mode_id?: string | number | bigint | null
  /** `rnr.payroll.acq_mode_id` (legacy rows may be NULL). */
  payroll_mode_id?: string | number | bigint | null
  /** `rnr.payroll.is_rfctlarr_mode` — mode evidence from before the column existed. */
  is_rfctlarr_mode?: boolean | null
  /** Who is being described, for the error message (e.g. `vat 'RNR-2026-0001'`). */
  subject: string
}

function toModeId(value?: string | number | bigint | null): number | null {
  if (value === null || value === undefined || value === '') return null
  const id = Number(value)
  return Number.isFinite(id) ? id : null
}

export interface ResolvedRnrModeSummary {
  acq_mode_id: number | null
  alias: AcqModeAlias | null
  is_rfctlarr_mode: boolean
  error?: string
}

/**
 * Non-throwing variant of `resolveAcqModeAlias` for UI display and form
 * derivation. Derives the R&R framework alias and `is_rfctlarr_mode` flag
 * directly from the proposal's `acq_mode_id` without ever guessing a default.
 */
export function resolveRnrModeSummary(
  acqModeIdOrCode?: string | number | bigint | null
): ResolvedRnrModeSummary {
  const acqModeId = toModeId(acqModeIdOrCode)
  if (acqModeId === null) {
    return {
      acq_mode_id: null,
      alias: null,
      is_rfctlarr_mode: false,
    }
  }
  try {
    const alias = resolveAcqModeAlias(acqModeId)
    return {
      acq_mode_id: acqModeId,
      alias,
      is_rfctlarr_mode: acqModeId === ACQ_MODE_ID.RFCTLARR,
    }
  } catch (err: unknown) {
    return {
      acq_mode_id: acqModeId,
      alias: null,
      is_rfctlarr_mode: false,
      error: err instanceof Error ? err.message : String(err),
    }
  }
}

/**
 * The ONE rule keeping a payroll's own mode evidence in step with its proposal:
 * the proposal's mode wins, and a payroll carrying a different `acq_mode_id`, or
 * an `is_rfctlarr_mode` flag its proposal is not entitled to, is contradictory.
 * Throws fail-loud; callers translate to a `Fail` result. Returns the proposal
 * mode id so callers resolve the framework from the same value they validated.
 */
export function assertPayrollAcqModeConsistent(input: PayrollAcqModeInput): number {
  const proposalModeId = toModeId(input.proposal_mode_id)
  if (proposalModeId === null) {
    throw new Error(`ACQ_MODE_UNRESOLVED: ${input.subject} has no acquisition mode on its proposal`)
  }

  const payrollModeId = toModeId(input.payroll_mode_id)
  if (payrollModeId !== null && payrollModeId !== proposalModeId) {
    throw new Error(
      `ACQ_MODE_CONFLICT: ${input.subject} carries acq_mode_id=${payrollModeId} but its proposal is acq_mode_id=${proposalModeId}`
    )
  }

  if (input.is_rfctlarr_mode && proposalModeId !== ACQ_MODE_ID.RFCTLARR) {
    throw new Error(
      `ACQ_MODE_CONFLICT: ${input.subject} is marked is_rfctlarr_mode but its proposal is acq_mode_id=${proposalModeId}`
    )
  }

  return proposalModeId
}

/** Canonical PostgreSQL `chk_sf_event` trigger values on `master.satellite_freeze`. */
export type FreezeTriggerEvent = 'S9_NOTIFIED' | 'S19_NOTIFIED' | 'DEED_EXECUTED'

/**
 * Maps acquisition mode id to its DB-valid `chk_sf_event` declaration freeze trigger event.
 */
export function freezeTriggerEventForMode(modeId: number): FreezeTriggerEvent {
  if (modeId === ACQ_MODE_ID.CBA) return 'S9_NOTIFIED'
  if (modeId === ACQ_MODE_ID.RFCTLARR) return 'S19_NOTIFIED'
  return 'DEED_EXECUTED'
}

/**
 * Normalizes milestone or legacy satellite freeze trigger codes into canonical
 * `chk_sf_event` values (`'S9_NOTIFIED' | 'S19_NOTIFIED' | 'DEED_EXECUTED'`).
 */
export function normalizeFreezeTriggerEvent(
  rawEvent?: string | null,
  fallbackModeId?: number
): FreezeTriggerEvent {
  const compact = String(rawEvent ?? '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')

  if (
    compact === 'S9NOTIFIED' ||
    compact === 'SECTION9NOTIFICATION' ||
    compact === 'SECTION9NOTIFIED' ||
    compact === 'SEC9NOTIFIED' ||
    compact === 'CBASEC9' ||
    compact === 'GAZETTES9PUBLISHED'
  ) {
    return 'S9_NOTIFIED'
  }

  if (
    compact === 'S19NOTIFIED' ||
    compact === 'SEC19NOTIFIED' ||
    compact === 'SECTION19NOTIFICATION' ||
    compact === 'SECTION19NOTIFIED' ||
    compact === 'RFTS19NOTIFIED' ||
    compact === 'RFCTLARRSEC19' ||
    compact === 'RFCTLARRSECTION19DECLARATION' ||
    compact === 'SEC19PUBLISHED'
  ) {
    return 'S19_NOTIFIED'
  }

  if (
    compact === 'DEEDEXECUTED' ||
    compact === 'DPDEEDEXECUTED' ||
    compact === 'SALEDEEDREGISTRATION' ||
    compact === 'REGISTERED'
  ) {
    return 'DEED_EXECUTED'
  }

  if (fallbackModeId !== undefined) {
    return freezeTriggerEventForMode(fallbackModeId)
  }

  return 'S9_NOTIFIED'
}
