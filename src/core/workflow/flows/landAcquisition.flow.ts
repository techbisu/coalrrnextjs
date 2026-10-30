/**
 * src/core/workflow/flows/landAcquisition.flow.ts
 *
 * Statutory Land Acquisition State Machines across all 3 regimes:
 * 1. LAND_SCHEDULE_DP: Direct Purchase / Negotiated Deed (7 states)
 * 2. LAND_SCHEDULE_RFCTLARR: RFCTLARR Act 2013 Gazette Staircase (14 states)
 * 3. LAND_SCHEDULE_CBA: Coal Bearing Areas (Acquisition & Development) Act 1957 (16 states)
 */

import { MODULE_CODES } from '@/core/config/module-codes.config'
import type { FlowDefinition } from '../spine/types'

// ============================================================================
// 1. Direct Purchase Flow (7 states)
// ============================================================================

export const LA_DP_STATES = {
  DRAFT: 'Draft',
  KHATIAN_VERIFIED: 'KhatianVerified',
  DC_RATE_ADOPTED: 'DCRateAdopted',
  NEGOTIATION_APPROVED: 'NegotiationApproved',
  REGISTERED_DEED_EXECUTED: 'RegisteredDeedExecuted',
  COMPENSATION_PAID: 'CompensationPaid',
  RELEASED_TO_M3: 'ReleasedToM3',
} as const

export type LaDpState = (typeof LA_DP_STATES)[keyof typeof LA_DP_STATES]

export const landAcquisitionDPFlow: FlowDefinition = {
  flowCode: 'LAND_SCHEDULE_DP',
  moduleCode: MODULE_CODES.LAND_SCHEDULE_DP,
  initialState: LA_DP_STATES.DRAFT,
  states: {
    [LA_DP_STATES.DRAFT]: {
      code: LA_DP_STATES.DRAFT,
      label: 'Draft Direct Purchase Proposal',
      assignedRole: 'Surveyor',
      isInitial: true,
    },
    [LA_DP_STATES.KHATIAN_VERIFIED]: {
      code: LA_DP_STATES.KHATIAN_VERIFIED,
      label: 'RoR Khatian & Title Verified',
      assignedRole: 'RevenueOfficer',
    },
    [LA_DP_STATES.DC_RATE_ADOPTED]: {
      code: LA_DP_STATES.DC_RATE_ADOPTED,
      label: 'District Collector Benchmark Rate Adopted',
      assignedRole: 'RevenueOfficer',
    },
    [LA_DP_STATES.NEGOTIATION_APPROVED]: {
      code: LA_DP_STATES.NEGOTIATION_APPROVED,
      label: 'Price Negotiation Committee Sanctioned',
      assignedRole: 'GeneralManager',
    },
    [LA_DP_STATES.REGISTERED_DEED_EXECUTED]: {
      code: LA_DP_STATES.REGISTERED_DEED_EXECUTED,
      label: 'Registered Conveyance Deed Executed',
      assignedRole: 'LegalOfficer',
    },
    [LA_DP_STATES.COMPENSATION_PAID]: {
      code: LA_DP_STATES.COMPENSATION_PAID,
      label: 'Direct Consideration Disbursed to Seller',
      assignedRole: 'DirectorFinance',
    },
    [LA_DP_STATES.RELEASED_TO_M3]: {
      code: LA_DP_STATES.RELEASED_TO_M3,
      label: 'Released to Colliery Operations (M3)',
      assignedRole: 'GeneralManager',
      isTerminal: true,
    },
  },
  transitions: [
    {
      action: 'VERIFY_KHATIAN',
      from: LA_DP_STATES.DRAFT,
      to: LA_DP_STATES.KHATIAN_VERIFIED,
      requiredRoles: ['Surveyor', 'RevenueOfficer', 'Admin'],
      metadata: { label: 'Verify RoR Records', variant: 'primary' },
    },
    {
      action: 'ADOPT_DC_RATE',
      from: LA_DP_STATES.KHATIAN_VERIFIED,
      to: LA_DP_STATES.DC_RATE_ADOPTED,
      requiredRoles: ['RevenueOfficer', 'ProjectOfficer', 'Admin'],
      metadata: { label: 'Adopt Collector Rate', variant: 'primary' },
    },
    {
      action: 'RETURN',
      from: LA_DP_STATES.DC_RATE_ADOPTED,
      to: LA_DP_STATES.DRAFT,
      requiredRoles: ['ProjectOfficer', 'Admin'],
      metadata: { label: 'Return for Title Rectification', variant: 'warning' },
    },
    {
      action: 'APPROVE_NEGOTIATION',
      from: LA_DP_STATES.DC_RATE_ADOPTED,
      to: LA_DP_STATES.NEGOTIATION_APPROVED,
      requiredRoles: ['GeneralManager', 'ProjectOfficer', 'Admin'],
      metadata: { label: 'Approve Committee Price', variant: 'primary' },
    },
    {
      action: 'RETURN',
      from: LA_DP_STATES.NEGOTIATION_APPROVED,
      to: LA_DP_STATES.KHATIAN_VERIFIED,
      requiredRoles: ['GeneralManager', 'Admin'],
      metadata: { label: 'Re-negotiate Purchase Terms', variant: 'warning' },
    },
    {
      action: 'EXECUTE_DEED',
      from: LA_DP_STATES.NEGOTIATION_APPROVED,
      to: LA_DP_STATES.REGISTERED_DEED_EXECUTED,
      requiredRoles: ['LegalOfficer', 'ProjectOfficer', 'Admin'],
      guards: ['documentsSigned'],
      metadata: { label: 'Execute Registered Sale Deed', variant: 'primary' },
    },
    {
      action: 'PAY_COMPENSATION',
      from: LA_DP_STATES.REGISTERED_DEED_EXECUTED,
      to: LA_DP_STATES.COMPENSATION_PAID,
      requiredRoles: ['DirectorFinance', 'FinanceManager', 'Admin'],
      metadata: { label: 'Disburse Sale Consideration', variant: 'primary' },
    },
    {
      action: 'RELEASE_TO_M3',
      from: LA_DP_STATES.COMPENSATION_PAID,
      to: LA_DP_STATES.RELEASED_TO_M3,
      requiredRoles: ['GeneralManager', 'ProjectOfficer', 'Admin'],
      metadata: { label: 'Handover to Mining Operations', variant: 'secondary' },
    },
  ],
}

