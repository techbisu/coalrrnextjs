import { ACQ_MODE_ID } from '@/core/config/module-codes.config'
import { CLAIM_OWNERSHIP_SOURCES } from '@/core/config/claims.config'
import { WORKFLOW_STAGE } from '@/core/config/workflow-stages'
import { disbursementConfig } from '@/core/config/disbursement.config'
import { employmentConfig } from '@/core/config/employment.config'

/**
 * Document Engine Module Configuration (COALRR spec §2.3).
 *
 * Single source of truth for statutory template codes, pagination limits,
 * and document engine defaults. Eliminates magic string literals across application code.
 * Follows .agents/rules/config-management.md.
 */

export const DOCUMENT_TEMPLATES = {
  FORM_I: 'FORM_I',
  FORM_II: 'FORM_II',
  FORM_III: 'FORM_III',
  FORM_IV: 'FORM_IV',
  FORM_IV_POSSESSION: 'FORM_IV_POSSESSION',
  FORM_V: 'FORM_V',
  FORM_VI: 'FORM_VI',
  FORM_VII: 'FORM_VII',
  FORM_VIII: 'FORM_VIII',
  FORM_IX: 'FORM_IX',
  FORM_X: 'FORM_X',
  FORM_XI: 'FORM_XI',
  FORM_XII: 'FORM_XII',
  FORM_XIII: 'FORM_XIII',
  FORM_XIV: 'FORM_XIV',
  FORM_XV: 'FORM_XV',
  FORM_XVA: 'FORM_XVA',
  FORM_XVI: 'FORM_XVI',
  FORM_XVII: 'FORM_XVII',
  FORM_XVIII: 'FORM_XVIII',
  FORM_XIX: 'FORM_XIX',
  FORM_XX: 'FORM_XX',
  FORM_XXI: 'FORM_XXI',
  FORM_XXII: 'FORM_XXII',
  FORM_XXIII: 'FORM_XXIII',
  FORM_XXIV: 'FORM_XXIV',
  FORM_XXVI: 'FORM_XXVI',
  FORM_A: 'FORM_A',
  FORM_B: 'FORM_B',
  FORM_C: 'FORM_C',
  FORM_D: 'FORM_D',
  ATTESTATION_FORM: 'ATTESTATION_FORM',
  NOMINEE_INDEMNITY_BOND: 'NOMINEE_INDEMNITY_BOND',
  DISBURSEMENT_ORDER: 'DISBURSEMENT_ORDER',
} as const

export type DocumentTemplateCode = keyof typeof DOCUMENT_TEMPLATES

export const CITIZEN_PERMITTED_TEMPLATES: readonly string[] = [
  DOCUMENT_TEMPLATES.FORM_I,
] as const

export function isCitizenPermittedTemplate(templateCode?: string | null): boolean {
  if (!templateCode) return false
  return CITIZEN_PERMITTED_TEMPLATES.includes(templateCode.trim().toUpperCase())
}

export const DOCUMENT_INSTANCE_GENERATION_STATUS = {
  QUEUED: 'QUEUED',
  GENERATING: 'GENERATING',
  FAILED: 'FAILED',
  DRAFT: 'DRAFT',
  INCOMPLETE: 'INCOMPLETE',
  COMPLETED: 'COMPLETED',
} as const

export const DOCUMENT_INSTANCE_GENERATION_RESTARTABLE_STATUSES = [
  DOCUMENT_INSTANCE_GENERATION_STATUS.DRAFT,
  DOCUMENT_INSTANCE_GENERATION_STATUS.INCOMPLETE,
  DOCUMENT_INSTANCE_GENERATION_STATUS.COMPLETED,
  DOCUMENT_INSTANCE_GENERATION_STATUS.FAILED,
] as const

export const documentEngineConfig = {
  defaultPageSize: Number(process.env.DOC_ENGINE_PAGE_SIZE ?? 20),
  maxPageSize: Number(process.env.DOC_ENGINE_MAX_PAGE_SIZE ?? 100),
} as const

export const OWNERSHIP_SOURCE_LABELS: Record<string, string> = {
  [CLAIM_OWNERSHIP_SOURCES.RECORDED_OWNER]: 'Recorded Owner (RoR)',
  [CLAIM_OWNERSHIP_SOURCES.INHERITED]: 'Inherited / Legal Heir',
  [CLAIM_OWNERSHIP_SOURCES.POST_NOTIFICATION_TRANSFEREE]: 'Post-Notification Transferee',
  [CLAIM_OWNERSHIP_SOURCES.UNREGISTERED_CLAIMANT]: 'Unregistered Claimant (Pending Adjudication)',
  HEIR: 'Inherited / Legal Heir',
  LEGAL_HEIR: 'Legal Heir',
  TRANSFEREE: 'Transferee',
  MUTATION_PENDING: 'Mutation Pending',
} as const

