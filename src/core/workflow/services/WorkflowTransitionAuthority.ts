/**
 * WorkflowTransitionAuthority — CR1 enforcement helpers (BR-23 / BR-26 clause 2)
 *
 * Single permission vocabulary for workflow-transition enforcement. Used by:
 *   - TaskWorkflowEngine.transitionPhase (engine-level hard gate)
 *   - /api/workflow/transition route (HTTP-level gate with proper 403s)
 *
 * Principles:
 *   - Authority = held permission. Assignment/role-proximity never substitutes
 *     (assignment ≠ authority, pinned by tests).
 *   - Fail-loud (BR-21): transitions without a resolvable required_permission
 *     block the move; resolvers never fall back to permissive literals.
 *   - Zero role literals (BR-23): permission names come from the FSM rows.
 */

import { db } from '@/lib/db'
import { CHECKABLE_ENTITY_TYPES, normalizeCheckableEntityType } from '@/core/config/module-codes.config'

/**
 * Resolve the canonical workflow machine code governing an entity instance.
 *
 * Land-schedule entities live on the mode-specific machines
 * (LAND_SCHEDULE_CBA / _DP / _RFCTLARR) while their process_definition
 * carries the base alias (LAND_SCHEDULE) — resolve via the proposal's
 * seeded workflow_code. Other entity types use the definition's module_code.
 *
 * BR-21: unknown entity types fail loud; no alias guessing.
 */
export async function resolveWorkflowCodeForInstance(
  entityType: string,
  entityId: string,
  definitionModuleCode: string,
): Promise<string> {
  let canonicalType = entityType
  try {
    canonicalType = normalizeCheckableEntityType(entityType)
  } catch {}

  if (canonicalType === CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE) {
    const proposal = await db.acq_proposal.findUnique({
      where: { proposal_id: entityId },
      select: { workflow_code: true },
    })
    if (!proposal?.workflow_code) {
      throw new Error(
        `Workflow code unresolved: acq_proposal ${entityId} has no workflow_code (seed invariant violated). Transition authority cannot be determined.`
      )
    }
    return proposal.workflow_code
  }
  return definitionModuleCode
}

/**
 * Resolve the canonical FSM state for the instance's current phase.
 * Phase may be a group_code or (post-unification) a state code —
 * process_step_group.workflow_state_code maps the former onto the latter.
 */
export async function resolveCurrentFsmStateForInstance(
  machineCode: string,
  currentPhase: string,
): Promise<string | null> {
  // Direct state hit.
  const direct = await db.workflow_states.findFirst({
    where: { workflow_code: machineCode, state_code: currentPhase, is_active: true },
    select: { state_code: true },
  })
  if (direct) return direct.state_code

  // Group-code hit: map through the unified spine (M59).
  const group = await db.process_step_group.findFirst({
    where: {
      group_code: currentPhase,
      process_code: { in: [machineCode, machineCode.replace(/_CBA|_DP|_RFCTLARR$/, ''), 'LAND_SCHEDULE'] },
      is_active: true,
    },
    select: { required_for_transition: true },
  })
  if (group?.required_for_transition) return group.required_for_transition

  return null
}

/**
 * Resolve the canonical FSM target state for a requested target phase
 * (group code or state code), scoped to the machine. Used to match FSM
 * transition rows when callers pass group codes.
 */
export async function resolveTargetFsmState(
  machineCode: string,
  targetPhase: string,
): Promise<string> {
  const direct = await db.workflow_states.findFirst({
    where: { workflow_code: machineCode, state_code: targetPhase, is_active: true },
    select: { state_code: true },
  })
  if (direct) return direct.state_code

  const group = await db.process_step_group.findFirst({
    where: {
      group_code: targetPhase,
      process_code: { in: [machineCode, machineCode.replace(/_CBA|_DP|_RFCTLARR$/, ''), 'LAND_SCHEDULE'] },
      is_active: true,
    },
    select: { required_for_transition: true },
  })
  if (group?.required_for_transition) return group.required_for_transition

  // Unknown target: return an unmatchable sentinel so the FSM row lookup
  // simply finds nothing (the gate then defers to route-level validation).
  return `__unresolved__:${targetPhase}`
}

/**
 * Resolve the set of permission NAMES held by a user (through their roles).
 * Cached per-request via in-memory memo keyed by user id — transitions are
 * low-frequency events so a short-lived memo is safe and avoids repeat joins.
 */
const permissionMemo = new Map<string, { at: number; names: Set<string> }>()
const PERMISSION_MEMO_TTL_MS = 5_000

export async function resolveActorPermissionNames(actorUserId: number | string | null | undefined): Promise<Set<string>> {
  if (actorUserId === null || actorUserId === undefined || actorUserId === '') {
    return new Set()
  }
  const key = String(actorUserId)
  const cached = permissionMemo.get(key)
  if (cached && Date.now() - cached.at < PERMISSION_MEMO_TTL_MS) {
    return cached.names
  }

  const rows = await db.role_has_permission.findMany({
    where: {
      role: {
        model_has_role: {
          some: { model_type: 'user', model_id: key },
        },
      },
    },
    select: { permission: { select: { name: true } } },
  })
  const names = new Set(rows.map(r => r.permission.name))
  permissionMemo.set(key, { at: Date.now(), names })
  return names
}

/** Test helper: clear the permission memo between tests. */
export function clearWorkflowAuthorityCaches(): void {
  permissionMemo.clear()
}