// ============================================================================
// 2. RFCTLARR 2013 Flow (14 states)
// ============================================================================

export const LA_RFCTLARR_STATES = {
  DRAFT: 'Draft',
  SEC4_SIA_INITIATED: 'Sec4SiaInitiated',
  SIA_REPORT_SUBMITTED: 'SiaReportSubmitted',
  SEC7_SIA_APPRAISED: 'Sec7SiaAppraised',
  SEC11_PRELIM_NOTIFIED: 'Sec11PrelimNotified',
  SEC15_OBJECTIONS_HEARD: 'Sec15ObjectionsHeard',
  SEC19_DECLARATION_PUBLISHED: 'Sec19DeclarationPublished',
  SEC21_ENQUIRY_HELD: 'Sec21EnquiryHeld',
  SEC23_AWARD_PASSED: 'Sec23AwardPassed',
  CMD_SANCTION_PENDING: 'CmdSanctionPending',
  CMD_SANCTIONED: 'CmdSanctioned',
  DOSSIER_SEALED: 'DossierSealed',
  POSSESSION_HANDED_OVER: 'PossessionHandedOver',
  RELEASED_TO_M3: 'ReleasedToM3',
} as const

export type LaRfctlarrState = (typeof LA_RFCTLARR_STATES)[keyof typeof LA_RFCTLARR_STATES]