export const OWNERSHIP_REFERENCE_DEFAULTS: Record<string, string> = {
  [CLAIM_OWNERSHIP_SOURCES.RECORDED_OWNER]: 'RoR / Khatian Record',
  [CLAIM_OWNERSHIP_SOURCES.INHERITED]: 'Succession / RoR Record',
  [CLAIM_OWNERSHIP_SOURCES.POST_NOTIFICATION_TRANSFEREE]: 'Registered Transfer Deed',
  [CLAIM_OWNERSHIP_SOURCES.UNREGISTERED_CLAIMANT]: 'Claimant Supporting Record',
  HEIR: 'Succession / RoR Record',
  LEGAL_HEIR: 'Heirship / Succession Record',
  TRANSFEREE: 'Registered Transfer Deed',
  MUTATION_PENDING: 'Mutation Application Pending',
} as const

export const ACQ_MODE_REFERENCE_LABELS: Record<number, string> = {
  [ACQ_MODE_ID.CBA]: 'CBA (A&D) Act',
  [ACQ_MODE_ID.RFCTLARR]: 'RFCTLARR Act, 2013',
  [ACQ_MODE_ID.GOVT_TRANSFER]: 'Govt. Land Transfer',
  [ACQ_MODE_ID.LEASE_GOVT]: 'Govt. Lease',
  [ACQ_MODE_ID.FOREST_DIVERSION]: 'Forest Land Diversion',
  [ACQ_MODE_ID.DIRECT_PURCHASE]: 'Direct Purchase',
  [ACQ_MODE_ID.INHERITED_LAND]: 'Inherited Land',
  [ACQ_MODE_ID.LA_ACT_1948]: 'LA Act',
  [ACQ_MODE_ID.LEASE_TENANCY]: 'Lease Tenancy',
} as const

export const FORM_A_DEFAULTS = {
  notAvailableLabel: 'N/A',
  emptyRefLabel: '-',
  errorNomineeLabel: 'Error Loading',
  defaultCommunityCategory: 'General',
  employmentThresholdAcres: 2.0,
  areaDecimals: 4,
  panMaskPrefix: 'XXXXXX',
  notFoundStatus: 'NOT_FOUND',
} as const

export const FORM_A_CONFIG = {
  ...FORM_A_DEFAULTS,
  ownershipSourceLabels: OWNERSHIP_SOURCE_LABELS,
  ownershipReferenceDefaults: OWNERSHIP_REFERENCE_DEFAULTS,
  acqModeReferenceLabels: ACQ_MODE_REFERENCE_LABELS,
} as const

export const formAConfig = FORM_A_CONFIG

export const FORM_B_DEFAULTS = {
  notAvailableLabel: 'N/A',
  emptyRefLabel: '—',
  areaDecimals: 4,
  notFoundStatus: 'NOT_FOUND',
  verifiedStatus: WORKFLOW_STAGE.VERIFIED,
  errorStatus: 'ERROR',
  directPurchaseModeIds: [ACQ_MODE_ID.DIRECT_PURCHASE] as readonly number[],
  laModeIds: [ACQ_MODE_ID.RFCTLARR, ACQ_MODE_ID.LA_ACT_1948] as readonly number[],
  cbaModeIds: [ACQ_MODE_ID.CBA] as readonly number[],
  defaultAcquisitionModeLabel: ACQ_MODE_REFERENCE_LABELS[ACQ_MODE_ID.CBA],
  packageDealSystemCode: 'PACKAGE_DEAL',
  defaultPackageDealApprovedRef: 'Approved under CIL Package Deal Norms',
  defaultPackageDealNoRef: 'N/A',
  defaultRelaxationNoRef: 'N/A',
  defaultAcquisitionPurpose:
    'Open Cast Coal Mining, Overburden Dumping & Colliery Infrastructure',
  defaultObjectionStatus: 'Nil / No objections received till date',
  defaultWorkingAreaStatus: 'Yes',
  defaultPreviousAcquisitionStatus:
    'Never acquired/purchased by ECL before / Belongs exclusively to ECL',
  defaultErstwhileManagementStatus: 'No',
  defaultNationalizationDamageStatus: 'No',
  defaultStateGovernmentLandStatus:
    'No / Lawfully vested as per statutory Gazette notification',
  defaultMutationStatus: 'Yes, mutated in favor of Eastern Coalfields Limited',
  defaultLandInventoryStatus:
    'Yes, recorded in bound paged book and counter signed by Authority along with computerized Land Inventory database',
  errorMessageFallback: 'Failed to resolve Form-B data',
} as const

