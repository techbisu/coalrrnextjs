/**
 * Shared checklist item classification helpers.
 * Single source of truth for distinguishing generated document items from
 * uploaded documents and other operational checklist inputs.
 */

export interface ChecklistItemInputSchemaLike {
  type?: string
  control_type?: string
  template_code?: string
  templateCode?: string
  document_code?: string
  [key: string]: unknown
}

export interface ChecklistItemTypeLike {
  type?: string | null
  chkCode?: string | null
  templateCode?: string | null
  inputSchema?: ChecklistItemInputSchemaLike | null
}

const NON_GENERATED_ITEM_TYPES = new Set([
  'document_upload',
  'document',
  'file',
  'boolean_declaration',
  'boolean',
  'confirmation',
  'data_form',
  'text',
  'number',
  'date',
  'select',
  'custom',
])

function normalizeTypeString(value: unknown): string {
  return typeof value === 'string' ? value.trim().toLowerCase() : ''
}

/**
 * Returns true only when a checklist item represents a Docx-Engine generated
 * statutory form. Explicit upload/operational types (e.g. `DOCUMENT_UPLOAD`,
 * `BOOLEAN_DECLARATION`) always return false even when `chkCode` matches a
 * form code such as `FORM_VII` or `FORM_XVI`.
 */
export function isGeneratedDocumentChecklistItem(
  item: ChecklistItemTypeLike | null | undefined,
): boolean {
  if (!item) return false

  const itemType = normalizeTypeString(item.type)
  const schemaType = normalizeTypeString(item.inputSchema?.type)
  const controlType = normalizeTypeString(item.inputSchema?.control_type)

  if (itemType === 'generated_document' || schemaType === 'generated_document') {
    return true
  }

  if (
    NON_GENERATED_ITEM_TYPES.has(itemType) ||
    NON_GENERATED_ITEM_TYPES.has(schemaType) ||
    NON_GENERATED_ITEM_TYPES.has(controlType)
  ) {
    return false
  }

  if (item.templateCode && item.templateCode !== 'UNKNOWN') {
    return true
  }

  if (
    item.inputSchema?.template_code ||
    item.inputSchema?.templateCode ||
    item.inputSchema?.document_code
  ) {
    return true
  }

  return false
}
