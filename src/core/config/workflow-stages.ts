/**
 * src/core/config/workflow-stages.ts
 *
 * SINGLE SOURCE OF TRUTH for all workflow stage codes across the COALRR platform.
 *
 * RULES:
 *  1. ALL keys and values are UPPER_SNAKE_CASE only. No PascalCase, no camelCase, no mixed case.
 *  2. Never define workflow states inline in any other file. Always import from here or WORKFLOW_STATES.
 *  3. Never use .includes() or substring matching on state strings. Always use Set.has() or direct equality.
 *  4. Per M107 & `.agents/rules/workflow-state-naming.md`, PostgreSQL stores canonical UPPER_SNAKE_CASE
 *     values directly — runtime casing-translation helpers are forbidden; compare DB values directly.
 */

export type WorkflowStage =
  | 'DRAFTING'
  | 'DRAFT'
  | 'DRAFTING_PHASE'
  | 'PREPARATION'
  | 'PREPARATION_PHASE'
  | 'INITIATION'
  | 'INITIATION_PHASE'
  | 'SUBMITTED'
  | 'SUBMITTED_PHASE'
  | 'UNIT_SUBMITTED'
  | 'CROSS_COLLIERY_VERIFICATION'
  | 'CROSS_COLLIERY_VERIFICATION_PHASE'
  | 'AREA_VETTING'
  | 'HQ_VETTING'
  | 'DIRECTOR_CONSENT'
  | 'DIRECTOR_CONSENT_PENDING'
  | 'CMD_SANCTION'
  | 'CMD_SANCTION_PENDING'
  | 'ADMINISTRATIVE_APPROVAL'
  | 'BOARD_ESCALATION'
  | 'DOCKET_ISSUED'
  | 'NEGOTIATION_IN_PROGRESS'
  | 'RATE_FINALIZED'
  | 'DEED_EXECUTION_PENDING'
  | 'DEED_EXECUTED'
  | 'COMPENSATION_PENDING'
  | 'MUTATION_PENDING'
  | 'LIMIT_BREACHED'
  | 'PUBLISHED'
  | 'REJECTED'
  | 'CANCELLED'
  | 'APPOINTED'
  | 'CONVERGENCE_VERIFIED'
  | 'FINANCE_APPROVED'
  | 'RELEASED'
  | 'SETTLED'
  | 'FAILED_EXECUTION'
  | 'RECONCILED'
  | 'AWAITING_DISPATCH'
  | 'DISPATCHED'
  | 'CAPTURED'
  | 'GEOTAG_VERIFIED'
  | 'SIGNED_LOCKED'
  | 'INCOMPLETE'
  | 'PAF_INTAKE'
  | 'PAF_FIELDSURVEY'
  | 'PAF_VERIFICATION'
  | 'PAF_LOCKED'
  | 'PAF_REGISTRATION'
  | 'SIGNED_COPY_PENDING'
  | 'FORM_V_SUBMITTED'
  | 'ACCEPTED'
  | 'UNIT_VERIFICATION'
  | 'PROPOSAL_DRAFTED'
  | 'AREA_VERIFICATION'
  | 'HQ_SCREENING'
  | 'WEBSITE_PUBLICATION'
  | 'GAZETTE_S4_PENDING'
  | 'GAZETTE_S4_PUBLISHED'
  | 'SEC7_PREPARATION'
  | 'GAZETTE_S7_PENDING'
  | 'GAZETTE_S7_PUBLISHED'
  | 'CENSUS_IN_PROGRESS'
  | 'GAZETTE_S9_PENDING'
  | 'GAZETTE_S9_PUBLISHED'
  | 'GAZETTE_S11_PENDING'
  | 'GAZETTE_S11_PUBLISHED'
  | 'STATE_LA_APPLICATION_PENDING'
  | 'COST_DEPOSIT_PENDING'
  | 'SEC19_PENDING'
  | 'SEC19_PUBLISHED'
  | 'RNR_AWARD_APPROVED'
  | 'PAF_ELIGIBILITY_VERIFIED'
  | 'DISPLACED_STATUS_CONFIRMED'
  | 'COLONY_PLOT_DRAFTED'
  | 'PLOT_SELECTED'
  | 'ALLOTMENT_ORDER_DRAFTED'
  | 'SANCTIONED'
  | 'POSSESSION_GIVEN'
  | 'AWARD_PUBLISHED'
  | 'APC_VETTING'
  | 'SANCTION_APPROVED'
  | 'PAYMENT_READY'
  | 'APPROVED'
  | 'VERIFIED'
  | 'APPROVED_CLAIM'
  | 'POOLING'
  | 'THRESHOLD_MET'
  | 'CLOSED'
  | 'ARCHIVED'
  | 'DROPPED'
  | 'WITHDRAWN'
  | 'LAPSED'
  | 'SUSPENDED'
  | 'PENDING_APPROVAL'
  | 'ACTIVE'
  | 'VERIFICATION_PENDING'
  | 'VERIFICATION_COMPLETE'
  | 'DOCUMENT_READY'
  | 'DOCUMENT_SUBMITTED'
  | 'DOCUMENT_VERIFIED'
  | 'DOCUMENT_REJECTED'
  | 'PAYMENT_PENDING'
  | 'PAYMENT_PROCESSING'
  | 'PAYMENT_COMPLETED'
  | 'PAYMENT_FAILED'
  | 'DISPUTE_OPEN'
  | 'DISPUTE_RESOLVED'
  | 'GRIEVANCE_OPEN'
  | 'GRIEVANCE_RESOLVED'
  | 'NOMINATION_PENDING'
  | 'NOMINATION_SUBMITTED'
  | 'NOMINEE_APPOINTED'
  | 'EMPLOYMENT_OFFERED'
  | 'EMPLOYMENT_ACCEPTED'
  | 'EMPLOYMENT_DECLINED'
  | 'NOT_STARTED'
  | 'IN_PROGRESS'
  | 'COMPLETED'
  | 'SKIPPED'
  | 'PENDING'
  | 'FULFILLED'
  | 'SATISFIED'
  | 'VOIDED'
  | 'EXPIRED'
  | 'AUTO_SATISFIED'
  | string; // allow future extensions

