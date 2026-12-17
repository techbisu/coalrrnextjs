/**
 * Employment Verification Module Configuration (M10).
 *
 * Single source of truth for all employment business constants,
 * thresholds, window periods, pool states, nomination sources,
 * application states, offline milestones, events, and serial code formatting.
 *
 * Rules:
 *  - Never hardcode 2.00 acres, 21 days, 0 quota fallback, or 'General Mazdoor (Cat-I)' inline.
 *  - All pool/application statuses, freeze types, events, and milestone codes are constants here.
 */

import { WORKFLOW_CODES } from './module-codes.config'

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
  employmentNotificationDays: 21,

  // ── Fail-Closed Quota & Posting Defaults (BR-60 / SOP Step 7.F) ─────────
  defaultQuotaFallback: 0,
  defaultPostTitle: 'General Mazdoor (Cat-I)',

  // ── Statutory Freeze Types (BR-8) ───────────────────────────────────────
  freezeType: 'EMPLOYMENT_FROZEN' as const,
  legacyFreezeAliases: ['WEBSITE_PUBLICATION'] as const,

  // ── Outbox Domain Events (DEC-22) ───────────────────────────────────────
  eventTypes: {
    SUBMITTED: 'EMPLOYMENT_APPLICATION_SUBMITTED',
    PUBLISHED: 'EMPLOYMENT_NOTICE_PUBLISHED',
    APPOINTED: 'EMPLOYMENT_APPOINTED',
    POOL_UPDATED: 'NOMINEE_POOL_UPDATED',
  } as const,

  // ── Offline & Statutory Milestone Codes (BR-55) ─────────────────────────
  milestoneCodes: {
    SCREENING_COMMITTEE: 'SCREENING_COMMITTEE_CLEARANCE',
    MEDICAL_FITNESS: 'MEDICAL_FITNESS_CERTIFICATE',
    POLICE_VERIFICATION: 'POLICE_VERIFICATION_CLEARANCE',
    GAZETTE_PUBLICATION: 'GAZETTE_PUBLICATION',
    DIRECTOR_PERSONNEL: 'DIRECTOR_PERSONNEL_SANCTION',
    CMD_SANCTION: 'CMD_SANCTION',
    BOARD_RESOLUTION: 'BOARD_RESOLUTION',
    APPOINTMENT_ISSUED: 'APPOINTMENT_ISSUED',
    FORM_A_EXECUTED: 'FORM_A_EXECUTED',
  } as const,

  // ── Pool Statuses ───────────────────────────────────────────────────────
  poolStatuses: {
    FORMING: 'FORMING',
    THRESHOLD_MET: 'THRESHOLD_MET',
    APPLICATION_SUBMITTED: 'APPLICATION_SUBMITTED',
    CONSUMED: 'CONSUMED',
    CANCELLED: 'CANCELLED',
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

  // ── Canonical Part B2 Application States (8 linear + REJECTED) ──────────
  canonicalAppStates: {
    FORM_V_SUBMITTED: 'FORM_V_SUBMITTED',
    ACCEPTED: 'ACCEPTED',
    UNIT_VERIFICATION: 'UNIT_VERIFICATION',
    PROPOSAL_DRAFTED: 'PROPOSAL_DRAFTED',
    AREA_VERIFICATION: 'AREA_VERIFICATION',
    HQ_SCREENING: 'HQ_SCREENING',
    WEBSITE_PUBLICATION: 'WEBSITE_PUBLICATION',
    APPOINTED: 'APPOINTED',         // ★ Terminal — job consumed, serial set
    REJECTED: 'REJECTED',           // ★ Terminal — rejected at any gate
  } as const,

  // ── Application States (canonical Part B2 + Wave 1 deprecated bridge) ───
  appStates: {
    SIGNED_COPY_PENDING: 'SIGNED_COPY_PENDING',
    FORM_V_SUBMITTED: 'FORM_V_SUBMITTED',
    ACCEPTED: 'ACCEPTED',
    UNIT_VERIFICATION: 'UNIT_VERIFICATION',
    PROPOSAL_DRAFTED: 'PROPOSAL_DRAFTED',
    AREA_VERIFICATION: 'AREA_VERIFICATION',
    HQ_SCREENING: 'HQ_SCREENING',
    WEBSITE_PUBLICATION: 'WEBSITE_PUBLICATION',
    APPOINTED: 'APPOINTED',         // ★ Terminal — job consumed, serial set
    REJECTED: 'REJECTED',           // ★ Terminal — rejected at any gate
    /** @deprecated Legacy pre-Part-B2 pool state — removed in Wave 3 (Plan 16.05) */
    POOLING: 'POOLING',
    /** @deprecated Legacy pre-Part-B2 pool state — removed in Wave 3 (Plan 16.05) */
    THRESHOLD_MET: 'THRESHOLD_MET',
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
  // Reference numbers for the 10 appointment gates (for error messages/audit).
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
    FORM_A_UPLOADED: 10,
  } as const,

  // ── Pagination ──────────────────────────────────────────────────────────
  defaultPageSize: 20,
  maxPageSize: 100,

  // ── Workflow Code ───────────────────────────────────────────────────────
  workflowCode: WORKFLOW_CODES.EMPLOYMENT_APP,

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

  // ── Medical Board & Fitness (SOP: medical fitness examination) ──────────
  // Form-O is not required by the SOP. The workflow guard checks the
  // MEDICAL_FITNESS_CERTIFICATE milestone; the certificate PDF is an optional
  // attachment stored on that milestone.
  medicalBoard: {
    editableStates: [
      'ACCEPTED',
      'UNIT_VERIFICATION',
      'PROPOSAL_DRAFTED',
      'AREA_VERIFICATION',
      'HQ_SCREENING',
      'WEBSITE_PUBLICATION',
    ] as const,
    statuses: {
      SCHEDULED: 'SCHEDULED',
      FIT: 'FIT',
      UNFIT: 'UNFIT',
      DEFERRED: 'DEFERRED',
      PENDING: 'PENDING',
    } as const,
    hospitals: [
      {
        name: 'ECL Central Hospital, Sanctoria',
        address: 'P.O. Dishergarh, Dist. Paschim Bardhaman, West Bengal',
      },
      {
        name: 'ECL Central Hospital, Kalla',
        address: 'P.O. Kalla, Dist. Paschim Bardhaman, West Bengal',
      },
    ] as const,
    otherHospitalValue: 'other',
    fitnessStandards: [
      { value: 'A-1', label: 'Category A-1 (Underground Fit)' },
      { value: 'B-1', label: 'Category B-1 (Surface Fit)' },
      { value: 'A-2', label: 'Category A-2 (Underground with Restrictions)' },
      { value: 'B-2', label: 'Category B-2 (Surface with Restrictions)' },
    ] as const,
    requiredScheduleFields: [
      'hospital_name',
      'exam_date',
      'reporting_time',
      'fitness_standard',
    ] as const,
    certificate: {
      checklistItemKey: 'medical_fitness_certificate',
      label: 'Medical Fitness Certificate',
      tag: 'MEDICAL_FITNESS_CERTIFICATE',
      tags: ['MEDICAL_FITNESS'],
      maxSizeMb: 10,
    },
    milestoneReferencePrefix: 'MEDCERT',
  },
} as const

// Derived types
export type EmploymentPoolStatus =
  typeof employmentConfig.poolStatuses[keyof typeof employmentConfig.poolStatuses]
export type EmploymentContributionStatus =
  typeof employmentConfig.contributionStatuses[keyof typeof employmentConfig.contributionStatuses]
export type NominationSource =
  typeof employmentConfig.nominationSources[keyof typeof employmentConfig.nominationSources]
export type CanonicalEmploymentAppState =
  typeof employmentConfig.canonicalAppStates[keyof typeof employmentConfig.canonicalAppStates]
export type EmploymentAppState =
  typeof employmentConfig.appStates[keyof typeof employmentConfig.appStates]
export type NomineeGender =
  typeof employmentConfig.genders[keyof typeof employmentConfig.genders]
export type EmploymentTemplateCode =
  typeof employmentConfig.templates[keyof typeof employmentConfig.templates]
export type EmploymentEventType =
  typeof employmentConfig.eventTypes[keyof typeof employmentConfig.eventTypes]
export type EmploymentMilestoneCode =
  typeof employmentConfig.milestoneCodes[keyof typeof employmentConfig.milestoneCodes]
