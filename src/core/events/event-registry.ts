/**
 * src/core/events/event-registry.ts
 *
 * Single Source of Truth (SSoT) for all Domain, Workflow, and Notification Events in COALRR.
 * Phase 5 Event Bus Discipline:
 * - Strongly typed payloads for every event
 * - Delivery classification: IN_TX_NOTIFY_ONLY (SSE/audit) vs REACTION_SUBSCRIBED (worker reaction) vs NOTIFICATION_RULE
 * - Guarantees Zero Orphan Events: every registered event must have >= 1 subscriber/handler or documented SSE notify channel.
 */

export interface WorkflowRouteChangedPayload {
  routing_action_id: string
  entity_type: string
  entity_id: string
  assignees: number[]
  desks: string[]
  mode: 'AUTO' | 'SUGGEST' | 'OVERRIDE'
  action_type: string
}

export interface SectionCompletedPayload {
  entity_type: string
  entity_id: string
  section_key: string
  is_complete: boolean
  completed_at: number
}

export type ChecklistItemSubmittedPayload = {
  chk_id: string
  checkable_type: string
  checkable_id: string
  status: string
  document_id?: string
  user_id?: string
  module_code?: string
}

export type ChecklistStageSatisfiedPayload = {
  stage_code: string
  checkable_type: string
  checkable_id: string
  user_id?: string
  module_code?: string
}

export type ChecklistUpdatedPayload = {
  checkable_type: string
  checkable_id: string
  module_code?: string
  timestamp: number
}

export type EventDeliveryMode =
  | 'IN_TX_NOTIFY_ONLY'     // Sync in-tx route/change; outbox notifies SSE & audit; correctness NEVER rides event
  | 'REACTION_SUBSCRIBED'   // Worker reaction (e.g. document invalidation, milestone syncing, claim payment eligibility)
  | 'NOTIFICATION_RULE'     // Triggers user-facing SMS/email/push via notification_rule

export interface EventDefinition<TPayload = any> {
  name: string
  module: string
  category: 'WORKFLOW' | 'DOMAIN' | 'DISBURSEMENT' | 'EMPLOYMENT' | 'PAF' | 'PROPOSAL' | 'PROJECT' | 'ADMIN' | 'FILE'
  delivery: EventDeliveryMode
  sseBroadcast: boolean
  description: string
  _type?: TPayload
}