/**
 * Canonical workflow stage constants. ALL values are UPPER_CASE.
 * This is the ONLY place where workflow stage string literals should be defined.
 */
export const WORKFLOW_STAGE: Readonly<Record<WorkflowStage, WorkflowStage>> = {
  // Drafting / preparation phases
  DRAFTING: 'DRAFTING',
  DRAFT: 'DRAFT',
  DRAFTING_PHASE: 'DRAFTING',
  PREPARATION: 'PREPARATION',
  PREPARATION_PHASE: 'PREPARATION',
  INITIATION: 'INITIATION',
  INITIATION_PHASE: 'INITIATION',

  // Submission
  SUBMITTED: 'SUBMITTED',
  SUBMITTED_PHASE: 'SUBMITTED',
  UNIT_SUBMITTED: 'UNIT_SUBMITTED',

  // Cross-colliery
  CROSS_COLLIERY_VERIFICATION: 'CROSS_COLLIERY_VERIFICATION',
  CROSS_COLLIERY_VERIFICATION_PHASE: 'CROSS_COLLIERY_VERIFICATION',

  // Vetting / consent
  AREA_VETTING: 'AREA_VETTING',
  HQ_VETTING: 'HQ_VETTING',
  DIRECTOR_CONSENT: 'DIRECTOR_CONSENT',
  DIRECTOR_CONSENT_PENDING: 'DIRECTOR_CONSENT_PENDING',
  CMD_SANCTION: 'CMD_SANCTION',
  CMD_SANCTION_PENDING: 'CMD_SANCTION_PENDING',

  // Approval / publication
  ADMINISTRATIVE_APPROVAL: 'ADMINISTRATIVE_APPROVAL',
  BOARD_ESCALATION: 'BOARD_ESCALATION',
  PENDING_APPROVAL: 'PENDING_APPROVAL',
  ACTIVE: 'ACTIVE',
  PUBLISHED: 'PUBLISHED',
  REJECTED: 'REJECTED',
  CANCELLED: 'CANCELLED',
  APPOINTED: 'APPOINTED',
  APPROVED: 'APPROVED',

  // Docket / negotiation / deed
  DOCKET_ISSUED: 'DOCKET_ISSUED',
  NEGOTIATION_IN_PROGRESS: 'NEGOTIATION_IN_PROGRESS',
  RATE_FINALIZED: 'RATE_FINALIZED',
  DEED_EXECUTION_PENDING: 'DEED_EXECUTION_PENDING',
  DEED_EXECUTED: 'DEED_EXECUTED',
  COMPENSATION_PENDING: 'COMPENSATION_PENDING',
  MUTATION_PENDING: 'MUTATION_PENDING',
  LIMIT_BREACHED: 'LIMIT_BREACHED',

  // Gazette stages
  GAZETTE_S4_PENDING: 'GAZETTE_S4_PENDING',
  GAZETTE_S4_PUBLISHED: 'GAZETTE_S4_PUBLISHED',
  SEC7_PREPARATION: 'SEC7_PREPARATION',
  GAZETTE_S7_PENDING: 'GAZETTE_S7_PENDING',
  GAZETTE_S7_PUBLISHED: 'GAZETTE_S7_PUBLISHED',
  CENSUS_IN_PROGRESS: 'CENSUS_IN_PROGRESS',
  GAZETTE_S9_PENDING: 'GAZETTE_S9_PENDING',
  GAZETTE_S9_PUBLISHED: 'GAZETTE_S9_PUBLISHED',
  GAZETTE_S11_PENDING: 'GAZETTE_S11_PENDING',
  GAZETTE_S11_PUBLISHED: 'GAZETTE_S11_PUBLISHED',

  // State LA / cost deposit / sec19
  STATE_LA_APPLICATION_PENDING: 'STATE_LA_APPLICATION_PENDING',
  COST_DEPOSIT_PENDING: 'COST_DEPOSIT_PENDING',
  SEC19_PENDING: 'SEC19_PENDING',
  SEC19_PUBLISHED: 'SEC19_PUBLISHED',

  // Payroll / RNR
  RNR_AWARD_APPROVED: 'RNR_AWARD_APPROVED',
  PAF_ELIGIBILITY_VERIFIED: 'PAF_ELIGIBILITY_VERIFIED',
  DISPLACED_STATUS_CONFIRMED: 'DISPLACED_STATUS_CONFIRMED',
  COLONY_PLOT_DRAFTED: 'COLONY_PLOT_DRAFTED',
  PLOT_SELECTED: 'PLOT_SELECTED',
  ALLOTMENT_ORDER_DRAFTED: 'ALLOTMENT_ORDER_DRAFTED',
  SANCTIONED: 'SANCTIONED',
  POSSESSION_GIVEN: 'POSSESSION_GIVEN',
  CLOSED: 'CLOSED',
  AWARD_PUBLISHED: 'AWARD_PUBLISHED',
  APC_VETTING: 'APC_VETTING',
  SANCTION_APPROVED: 'SANCTION_APPROVED',
  PAYMENT_READY: 'PAYMENT_READY',

  // PAF
  PAF_INTAKE: 'PAF_INTAKE',
  PAF_FIELDSURVEY: 'PAF_FIELDSURVEY',
  PAF_VERIFICATION: 'PAF_VERIFICATION',
  PAF_LOCKED: 'PAF_LOCKED',
  PAF_REGISTRATION: 'PAF_REGISTRATION',

  // Possession
  AWAITING_DISPATCH: 'AWAITING_DISPATCH',
  DISPATCHED: 'DISPATCHED',
  CAPTURED: 'CAPTURED',
  GEOTAG_VERIFIED: 'GEOTAG_VERIFIED',
  SIGNED_LOCKED: 'SIGNED_LOCKED',
  INCOMPLETE: 'INCOMPLETE',

  // Employment (Part B2 canonical sequence + Wave 1 deprecated pool aliases for Plan 16.04 transition)
  SIGNED_COPY_PENDING: 'SIGNED_COPY_PENDING',
  FORM_V_SUBMITTED: 'FORM_V_SUBMITTED',
  ACCEPTED: 'ACCEPTED',
  UNIT_VERIFICATION: 'UNIT_VERIFICATION',
  PROPOSAL_DRAFTED: 'PROPOSAL_DRAFTED',
  AREA_VERIFICATION: 'AREA_VERIFICATION',
  HQ_SCREENING: 'HQ_SCREENING',
  WEBSITE_PUBLICATION: 'WEBSITE_PUBLICATION',
  /** @deprecated Legacy pre-Part-B2 pool stage — retained solely until Plan 16.04 migrates employment.flow.ts */
  POOLING: 'POOLING',
  /** @deprecated Legacy pre-Part-B2 pool stage — retained solely until Plan 16.04 migrates employment.flow.ts */
  THRESHOLD_MET: 'THRESHOLD_MET',

  // Claims / disbursement
  CONVERGENCE_VERIFIED: 'CONVERGENCE_VERIFIED',
  FINANCE_APPROVED: 'FINANCE_APPROVED',
  RELEASED: 'RELEASED',
  SETTLED: 'SETTLED',
  FAILED_EXECUTION: 'FAILED_EXECUTION',
  RECONCILED: 'RECONCILED',

  // Task / checklist / document lifecycle
  NOT_STARTED: 'NOT_STARTED',
  IN_PROGRESS: 'IN_PROGRESS',
  COMPLETED: 'COMPLETED',
  SKIPPED: 'SKIPPED',
  PENDING: 'PENDING',
  FULFILLED: 'FULFILLED',
  SATISFIED: 'SATISFIED',
  VOIDED: 'VOIDED',
  EXPIRED: 'EXPIRED',
  AUTO_SATISFIED: 'AUTO_SATISFIED',

  // Verification lifecycle
  VERIFICATION_PENDING: 'VERIFICATION_PENDING',
  VERIFICATION_COMPLETE: 'VERIFICATION_COMPLETE',

  // Document lifecycle
  DOCUMENT_READY: 'DOCUMENT_READY',
  DOCUMENT_SUBMITTED: 'DOCUMENT_SUBMITTED',
  DOCUMENT_VERIFIED: 'DOCUMENT_VERIFIED',
  DOCUMENT_REJECTED: 'DOCUMENT_REJECTED',

  // Payment lifecycle
  PAYMENT_PENDING: 'PAYMENT_PENDING',
  PAYMENT_PROCESSING: 'PAYMENT_PROCESSING',
  PAYMENT_COMPLETED: 'PAYMENT_COMPLETED',
  PAYMENT_FAILED: 'PAYMENT_FAILED',

  // Dispute / grievance
  DISPUTE_OPEN: 'DISPUTE_OPEN',
  DISPUTE_RESOLVED: 'DISPUTE_RESOLVED',
  GRIEVANCE_OPEN: 'GRIEVANCE_OPEN',
  GRIEVANCE_RESOLVED: 'GRIEVANCE_RESOLVED',

  // Nomination / employment
  NOMINATION_PENDING: 'NOMINATION_PENDING',
  NOMINATION_SUBMITTED: 'NOMINATION_SUBMITTED',
  NOMINEE_APPOINTED: 'NOMINEE_APPOINTED',
  EMPLOYMENT_OFFERED: 'EMPLOYMENT_OFFERED',
  EMPLOYMENT_ACCEPTED: 'EMPLOYMENT_ACCEPTED',
  EMPLOYMENT_DECLINED: 'EMPLOYMENT_DECLINED',
} as const;

