import { z } from 'zod'

export const CANONICAL_ROUTING_ACTIONS = [
  'FORWARD',
  'RETURN',
  'ESCALATE',
  'REVIEW_REQUEST',
  'REVIEW_RESPONSE',
  'RE_EXECUTE',
] as const

export type CanonicalRoutingAction = typeof CANONICAL_ROUTING_ACTIONS[number]

export const ROUTING_ACTION_ALIASES = ['REFER', 'APPROVE', 'REJECT'] as const

export const ALL_ROUTING_ACTION_TYPES = [
  ...CANONICAL_ROUTING_ACTIONS,
  ...ROUTING_ACTION_ALIASES,
] as const

export type AnyRoutingActionType = typeof ALL_ROUTING_ACTION_TYPES[number]

export const ROUTING_MODES = ['AUTO', 'SUGGEST', 'OVERRIDE', 'RECALL'] as const
export type RoutingMode = typeof ROUTING_MODES[number]

export const ROUTING_STATUSES = ['EXECUTED', 'SUPERSEDED', 'ROLLED_BACK'] as const
export type RoutingStatus = typeof ROUTING_STATUSES[number]

/**
 * Normalizes input action to canonical DB enum.
 */
export function normalizeRoutingAction(action: string): CanonicalRoutingAction {
  const upper = action.toUpperCase().trim()
  if (upper === 'REFER') return 'REVIEW_REQUEST'
  if (upper === 'APPROVE') return 'FORWARD'
  if (upper === 'REJECT') return 'RETURN'
  if (CANONICAL_ROUTING_ACTIONS.includes(upper as CanonicalRoutingAction)) {
    return upper as CanonicalRoutingAction
  }
  return 'FORWARD'
}

export const ExecuteRoutingActionSchema = z.object({
  processInstanceId: z.string().uuid().optional(),
  entityType: z.string().min(1, 'validation.required'),
  entityId: z.string().min(1, 'validation.required'),
  action: z.enum(ALL_ROUTING_ACTION_TYPES, {
    message: 'validation.invalid_routing_action',
  }),
  toGroup: z.string().optional(),
  toState: z.string().optional(),
  targetPhase: z.string().optional(),
  mode: z.enum(ROUTING_MODES).default('AUTO'),
  justification: z.string().trim().min(20, 'validation.justification_min_length'),
  recommendation: z.string().optional(),
  actorUserId: z.union([z.number(), z.string()]).optional(),
  targetUserId: z.union([z.number(), z.string()]).optional(),
  reviewerUserId: z.union([z.number(), z.string()]).optional(),
  assignedUserIds: z.array(z.union([z.number(), z.string()])).optional(),
  parentReturnId: z.string().uuid().optional(),
  supersedesId: z.string().uuid().optional(),
  supportingFileId: z.string().uuid().optional(),
})

export type ExecuteRoutingActionInput = z.infer<typeof ExecuteRoutingActionSchema>

export const ReExecuteRoutingActionSchema = z.object({
  justification: z.string().trim().min(20, 'validation.justification_min_length'),
  recommendation: z.string().optional(),
  toGroup: z.string().optional(),
  toState: z.string().optional(),
  targetPhase: z.string().optional(),
  mode: z.enum(ROUTING_MODES).default('AUTO'),
  assignedUserIds: z.array(z.union([z.number(), z.string()])).optional(),
  supportingFileId: z.string().uuid().optional(),
})

export type ReExecuteRoutingActionInput = z.infer<typeof ReExecuteRoutingActionSchema>
