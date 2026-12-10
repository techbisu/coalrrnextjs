import { MODULE_CODES, CHECKABLE_ENTITY_TYPES } from './module-codes.config';
import { ROLE_NAMES } from './rbac.config';
import { employmentConfig } from './employment.config';

/**
 * Milestone authorization config — the ONLY remaining milestone code config.
 *
 * Milestone DEFINITIONS and dependency edges live exclusively in the database
 * (`milestone_definition` + `milestone_dependency`, seeded by
 * `prisma/seed/milestone_definition.seed.ts`). The UI reads them from
 * GET /api/milestones/definitions — do not re-introduce hardcoded lists here.
 */

/**
 * Roles allowed to record statutory milestones.
 * MUST use canonical UPPER_SNAKE_CASE role.name values (ROLE_NAMES).
 */
export const MILESTONE_ALLOWED_ROLES = [
  ROLE_NAMES.SUPER_ADMINISTRATOR,
  ROLE_NAMES.GM_LRE,
  ROLE_NAMES.LAND_OFFICER_LRE,
  ROLE_NAMES.AREA_GENERAL_MANAGER,
  ROLE_NAMES.AREA_LAND_OFFICER,
  ROLE_NAMES.UNIT_SURVEYOR,
  ROLE_NAMES.COLLIERY_MANAGER,
  ROLE_NAMES.PROJECT_AGENT,
  ROLE_NAMES.LAND_CLERK,
] as const;

export type MilestoneAllowedRole = (typeof MILESTONE_ALLOWED_ROLES)[number];

/**
 * Seed helper consumed by `prisma/seed/milestone_definition.seed.ts`.
 * Kept beside the module so definition content has exactly one reviewable home.
 */