/**
 * Stages where prior-purchase (TAG_PRIOR_PURCHASE) attestation is allowed.
 * Single source of truth used by both API and UI.
 */
export const PRIOR_PURCHASE_CUTOFF_STAGES: ReadonlySet<WorkflowStage> = new Set([
  WORKFLOW_STAGE.DRAFTING,
  WORKFLOW_STAGE.DRAFT,
  WORKFLOW_STAGE.DRAFTING_PHASE,
  WORKFLOW_STAGE.PREPARATION,
  WORKFLOW_STAGE.PREPARATION_PHASE,
  WORKFLOW_STAGE.INITIATION,
  WORKFLOW_STAGE.INITIATION_PHASE,
  WORKFLOW_STAGE.UNIT_SUBMITTED,
  WORKFLOW_STAGE.SUBMITTED,
  WORKFLOW_STAGE.CROSS_COLLIERY_VERIFICATION,
  WORKFLOW_STAGE.CROSS_COLLIERY_VERIFICATION_PHASE,
]);

/**
 * Terminal workflow stages (no further transitions permitted).
 */
export const TERMINAL_STATES: ReadonlySet<WorkflowStage> = new Set([
  WORKFLOW_STAGE.PUBLISHED,
  WORKFLOW_STAGE.REJECTED,
  WORKFLOW_STAGE.CANCELLED,
  WORKFLOW_STAGE.CLOSED,
  WORKFLOW_STAGE.APPOINTED,
  WORKFLOW_STAGE.SETTLED,
  WORKFLOW_STAGE.FAILED_EXECUTION,
]);

