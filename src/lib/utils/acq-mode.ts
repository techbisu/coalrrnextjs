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