export const landAcquisitionRfctlarrFlow: FlowDefinition = {
  flowCode: 'LAND_SCHEDULE_RFCTLARR',
  moduleCode: MODULE_CODES.LAND_SCHEDULE_RFCTLARR,
  initialState: LA_RFCTLARR_STATES.DRAFT,
  states: {
    [LA_RFCTLARR_STATES.DRAFT]: {
      code: LA_RFCTLARR_STATES.DRAFT,
      label: 'Draft RFCTLARR Proposal',
      assignedRole: 'ProjectOfficer',
      isInitial: true,
    },
    [LA_RFCTLARR_STATES.SEC4_SIA_INITIATED]: {
      code: LA_RFCTLARR_STATES.SEC4_SIA_INITIATED,
      label: 'Sec 4 Social Impact Assessment Initiated',
      assignedRole: 'RevenueOfficer',
    },
    [LA_RFCTLARR_STATES.SIA_REPORT_SUBMITTED]: {
      code: LA_RFCTLARR_STATES.SIA_REPORT_SUBMITTED,
      label: 'SIA Study Report Submitted',
      assignedRole: 'RevenueOfficer',
    },
    [LA_RFCTLARR_STATES.SEC7_SIA_APPRAISED]: {
      code: LA_RFCTLARR_STATES.SEC7_SIA_APPRAISED,
      label: 'Sec 7 Expert Group Appraisal Completed',
      assignedRole: 'ExpertGroup',
    },
    [LA_RFCTLARR_STATES.SEC11_PRELIM_NOTIFIED]: {
      code: LA_RFCTLARR_STATES.SEC11_PRELIM_NOTIFIED,
      label: 'Sec 11 Preliminary Notification Gazette Published',
      assignedRole: 'DistrictCollector',
    },
    [LA_RFCTLARR_STATES.SEC15_OBJECTIONS_HEARD]: {
      code: LA_RFCTLARR_STATES.SEC15_OBJECTIONS_HEARD,
      label: 'Sec 15 Hearing of Objections Completed',
      assignedRole: 'CompetentAuthority',
    },
    [LA_RFCTLARR_STATES.SEC19_DECLARATION_PUBLISHED]: {
      code: LA_RFCTLARR_STATES.SEC19_DECLARATION_PUBLISHED,
      label: 'Sec 19 Declaration of Acquisition Gazette Published',
      assignedRole: 'DistrictCollector',
    },
    [LA_RFCTLARR_STATES.SEC21_ENQUIRY_HELD]: {
      code: LA_RFCTLARR_STATES.SEC21_ENQUIRY_HELD,
      label: 'Sec 21 Public Notice & Enquiry Held',
      assignedRole: 'CompetentAuthority',
    },
    [LA_RFCTLARR_STATES.SEC23_AWARD_PASSED]: {
      code: LA_RFCTLARR_STATES.SEC23_AWARD_PASSED,
      label: 'Sec 23 Statutory Collector Award Formally Passed',
      assignedRole: 'DistrictCollector',
    },
    [LA_RFCTLARR_STATES.CMD_SANCTION_PENDING]: {
      code: LA_RFCTLARR_STATES.CMD_SANCTION_PENDING,
      label: 'Apex Administrative Sanction Pending (CMD)',
      assignedRole: 'GeneralManager',
    },
    [LA_RFCTLARR_STATES.CMD_SANCTIONED]: {
      code: LA_RFCTLARR_STATES.CMD_SANCTIONED,
      label: 'Apex CMD Sanction Accorded',
      assignedRole: 'CMD',
    },
    [LA_RFCTLARR_STATES.DOSSIER_SEALED]: {
      code: LA_RFCTLARR_STATES.DOSSIER_SEALED,
      label: 'Case Docket Cryptographically Sealed (BR-21)',
      assignedRole: 'GeneralManager',
    },
    [LA_RFCTLARR_STATES.POSSESSION_HANDED_OVER]: {
      code: LA_RFCTLARR_STATES.POSSESSION_HANDED_OVER,
      label: 'Sec 38 Possession Handed Over to Colliery',
      assignedRole: 'ProjectOfficer',
    },
    [LA_RFCTLARR_STATES.RELEASED_TO_M3]: {
      code: LA_RFCTLARR_STATES.RELEASED_TO_M3,
      label: 'Released to Colliery Operations (M3)',
      assignedRole: 'GeneralManager',
      isTerminal: true,
    },
  },
  transitions: [
    {
      action: 'INITIATE_SIA',
      from: LA_RFCTLARR_STATES.DRAFT,
      to: LA_RFCTLARR_STATES.SEC4_SIA_INITIATED,
      requiredRoles: ['ProjectOfficer', 'RevenueOfficer', 'Admin'],
      metadata: { label: 'Initiate Sec 4 SIA', variant: 'primary' },
    },
    {
      action: 'SUBMIT_SIA',
      from: LA_RFCTLARR_STATES.SEC4_SIA_INITIATED,
      to: LA_RFCTLARR_STATES.SIA_REPORT_SUBMITTED,
      requiredRoles: ['RevenueOfficer', 'Admin'],
      metadata: { label: 'Submit SIA Report', variant: 'primary' },
    },
    {
      action: 'APPRAISE_SIA',
      from: LA_RFCTLARR_STATES.SIA_REPORT_SUBMITTED,
      to: LA_RFCTLARR_STATES.SEC7_SIA_APPRAISED,
      requiredRoles: ['ExpertGroup', 'RevenueOfficer', 'Admin'],
      metadata: { label: 'Sec 7 Expert Recommendation', variant: 'primary' },
    },
    {
      action: 'RETURN',
      from: LA_RFCTLARR_STATES.SEC7_SIA_APPRAISED,
      to: LA_RFCTLARR_STATES.SEC4_SIA_INITIATED,
      requiredRoles: ['ExpertGroup', 'Admin'],
      metadata: { label: 'Return for SIA Review', variant: 'warning' },
    },
    {
      action: 'PRELIM_NOTIFY',
      from: LA_RFCTLARR_STATES.SEC7_SIA_APPRAISED,
      to: LA_RFCTLARR_STATES.SEC11_PRELIM_NOTIFIED,
      requiredRoles: ['DistrictCollector', 'CompetentAuthority', 'Admin'],
      metadata: { label: 'Publish Sec 11 Gazette', variant: 'primary' },
    },
    {
      action: 'HEAR_OBJECTIONS',
      from: LA_RFCTLARR_STATES.SEC11_PRELIM_NOTIFIED,
      to: LA_RFCTLARR_STATES.SEC15_OBJECTIONS_HEARD,
      requiredRoles: ['CompetentAuthority', 'DistrictCollector', 'Admin'],
      metadata: { label: 'Record Sec 15 Objections', variant: 'primary' },
    },
    {
      action: 'PUBLISH_DECLARATION',
      from: LA_RFCTLARR_STATES.SEC15_OBJECTIONS_HEARD,
      to: LA_RFCTLARR_STATES.SEC19_DECLARATION_PUBLISHED,
      requiredRoles: ['DistrictCollector', 'Admin'],
      metadata: { label: 'Publish Sec 19 Gazette', variant: 'primary' },
    },
    {
      action: 'HOLD_ENQUIRY',
      from: LA_RFCTLARR_STATES.SEC19_DECLARATION_PUBLISHED,
      to: LA_RFCTLARR_STATES.SEC21_ENQUIRY_HELD,
      requiredRoles: ['CompetentAuthority', 'RevenueOfficer', 'Admin'],
      metadata: { label: 'Hold Sec 21 Enquiry', variant: 'primary' },
    },
    {
      action: 'PASS_AWARD',
      from: LA_RFCTLARR_STATES.SEC21_ENQUIRY_HELD,
      to: LA_RFCTLARR_STATES.SEC23_AWARD_PASSED,
      requiredRoles: ['DistrictCollector', 'CompetentAuthority', 'Admin'],
      metadata: { label: 'Pass Sec 23 Collector Award', variant: 'primary' },
    },
    {
      action: 'REQUEST_SANCTION',
      from: LA_RFCTLARR_STATES.SEC23_AWARD_PASSED,
      to: LA_RFCTLARR_STATES.CMD_SANCTION_PENDING,
      requiredRoles: ['GeneralManager', 'DirectorTechnical', 'Admin'],
      metadata: { label: 'Submit for Apex CMD Sanction', variant: 'primary' },
    },
    {
      action: 'SANCTION_CMD',
      from: LA_RFCTLARR_STATES.CMD_SANCTION_PENDING,
      to: LA_RFCTLARR_STATES.CMD_SANCTIONED,
      requiredRoles: ['CMD', 'DirectorTechnical', 'Admin'],
      metadata: { label: 'Accord CMD Sanction', variant: 'primary' },
    },
    {
      action: 'SEAL_DOSSIER',
      from: LA_RFCTLARR_STATES.CMD_SANCTIONED,
      to: LA_RFCTLARR_STATES.DOSSIER_SEALED,
      requiredRoles: ['GeneralManager', 'Admin'],
      guards: ['dossierSealed'],
      metadata: { label: 'Seal Statutory Dossier (BR-21)', variant: 'primary' },
    },
    {
      action: 'HANDOVER_POSSESSION',
      from: LA_RFCTLARR_STATES.DOSSIER_SEALED,
      to: LA_RFCTLARR_STATES.POSSESSION_HANDED_OVER,
      requiredRoles: ['DistrictCollector', 'ProjectOfficer', 'Admin'],
      metadata: { label: 'Transfer Land Possession', variant: 'primary' },
    },
    {
      action: 'RELEASE_TO_M3',
      from: LA_RFCTLARR_STATES.POSSESSION_HANDED_OVER,
      to: LA_RFCTLARR_STATES.RELEASED_TO_M3,
      requiredRoles: ['GeneralManager', 'Admin'],
      metadata: { label: 'Release to Mining (M3)', variant: 'secondary' },
    },
  ],
}