/**
 * Drafting / preparation stages (editable).
 */
export const DRAFTING_STATES: ReadonlySet<WorkflowStage> = new Set([
  WORKFLOW_STAGE.DRAFTING,
  WORKFLOW_STAGE.DRAFT,
  WORKFLOW_STAGE.DRAFTING_PHASE,
  WORKFLOW_STAGE.PREPARATION,
  WORKFLOW_STAGE.PREPARATION_PHASE,
  WORKFLOW_STAGE.INITIATION,
  WORKFLOW_STAGE.INITIATION_PHASE,
]);

/**
 * Check if a stage string represents a drafting/preparation phase (editable).
 */
export function isDraftingStage(stateOrPhase?: string | null): boolean {
  if (!stateOrPhase) return false;
  const upper = stateOrPhase.trim().toUpperCase();
  return (
    upper === WORKFLOW_STAGE.DRAFTING ||
    upper === WORKFLOW_STAGE.DRAFT ||
    upper === WORKFLOW_STAGE.DRAFTING_PHASE ||
    upper === WORKFLOW_STAGE.PREPARATION ||
    upper === WORKFLOW_STAGE.PREPARATION_PHASE ||
    upper === WORKFLOW_STAGE.INITIATION ||
    upper === WORKFLOW_STAGE.INITIATION_PHASE
  );
}