export function getSeedMilestoneDefinitions() {
  const definitions: Array<{
    moduleCode: string;
    milestoneCode: string;
    name: string;
    entityType: string;
    requires: string[];
    category?: string;
    required_roles?: string[];
  }> = [];

  // Direct Purchase (DP) milestones
  const DP: Array<{ id: string; label: string; requires: string[] }> = [
    { id: 'SALE_DEED_REGISTRATION', label: 'Sale Deed Registration', requires: [] },
    { id: 'STAMP_DUTY_CLEARANCE', label: 'Stamp Duty Clearance', requires: ['SALE_DEED_REGISTRATION'] },
    { id: 'VALUATION_APPROVAL', label: 'Valuation Committee Approval', requires: [] },
    { id: 'DEED_EXECUTED', label: 'Sale Deed Executed & Registered', requires: ['SALE_DEED_REGISTRATION', 'STAMP_DUTY_CLEARANCE'] },
    { id: 'POSSESSION_HANDOVER', label: 'Physical Possession Handover', requires: ['SALE_DEED_REGISTRATION', 'STAMP_DUTY_CLEARANCE'] },
    { id: 'BOARD_SANCTION', label: 'Board Administrative Approval', requires: [] },
    { id: 'CMD_SANCTION', label: 'CMD Administrative Sanction Order', requires: [] },
    { id: 'MUTATION_COMPLETED', label: 'Land Mutation Completed', requires: ['DEED_EXECUTED'] },
    { id: 'OTHER_MILESTONE', label: 'Other Statutory Milestone', requires: [] },
  ];

  // Coal Bearing Areas (CBA) Act milestones
  const CBA: Array<{ id: string; label: string; requires: string[] }> = [
    { id: 'SECTION_4_NOTIFICATION', label: 'Section 4 Gazette Notification', requires: [] },
    { id: 'SECTION_7_NOTIFICATION', label: 'Section 7 Gazette Notification', requires: ['SECTION_4_NOTIFICATION'] },
    { id: 'SECTION_9_NOTIFICATION', label: 'Section 9 Gazette Notification', requires: ['SECTION_7_NOTIFICATION'] },
    { id: 'SECTION_11_NOTIFICATION', label: 'Section 11 Declaration', requires: ['SECTION_9_NOTIFICATION'] },
    { id: 'MUTATION_COMPLETED', label: 'Land Mutation Completed', requires: ['SECTION_11_NOTIFICATION'] },
    { id: 'FORM_XXII_ISSUE', label: 'Form-XXII Public Notice', requires: [] },
    { id: 'CMD_SANCTION', label: 'CMD Administrative Sanction Order', requires: [] },
    { id: 'POSSESSION_TAKEN', label: 'Physical Possession Taken & Handover Complete', requires: [] },
    { id: 'OTHER_MILESTONE', label: 'Other Statutory Milestone', requires: [] },
  ];

  // RFCTLARR Act 2013 milestones
  const RFCTLARR: Array<{ id: string; label: string; requires: string[] }> = [
    { id: 'STATE_LA_APPLICATION_FILED', label: 'State LA Application Filed', requires: [] },
    { id: 'COST_OF_ACQUISITION_DEPOSITED', label: 'Cost of Acquisition Deposited', requires: ['STATE_LA_APPLICATION_FILED'] },
    { id: 'SEC_19_NOTIFIED', label: 'Section 19 Declaration & Award', requires: ['COST_OF_ACQUISITION_DEPOSITED'] },
    { id: 'MUTATION_COMPLETED', label: 'Land Mutation Completed', requires: ['SEC_19_NOTIFIED'] },
    { id: 'OTHER_MILESTONE', label: 'Other Statutory Milestone', requires: [] },
  ];

  // Compensation Payroll (Module 04) milestones
  const COMP_PAYROLL: Array<{ id: string; label: string; requires: string[] }> = [
    { id: 'BOARD_SANCTION', label: 'Board & Director Consent', requires: [] },
    { id: 'CMD_SANCTION', label: 'CMD Administrative Sanction Order', requires: ['BOARD_SANCTION'] },
    { id: 'AWARD_PUBLICATION', label: 'Compensation Award Published', requires: ['CMD_SANCTION'] },
    { id: 'AWARD_WINDOW_EXPIRED', label: 'Award Claim Window Expired', requires: ['AWARD_PUBLICATION'] },
    { id: 'TRIBUNAL_DEPOSIT', label: 'Tribunal Compensation Deposited', requires: ['AWARD_WINDOW_EXPIRED'] },
  ];

  // Employment Application (Module 10) milestones
  const EMPLOYMENT: Array<{ id: string; label: string; requires: string[] }> = [
    { id: employmentConfig.milestoneCodes.BOARD_RESOLUTION, label: 'Corporate Board Sanction Order', requires: [] },
    {
      id: employmentConfig.milestoneCodes.CMD_SANCTION,
      label: 'CMD Executive Sanction Order',
      requires: [employmentConfig.milestoneCodes.BOARD_RESOLUTION],
    },
    {
      id: employmentConfig.milestoneCodes.DIRECTOR_PERSONNEL,
      label: 'Director (Personnel) Administrative Sanction for Employment',
      requires: [],
    },
    {
      id: employmentConfig.milestoneCodes.SCREENING_COMMITTEE,
      label: 'HQ 3-Member Screening Committee Clearance',
      requires: [],
    },
    {
      id: employmentConfig.milestoneCodes.GAZETTE_PUBLICATION,
      label: '21-Day Statutory Notice Gazette Publication',
      requires: [],
    },
    {
      id: employmentConfig.milestoneCodes.MEDICAL_FITNESS,
      label: 'Colliery Medical Board Fitness Certificate (Form-XXII)',
      requires: [],
    },
    {
      id: employmentConfig.milestoneCodes.POLICE_VERIFICATION,
      label: 'District Police Verification & Character Clearance',
      requires: [],
    },
    {
      id: employmentConfig.milestoneCodes.FORM_A_EXECUTED,
      label: 'Signed Statutory Form-A Nomination Deed Executed',
      requires: [],
    },
    {
      id: employmentConfig.milestoneCodes.APPOINTMENT_ISSUED,
      label: 'Appointment Letter Issued & Permanent Job Serial Allocated',
      requires: [],
    },
    { id: 'OTHER_MILESTONE', label: 'Other Statutory Milestone', requires: [] },
  ];

  // Physical Possession (Module 05) milestones
  const POSSESSION: Array<{ id: string; label: string; requires: string[] }> = [
    { id: 'POSSESSION_VERIFIED', label: 'Physical Possession Verified & Form-IV Prepared', requires: [] },
    { id: 'POSSESSION_INCOMPLETE', label: 'Physical Possession Incomplete / Demarcation Defect', requires: [] },
  ];

  // Rehabilitation & Resettlement (Module 07) milestones
  const RNR_PAYROLL: Array<{
    id: string;
    label: string;
    category: string;
    required_roles: string[];
    requires: string[];
  }> = [
    {
      id: 'RNR_SCREENING_COMMITTEE',
      label: 'Area R&R Screening Committee Recommendation',
      category: 'LEGAL',
      required_roles: [ROLE_NAMES.AREA_LAND_OFFICER, ROLE_NAMES.AREA_GENERAL_MANAGER, ROLE_NAMES.SUPER_ADMINISTRATOR],
      requires: [],
    },
    {
      id: 'RNR_DIRECTOR_CONSENT',
      label: 'Director (Personnel) Administrative Sanction for R&R',
      category: 'TECHNICAL',
      required_roles: [ROLE_NAMES.GM_LRE, ROLE_NAMES.LAND_OFFICER_LRE, ROLE_NAMES.AREA_GENERAL_MANAGER, ROLE_NAMES.SUPER_ADMINISTRATOR],
      requires: [],
    },
    {
      id: 'RNR_CMD_SANCTION',
      label: 'CMD Executive Sanction Order for R&R Award',
      category: 'FINANCIAL',
      required_roles: [ROLE_NAMES.GM_LRE, ROLE_NAMES.LAND_OFFICER_LRE, ROLE_NAMES.SUPER_ADMINISTRATOR],
      requires: [],
    },
    {
      id: 'RNR_BOARD_APPROVAL',
      label: 'Corporate Board Resolution for Rehabilitation & Resettlement',
      category: 'FINANCIAL',
      required_roles: [ROLE_NAMES.GM_LRE, ROLE_NAMES.LAND_OFFICER_LRE, ROLE_NAMES.SUPER_ADMINISTRATOR],
      requires: [],
    },
  ];

  // Resettlement Colony (Module 10 / Step 2) offline apex sanctions
  const RNR_COLONY: Array<{
    id: string;
    label: string;
    category: string;
    required_roles: string[];
    requires: string[];
  }> = [
    {
      id: 'RNR_CMD_SANCTION',
      label: 'CMD Administrative Sanction for Resettlement Colony',
      category: 'FINANCIAL',
      required_roles: [ROLE_NAMES.GM_LRE, ROLE_NAMES.LAND_OFFICER_LRE, ROLE_NAMES.SUPER_ADMINISTRATOR],
      requires: [],
    },
    {
      id: 'RNR_BOARD_APPROVAL',
      label: 'Corporate Board Resolution for Resettlement Colony',
      category: 'FINANCIAL',
      required_roles: [ROLE_NAMES.GM_LRE, ROLE_NAMES.LAND_OFFICER_LRE, ROLE_NAMES.SUPER_ADMINISTRATOR],
      requires: [],
    },
  ];

  for (const m of DP) {
    definitions.push({
      moduleCode: MODULE_CODES.LAND_SCHEDULE,
      milestoneCode: m.id,
      name: m.label,
      entityType: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
      requires: [...m.requires],
    });
  }

  for (const m of CBA) {
    definitions.push({
      moduleCode: MODULE_CODES.LAND_SCHEDULE,
      milestoneCode: m.id,
      name: m.label,
      entityType: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
      requires: [...m.requires],
    });
  }

  for (const m of RFCTLARR) {
    definitions.push({
      moduleCode: MODULE_CODES.LAND_SCHEDULE,
      milestoneCode: m.id,
      name: m.label,
      entityType: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
      requires: [...m.requires],
    });
  }

  for (const m of COMP_PAYROLL) {
    definitions.push({
      moduleCode: MODULE_CODES.COMPENSATION_PAYROLL,
      milestoneCode: m.id,
      name: m.label,
      entityType: CHECKABLE_ENTITY_TYPES.COMPENSATION_PAYROLL,
      requires: [...m.requires],
    });
  }

  for (const m of EMPLOYMENT) {
    definitions.push({
      moduleCode: MODULE_CODES.EMPLOYMENT_APP,
      milestoneCode: m.id,
      name: m.label,
      entityType: CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION,
      requires: [...m.requires],
    });
  }

  for (const m of RNR_PAYROLL) {
    definitions.push({
      moduleCode: MODULE_CODES.RNR_PAYROLL,
      milestoneCode: m.id,
      name: m.label,
      entityType: CHECKABLE_ENTITY_TYPES.RNR_PAYROLL,
      category: m.category,
      required_roles: m.required_roles,
      requires: [...m.requires],
    });
  }

  for (const m of RNR_COLONY) {
    definitions.push({
      moduleCode: MODULE_CODES.RNR_COLONY,
      milestoneCode: m.id,
      name: m.label,
      entityType: CHECKABLE_ENTITY_TYPES.RNR_COLONY,
      category: m.category,
      required_roles: m.required_roles,
      requires: [...m.requires],
    });
  }

  for (const m of POSSESSION) {
    definitions.push({
      moduleCode: MODULE_CODES.POSSESSION,
      milestoneCode: m.id,
      name: m.label,
      entityType: CHECKABLE_ENTITY_TYPES.POSSESSION_RECORD,
      requires: [...m.requires],
    });
  }

  return definitions;
}
