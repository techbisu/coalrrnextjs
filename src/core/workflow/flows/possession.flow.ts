/**
 * src/core/workflow/flows/possession.flow.ts
 *
 * Physical Possession & Geodesic Handover State Machine — SOP §9 canonical 7-state machine.
 * Module: POSSESSION (Module 5)
 *
 * States match WORKFLOW_STATES.POSSESSION and public.workflow_states verbatim.
 * Dead 9-state PascalCase machine is retired per DEC-35/Plan-14.03.
 */

import { WORKFLOW_STAGE } from '@/core/config/workflow-stages'
import { MODULE_CODES } from '@/core/config/module-codes.config'
import { ROLE_NAMES } from '@/core/config/rbac.config'
import type { FlowDefinition } from '../spine/types'

const P = WORKFLOW_STAGE

/** 
 * Canonical POSSESSION_STATES — UPPER_CASE codes matching WORKFLOW_STAGE SSoT.
 * Sequential: AWAITING_DISPATCH → DISPATCHED → CAPTURED → GEOTAG_VERIFIED → SIGNED_LOCKED
 * Exception:  INCOMPLETE (structure standing / landowner not vacated)
 * Exception:  REJECTED   (geodesic/closure failure → re-capture)
 */
export const POSSESSION_STATES = {
  AWAITING_DISPATCH: P.AWAITING_DISPATCH,
  DISPATCHED: P.DISPATCHED,
  CAPTURED: P.CAPTURED,
  GEOTAG_VERIFIED: P.GEOTAG_VERIFIED,
  SIGNED_LOCKED: P.SIGNED_LOCKED,
  INCOMPLETE: P.INCOMPLETE,
  REJECTED: P.REJECTED,
} as const

export type PossessionState = (typeof POSSESSION_STATES)[keyof typeof POSSESSION_STATES]

