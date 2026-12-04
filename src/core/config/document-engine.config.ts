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
  DISBURSEMENT_ORDER: 'DISBURSEMENT_ORDER',
  ATTESTATION_FORM: 'ATTESTATION_FORM',
  NOMINEE_INDEMNITY_BOND: 'NOMINEE_INDEMNITY_BOND',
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