export const KNOWN_EVENTS = {
  // Workflow & Sections (Phase 5)
  WORKFLOW_ROUTE_CHANGED: 'WORKFLOW_ROUTE_CHANGED',
  SECTION_COMPLETED: 'SECTION_COMPLETED',
  WORKFLOW_UPDATED: 'WORKFLOW_UPDATED',
  STEP_GROUP_COMPLETED: 'STEP_GROUP_COMPLETED',

  // Acquisition & Milestones
  ACQUISITION_NOTIFIED: 'ACQUISITION_NOTIFIED',
  POSSESSION_VERIFIED: 'POSSESSION_VERIFIED',
  MOUZA_ADDED_TO_PROJECT: 'MOUZA_ADDED_TO_PROJECT',
  FORM_XXII_APPROVED: 'FORM_XXII_APPROVED',
  MILESTONE_PROGRESSION_COMPLETED: 'MILESTONE_PROGRESSION_COMPLETED',
  PLOTS_RELEASED_TO_M3: 'PLOTS_RELEASED_TO_M3',
  PLOT_PRIOR_PURCHASE_TAGGED: 'PLOT_PRIOR_PURCHASE_TAGGED',

  // Compensation & Claims
  COMPENSATION_AWARD_PUBLISHED: 'COMPENSATION_AWARD_PUBLISHED',
  AWARD_PUBLISHED: 'AWARD_PUBLISHED',
  RNR_PAYROLL_APPROVED: 'RNR_PAYROLL_APPROVED',
  RNR_AWARD_PUBLISHED: 'RNR_AWARD_PUBLISHED',
  COMPENSATION_WINDOW_EXPIRED: 'COMPENSATION_WINDOW_EXPIRED',
  CLAIM_WINDOW_CLEARED: 'CLAIM_WINDOW_CLEARED',
  CLAIM_PAYMENT_ELIGIBLE: 'CLAIM_PAYMENT_ELIGIBLE',
  CLAIM_STATE_CHANGED: 'CLAIM_STATE_CHANGED',
  CLAIM_SUBMITTED: 'CLAIM_SUBMITTED',
  CLAIM_TITLE_CLEARED: 'CLAIM_TITLE_CLEARED',

  // Disbursement
  DISBURSEMENT_ORDER_APPROVED: 'DISBURSEMENT_ORDER_APPROVED',
  DISBURSEMENT_COMPLETED: 'DISBURSEMENT_COMPLETED',
  DISBURSEMENT_SETTLED: 'DISBURSEMENT_SETTLED',
  DISBURSEMENT_TRIBUNAL_TRANSFORMED: 'DISBURSEMENT_TRIBUNAL_TRANSFORMED',
  DISBURSEMENT_RELEASED: 'DISBURSEMENT_RELEASED',

  // PAF & R&R
  PAF_CENSUS_LOCKED: 'PAF_CENSUS_LOCKED',
  CENSUS_LOCKED: 'CENSUS_LOCKED',
  PafCensusLockedEvent: 'PafCensusLockedEvent',
  PafRegistered: 'PafRegistered',
  PafSubmitted: 'PafSubmitted',
  PafVerified: 'PafVerified',
  PafLocked: 'PafLocked',

  // Employment
  POOL_THRESHOLD_MET: 'POOL_THRESHOLD_MET',
  NOMINATION_SUBMITTED: 'NOMINATION_SUBMITTED',
  NOMINEE_APPOINTED: 'NOMINEE_APPOINTED',
  EMPLOYMENT_APPOINTED: 'EMPLOYMENT_APPOINTED',
  employmentAppointed: 'employmentAppointed',

  // Proposal Lifecycle
  PROPOSAL_CREATED: 'PROPOSAL_CREATED',
  PROPOSAL_SUBMITTED: 'PROPOSAL_SUBMITTED',
  PROPOSAL_STATE_TRANSITIONED: 'PROPOSAL_STATE_TRANSITIONED',
  PROPOSAL_RETURNED: 'PROPOSAL_RETURNED',
  PROPOSAL_APPROVED: 'PROPOSAL_APPROVED',
  PROPOSAL_REJECTED: 'PROPOSAL_REJECTED',
  PROPOSAL_CANCELLED: 'PROPOSAL_CANCELLED',
  PROPOSAL_BOARD_APPROVED: 'PROPOSAL_BOARD_APPROVED',
  PROJECT_LIMIT_REVISED: 'PROJECT_LIMIT_REVISED',
  PROPOSAL_LIMIT_BREACHED: 'PROPOSAL_LIMIT_BREACHED',

  // Project Lifecycle
  PROJECT_CREATED: 'PROJECT_CREATED',
  PROJECT_UPDATED: 'PROJECT_UPDATED',
  PROJECT_DELETED: 'PROJECT_DELETED',
  PROJECT_BASELINE_LOCKED: 'PROJECT_BASELINE_LOCKED',
  PROJECT_LOCKED: 'PROJECT_LOCKED',

  // Documents & Files
  DOCUMENT_REVIEWED: 'DOCUMENT_REVIEWED',
  DOCUMENT_REVISION_REQUESTED: 'DOCUMENT_REVISION_REQUESTED',
  DOCUMENT_VOIDED: 'DOCUMENT_VOIDED',
  DOCUMENT_DELETED: 'DOCUMENT_DELETED',
  DOCUMENT_GENERATED: 'DOCUMENT_GENERATED',
  DOCUMENT_PDF_READY: 'DOCUMENT_PDF_READY',
  FILE_UPLOADED: 'FILE_UPLOADED',
  FILE_ASSIGNED: 'FILE_ASSIGNED',

  // Admin & Security
  MASTER_DATA_UPDATED: 'MASTER_DATA_UPDATED',
  SETTINGS_CHANGED: 'SETTINGS_CHANGED',
  USER_LOGIN_OTP: 'USER_LOGIN_OTP',
  USER_LOGIN_OTP_EMAIL_FALLBACK: 'USER_LOGIN_OTP_EMAIL_FALLBACK',
  USER_ROLE_ASSIGNED: 'USER_ROLE_ASSIGNED',
  GENERIC_OTP_REQUESTED: 'GENERIC_OTP_REQUESTED',
  ADMIN_ROLE_CREATED: 'ADMIN_ROLE_CREATED',
  ADMIN_ROLE_UPDATED: 'ADMIN_ROLE_UPDATED',
  ADMIN_USER_CREATED: 'ADMIN_USER_CREATED',
  ADMIN_USER_UPDATED: 'ADMIN_USER_UPDATED',

  // Checklist Events (Phase 2)
  CHECKLIST_ITEM_SUBMITTED: 'CHECKLIST_ITEM_SUBMITTED',
  CHECKLIST_STAGE_SATISFIED: 'CHECKLIST_STAGE_SATISFIED',
  CHECKLIST_UPDATED: 'CHECKLIST_UPDATED',
  CHECKLIST_DEADLINE_APPROACHING: 'CHECKLIST_DEADLINE_APPROACHING',
} as const

