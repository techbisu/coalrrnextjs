/**
 * src/core/workflow/flows/employment.flow.ts
 *
 * Statutory Land Loser Employment Application State Machine (12 states)
 * Module: EMPLOYMENT_APP
 */

import { MODULE_CODES } from '@/core/config/module-codes.config'
import type { FlowDefinition } from '../spine/types'

export const EMPLOYMENT_STATES = {
  DRAFT: 'Draft',
  NOMINEE_POOLED: 'NomineePooled',
  ONE_JOB_PER_PAN_CLEARED: 'OneJobPerPanCleared',
  SCRUTINY_PASSED: 'ScrutinyPassed',
  MEDICAL_SCHEDULED: 'MedicalScheduled',
  MEDICAL_PASSED: 'MedicalPassed',
  APPOINTMENT_LETTER_DRAFTED: 'AppointmentLetterDrafted',
  DIRECTOR_PERSONNEL_SANCTIONED: 'DirectorPersonnelSanctioned',
  APPOINTED: 'Appointed',
  JOB_SERIAL_LOCKED: 'JobSerialLocked',
  REJECTED: 'Rejected',
  EXHAUSTED_MONETARY: 'ExhaustedMonetary',
} as const

export type EmploymentState = (typeof EMPLOYMENT_STATES)[keyof typeof EMPLOYMENT_STATES]

