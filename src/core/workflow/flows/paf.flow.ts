/**
 * src/core/workflow/flows/paf.flow.ts
 *
 * Project Affected Family (PAF) Baseline Census State Machine (11 states)
 * Module: PAF_CENSUS
 */

import { MODULE_CODES } from '@/core/config/module-codes.config'
import type { FlowDefinition } from '../spine/types'

export const PAF_CENSUS_STATES = {
  DRAFT: 'Draft',
  ENUMERATION_STARTED: 'EnumerationStarted',
  SOCIO_ECONOMIC_SURVEYED: 'SocioEconomicSurveyed',
  HOMESTEAD_CLASSIFIED: 'HomesteadClassified',
  DRAFT_PUBLISHED: 'DraftPublished',
  OBJECTION_PERIOD_OPEN: 'ObjectionPeriodOpen',
  OBJECTIONS_DISPOSED: 'ObjectionsDisposed',
  FINAL_CENSUS_APPROVED: 'FinalCensusApproved',
  CARDS_ISSUED: 'CardsIssued',
  LOCKED: 'Locked',
  SUPERSEDED: 'Superseded',
} as const

export type PafCensusState = (typeof PAF_CENSUS_STATES)[keyof typeof PAF_CENSUS_STATES]

export const pafCensusFlow: FlowDefinition = {
  flowCode: 'PAF_CENSUS',
  moduleCode: MODULE_CODES.PAF_CENSUS,
  initialState: PAF_CENSUS_STATES.DRAFT,
  states: {
    [PAF_CENSUS_STATES.DRAFT]: {
      code: PAF_CENSUS_STATES.DRAFT,
      label: 'Draft Census Roll',
      assignedRole: 'Surveyor',
      isInitial: true,
    },
    [PAF_CENSUS_STATES.ENUMERATION_STARTED]: {
      code: PAF_CENSUS_STATES.ENUMERATION_STARTED,
      label: 'Field Enumeration In Progress',
      assignedRole: 'Enumerator',
    },
    [PAF_CENSUS_STATES.SOCIO_ECONOMIC_SURVEYED]: {
      code: PAF_CENSUS_STATES.SOCIO_ECONOMIC_SURVEYED,
      label: 'Socio-Economic Profiling Captured',
      assignedRole: 'Enumerator',
    },
    [PAF_CENSUS_STATES.HOMESTEAD_CLASSIFIED]: {
      code: PAF_CENSUS_STATES.HOMESTEAD_CLASSIFIED,
      label: 'Displaced vs Affected Classified',
      assignedRole: 'RevenueOfficer',
    },
    [PAF_CENSUS_STATES.DRAFT_PUBLISHED]: {
      code: PAF_CENSUS_STATES.DRAFT_PUBLISHED,
      label: 'Draft Census Gazette Published',
      assignedRole: 'ProjectOfficer',
    },
    [PAF_CENSUS_STATES.OBJECTION_PERIOD_OPEN]: {
      code: PAF_CENSUS_STATES.OBJECTION_PERIOD_OPEN,
      label: 'Public Objection Period Open (30 Days)',
      assignedRole: 'GrievanceOfficer',
    },
    [PAF_CENSUS_STATES.OBJECTIONS_DISPOSED]: {
      code: PAF_CENSUS_STATES.OBJECTIONS_DISPOSED,
      label: 'Objections Formally Disposed',
      assignedRole: 'CompetentAuthority',
    },
    [PAF_CENSUS_STATES.FINAL_CENSUS_APPROVED]: {
      code: PAF_CENSUS_STATES.FINAL_CENSUS_APPROVED,
      label: 'Final PAF Census Roll Sanctioned',
      assignedRole: 'GeneralManager',
    },
    [PAF_CENSUS_STATES.CARDS_ISSUED]: {
      code: PAF_CENSUS_STATES.CARDS_ISSUED,
      label: 'QR Entitlement Identity Cards Issued',
      assignedRole: 'ProjectOfficer',
    },
    [PAF_CENSUS_STATES.LOCKED]: {
      code: PAF_CENSUS_STATES.LOCKED,
      label: 'Census Roll Cryptographically Sealed',
      assignedRole: 'GeneralManager',
      isTerminal: true,
    },
    [PAF_CENSUS_STATES.SUPERSEDED]: {
      code: PAF_CENSUS_STATES.SUPERSEDED,
      label: 'Census Superseded by Re-survey',
      assignedRole: 'Admin',
      isTerminal: true,
    },
  },
  transitions: [
    {
      action: 'START_ENUMERATION',
      from: PAF_CENSUS_STATES.DRAFT,
      to: PAF_CENSUS_STATES.ENUMERATION_STARTED,
      requiredRoles: ['Surveyor', 'Enumerator', 'Admin'],
      metadata: { label: 'Start Door-to-Door Enumeration', variant: 'primary' },
    },
    {
      action: 'SURVEY_SOCIO_ECONOMIC',
      from: PAF_CENSUS_STATES.ENUMERATION_STARTED,
      to: PAF_CENSUS_STATES.SOCIO_ECONOMIC_SURVEYED,
      requiredRoles: ['Enumerator', 'Admin'],
      metadata: { label: 'Capture Socio-Economic Profiles', variant: 'primary' },
    },
    {
      action: 'CLASSIFY_HOMESTEAD',
      from: PAF_CENSUS_STATES.SOCIO_ECONOMIC_SURVEYED,
      to: PAF_CENSUS_STATES.HOMESTEAD_CLASSIFIED,
      requiredRoles: ['RevenueOfficer', 'Admin'],
      metadata: { label: 'Classify Structure & Displaced Status', variant: 'primary' },
    },
    {
      action: 'RETURN',
      from: PAF_CENSUS_STATES.HOMESTEAD_CLASSIFIED,
      to: PAF_CENSUS_STATES.SOCIO_ECONOMIC_SURVEYED,
      requiredRoles: ['RevenueOfficer', 'Admin'],
      metadata: { label: 'Return for Enumeration Rectification', variant: 'warning' },
    },
    {
      action: 'PUBLISH_DRAFT',
      from: PAF_CENSUS_STATES.HOMESTEAD_CLASSIFIED,
      to: PAF_CENSUS_STATES.DRAFT_PUBLISHED,
      requiredRoles: ['ProjectOfficer', 'Admin'],
      metadata: { label: 'Publish Preliminary Census List', variant: 'primary' },
    },
    {
      action: 'OPEN_OBJECTIONS',
      from: PAF_CENSUS_STATES.DRAFT_PUBLISHED,
      to: PAF_CENSUS_STATES.OBJECTION_PERIOD_OPEN,
      requiredRoles: ['GrievanceOfficer', 'ProjectOfficer', 'Admin'],
      metadata: { label: 'Open Statutory Objection Window', variant: 'primary' },
    },
    {
      action: 'DISPOSE_OBJECTIONS',
      from: PAF_CENSUS_STATES.OBJECTION_PERIOD_OPEN,
      to: PAF_CENSUS_STATES.OBJECTIONS_DISPOSED,
      requiredRoles: ['CompetentAuthority', 'GrievanceOfficer', 'Admin'],
      metadata: { label: 'Dispose Claims & Objections', variant: 'primary' },
    },
    {
      action: 'APPROVE_FINAL',
      from: PAF_CENSUS_STATES.OBJECTIONS_DISPOSED,
      to: PAF_CENSUS_STATES.FINAL_CENSUS_APPROVED,
      requiredRoles: ['GeneralManager', 'ProjectOfficer', 'Admin'],
      metadata: { label: 'Sanction Final Census', variant: 'primary' },
    },
    {
      action: 'ISSUE_CARDS',
      from: PAF_CENSUS_STATES.FINAL_CENSUS_APPROVED,
      to: PAF_CENSUS_STATES.CARDS_ISSUED,
      requiredRoles: ['ProjectOfficer', 'Admin'],
      metadata: { label: 'Issue Digital Smart Cards', variant: 'primary' },
    },
    {
      action: 'LOCK_CENSUS',
      from: PAF_CENSUS_STATES.CARDS_ISSUED,
      to: PAF_CENSUS_STATES.LOCKED,
      requiredRoles: ['GeneralManager', 'Admin'],
      metadata: { label: 'Lock Census Roll', variant: 'secondary' },
    },
    {
      action: 'SUPERSEDE',
      from: PAF_CENSUS_STATES.LOCKED,
      to: PAF_CENSUS_STATES.SUPERSEDED,
      requiredRoles: ['Admin'],
      metadata: { label: 'Supersede Census Record', variant: 'danger' },
    },
  ],
}