export type KnownEventName = (typeof KNOWN_EVENTS)[keyof typeof KNOWN_EVENTS]

export const EVENT_REGISTRY: Record<KnownEventName, EventDefinition> = {
  // Workflow & Sections
  WORKFLOW_ROUTE_CHANGED: {
    name: KNOWN_EVENTS.WORKFLOW_ROUTE_CHANGED,
    module: 'workflow',
    category: 'WORKFLOW',
    delivery: 'IN_TX_NOTIFY_ONLY',
    sseBroadcast: true,
    description: 'Fired when a routing action executes. Correctness is in-tx; event notifies SSE stream and inbox.',
  },
  SECTION_COMPLETED: {
    name: KNOWN_EVENTS.SECTION_COMPLETED,
    module: 'workflow',
    category: 'WORKFLOW',
    delivery: 'IN_TX_NOTIFY_ONLY',
    sseBroadcast: true,
    description: 'Fired when a domain section is completed or updated, powering workspace live badges.',
  },
  WORKFLOW_UPDATED: {
    name: KNOWN_EVENTS.WORKFLOW_UPDATED,
    module: 'workflow',
    category: 'WORKFLOW',
    delivery: 'IN_TX_NOTIFY_ONLY',
    sseBroadcast: true,
    description: 'Broadcasts workflow state refresh to connected clients.',
  },
  STEP_GROUP_COMPLETED: {
    name: KNOWN_EVENTS.STEP_GROUP_COMPLETED,
    module: 'workflow',
    category: 'WORKFLOW',
    delivery: 'IN_TX_NOTIFY_ONLY',
    sseBroadcast: true,
    description: 'Fired when all tasks in a step group are completed.',
  },

  // Acquisition & Milestones
  ACQUISITION_NOTIFIED: {
    name: KNOWN_EVENTS.ACQUISITION_NOTIFIED,
    module: 'land-acquisition',
    category: 'DOMAIN',
    delivery: 'REACTION_SUBSCRIBED',
    sseBroadcast: true,
    description: 'Fired when Section 9/19 notification published; initializes satellite freeze and PAF process.',
  },
  POSSESSION_VERIFIED: {
    name: KNOWN_EVENTS.POSSESSION_VERIFIED,
    module: 'possession',
    category: 'DOMAIN',
    delivery: 'REACTION_SUBSCRIBED',
    sseBroadcast: true,
    description: 'Fired when land possession verified; syncs POSSESSION_TAKEN manual milestone.',
  },
  MOUZA_ADDED_TO_PROJECT: {
    name: KNOWN_EVENTS.MOUZA_ADDED_TO_PROJECT,
    module: 'project-master',
    category: 'PROJECT',
    delivery: 'REACTION_SUBSCRIBED',
    sseBroadcast: false,
    description: 'Fired when mouza is attached to project.',
  },
  FORM_XXII_APPROVED: {
    name: KNOWN_EVENTS.FORM_XXII_APPROVED,
    module: 'land-acquisition',
    category: 'DOMAIN',
    delivery: 'REACTION_SUBSCRIBED',
    sseBroadcast: false,
    description: 'Fired when Form-XXII deviation is approved.',
  },
  MILESTONE_PROGRESSION_COMPLETED: {
    name: KNOWN_EVENTS.MILESTONE_PROGRESSION_COMPLETED,
    module: 'workflow',
    category: 'WORKFLOW',
    delivery: 'REACTION_SUBSCRIBED',
    sseBroadcast: true,
    description: 'Fired when ProposalMilestoneProgressionService advances workflow state after a manual milestone.',
  },
  PLOTS_RELEASED_TO_M3: {
    name: KNOWN_EVENTS.PLOTS_RELEASED_TO_M3,
    module: 'claims',
    category: 'DOMAIN',
    delivery: 'REACTION_SUBSCRIBED',
    sseBroadcast: true,
    description: 'Fired when approved land acquisition plots are released and locked in M3 claims share_register.',
  },
  PLOT_PRIOR_PURCHASE_TAGGED: {
    name: KNOWN_EVENTS.PLOT_PRIOR_PURCHASE_TAGGED,
    module: 'land-acquisition',
    category: 'DOMAIN',
    delivery: 'REACTION_SUBSCRIBED',
    sseBroadcast: true,
    description: 'Fired when a prior land purchase is tagged on a PAF family for compensation eligibility.',
  },

  // Compensation & Claims
  COMPENSATION_AWARD_PUBLISHED: {
    name: KNOWN_EVENTS.COMPENSATION_AWARD_PUBLISHED,
    module: 'compensation-payroll',
    category: 'DOMAIN',
    delivery: 'REACTION_SUBSCRIBED',
    sseBroadcast: true,
    description: 'Fired when compensation award is published; invalidates contextual documents.',
  },
  AWARD_PUBLISHED: {
    name: KNOWN_EVENTS.AWARD_PUBLISHED,
    module: 'compensation-payroll',
    category: 'DOMAIN',
    delivery: 'REACTION_SUBSCRIBED',
    sseBroadcast: true,
    description: 'Alias for award publication.',
  },
  RNR_PAYROLL_APPROVED: {
    name: KNOWN_EVENTS.RNR_PAYROLL_APPROVED,
    module: 'rnr-payroll',
    category: 'DOMAIN',
    delivery: 'REACTION_SUBSCRIBED',
    sseBroadcast: true,
    description: 'Fired when R&R payroll is approved.',
  },
  RNR_AWARD_PUBLISHED: {
    name: KNOWN_EVENTS.RNR_AWARD_PUBLISHED,
    module: 'rnr-payroll',
    category: 'DOMAIN',
    delivery: 'REACTION_SUBSCRIBED',
    sseBroadcast: true,
    description: 'Fired when R&R award is published.',
  },
  COMPENSATION_WINDOW_EXPIRED: {
    name: KNOWN_EVENTS.COMPENSATION_WINDOW_EXPIRED,
    module: 'claims',
    category: 'DOMAIN',
    delivery: 'REACTION_SUBSCRIBED',
    sseBroadcast: false,
    description: 'Fired by compensation sweep when claim window expires.',
  },
  CLAIM_WINDOW_CLEARED: {
    name: KNOWN_EVENTS.CLAIM_WINDOW_CLEARED,
    module: 'claims',
    category: 'DOMAIN',
    delivery: 'REACTION_SUBSCRIBED',
    sseBroadcast: false,
    description: 'Fired when claim intake statutory window is clear.',
  },
  CLAIM_PAYMENT_ELIGIBLE: {
    name: KNOWN_EVENTS.CLAIM_PAYMENT_ELIGIBLE,
    module: 'claims',
    category: 'DOMAIN',
    delivery: 'REACTION_SUBSCRIBED',
    sseBroadcast: true,
    description: 'Fired when claim transitions to PaymentEligible.',
  },
  CLAIM_STATE_CHANGED: {
    name: KNOWN_EVENTS.CLAIM_STATE_CHANGED,
    module: 'claims',
    category: 'DOMAIN',
    delivery: 'REACTION_SUBSCRIBED',
    sseBroadcast: true,
    description: 'Fired on claim state machine transitions.',
  },
  CLAIM_SUBMITTED: {
    name: KNOWN_EVENTS.CLAIM_SUBMITTED,
    module: 'claims',
    category: 'DOMAIN',
    delivery: 'REACTION_SUBSCRIBED',
    sseBroadcast: true,
    description: 'Fired when a citizen claim is submitted.',
  },
  CLAIM_TITLE_CLEARED: {
    name: KNOWN_EVENTS.CLAIM_TITLE_CLEARED,
    module: 'claims',
    category: 'DOMAIN',
    delivery: 'REACTION_SUBSCRIBED',
    sseBroadcast: true,
    description: 'Fired when a claim title is cleared.',
  },

  // Disbursement
  DISBURSEMENT_ORDER_APPROVED: {
    name: KNOWN_EVENTS.DISBURSEMENT_ORDER_APPROVED,
    module: 'disbursement',
    category: 'DISBURSEMENT',
    delivery: 'REACTION_SUBSCRIBED',
    sseBroadcast: true,
    description: 'Fired when disbursement order is approved.',
  },
  DISBURSEMENT_COMPLETED: {
    name: KNOWN_EVENTS.DISBURSEMENT_COMPLETED,
    module: 'disbursement',
    category: 'DISBURSEMENT',
    delivery: 'REACTION_SUBSCRIBED',
    sseBroadcast: true,
    description: 'Fired when disbursement payment executes; triggers XOR revocation and marks claim paid.',
  },
  DISBURSEMENT_SETTLED: {
    name: KNOWN_EVENTS.DISBURSEMENT_SETTLED,
    module: 'disbursement',
    category: 'DISBURSEMENT',
    delivery: 'REACTION_SUBSCRIBED',
    sseBroadcast: true,
    description: 'Fired when disbursement settlement completes.',
  },
  DISBURSEMENT_TRIBUNAL_TRANSFORMED: {
    name: KNOWN_EVENTS.DISBURSEMENT_TRIBUNAL_TRANSFORMED,
    module: 'disbursement',
    category: 'DISBURSEMENT',
    delivery: 'REACTION_SUBSCRIBED',
    sseBroadcast: false,
    description: 'Fired when disputed disbursement is transformed to court deposit.',
  },
  DISBURSEMENT_RELEASED: {
    name: KNOWN_EVENTS.DISBURSEMENT_RELEASED,
    module: 'disbursement',
    category: 'DISBURSEMENT',
    delivery: 'REACTION_SUBSCRIBED',
    sseBroadcast: true,
    description: 'Fired when funds are released for disbursement.',
  },

  // PAF & R&R
  PAF_CENSUS_LOCKED: {
    name: KNOWN_EVENTS.PAF_CENSUS_LOCKED,
    module: 'paf-census',
    category: 'PAF',
    delivery: 'REACTION_SUBSCRIBED',
    sseBroadcast: true,
    description: 'Fired when PAF census baseline is sealed and locked.',
  },
  CENSUS_LOCKED: {
    name: KNOWN_EVENTS.CENSUS_LOCKED,
    module: 'paf-census',
    category: 'PAF',
    delivery: 'REACTION_SUBSCRIBED',
    sseBroadcast: true,
    description: 'Alias for PAF census locking.',
  },
  PafCensusLockedEvent: {
    name: KNOWN_EVENTS.PafCensusLockedEvent,
    module: 'paf-census',
    category: 'PAF',
    delivery: 'REACTION_SUBSCRIBED',
    sseBroadcast: true,
    description: 'Domain event class name alias for PAF census locking.',
  },
  PafRegistered: {
    name: KNOWN_EVENTS.PafRegistered,
    module: 'paf-census',
    category: 'PAF',
    delivery: 'REACTION_SUBSCRIBED',
    sseBroadcast: true,
    description: 'Fired when PAF family is registered.',
  },
  PafSubmitted: {
    name: KNOWN_EVENTS.PafSubmitted,
    module: 'paf-census',
    category: 'PAF',
    delivery: 'REACTION_SUBSCRIBED',
    sseBroadcast: true,
    description: 'Fired when PAF family is submitted for verification.',
  },
  PafVerified: {
    name: KNOWN_EVENTS.PafVerified,
    module: 'paf-census',
    category: 'PAF',
    delivery: 'REACTION_SUBSCRIBED',
    sseBroadcast: true,
    description: 'Fired when PAF family survey is verified by field officer.',
  },
  PafLocked: {
    name: KNOWN_EVENTS.PafLocked,
    module: 'paf-census',
    category: 'PAF',
    delivery: 'REACTION_SUBSCRIBED',
    sseBroadcast: true,
    description: 'Fired when PAF family record is locked.',
  },

  // Employment
  POOL_THRESHOLD_MET: {
    name: KNOWN_EVENTS.POOL_THRESHOLD_MET,
    module: 'employment',
    category: 'EMPLOYMENT',
    delivery: 'REACTION_SUBSCRIBED',
    sseBroadcast: true,
    description: 'Fired when nominee pool land threshold (2.0 acres) is reached.',
  },
  NOMINATION_SUBMITTED: {
    name: KNOWN_EVENTS.NOMINATION_SUBMITTED,
    module: 'employment',
    category: 'EMPLOYMENT',
    delivery: 'REACTION_SUBSCRIBED',
    sseBroadcast: true,
    description: 'Fired when employment nomination is submitted.',
  },
  NOMINEE_APPOINTED: {
    name: KNOWN_EVENTS.NOMINEE_APPOINTED,
    module: 'employment',
    category: 'EMPLOYMENT',
    delivery: 'REACTION_SUBSCRIBED',
    sseBroadcast: true,
    description: 'Fired when nominee is appointed.',
  },
  EMPLOYMENT_APPOINTED: {
    name: KNOWN_EVENTS.EMPLOYMENT_APPOINTED,
    module: 'employment',
    category: 'EMPLOYMENT',
    delivery: 'REACTION_SUBSCRIBED',
    sseBroadcast: true,
    description: 'Fired when candidate receives appointment order; revokes nominee share from pool (BR-2).',
  },
  employmentAppointed: {
    name: KNOWN_EVENTS.employmentAppointed,
    module: 'employment',
    category: 'EMPLOYMENT',
    delivery: 'REACTION_SUBSCRIBED',
    sseBroadcast: true,
    description: 'CamelCase alias for EMPLOYMENT_APPOINTED.',
  },

  // Proposal Lifecycle
  PROPOSAL_CREATED: {
    name: KNOWN_EVENTS.PROPOSAL_CREATED,
    module: 'land-acquisition',
    category: 'PROPOSAL',
    delivery: 'REACTION_SUBSCRIBED',
    sseBroadcast: true,
    description: 'Fired when a new land schedule proposal is drafted.',
  },
  PROPOSAL_SUBMITTED: {
    name: KNOWN_EVENTS.PROPOSAL_SUBMITTED,
    module: 'land-acquisition',
    category: 'PROPOSAL',
    delivery: 'REACTION_SUBSCRIBED',
    sseBroadcast: true,
    description: 'Fired when proposal is submitted from Drafting.',
  },
  PROPOSAL_STATE_TRANSITIONED: {
    name: KNOWN_EVENTS.PROPOSAL_STATE_TRANSITIONED,
    module: 'land-acquisition',
    category: 'PROPOSAL',
    delivery: 'REACTION_SUBSCRIBED',
    sseBroadcast: true,
    description: 'Fired on proposal state transition.',
  },
  PROPOSAL_RETURNED: {
    name: KNOWN_EVENTS.PROPOSAL_RETURNED,
    module: 'land-acquisition',
    category: 'PROPOSAL',
    delivery: 'REACTION_SUBSCRIBED',
    sseBroadcast: true,
    description: 'Fired when proposal is returned; voids contextual documents and re-evaluates checklist.',
  },
  PROPOSAL_APPROVED: {
    name: KNOWN_EVENTS.PROPOSAL_APPROVED,
    module: 'land-acquisition',
    category: 'PROPOSAL',
    delivery: 'NOTIFICATION_RULE',
    sseBroadcast: true,
    description: 'Fired when proposal receives final administrative approval.',
  },
  PROPOSAL_REJECTED: {
    name: KNOWN_EVENTS.PROPOSAL_REJECTED,
    module: 'land-acquisition',
    category: 'PROPOSAL',
    delivery: 'REACTION_SUBSCRIBED',
    sseBroadcast: true,
    description: 'Fired when proposal is rejected.',
  },
  PROPOSAL_CANCELLED: {
    name: KNOWN_EVENTS.PROPOSAL_CANCELLED,
    module: 'land-acquisition',
    category: 'PROPOSAL',
    delivery: 'REACTION_SUBSCRIBED',
    sseBroadcast: true,
    description: 'Fired when proposal is cancelled.',
  },
  PROPOSAL_BOARD_APPROVED: {
    name: KNOWN_EVENTS.PROPOSAL_BOARD_APPROVED,
    module: 'land-acquisition',
    category: 'PROPOSAL',
    delivery: 'REACTION_SUBSCRIBED',
    sseBroadcast: true,
    description: 'Fired when proposal deviation is approved by Board.',
  },
  PROJECT_LIMIT_REVISED: {
    name: KNOWN_EVENTS.PROJECT_LIMIT_REVISED,
    module: 'project-master',
    category: 'PROJECT',
    delivery: 'REACTION_SUBSCRIBED',
    sseBroadcast: false,
    description: 'Fired when project baseline budget or area limit is revised.',
  },
  PROPOSAL_LIMIT_BREACHED: {
    name: KNOWN_EVENTS.PROPOSAL_LIMIT_BREACHED,
    module: 'land-acquisition',
    category: 'PROPOSAL',
    delivery: 'REACTION_SUBSCRIBED',
    sseBroadcast: true,
    description: 'Fired when proposal budget/area exceeds project baseline limits.',
  },

  // Project Lifecycle
  PROJECT_CREATED: {
    name: KNOWN_EVENTS.PROJECT_CREATED,
    module: 'project-master',
    category: 'PROJECT',
    delivery: 'NOTIFICATION_RULE',
    sseBroadcast: false,
    description: 'Fired when new project is created.',
  },
  PROJECT_UPDATED: {
    name: KNOWN_EVENTS.PROJECT_UPDATED,
    module: 'project-master',
    category: 'PROJECT',
    delivery: 'REACTION_SUBSCRIBED',
    sseBroadcast: false,
    description: 'Fired when project details are updated.',
  },
  PROJECT_DELETED: {
    name: KNOWN_EVENTS.PROJECT_DELETED,
    module: 'project-master',
    category: 'PROJECT',
    delivery: 'REACTION_SUBSCRIBED',
    sseBroadcast: false,
    description: 'Fired when project is deleted.',
  },
  PROJECT_BASELINE_LOCKED: {
    name: KNOWN_EVENTS.PROJECT_BASELINE_LOCKED,
    module: 'project-master',
    category: 'PROJECT',
    delivery: 'NOTIFICATION_RULE',
    sseBroadcast: false,
    description: 'Fired when project baseline limits are permanently locked.',
  },
  PROJECT_LOCKED: {
    name: KNOWN_EVENTS.PROJECT_LOCKED,
    module: 'project-master',
    category: 'PROJECT',
    delivery: 'REACTION_SUBSCRIBED',
    sseBroadcast: false,
    description: 'Alias for project baseline lock.',
  },

  // Documents & Files
  DOCUMENT_REVIEWED: {
    name: KNOWN_EVENTS.DOCUMENT_REVIEWED,
    module: 'document-engine',
    category: 'FILE',
    delivery: 'REACTION_SUBSCRIBED',
    sseBroadcast: false,
    description: 'Fired when generated document is reviewed.',
  },
  DOCUMENT_REVISION_REQUESTED: {
    name: KNOWN_EVENTS.DOCUMENT_REVISION_REQUESTED,
    module: 'document-engine',
    category: 'FILE',
    delivery: 'REACTION_SUBSCRIBED',
    sseBroadcast: false,
    description: 'Fired when reviewer requests document revision.',
  },
  DOCUMENT_VOIDED: {
    name: KNOWN_EVENTS.DOCUMENT_VOIDED,
    module: 'document-engine',
    category: 'FILE',
    delivery: 'REACTION_SUBSCRIBED',
    sseBroadcast: false,
    description: 'Fired when document instance is voided; resets checklist submission.',
  },
  DOCUMENT_DELETED: {
    name: KNOWN_EVENTS.DOCUMENT_DELETED,
    module: 'document-engine',
    category: 'FILE',
    delivery: 'REACTION_SUBSCRIBED',
    sseBroadcast: false,
    description: 'Fired when document draft is deleted; cleans up checklist pointer.',
  },
  DOCUMENT_GENERATED: {
    name: KNOWN_EVENTS.DOCUMENT_GENERATED,
    module: 'document-engine',
    category: 'FILE',
    delivery: 'REACTION_SUBSCRIBED',
    sseBroadcast: true,
    description: 'Fired when document PDF generation completes.',
  },
  DOCUMENT_PDF_READY: {
    name: KNOWN_EVENTS.DOCUMENT_PDF_READY,
    module: 'document-engine',
    category: 'FILE',
    delivery: 'IN_TX_NOTIFY_ONLY',
    sseBroadcast: true,
    description: 'Fired when document PDF generation completes and file is ready for download/preview.',
  },
  FILE_UPLOADED: {
    name: KNOWN_EVENTS.FILE_UPLOADED,
    module: 'file-management',
    category: 'FILE',
    delivery: 'NOTIFICATION_RULE',
    sseBroadcast: false,
    description: 'Fired when file is uploaded to file store.',
  },
  FILE_ASSIGNED: {
    name: KNOWN_EVENTS.FILE_ASSIGNED,
    module: 'file-management',
    category: 'FILE',
    delivery: 'NOTIFICATION_RULE',
    sseBroadcast: false,
    description: 'Fired when file is linked to an entity workspace.',
  },

  // Admin & Security
  MASTER_DATA_UPDATED: {
    name: KNOWN_EVENTS.MASTER_DATA_UPDATED,
    module: 'admin',
    category: 'ADMIN',
    delivery: 'NOTIFICATION_RULE',
    sseBroadcast: false,
    description: 'Fired when master data table is updated.',
  },
  SETTINGS_CHANGED: {
    name: KNOWN_EVENTS.SETTINGS_CHANGED,
    module: 'admin',
    category: 'ADMIN',
    delivery: 'NOTIFICATION_RULE',
    sseBroadcast: false,
    description: 'Fired when enterprise system configuration is changed.',
  },
  USER_LOGIN_OTP: {
    name: KNOWN_EVENTS.USER_LOGIN_OTP,
    module: 'auth',
    category: 'ADMIN',
    delivery: 'NOTIFICATION_RULE',
    sseBroadcast: false,
    description: 'Fired when user requests login SMS OTP.',
  },
  USER_LOGIN_OTP_EMAIL_FALLBACK: {
    name: KNOWN_EVENTS.USER_LOGIN_OTP_EMAIL_FALLBACK,
    module: 'auth',
    category: 'ADMIN',
    delivery: 'NOTIFICATION_RULE',
    sseBroadcast: false,
    description: 'Fired when user requests email fallback OTP.',
  },
  USER_ROLE_ASSIGNED: {
    name: KNOWN_EVENTS.USER_ROLE_ASSIGNED,
    module: 'iam',
    category: 'ADMIN',
    delivery: 'NOTIFICATION_RULE',
    sseBroadcast: false,
    description: 'Fired when role is assigned to user.',
  },
  GENERIC_OTP_REQUESTED: {
    name: KNOWN_EVENTS.GENERIC_OTP_REQUESTED,
    module: 'auth',
    category: 'ADMIN',
    delivery: 'NOTIFICATION_RULE',
    sseBroadcast: false,
    description: 'Fired for generic verification OTP.',
  },
  ADMIN_ROLE_CREATED: {
    name: KNOWN_EVENTS.ADMIN_ROLE_CREATED,
    module: 'iam',
    category: 'ADMIN',
    delivery: 'REACTION_SUBSCRIBED',
    sseBroadcast: false,
    description: 'Fired when role is created.',
  },
  ADMIN_ROLE_UPDATED: {
    name: KNOWN_EVENTS.ADMIN_ROLE_UPDATED,
    module: 'iam',
    category: 'ADMIN',
    delivery: 'REACTION_SUBSCRIBED',
    sseBroadcast: false,
    description: 'Fired when role is updated.',
  },
  ADMIN_USER_CREATED: {
    name: KNOWN_EVENTS.ADMIN_USER_CREATED,
    module: 'iam',
    category: 'ADMIN',
    delivery: 'REACTION_SUBSCRIBED',
    sseBroadcast: false,
    description: 'Fired when admin user is created.',
  },
  ADMIN_USER_UPDATED: {
    name: KNOWN_EVENTS.ADMIN_USER_UPDATED,
    module: 'iam',
    category: 'ADMIN',
    delivery: 'REACTION_SUBSCRIBED',
    sseBroadcast: false,
    description: 'Fired when admin user is updated.',
  },

  // Checklist Events (Phase 2)
  CHECKLIST_ITEM_SUBMITTED: {
    name: KNOWN_EVENTS.CHECKLIST_ITEM_SUBMITTED,
    module: 'checklist',
    category: 'DOMAIN',
    delivery: 'REACTION_SUBSCRIBED',
    sseBroadcast: true,
    description: 'Fired when an individual checklist item submission is recorded',
    _type: undefined as unknown as ChecklistItemSubmittedPayload,
  },
  CHECKLIST_STAGE_SATISFIED: {
    name: KNOWN_EVENTS.CHECKLIST_STAGE_SATISFIED,
    module: 'checklist',
    category: 'WORKFLOW',
    delivery: 'REACTION_SUBSCRIBED',
    sseBroadcast: true,
    description: 'Fired when all mandatory checklist items in a stage are satisfied',
    _type: undefined as unknown as ChecklistStageSatisfiedPayload,
  },
  CHECKLIST_UPDATED: {
    name: KNOWN_EVENTS.CHECKLIST_UPDATED,
    module: 'checklist',
    category: 'DOMAIN',
    delivery: 'IN_TX_NOTIFY_ONLY',
    sseBroadcast: true,
    description: 'Broadcasts checklist status refresh to client workspaces',
    _type: undefined as unknown as ChecklistUpdatedPayload,
  },
  CHECKLIST_DEADLINE_APPROACHING: {
    name: KNOWN_EVENTS.CHECKLIST_DEADLINE_APPROACHING,
    module: 'checklist',
    category: 'DOMAIN',
    delivery: 'NOTIFICATION_RULE',
    sseBroadcast: true,
    description: 'Fired when a statutory checklist requirement deadline approaches.',
  },
}
