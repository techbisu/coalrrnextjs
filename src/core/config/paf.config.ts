/**
 * PAF Census Module Configuration
 *
 * Single source of truth for PAF Census Register business rules and constants.
 * No hardcoded values allowed in UseCases, routes, or components — import from here.
 */

/** Family categories (from CL-3 classification) */
export const PAF_CATEGORIES = [
  'LANDOWNER',
  'SHARECROPPER',
  'TENANT',
  'AGRILABOUR',
  'ARTISAN',
  'TRADER',
  'LANDLESS_TRIBAL',
  'OTHER',
] as const

export type PafCategory = (typeof PAF_CATEGORIES)[number]

/** Categories that require dependency_years >= 3 */
export const PAF_DEPENDENCY_REQUIRED_CATEGORIES = new Set<PafCategory>([
  'SHARECROPPER',
  'TENANT',
  'AGRILABOUR',
  'ARTISAN',
  'TRADER',
  'LANDLESS_TRIBAL',
  'OTHER',
])

/** Census state machine states */
export const PAF_CENSUS_STATES = ['INTAKE', 'FIELDSURVEY', 'AWAITING_CENSUS', 'VERIFIED', 'VERIFICATION', 'LOCKED'] as const
export type PafCensusState = (typeof PAF_CENSUS_STATES)[number]

/** Asset classes (determines validation rules & UI layout) */
export const PAF_ASSET_CLASSES = ['STRUCTURE', 'TREE', 'CROP', 'WATER_SOURCE', 'OTHER'] as const
export type PafAssetClass = (typeof PAF_ASSET_CLASSES)[number]

/** Allowed units per asset class */
export const PAF_ASSET_UNITS_BY_CLASS: Record<PafAssetClass, string[]> = {
  STRUCTURE:    ['EACH', 'SQFT'],
  TREE:         ['COUNT'],
  CROP:         ['ACRE', 'BIGHA'],
  WATER_SOURCE: ['EACH'],
  OTHER:        ['EACH', 'SQFT', 'COUNT', 'ACRE', 'BIGHA'],
}

/** Freeze status values */
export const PAF_FREEZE_STATUSES = ['PENDING', 'MATCH', 'FLAGGED', 'EXEMPT'] as const
export type PafFreezeStatus = (typeof PAF_FREEZE_STATUSES)[number]

/** Asset classes that default to EXEMPT freeze status */
export const PAF_EXEMPT_ASSET_CLASSES = new Set<PafAssetClass>(['CROP'])

/** Member relation codes (SELF is not offered in member form — head is always SELF) */
export const PAF_MEMBER_RELATIONS = [
  'SPOUSE',
  'SON',
  'DAUGHTER',
  'FATHER',
  'MOTHER',
  'SIBLING',
  'DAUGHTER_IN_LAW',
  'SON_IN_LAW',
  'GRANDCHILD',
  'OTHER',
] as const

export type PafMemberRelation = (typeof PAF_MEMBER_RELATIONS)[number]

/** SC/ST/OBC categories */
export const PAF_SC_ST_OBC_CATEGORIES = ['SC', 'ST', 'OBC', 'GENERAL', 'EWS'] as const

/** 
 * PAF ID format constants (DEC-11, BR-36):
 * - Canonical 16-digit numeric string: 4-digit area_cd + 11 CSPRNG digits + 1 Verhoeff check digit
 * - Pure numeric digits only. One stored form across DB, URLs, timeline, portal.
 */
export const PAF_ID_LENGTH = 16
export const PAF_ID_AREA_PREFIX_LENGTH = 4
export const PAF_ID_FORMAT_REGEX = /^\d{16}$/

/** Minimum dependency years for non-landowner categories */
export const PAF_MIN_DEPENDENCY_YEARS = 3

/** Maximum members per family (soft UI warning, not a hard DB constraint) */
export const PAF_MAX_MEMBERS_WARNING = 20

/** PAN ID format — validated server-side by PanNumber VO */
export const PAN_REGEX = /^[A-Z]{5}[0-9]{4}[A-Z]$/

/** 4th character must be 'P' for individual PAN holders */
export const PAN_INDIVIDUAL_4TH_CHAR = 'P'

/** Draft autosave debounce in ms */
export const PAF_DRAFT_AUTOSAVE_DEBOUNCE_MS = 800

/** PAN duplicate check debounce in ms */
export const PAF_PAN_CHECK_DEBOUNCE_MS = 800

/** PAF file entity types used with EntityFileManagerTrigger */
export const PAF_FILE_ENTITY_TYPES = {
  FAMILY: 'paf_family',
  ASSET: 'paf_asset',
} as const

/** Permissions used across routes and UI guards */
export const PAF_PERMISSIONS = {
  VIEW:         'paf.view',
  CREATE:       'paf.create',
  EDIT:         'paf.edit',
  VERIFY:       'paf.verify',
  LOCK:         'paf.lock',
  FILE_VIEW:    'paf.file.workspace.view',
  FILE_UPLOAD:  'paf.file.workspace.upload',
  FILE_UNLINK:  'paf.file.workspace.unlink',
} as const

/** Process codes for workflow engine */
export const PAF_PROCESS_CODE = 'PAF_CENSUS'

/** Milestone types */
export const PAF_MILESTONES = {
  SUBMITTED: 'CENSUS_SUBMITTED',
  VERIFIED:  'CENSUS_VERIFIED',
  LOCKED:    'CENSUS_LOCKED',
} as const