// ============================================================================
// 3. CBA Act 1957 Flow (16 states)
// ============================================================================

export const LA_CBA_STATES = {
  DRAFT: 'Draft',
  SEC4_PROSPECTING_NOTIFIED: 'Sec4ProspectingNotified',
  PROSPECTING_REPORT_APPROVED: 'ProspectingReportApproved',
  SEC7_INTENT_NOTIFIED: 'Sec7IntentNotified',
  SEC8_OBJECTIONS_HEARD: 'Sec8ObjectionsHeard',
  SEC9_DECLARATION_PUBLISHED: 'Sec9DeclarationPublished',
  SEC11_VESTING_NOTIFIED: 'Sec11VestingNotified',
  SEC13_RECORD_PREPARED: 'Sec13RecordPrepared',
  SEC14_COMPENSATION_DETERMINED: 'Sec14CompensationDetermined',
  ADMINISTRATIVE_APPROVAL: 'AdministrativeApproval',
  CMD_SANCTIONED: 'CmdSanctioned',
  BOARD_APPROVAL_PENDING: 'BoardApprovalPending',
  BOARD_APPROVED: 'BoardApproved',
  DOSSIER_SEALED: 'DossierSealed',
  POSSESSION_HANDED_OVER: 'PossessionHandedOver',
  RELEASED_TO_M3: 'ReleasedToM3',
} as const