/**
 * Check if a stage allows prior-purchase attestation.
 */
export function isPriorPurchaseCutoffStage(stateOrPhase?: string | null): boolean {
  if (!stateOrPhase) return false;
  const upper = stateOrPhase.trim().toUpperCase();
  return PRIOR_PURCHASE_CUTOFF_STAGES.has(upper as WorkflowStage);
}

/**
 * Check if a stage is terminal (no further transitions).
 */
export function isTerminalStage(stage?: string | null): boolean {
  if (!stage) return false;
  const upper = stage.trim().toUpperCase();
  return TERMINAL_STATES.has(upper as WorkflowStage);
}

/**
 * Canonical Part B2 Employment Workflow Stage Metadata (DEC-62 semantic tokens).
 * Excludes obsolete POOLING / THRESHOLD_MET pool lifecycle states.
 */
export interface EmploymentWorkflowStageMeta {
  readonly code: WorkflowStage;
  readonly order: number;
  readonly labelKey: string;
  readonly stepGroup: 'UNIT_VERIFICATION' | 'AREA_SCRUTINY' | 'HQ_SANCTION';
  readonly terminal: boolean;
  readonly colorToken: string;
}

export const EMPLOYMENT_WORKFLOW_STAGES = [
  WORKFLOW_STAGE.SIGNED_COPY_PENDING,
  WORKFLOW_STAGE.FORM_V_SUBMITTED,
  WORKFLOW_STAGE.ACCEPTED,
  WORKFLOW_STAGE.UNIT_VERIFICATION,
  WORKFLOW_STAGE.PROPOSAL_DRAFTED,
  WORKFLOW_STAGE.AREA_VERIFICATION,
  WORKFLOW_STAGE.HQ_SCREENING,
  WORKFLOW_STAGE.WEBSITE_PUBLICATION,
  WORKFLOW_STAGE.APPOINTED,
  WORKFLOW_STAGE.REJECTED,
] as const;

