/**
 * Canonical Database Workflow States Registry (COALRR spec §2.3 / DEC-4 / DEC-21).
 *
 * Single Source of Truth (SSoT) for all workflow state codes across all 8 machines
 * in the COALRR platform. Every string literal identically matches the physical
 * `public.workflow_states.state_code` in PostgreSQL.
 *
 * Rules:
 *  1. Zero ad-hoc string comparisons ('DRAFT' vs 'Drafting', 'Approved' vs 'AwardPublished').
 *  2. Always import and use WORKFLOW_STATES.<MACHINE>.<STATE_CODE>.
 *  3. Invariants enforced in CI via tests/unit/workflow/workflow-state-drift.test.ts.
 */

export const WORKFLOW_STATES = {
  COMPENSATION_PAYROLL: {
    DRAFTING: 'Drafting',
    UNIT_SUBMITTED: 'UnitSubmitted',
    AREA_VETTING: 'AreaVetting',
    HQ_VETTING: 'HqVetting',
    DIRECTOR_CONSENT: 'DirectorConsent',
    CMD_SANCTION: 'CmdSanction',
    AWARD_PUBLISHED: 'AwardPublished',
    REJECTED: 'Rejected',
  },
  COMPENSATION_PAYROLL_DP: {
    DRAFTING: 'Drafting',
    APC_VETTING: 'ApcVetting',
    SANCTION_APPROVED: 'SanctionApproved',
    PAYMENT_READY: 'PaymentReady',
    REJECTED: 'Rejected',
  },
  DISBURSEMENT: {
    DRAFT: 'DRAFT',
    CONVERGENCE_VERIFIED: 'CONVERGENCE_VERIFIED',
    FINANCE_APPROVED: 'FINANCE_APPROVED',
    RELEASED: 'RELEASED',
    SETTLED: 'SETTLED',
    RECONCILED: 'RECONCILED',
    FAILED_EXECUTION: 'FAILED_EXECUTION',
    // Backward compatibility aliases
    BATCH_GENERATED: 'DRAFT',
    PILLARS_CONVERGED: 'CONVERGENCE_VERIFIED',
    REVERSED: 'FAILED_EXECUTION',
    ARCHIVED: 'RECONCILED',
  },
  EMPLOYMENT_APP: {
    POOLING: 'POOLING',
    THRESHOLD_MET: 'THRESHOLD_MET',
    FORM_V_SUBMITTED: 'FORM_V_SUBMITTED',
    UNIT_VERIFICATION: 'UNIT_VERIFICATION',
    AREA_VERIFICATION: 'AREA_VERIFICATION',
    HQ_SCREENING: 'HQ_SCREENING',
    WEBSITE_PUBLICATION: 'WEBSITE_PUBLICATION',
    APPOINTED: 'APPOINTED',
    REJECTED: 'REJECTED',
  },
  LAND_SCHEDULE_CBA: {
    DRAFTING: 'Drafting',
    UNIT_SUBMITTED: 'UnitSubmitted',
    CROSS_COLLIERY_VERIFICATION: 'CrossCollieryVerification',
    /** @deprecated DEC-41 decommissioned from active flows; retained for historical stage mapping */
    RECONCILED: 'Reconciled',
    AREA_VETTING: 'AreaVetting',
    HQ_VETTING: 'HqVetting',
    DIRECTOR_CONSENT_PENDING: 'DirectorConsentPending',
    CMD_SANCTION_PENDING: 'CmdSanctionPending',
    ADMINISTRATIVE_APPROVAL: 'AdministrativeApproval',
    BOARD_ESCALATION: 'BoardEscalation',
    GAZETTE_S4_PENDING: 'GazetteS4Pending',
    GAZETTE_S4_PUBLISHED: 'GazetteS4Published',
    SEC7_PREPARATION: 'Sec7Preparation',
    GAZETTE_S7_PENDING: 'GazetteS7Pending',
    GAZETTE_S7_PUBLISHED: 'GazetteS7Published',
    CENSUS_IN_PROGRESS: 'CensusInProgress',
    GAZETTE_S9_PENDING: 'GazetteS9Pending',
    GAZETTE_S9_PUBLISHED: 'GazetteS9Published',
    GAZETTE_S11_PENDING: 'GazetteS11Pending',
    GAZETTE_S11_PUBLISHED: 'GazetteS11Published',
    MUTATION_PENDING: 'MutationPending',
    /** @internal Guardrail state set by ProjectLimitService on limit breach; not a manual transition target */
    LIMIT_BREACHED: 'LimitBreached',
    PUBLISHED: 'Published',
    REJECTED: 'Rejected',
  },
  LAND_SCHEDULE_DP: {
    DRAFTING: 'Drafting',
    UNIT_SUBMITTED: 'UnitSubmitted',
    CROSS_COLLIERY_VERIFICATION: 'CrossCollieryVerification',
    /** @deprecated DEC-41 decommissioned from active flows; retained for historical stage mapping */
    RECONCILED: 'Reconciled',
    AREA_VETTING: 'AreaVetting',
    HQ_VETTING: 'HqVetting',
    DIRECTOR_CONSENT_PENDING: 'DirectorConsentPending',
    CMD_SANCTION_PENDING: 'CmdSanctionPending',
    ADMINISTRATIVE_APPROVAL: 'AdministrativeApproval',
    BOARD_ESCALATION: 'BoardEscalation',
    DOCKET_ISSUED: 'DocketIssued',
    NEGOTIATION_IN_PROGRESS: 'NegotiationInProgress',
    RATE_FINALIZED: 'RateFinalized',
    DEED_EXECUTION_PENDING: 'DeedExecutionPending',
    DEED_EXECUTED: 'DeedExecuted',
    COMPENSATION_PENDING: 'CompensationPending',
    MUTATION_PENDING: 'MutationPending',
    /** @internal Guardrail state set by ProjectLimitService on limit breach; not a manual transition target */
    LIMIT_BREACHED: 'LimitBreached',
    PUBLISHED: 'Published',
    REJECTED: 'Rejected',
  },
  LAND_SCHEDULE_RFCTLARR: {
    DRAFTING: 'Drafting',
    UNIT_SUBMITTED: 'UnitSubmitted',
    CROSS_COLLIERY_VERIFICATION: 'CrossCollieryVerification',
    /** @deprecated DEC-41 decommissioned from active flows; retained for historical stage mapping */
    RECONCILED: 'Reconciled',
    AREA_VETTING: 'AreaVetting',
    HQ_VETTING: 'HqVetting',
    DIRECTOR_CONSENT_PENDING: 'DirectorConsentPending',
    CMD_SANCTION_PENDING: 'CmdSanctionPending',
    ADMINISTRATIVE_APPROVAL: 'AdministrativeApproval',
    BOARD_ESCALATION: 'BoardEscalation',
    STATE_LA_APPLICATION_PENDING: 'StateLaApplicationPending',
    COST_DEPOSIT_PENDING: 'CostDepositPending',
    SEC19_PENDING: 'Sec19Pending',
    SEC19_PUBLISHED: 'Sec19Published',
    MUTATION_PENDING: 'MutationPending',
    /** @internal Guardrail state set by ProjectLimitService on limit breach; not a manual transition target */
    LIMIT_BREACHED: 'LimitBreached',
    PUBLISHED: 'Published',
    REJECTED: 'Rejected',
  },
  PAF_CENSUS: {
    PAF_INTAKE: 'PAF_INTAKE',
    PAF_FIELDSURVEY: 'PAF_FIELDSURVEY',
    PAF_VERIFICATION: 'PAF_VERIFICATION',
    PAF_LOCKED: 'PAF_LOCKED',
  },
  POSSESSION: {
    AWAITING_DISPATCH: 'AWAITING_DISPATCH',
    DISPATCHED: 'DISPATCHED',
    CAPTURED: 'CAPTURED',
    GEOTAG_VERIFIED: 'GEOTAG_VERIFIED',
    SIGNED_LOCKED: 'SIGNED_LOCKED',
    INCOMPLETE: 'INCOMPLETE',
    REJECTED: 'REJECTED',
  },
  RNR_PAYROLL: {
    DRAFTING: 'Drafting',
    UNIT_SUBMITTED: 'UnitSubmitted',
    AREA_VETTING: 'AreaVetting',
    HQ_VETTING: 'HqVetting',
    DIRECTOR_CONSENT: 'DirectorConsent',
    CMD_SANCTION: 'CmdSanction',
    RNR_AWARD_APPROVED: 'RnRAwardApproved',
    REJECTED: 'Rejected',
  },
} as const;

export type WorkflowMachineKey = keyof typeof WORKFLOW_STATES;
export type WorkflowStateMap<M extends WorkflowMachineKey> = typeof WORKFLOW_STATES[M];
export type WorkflowStateValue<M extends WorkflowMachineKey> = WorkflowStateMap<M>[keyof WorkflowStateMap<M>];
export type AnyWorkflowStateValue = typeof WORKFLOW_STATES[WorkflowMachineKey][keyof typeof WORKFLOW_STATES[WorkflowMachineKey]];

/**
 * Returns true if candidate string matches any canonical state_code in the given workflow machine.
 */
export function isKnownWorkflowState<M extends WorkflowMachineKey>(
  machine: M,
  candidate?: string | null
): candidate is WorkflowStateValue<M> & string {
  if (!candidate) return false;
  return (Object.values(WORKFLOW_STATES[machine]) as readonly string[]).includes(candidate);
}