export const possessionFlow: FlowDefinition = {
  flowCode: 'POSSESSION',
  moduleCode: MODULE_CODES.POSSESSION,
  initialState: POSSESSION_STATES.AWAITING_DISPATCH,
  states: {
    [POSSESSION_STATES.AWAITING_DISPATCH]: {
      code: POSSESSION_STATES.AWAITING_DISPATCH,
      label: 'Awaiting Field Team Dispatch',
      assignedRole: ROLE_NAMES.UNIT_SURVEYOR,
      isInitial: true,
      phase_category: 'INITIAL',
    },
    [POSSESSION_STATES.DISPATCHED]: {
      code: POSSESSION_STATES.DISPATCHED,
      label: 'Field Team Dispatched',
      assignedRole: ROLE_NAMES.UNIT_SURVEYOR,
      phase_category: 'EXECUTION',
    },
    [POSSESSION_STATES.CAPTURED]: {
      code: POSSESSION_STATES.CAPTURED,
      label: 'Field Inspection Captured',
      assignedRole: ROLE_NAMES.UNIT_SURVEYOR,
      phase_category: 'EXECUTION',
    },
    [POSSESSION_STATES.GEOTAG_VERIFIED]: {
      code: POSSESSION_STATES.GEOTAG_VERIFIED,
      label: 'Geodesic Boundary Verified',
      assignedRole: ROLE_NAMES.UNIT_SURVEYOR,
      phase_category: 'VERIFICATION',
    },
    [POSSESSION_STATES.SIGNED_LOCKED]: {
      code: POSSESSION_STATES.SIGNED_LOCKED,
      label: 'Possession Sealed & Locked',
      assignedRole: ROLE_NAMES.COLLIERY_MANAGER,
      isTerminal: true,
      phase_category: 'COMPLETED',
    },
    [POSSESSION_STATES.INCOMPLETE]: {
      code: POSSESSION_STATES.INCOMPLETE,
      label: 'Possession Incomplete (Structure / Landowner)',
      assignedRole: ROLE_NAMES.UNIT_SURVEYOR,
      phase_category: 'ESCALATION',
    },
    [POSSESSION_STATES.REJECTED]: {
      code: POSSESSION_STATES.REJECTED,
      label: 'Geodesic Capture Rejected — Re-survey Required',
      assignedRole: ROLE_NAMES.UNIT_SURVEYOR,
      phase_category: 'REJECTED',
    },
  },
  transitions: [
    // ── Main spine ──────────────────────────────────────────────────────────
    {
      action: 'DISPATCH_TEAM',
      from: POSSESSION_STATES.AWAITING_DISPATCH,
      to: POSSESSION_STATES.DISPATCHED,
      requiredPermissions: ['possession.dispatch'],
      guards: ['cbaChecklistComplete'],
      metadata: { label: 'Dispatch Field Team', variant: 'primary' },
    },
    {
      action: 'SUBMIT_FIELD_CAPTURE',
      from: POSSESSION_STATES.DISPATCHED,
      to: POSSESSION_STATES.CAPTURED,
      requiredPermissions: ['possession.capture'],
      metadata: { label: 'Submit Field Inspection Capture', variant: 'primary' },
    },
    {
      action: 'VERIFY_GEOTAG',
      from: POSSESSION_STATES.CAPTURED,
      to: POSSESSION_STATES.GEOTAG_VERIFIED,
      requiredPermissions: ['possession.verify_geotag'],
      guards: ['geodesicValidated', 'zeroEncroachments'],
      metadata: { label: 'Verify Geodesic & Geotag', variant: 'primary' },
    },
    {
      action: 'SIGN_AND_LOCK',
      from: POSSESSION_STATES.GEOTAG_VERIFIED,
      to: POSSESSION_STATES.SIGNED_LOCKED,
      requiredPermissions: ['possession.sign_manager'],
      guards: ['geodesicValidated', 'zeroEncroachments'],
      metadata: { label: 'Sign & Lock Possession Record', variant: 'primary' },
    },

    // ── FLAG_INCOMPLETE branch ───────────────────────────────────────────────
    {
      action: 'FLAG_INCOMPLETE',
      from: POSSESSION_STATES.DISPATCHED,
      to: POSSESSION_STATES.INCOMPLETE,
      metadata: {
        label: 'Flag as Incomplete (Structure / Landowner)',
        variant: 'warning',
        meta: { requiresRemarks: true },
      },
    },
    {
      action: 'FLAG_INCOMPLETE',
      from: POSSESSION_STATES.CAPTURED,
      to: POSSESSION_STATES.INCOMPLETE,
      metadata: {
        label: 'Flag as Incomplete after Capture',
        variant: 'warning',
        meta: { requiresRemarks: true },
      },
    },

    // ── RE_CAPTURE from INCOMPLETE ────────────────────────────────────────────
    {
      action: 'RE_CAPTURE_FROM_INCOMPLETE',
      from: POSSESSION_STATES.INCOMPLETE,
      to: POSSESSION_STATES.CAPTURED,
      metadata: { label: 'Re-submit Field Capture (Obstruction Resolved)', variant: 'primary' },
    },
    {
      action: 'RE_CAPTURE_FROM_INCOMPLETE',
      from: POSSESSION_STATES.INCOMPLETE,
      to: POSSESSION_STATES.DISPATCHED,
      metadata: { label: 'Re-dispatch Team (Obstruction Resolved)', variant: 'secondary' },
    },

    // ── REJECT_GEOTAG branch ─────────────────────────────────────────────────
    {
      action: 'REJECT_GEOTAG',
      from: POSSESSION_STATES.CAPTURED,
      to: POSSESSION_STATES.REJECTED,
      metadata: {
        label: 'Reject Geodesic Capture (Closure Failure)',
        variant: 'danger',
        meta: { requiresRemarks: true },
      },
    },

    // ── RE_CAPTURE from REJECTED ─────────────────────────────────────────────
    {
      action: 'RE_CAPTURE_FROM_REJECTED',
      from: POSSESSION_STATES.REJECTED,
      to: POSSESSION_STATES.CAPTURED,
      metadata: { label: 'Re-submit Corrected Capture', variant: 'primary' },
    },
    {
      action: 'RE_CAPTURE_FROM_REJECTED',
      from: POSSESSION_STATES.REJECTED,
      to: POSSESSION_STATES.DISPATCHED,
      metadata: { label: 'Re-dispatch for Full Re-survey', variant: 'secondary' },
    },
  ],
}