export const EMPLOYMENT_WORKFLOW_STAGE_META: Readonly<Record<string, EmploymentWorkflowStageMeta>> = {
  [WORKFLOW_STAGE.SIGNED_COPY_PENDING]: {
    code: WORKFLOW_STAGE.SIGNED_COPY_PENDING,
    order: 1,
    labelKey: 'employment.stage.signed_copy_pending',
    stepGroup: 'UNIT_VERIFICATION',
    terminal: false,
    colorToken: 'bg-warning-soft text-warning-soft-foreground border-warning/30',
  },
  [WORKFLOW_STAGE.FORM_V_SUBMITTED]: {
    code: WORKFLOW_STAGE.FORM_V_SUBMITTED,
    order: 2,
    labelKey: 'employment.stage.form_v_submitted',
    stepGroup: 'UNIT_VERIFICATION',
    terminal: false,
    colorToken: 'bg-info-soft text-info-soft-foreground border-info/30',
  },
  [WORKFLOW_STAGE.ACCEPTED]: {
    code: WORKFLOW_STAGE.ACCEPTED,
    order: 3,
    labelKey: 'employment.stage.accepted',
    stepGroup: 'UNIT_VERIFICATION',
    terminal: false,
    colorToken: 'bg-info-soft text-info-soft-foreground border-info/30',
  },
  [WORKFLOW_STAGE.UNIT_VERIFICATION]: {
    code: WORKFLOW_STAGE.UNIT_VERIFICATION,
    order: 4,
    labelKey: 'employment.stage.unit_verification',
    stepGroup: 'UNIT_VERIFICATION',
    terminal: false,
    colorToken: 'bg-info-soft text-info-soft-foreground border-info/30',
  },
  [WORKFLOW_STAGE.PROPOSAL_DRAFTED]: {
    code: WORKFLOW_STAGE.PROPOSAL_DRAFTED,
    order: 5,
    labelKey: 'employment.stage.proposal_drafted',
    stepGroup: 'UNIT_VERIFICATION',
    terminal: false,
    colorToken: 'bg-warning-soft text-warning-soft-foreground border-warning/30',
  },
  [WORKFLOW_STAGE.AREA_VERIFICATION]: {
    code: WORKFLOW_STAGE.AREA_VERIFICATION,
    order: 6,
    labelKey: 'employment.stage.area_verification',
    stepGroup: 'AREA_SCRUTINY',
    terminal: false,
    colorToken: 'bg-warning-soft text-warning-soft-foreground border-warning/30',
  },
  [WORKFLOW_STAGE.HQ_SCREENING]: {
    code: WORKFLOW_STAGE.HQ_SCREENING,
    order: 7,
    labelKey: 'employment.stage.hq_screening',
    stepGroup: 'HQ_SANCTION',
    terminal: false,
    colorToken: 'bg-warning-soft text-warning-soft-foreground border-warning/30',
  },
  [WORKFLOW_STAGE.WEBSITE_PUBLICATION]: {
    code: WORKFLOW_STAGE.WEBSITE_PUBLICATION,
    order: 8,
    labelKey: 'employment.stage.website_publication',
    stepGroup: 'HQ_SANCTION',
    terminal: false,
    colorToken: 'bg-info-soft text-info-soft-foreground border-info/30',
  },
  [WORKFLOW_STAGE.APPOINTED]: {
    code: WORKFLOW_STAGE.APPOINTED,
    order: 9,
    labelKey: 'employment.stage.appointed',
    stepGroup: 'HQ_SANCTION',
    terminal: true,
    colorToken: 'bg-success-soft text-success-soft-foreground border-success/30',
  },
  [WORKFLOW_STAGE.REJECTED]: {
    code: WORKFLOW_STAGE.REJECTED,
    order: 10,
    labelKey: 'employment.stage.rejected',
    stepGroup: 'HQ_SANCTION',
    terminal: true,
    colorToken: 'bg-destructive-soft text-destructive-soft-foreground border-destructive/30',
  },
} as const;