export const FORM_B_CONFIG = {
  ...FORM_B_DEFAULTS,
  acqModeReferenceLabels: ACQ_MODE_REFERENCE_LABELS,
} as const

export const formBConfig = FORM_B_CONFIG

export const FORM_C_DEFAULTS = {
  notAvailableLabel: 'N/A',
  emptyRefLabel: '—',
  areaDecimals: 4,
  notFoundStatus: 'NOT_FOUND',
  verifiedStatus: WORKFLOW_STAGE.VERIFIED,
  errorStatus: 'ERROR',
  defaultNationality: 'Indian',
  defaultCommunityCategory: 'General',
  defaultBooleanNo: 'No',
  defaultBooleanYes: 'Yes',
  defaultGenealogyStatus: 'UNVERIFIED',
  defaultGenealogySource: 'Gram Panchayat & Revenue Authority Inspection',
  genderLabels: {
    M: 'Male',
    F: 'Female',
    O: 'Other',
  } as const,
  errorMessageFallback: 'Failed to resolve Form-C data',
} as const

export const FORM_C_CONFIG = {
  ...FORM_C_DEFAULTS,
} as const

export const formCConfig = FORM_C_CONFIG

export const FORM_D_DEFAULTS = {
  registerTitle: 'COMPENSATION AND R&R REGISTER (FORM - D)',
  notAvailableLabel: 'N/A',
  emptyRefLabel: '—',
  areaDecimals: 4,
  zeroCurrencyLabel: '₹0.00',
  notFoundStatus: 'NOT_FOUND',
  reconciledStatus: disbursementConfig.orderStatuses.RECONCILED,
  executedStatus: disbursementConfig.orderStatuses.EXECUTED,
  errorStatus: 'ERROR',
  defaultPayeeType: disbursementConfig.payeeTypes.INDIVIDUAL,
  monetaryInLieuDefaultAmount: 500000,
  solatiumMultiplierDefault: 1.0,
  defaultSignatoryLabels: {
    surveyor: 'Unit Surveyor / RI / Amin',
    manager: 'Manager (Colliery)',
    agent: 'Agent / Project Officer',
    areaLandOfficer: 'Area Land Dealing Officer',
    areaFinanceManager: 'Area Finance Manager',
  } as const,
  rnrSourceModules: [
    disbursementConfig.sourceModules.RNR_PAYROLL,
    'RNR_PAYROLL',
  ] as readonly string[],
  rnrGrantLineKinds: {
    subsistence: ['SUBSISTENCE'] as readonly string[],
    transportation: [
      'TRANSPORT',
      'SHIFTING',
      'TRANSPORTATION',
      'RESETTLEMENT_ALLOWANCE',
    ] as readonly string[],
    cattleShed: ['CATTLE_SHED'] as readonly string[],
    artisan: ['ARTISAN', 'ARTISAN_TOOLKIT', 'LIVELIHOOD_DISRUPTION'] as readonly string[],
    asset: ['ASSET', 'HOUSE_CASH_IN_LIEU'] as readonly string[],
    employmentInLieu: ['CASH_IN_LIEU_EMPLOYMENT'] as readonly string[],
  } as const,
  otherPaymentLabels: {
    solatiumAndAddlComp: '100% Solatium & 12% Addl Comp',
    solatiumOnly: '100% Solatium',
    rnrEntitlements: 'R&R Entitlements',
  } as const,
  errorMessageFallback: 'Failed to resolve Form-D data',
} as const

export const FORM_D_CONFIG = {
  ...FORM_D_DEFAULTS,
} as const

export const formDConfig = FORM_D_CONFIG

export const FORM_X_DEFAULTS = {
  notAvailableLabel: 'N/A',
  emptyRefLabel: '—',
  areaDecimals: 4,
  acresPerEmploymentNorm: employmentConfig.minPoolAcreage,
  notFoundStatus: 'NOT_FOUND',
  resolvedStatus: 'RESOLVED',
  errorStatus: 'ERROR',
  defaultApprovalReference: '—',
  defaultRemarks: 'Verified against Computerized Land Information System (LIS)',
  defaultSignatoryLabels: {
    landClerk: 'Land Clerk / Dealing Assistant',
    surveyor: 'Unit Surveyor',
    manager: 'Colliery Manager',
    agent: 'Project Agent',
    areaLandOfficer: 'Area Land Dealing Officer',
    areaPersonnelManager: 'Area Personnel Manager',
    amPcde: 'AM (PCDE)',
  } as const,
  errorMessageFallback: 'Failed to resolve Form-X data',
} as const

export const FORM_X_CONFIG = {
  ...FORM_X_DEFAULTS,
} as const

export const formXConfig = FORM_X_CONFIG
