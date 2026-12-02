/**
 * Employment Verification Module Configuration (M10).
 *
 * Single source of truth for all employment business constants,
 * thresholds, window periods, pool states, nomination sources,
 * application states, and serial code formatting.
 *
 * Rules:
 *  - Never hardcode 2.00 acres or 21 days inline — always import from here.
 *  - All pool/application statuses and nomination sources are constants here.
 *  - Threshold and window values can be overridden per environment via env.ts.
 */

export const employmentConfig = {
  // ── Pool Threshold ──────────────────────────────────────────────────────
  // The minimum pooled acreage required before a nominee pool reaches
  // THRESHOLD_MET status and the Form-V/VI application is unlocked.
  // Violation of config-management.md: never write 2.00 or 2.0000 inline.
  minPoolAcreage: 2.0000,

  // ── Publication Window ──────────────────────────────────────────────────
  // Statutory 21-day public objection window after HQ screening.
  // Per CBA/RFCTLARR norms — do not change without legal review.
  publicationWindowDays: 21,

  // ── Pool Statuses ───────────────────────────────────────────────────────
  poolStatuses: {
    FORMING: 'FORMING',
    THRESHOLD_MET: 'THRESHOLD_MET',
    APPLICATION_SUBMITTED: 'APPLICATION_SUBMITTED',
    CONSUMED: 'CONSUMED',
  } as const,

  // ── Contribution Statuses ───────────────────────────────────────────────
  contributionStatuses: {
    ACTIVE: 'ACTIVE',
    REVOKED: 'REVOKED',
    CONSUMED: 'CONSUMED',
  } as const,

  // ── Nomination Sources ──────────────────────────────────────────────────
  // PORTAL   : Citizen self-served Form-A on citizen portal
  // ASSISTED : Clerk submitted Form-A on behalf of citizen
  // INTERNAL : ECL officer added from share register without Form-I
  nominationSources: {
    PORTAL: 'PORTAL',
    ASSISTED: 'ASSISTED',
    INTERNAL: 'INTERNAL',
  } as const,

  // ── Application States (9 states, linear + 2 terminal) ──────────────────
  appStates: {
    POOLING: 'POOLING',
    THRESHOLD_MET: 'THRESHOLD_MET',
    FORM_V_SUBMITTED: 'FORM_V_SUBMITTED',
    UNIT_VERIFICATION: 'UNIT_VERIFICATION',
    AREA_VERIFICATION: 'AREA_VERIFICATION',
    HQ_SCREENING: 'HQ_SCREENING',
    WEBSITE_PUBLICATION: 'WEBSITE_PUBLICATION',
    APPOINTED: 'APPOINTED',         // ★ Terminal — job consumed, serial set
    REJECTED: 'REJECTED',           // ★ Terminal — rejected at any gate
  } as const,

  // Terminal states — no further transitions permitted
  terminalStates: ['APPOINTED', 'REJECTED'] as const,

  // ── Nominee Gender ──────────────────────────────────────────────────────
  genders: {
    MALE: 'M',
    FEMALE: 'F',
    TRANSGENDER: 'T',
  } as const,

  // ── Serial Code Formatting ──────────────────────────────────────────────
  // Job serial format: JOB/<projCd>/<NNNN>
  // Application code format: EMP/<projCd>/<NNNN>
  serialPadLength: 4,
  jobSerialPrefix: 'JOB',
  applicationCodePrefix: 'EMP',

  // ── Gates ───────────────────────────────────────────────────────────────
  // Reference numbers for the 9 appointment gates (for error messages/audit).
  gates: {
    POOL_THRESHOLD: 1,
    ALL_CONTRIBUTIONS_ACTIVE: 2,
    APPLICATION_STATE: 3,
    PUBLICATION_WINDOW_CLEARED: 4,
    FEMALE_COUNSELLING: 5,
    PAN_NOT_ALREADY_EMPLOYED: 6,
    QUOTA_REMAINING: 7,
    PATTA_POSSESSION: 8,
    MONETARY_NOT_EXHAUSTED: 9,
  } as const,

  // ── Pagination ──────────────────────────────────────────────────────────
  defaultPageSize: 20,
  maxPageSize: 100,

  // ── Workflow Code ───────────────────────────────────────────────────────
  // Use WORKFLOW_CODES.EMPLOYMENT_APP from module-codes.config.ts —
  // this is the key reference, not a standalone value.
  workflowCode: 'EMPLOYMENT_APP',

  // ── Document Template Codes ─────────────────────────────────────────────
  templates: {
    FORM_V: 'FORM_V',
    FORM_VI: 'FORM_VI',
    FORM_VIII: 'FORM_VIII',
    FORM_XXIII: 'FORM_XXIII',
    FORM_IX: 'FORM_IX',   // Land area deduction report (post-appointment)
    FORM_X: 'FORM_X',     // Job quota deduction report with serial (post-appointment)
  } as const,

  // ── Mode Eligibility ────────────────────────────────────────────────────
  // Acquisition modes that generate employment quota (M10 applies).
  // Govt (3/4) and Forest (5) land generate zero quota.
  eligibleAcqModes: [1, 2, 6] as const, // CBA, RFCTLARR, Direct Purchase
} as const

// Derived types
export type EmploymentPoolStatus =
  typeof employmentConfig.poolStatuses[keyof typeof employmentConfig.poolStatuses]
export type EmploymentContributionStatus =
  typeof employmentConfig.contributionStatuses[keyof typeof employmentConfig.contributionStatuses]
export type NominationSource =
  typeof employmentConfig.nominationSources[keyof typeof employmentConfig.nominationSources]
export type EmploymentAppState =
  typeof employmentConfig.appStates[keyof typeof employmentConfig.appStates]
export type NomineeGender =
  typeof employmentConfig.genders[keyof typeof employmentConfig.genders]
export type EmploymentTemplateCode =
  typeof employmentConfig.templates[keyof typeof employmentConfig.templates]