export const employmentFlow: FlowDefinition = {
  flowCode: 'EMPLOYMENT_APP',
  moduleCode: MODULE_CODES.EMPLOYMENT_APP,
  initialState: EMPLOYMENT_STATES.DRAFT,
  states: {
    [EMPLOYMENT_STATES.DRAFT]: {
      code: EMPLOYMENT_STATES.DRAFT,
      label: 'Draft Application Intake',
      assignedRole: 'LiaisonOfficer',
      isInitial: true,
    },
    [EMPLOYMENT_STATES.NOMINEE_POOLED]: {
      code: EMPLOYMENT_STATES.NOMINEE_POOLED,
      label: 'Nominee Roster Pooled (2 Acre Threshold)',
      assignedRole: 'LiaisonOfficer',
    },
    [EMPLOYMENT_STATES.ONE_JOB_PER_PAN_CLEARED]: {
      code: EMPLOYMENT_STATES.ONE_JOB_PER_PAN_CLEARED,
      label: 'BR-1 De-Duplication Cleared (One Job Per PAN)',
      assignedRole: 'RevenueOfficer',
    },
    [EMPLOYMENT_STATES.SCRUTINY_PASSED]: {
      code: EMPLOYMENT_STATES.SCRUTINY_PASSED,
      label: 'Colliery Scrutiny Committee Cleared',
      assignedRole: 'CommitteeMember',
    },
    [EMPLOYMENT_STATES.MEDICAL_SCHEDULED]: {
      code: EMPLOYMENT_STATES.MEDICAL_SCHEDULED,
      label: 'Initial Medical Board Scheduled',
      assignedRole: 'PersonnelOfficer',
    },
    [EMPLOYMENT_STATES.MEDICAL_PASSED]: {
      code: EMPLOYMENT_STATES.MEDICAL_PASSED,
      label: 'Medical Fitness Certified Fit',
      assignedRole: 'MedicalSuperintendent',
    },
    [EMPLOYMENT_STATES.APPOINTMENT_LETTER_DRAFTED]: {
      code: EMPLOYMENT_STATES.APPOINTMENT_LETTER_DRAFTED,
      label: 'Offer of Appointment Drafted',
      assignedRole: 'PersonnelOfficer',
    },
    [EMPLOYMENT_STATES.DIRECTOR_PERSONNEL_SANCTIONED]: {
      code: EMPLOYMENT_STATES.DIRECTOR_PERSONNEL_SANCTIONED,
      label: 'Sanctioned by Director (Personnel)',
      assignedRole: 'DirectorPersonnel',
    },
    [EMPLOYMENT_STATES.APPOINTED]: {
      code: EMPLOYMENT_STATES.APPOINTED,
      label: 'Candidate Joined & Assigned Roll',
      assignedRole: 'PersonnelOfficer',
    },
    [EMPLOYMENT_STATES.JOB_SERIAL_LOCKED]: {
      code: EMPLOYMENT_STATES.JOB_SERIAL_LOCKED,
      label: 'Corporate Employment Serial Locked',
      assignedRole: 'GeneralManager',
      isTerminal: true,
    },
    [EMPLOYMENT_STATES.REJECTED]: {
      code: EMPLOYMENT_STATES.REJECTED,
      label: 'Application Ineligible / Rejected',
      assignedRole: 'DirectorPersonnel',
      isTerminal: true,
    },
    [EMPLOYMENT_STATES.EXHAUSTED_MONETARY]: {
      code: EMPLOYMENT_STATES.EXHAUSTED_MONETARY,
      label: 'Opted for Cash-in-Lieu Annuity Package',
      assignedRole: 'PersonnelOfficer',
      isTerminal: true,
    },
  },
  transitions: [
    {
      action: 'POOL_NOMINEE',
      from: EMPLOYMENT_STATES.DRAFT,
      to: EMPLOYMENT_STATES.NOMINEE_POOLED,
      requiredRoles: ['LiaisonOfficer', 'Admin'],
      metadata: { label: 'Pool Candidate Nominee', variant: 'primary' },
    },
    {
      action: 'FORWARD',
      from: EMPLOYMENT_STATES.DRAFT,
      to: EMPLOYMENT_STATES.NOMINEE_POOLED,
      requiredRoles: ['LiaisonOfficer', 'Admin'],
      metadata: { label: 'Pool Candidate Nominee', variant: 'primary' },
    },
    {
      action: 'CLEAR_PAN',
      from: EMPLOYMENT_STATES.NOMINEE_POOLED,
      to: EMPLOYMENT_STATES.ONE_JOB_PER_PAN_CLEARED,
      requiredRoles: ['RevenueOfficer', 'PersonnelOfficer', 'Admin'],
      guards: ['oneJobPerPanCleared'],
      metadata: { label: 'Clear PAN De-duplication', variant: 'primary' },
    },
    {
      action: 'FORWARD',
      from: EMPLOYMENT_STATES.NOMINEE_POOLED,
      to: EMPLOYMENT_STATES.ONE_JOB_PER_PAN_CLEARED,
      requiredRoles: ['RevenueOfficer', 'PersonnelOfficer', 'Admin'],
      guards: ['oneJobPerPanCleared'],
      metadata: { label: 'Clear PAN De-duplication', variant: 'primary' },
    },
    {
      action: 'RETURN',
      from: EMPLOYMENT_STATES.ONE_JOB_PER_PAN_CLEARED,
      to: EMPLOYMENT_STATES.NOMINEE_POOLED,
      requiredRoles: ['RevenueOfficer', 'PersonnelOfficer', 'Admin'],
      metadata: { label: 'Return to Nominee Pool', variant: 'warning' },
    },
    {
      action: 'REJECT',
      from: EMPLOYMENT_STATES.ONE_JOB_PER_PAN_CLEARED,
      to: EMPLOYMENT_STATES.REJECTED,
      requiredRoles: ['RevenueOfficer', 'DirectorPersonnel', 'Admin'],
      metadata: { label: 'Reject Duplicate PAN', variant: 'danger' },
    },
    {
      action: 'PASS_SCRUTINY',
      from: EMPLOYMENT_STATES.ONE_JOB_PER_PAN_CLEARED,
      to: EMPLOYMENT_STATES.SCRUTINY_PASSED,
      requiredRoles: ['CommitteeMember', 'PersonnelOfficer', 'Admin'],
      metadata: { label: 'Approve Scrutiny', variant: 'primary' },
    },
    {
      action: 'FORWARD',
      from: EMPLOYMENT_STATES.ONE_JOB_PER_PAN_CLEARED,
      to: EMPLOYMENT_STATES.SCRUTINY_PASSED,
      requiredRoles: ['CommitteeMember', 'PersonnelOfficer', 'Admin'],
      metadata: { label: 'Approve Scrutiny', variant: 'primary' },
    },
    {
      action: 'RETURN',
      from: EMPLOYMENT_STATES.SCRUTINY_PASSED,
      to: EMPLOYMENT_STATES.NOMINEE_POOLED,
      requiredRoles: ['CommitteeMember', 'Admin'],
      metadata: { label: 'Return for Clarification', variant: 'warning' },
    },
    {
      action: 'REJECT',
      from: EMPLOYMENT_STATES.SCRUTINY_PASSED,
      to: EMPLOYMENT_STATES.REJECTED,
      requiredRoles: ['CommitteeMember', 'DirectorPersonnel', 'Admin'],
      metadata: { label: 'Reject Scrutiny Ineligible', variant: 'danger' },
    },
    {
      action: 'EXHAUST_MONETARY',
      from: EMPLOYMENT_STATES.SCRUTINY_PASSED,
      to: EMPLOYMENT_STATES.EXHAUSTED_MONETARY,
      requiredRoles: ['PersonnelOfficer', 'DirectorPersonnel', 'Admin'],
      metadata: { label: 'Exercise Cash-in-Lieu Option', variant: 'secondary' },
    },
    {
      action: 'SCHEDULE_MEDICAL',
      from: EMPLOYMENT_STATES.SCRUTINY_PASSED,
      to: EMPLOYMENT_STATES.MEDICAL_SCHEDULED,
      requiredRoles: ['PersonnelOfficer', 'Admin'],
      metadata: { label: 'Schedule Medical Exam', variant: 'primary' },
    },
    {
      action: 'FORWARD',
      from: EMPLOYMENT_STATES.SCRUTINY_PASSED,
      to: EMPLOYMENT_STATES.MEDICAL_SCHEDULED,
      requiredRoles: ['PersonnelOfficer', 'Admin'],
      metadata: { label: 'Schedule Medical Exam', variant: 'primary' },
    },
    {
      action: 'RETURN',
      from: EMPLOYMENT_STATES.MEDICAL_SCHEDULED,
      to: EMPLOYMENT_STATES.SCRUTINY_PASSED,
      requiredRoles: ['PersonnelOfficer', 'Admin'],
      metadata: { label: 'Return to Scrutiny Passed', variant: 'warning' },
    },
    {
      action: 'PASS_MEDICAL',
      from: EMPLOYMENT_STATES.MEDICAL_SCHEDULED,
      to: EMPLOYMENT_STATES.MEDICAL_PASSED,
      requiredRoles: ['MedicalSuperintendent', 'PersonnelOfficer', 'Admin'],
      guards: ['medicalPassed'],
      metadata: { label: 'Certify Medical Fitness', variant: 'primary' },
    },
    {
      action: 'FORWARD',
      from: EMPLOYMENT_STATES.MEDICAL_SCHEDULED,
      to: EMPLOYMENT_STATES.MEDICAL_PASSED,
      requiredRoles: ['MedicalSuperintendent', 'PersonnelOfficer', 'Admin'],
      guards: ['medicalPassed'],
      metadata: { label: 'Certify Medical Fitness', variant: 'primary' },
    },
    {
      action: 'REJECT',
      from: EMPLOYMENT_STATES.MEDICAL_SCHEDULED,
      to: EMPLOYMENT_STATES.REJECTED,
      requiredRoles: ['MedicalSuperintendent', 'DirectorPersonnel', 'Admin'],
      metadata: { label: 'Unfit / Reject Medical', variant: 'danger' },
    },
    {
      action: 'DRAFT_APPOINTMENT',
      from: EMPLOYMENT_STATES.MEDICAL_PASSED,
      to: EMPLOYMENT_STATES.APPOINTMENT_LETTER_DRAFTED,
      requiredRoles: ['PersonnelOfficer', 'Admin'],
      metadata: { label: 'Draft Appointment Offer', variant: 'primary' },
    },
    {
      action: 'FORWARD',
      from: EMPLOYMENT_STATES.MEDICAL_PASSED,
      to: EMPLOYMENT_STATES.APPOINTMENT_LETTER_DRAFTED,
      requiredRoles: ['PersonnelOfficer', 'Admin'],
      metadata: { label: 'Draft Appointment Offer', variant: 'primary' },
    },
    {
      action: 'RETURN',
      from: EMPLOYMENT_STATES.APPOINTMENT_LETTER_DRAFTED,
      to: EMPLOYMENT_STATES.MEDICAL_PASSED,
      requiredRoles: ['PersonnelOfficer', 'Admin'],
      metadata: { label: 'Return to Medical Board', variant: 'warning' },
    },
    {
      action: 'SANCTION_DP',
      from: EMPLOYMENT_STATES.APPOINTMENT_LETTER_DRAFTED,
      to: EMPLOYMENT_STATES.DIRECTOR_PERSONNEL_SANCTIONED,
      requiredRoles: ['DirectorPersonnel', 'Admin'],
      metadata: { label: 'Sanction by Director (P)', variant: 'primary' },
    },
    {
      action: 'FORWARD',
      from: EMPLOYMENT_STATES.APPOINTMENT_LETTER_DRAFTED,
      to: EMPLOYMENT_STATES.DIRECTOR_PERSONNEL_SANCTIONED,
      requiredRoles: ['DirectorPersonnel', 'Admin'],
      metadata: { label: 'Sanction by Director (P)', variant: 'primary' },
    },
    {
      action: 'RETURN',
      from: EMPLOYMENT_STATES.DIRECTOR_PERSONNEL_SANCTIONED,
      to: EMPLOYMENT_STATES.APPOINTMENT_LETTER_DRAFTED,
      requiredRoles: ['DirectorPersonnel', 'Admin'],
      metadata: { label: 'Return for Revision', variant: 'warning' },
    },
    {
      action: 'APPOINT',
      from: EMPLOYMENT_STATES.DIRECTOR_PERSONNEL_SANCTIONED,
      to: EMPLOYMENT_STATES.APPOINTED,
      requiredRoles: ['PersonnelOfficer', 'GeneralManager', 'Admin'],
      metadata: { label: 'Confirm Candidate Joining', variant: 'primary' },
    },
    {
      action: 'FORWARD',
      from: EMPLOYMENT_STATES.DIRECTOR_PERSONNEL_SANCTIONED,
      to: EMPLOYMENT_STATES.APPOINTED,
      requiredRoles: ['PersonnelOfficer', 'GeneralManager', 'Admin'],
      metadata: { label: 'Confirm Candidate Joining', variant: 'primary' },
    },
    {
      action: 'LOCK_SERIAL',
      from: EMPLOYMENT_STATES.APPOINTED,
      to: EMPLOYMENT_STATES.JOB_SERIAL_LOCKED,
      requiredRoles: ['GeneralManager', 'Admin'],
      metadata: { label: 'Lock Employment Serial', variant: 'secondary' },
    },
    {
      action: 'FORWARD',
      from: EMPLOYMENT_STATES.APPOINTED,
      to: EMPLOYMENT_STATES.JOB_SERIAL_LOCKED,
      requiredRoles: ['GeneralManager', 'Admin'],
      metadata: { label: 'Lock Employment Serial', variant: 'secondary' },
    },
  ],
}