export type LaCbaState = (typeof LA_CBA_STATES)[keyof typeof LA_CBA_STATES]

export const landAcquisitionCbaFlow: FlowDefinition = {
  flowCode: 'LAND_SCHEDULE_CBA',
  moduleCode: MODULE_CODES.LAND_SCHEDULE_CBA,
  initialState: LA_CBA_STATES.DRAFT,
  states: {
    [LA_CBA_STATES.DRAFT]: {
      code: LA_CBA_STATES.DRAFT,
      label: 'Draft CBA Proposal',
      assignedRole: 'ProjectOfficer',
      isInitial: true,
    },
    [LA_CBA_STATES.SEC4_PROSPECTING_NOTIFIED]: {
      code: LA_CBA_STATES.SEC4_PROSPECTING_NOTIFIED,
      label: 'Sec 4 Prospecting Gazette Notification Published',
      assignedRole: 'ProjectOfficer',
    },
    [LA_CBA_STATES.PROSPECTING_REPORT_APPROVED]: {
      code: LA_CBA_STATES.PROSPECTING_REPORT_APPROVED,
      label: 'Geological Prospecting Report Approved',
      assignedRole: 'DirectorTechnical',
    },
    [LA_CBA_STATES.SEC7_INTENT_NOTIFIED]: {
      code: LA_CBA_STATES.SEC7_INTENT_NOTIFIED,
      label: 'Sec 7 Notice of Intention to Acquire Gazette Published',
      assignedRole: 'ProjectOfficer',
    },
    [LA_CBA_STATES.SEC8_OBJECTIONS_HEARD]: {
      code: LA_CBA_STATES.SEC8_OBJECTIONS_HEARD,
      label: 'Sec 8 Competent Authority Hearing Completed',
      assignedRole: 'CompetentAuthority',
    },
    [LA_CBA_STATES.SEC9_DECLARATION_PUBLISHED]: {
      code: LA_CBA_STATES.SEC9_DECLARATION_PUBLISHED,
      label: 'Sec 9 Gazette Declaration of Acquisition Published',
      assignedRole: 'MinistryCoal',
    },
    [LA_CBA_STATES.SEC11_VESTING_NOTIFIED]: {
      code: LA_CBA_STATES.SEC11_VESTING_NOTIFIED,
      label: 'Sec 11 Vesting Order in Government Company Published',
      assignedRole: 'MinistryCoal',
    },
    [LA_CBA_STATES.SEC13_RECORD_PREPARED]: {
      code: LA_CBA_STATES.SEC13_RECORD_PREPARED,
      label: 'Sec 13 Land Rights & Plot Inventory Record Prepared',
      assignedRole: 'RevenueOfficer',
    },
    [LA_CBA_STATES.SEC14_COMPENSATION_DETERMINED]: {
      code: LA_CBA_STATES.SEC14_COMPENSATION_DETERMINED,
      label: 'Sec 14 Statutory Compensation Award Determined',
      assignedRole: 'CompetentAuthority',
    },
    [LA_CBA_STATES.ADMINISTRATIVE_APPROVAL]: {
      code: LA_CBA_STATES.ADMINISTRATIVE_APPROVAL,
      label: 'Administrative Sanction Cleared',
      assignedRole: 'GeneralManager',
    },
    [LA_CBA_STATES.CMD_SANCTIONED]: {
      code: LA_CBA_STATES.CMD_SANCTIONED,
      label: 'Apex CMD Sanction Accorded',
      assignedRole: 'CMD',
    },
    [LA_CBA_STATES.BOARD_APPROVAL_PENDING]: {
      code: LA_CBA_STATES.BOARD_APPROVAL_PENDING,
      label: 'CIL/Subsidiary Board Sanction Pending',
      assignedRole: 'CompanySecretary',
    },
    [LA_CBA_STATES.BOARD_APPROVED]: {
      code: LA_CBA_STATES.BOARD_APPROVED,
      label: 'Full Board Approval Ratified',
      assignedRole: 'Board',
    },
    [LA_CBA_STATES.DOSSIER_SEALED]: {
      code: LA_CBA_STATES.DOSSIER_SEALED,
      label: 'Case Docket Cryptographically Sealed (BR-21)',
      assignedRole: 'GeneralManager',
    },
    [LA_CBA_STATES.POSSESSION_HANDED_OVER]: {
      code: LA_CBA_STATES.POSSESSION_HANDED_OVER,
      label: 'Sec 12 Physical Handover Completed',
      assignedRole: 'ProjectOfficer',
    },
    [LA_CBA_STATES.RELEASED_TO_M3]: {
      code: LA_CBA_STATES.RELEASED_TO_M3,
      label: 'Released to Colliery Operations (M3)',
      assignedRole: 'GeneralManager',
      isTerminal: true,
    },
  },
  transitions: [
    {
      action: 'NOTIFY_SEC4',
      from: LA_CBA_STATES.DRAFT,
      to: LA_CBA_STATES.SEC4_PROSPECTING_NOTIFIED,
      requiredRoles: ['ProjectOfficer', 'Admin'],
      metadata: { label: 'Publish Sec 4 Notification', variant: 'primary' },
    },
    {
      action: 'APPROVE_PROSPECTING',
      from: LA_CBA_STATES.SEC4_PROSPECTING_NOTIFIED,
      to: LA_CBA_STATES.PROSPECTING_REPORT_APPROVED,
      requiredRoles: ['DirectorTechnical', 'Admin'],
      metadata: { label: 'Approve Geological Report', variant: 'primary' },
    },
    {
      action: 'RETURN',
      from: LA_CBA_STATES.PROSPECTING_REPORT_APPROVED,
      to: LA_CBA_STATES.DRAFT,
      requiredRoles: ['DirectorTechnical', 'Admin'],
      metadata: { label: 'Return for Re-prospecting', variant: 'warning' },
    },
    {
      action: 'NOTIFY_SEC7',
      from: LA_CBA_STATES.PROSPECTING_REPORT_APPROVED,
      to: LA_CBA_STATES.SEC7_INTENT_NOTIFIED,
      requiredRoles: ['ProjectOfficer', 'MinistryCoal', 'Admin'],
      metadata: { label: 'Publish Sec 7 Gazette', variant: 'primary' },
    },
    {
      action: 'HEAR_SEC8_OBJECTIONS',
      from: LA_CBA_STATES.SEC7_INTENT_NOTIFIED,
      to: LA_CBA_STATES.SEC8_OBJECTIONS_HEARD,
      requiredRoles: ['CompetentAuthority', 'Admin'],
      metadata: { label: 'Hear Sec 8 Objections', variant: 'primary' },
    },
    {
      action: 'PUBLISH_SEC9',
      from: LA_CBA_STATES.SEC8_OBJECTIONS_HEARD,
      to: LA_CBA_STATES.SEC9_DECLARATION_PUBLISHED,
      requiredRoles: ['MinistryCoal', 'Admin'],
      metadata: { label: 'Publish Sec 9 Gazette', variant: 'primary' },
    },
    {
      action: 'NOTIFY_SEC11',
      from: LA_CBA_STATES.SEC9_DECLARATION_PUBLISHED,
      to: LA_CBA_STATES.SEC11_VESTING_NOTIFIED,
      requiredRoles: ['MinistryCoal', 'Admin'],
      metadata: { label: 'Publish Sec 11 Vesting Order', variant: 'primary' },
    },
    {
      action: 'PREPARE_SEC13_RECORD',
      from: LA_CBA_STATES.SEC11_VESTING_NOTIFIED,
      to: LA_CBA_STATES.SEC13_RECORD_PREPARED,
      requiredRoles: ['RevenueOfficer', 'Surveyor', 'Admin'],
      metadata: { label: 'Compile Sec 13 Record of Rights', variant: 'primary' },
    },
    {
      action: 'DETERMINE_SEC14_COMPENSATION',
      from: LA_CBA_STATES.SEC13_RECORD_PREPARED,
      to: LA_CBA_STATES.SEC14_COMPENSATION_DETERMINED,
      requiredRoles: ['CompetentAuthority', 'RevenueOfficer', 'Admin'],
      metadata: { label: 'Determine Sec 14 Compensation', variant: 'primary' },
    },
    {
      action: 'ADMINISTRATIVE_APPROVAL',
      from: LA_CBA_STATES.SEC14_COMPENSATION_DETERMINED,
      to: LA_CBA_STATES.ADMINISTRATIVE_APPROVAL,
      requiredRoles: ['GeneralManager', 'DirectorTechnical', 'Admin'],
      metadata: { label: 'Sanction Administrative Approval', variant: 'primary' },
    },
    {
      action: 'SANCTION_CMD',
      from: LA_CBA_STATES.ADMINISTRATIVE_APPROVAL,
      to: LA_CBA_STATES.CMD_SANCTIONED,
      requiredRoles: ['CMD', 'DirectorTechnical', 'Admin'],
      metadata: { label: 'Sanction CMD Approval', variant: 'primary' },
    },
    {
      action: 'REQUEST_BOARD',
      from: LA_CBA_STATES.CMD_SANCTIONED,
      to: LA_CBA_STATES.BOARD_APPROVAL_PENDING,
      requiredRoles: ['CMD', 'CompanySecretary', 'Admin'],
      metadata: { label: 'Escalate to Board', variant: 'secondary' },
    },
    {
      action: 'APPROVE_BOARD',
      from: LA_CBA_STATES.BOARD_APPROVAL_PENDING,
      to: LA_CBA_STATES.BOARD_APPROVED,
      requiredRoles: ['Board', 'CompanySecretary', 'Admin'],
      metadata: { label: 'Record Board Resolution', variant: 'primary' },
    },
    {
      action: 'SEAL_DOSSIER',
      from: LA_CBA_STATES.BOARD_APPROVED,
      to: LA_CBA_STATES.DOSSIER_SEALED,
      requiredRoles: ['GeneralManager', 'Admin'],
      guards: ['dossierSealed'],
      metadata: { label: 'Seal Dossier (BR-21)', variant: 'primary' },
    },
    {
      action: 'SEAL_DOSSIER',
      from: LA_CBA_STATES.CMD_SANCTIONED,
      to: LA_CBA_STATES.DOSSIER_SEALED,
      requiredRoles: ['GeneralManager', 'Admin'],
      guards: ['dossierSealed'],
      metadata: { label: 'Seal Dossier (Standard Sanction)', variant: 'primary' },
    },
    {
      action: 'HANDOVER_POSSESSION',
      from: LA_CBA_STATES.DOSSIER_SEALED,
      to: LA_CBA_STATES.POSSESSION_HANDED_OVER,
      requiredRoles: ['ProjectOfficer', 'RevenueOfficer', 'Admin'],
      metadata: { label: 'Handover Possession (Sec 12)', variant: 'primary' },
    },
    {
      action: 'RELEASE_TO_M3',
      from: LA_CBA_STATES.POSSESSION_HANDED_OVER,
      to: LA_CBA_STATES.RELEASED_TO_M3,
      requiredRoles: ['GeneralManager', 'Admin'],
      metadata: { label: 'Release to Mining (M3)', variant: 'secondary' },
    },
  ],
}
