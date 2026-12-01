/**
 * src/core/config/workflow-stages.ts
 *
 * SINGLE SOURCE OF TRUTH for all workflow stage codes across the COALRR platform.
 *
 * RULES:
 *  1. ALL keys and values are UPPER_CASE only. No PascalCase, no camelCase, no mixed case.
 *  2. Never define workflow states inline in any other file. Always import from here.
 *  3. Never use .includes() or substring matching on state strings. Always use Set.has() or direct equality.
 *  4. For database queries, use workflowStageToDbValue() to convert UPPER_CASE → DB-stored value.
 *  5. For database reads, use dbValueToWorkflowStage() to convert DB-stored → UPPER_CASE before comparison.
 *
 * The PostgreSQL public.workflow_states table stores mixed-case state_codes
 * (e.g., 'Drafting', 'UnitSubmitted'). This module provides the canonical
 * UPPER_CASE representation used by all application code, plus bidirectional
 * mapping functions for database queries.
 */

import { WORKFLOW_STATES } from '@/core/workflow/config/workflow-states.config'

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
  | 'FORM_V_SUBMITTED'
  | 'UNIT_VERIFICATION'
  | 'AREA_VERIFICATION'
  | 'HQ_SCREENING'
  | 'WEBSITE_PUBLICATION'
  | 'GAZETTE_S4_PENDING'
  | 'GAZETTE_S4_PUBLISHED'
  | 'SEC7_PREPARATION'
  | 'GAZETTE_S7_PENDING'
  | 'GAZETTE_S7_PUBLISHED'
  | 'GAZETTE_S9_PENDING'
  | 'GAZETTE_S9_PUBLISHED'
  | 'GAZETTE_S11_PENDING'
  | 'GAZETTE_S11_PUBLISHED'
  | 'STATE_LA_APPLICATION_PENDING'
  | 'COST_DEPOSIT_PENDING'
  | 'SEC19_PENDING'
  | 'SEC19_PUBLISHED'
  | 'RNR_AWARD_APPROVED'
  | 'AWARD_PUBLISHED'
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

  // Gazette stages
  GAZETTE_S4_PENDING: 'GAZETTE_S4_PENDING',
  GAZETTE_S4_PUBLISHED: 'GAZETTE_S4_PUBLISHED',
  SEC7_PREPARATION: 'SEC7_PREPARATION',
  GAZETTE_S7_PENDING: 'GAZETTE_S7_PENDING',
  GAZETTE_S7_PUBLISHED: 'GAZETTE_S7_PUBLISHED',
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
  AWARD_PUBLISHED: 'AWARD_PUBLISHED',

  // Possession
  AWAITING_DISPATCH: 'AWAITING_DISPATCH',
  DISPATCHED: 'DISPATCHED',
  CAPTURED: 'CAPTURED',
  GEOTAG_VERIFIED: 'GEOTAG_VERIFIED',
  SIGNED_LOCKED: 'SIGNED_LOCKED',
  INCOMPLETE: 'INCOMPLETE',

  // Employment
  POOLING: 'POOLING',
  THRESHOLD_MET: 'THRESHOLD_MET',
  FORM_V_SUBMITTED: 'FORM_V_SUBMITTED',
  UNIT_VERIFICATION: 'UNIT_VERIFICATION',
  AREA_VERIFICATION: 'AREA_VERIFICATION',
  HQ_SCREENING: 'HQ_SCREENING',
  WEBSITE_PUBLICATION: 'WEBSITE_PUBLICATION',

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
 * Mapping from canonical UPPER_CASE stage to the value stored in PostgreSQL.
 * The public.workflow_states table stores mixed-case state_codes (e.g., 'Drafting',
 * 'UnitSubmitted'). Use this function when building Prisma WHERE clauses.
 */
/**
 * Build the UPPER_CASE stage → DB value mapping from WORKFLOW_STATES.
 * Since multiple machines may map the same stage key to the same DB value
 * (e.g., DRAFTING → 'Drafting' appears in CBA, DP, RFCTLARR, RNR_PAYROLL),
 * we take the first match found.
 */
const STAGE_TO_DB_VALUE: Record<WorkflowStage, string> = (() => {
  const map: Record<WorkflowStage, string> = {} as Record<WorkflowStage, string>
  for (const machineObj of Object.values(WORKFLOW_STATES as Record<string, Record<string, string>>)) {
    for (const [key, dbValue] of Object.entries(machineObj)) {
      const stageKey = key as WorkflowStage
      if (!(stageKey in map)) {
        map[stageKey] = dbValue
      }
    }
  }
  return map
})()

/**
 * Build the DB value → UPPER_CASE stage mapping from WORKFLOW_STATES.
 * Multiple machines may share the same DB value; first match wins.
 */
const DB_VALUE_TO_STAGE: Record<string, WorkflowStage> = (() => {
  const map: Record<string, WorkflowStage> = {}
  for (const machineObj of Object.values(WORKFLOW_STATES as Record<string, Record<string, string>>)) {
    for (const [key, dbValue] of Object.entries(machineObj)) {
      if (!(dbValue in map)) {
        map[dbValue] = key as WorkflowStage
      }
    }
  }
  return map
})()

export function workflowStageToDbValue(stage: WorkflowStage): string {
  // Derive DB value from WORKFLOW_STATES SSoT — first machine match wins
  // (all machines agree on the DB value for a given stage key)
  for (const machine of Object.values(WORKFLOW_STATES)) {
    const dbValue = machine[stage as keyof typeof machine]
    if (dbValue) return dbValue
  }
  return stage
}

/**
 * Mapping from DB-stored mixed-case value to canonical UPPER_CASE stage.
 * Use this when reading state_code from the database before comparing.
 */
export function dbValueToWorkflowStage(dbValue: string | null | undefined): WorkflowStage | null {
  if (!dbValue) return null
  // Direct UPPER_CASE match (caller already passed UPPER_CASE)
  if (Object.values(WORKFLOW_STAGE).includes(dbValue as WorkflowStage)) {
    return dbValue as WorkflowStage
  }
  // Reverse lookup from DB value
  return DB_VALUE_TO_STAGE[dbValue] ?? null
}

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
