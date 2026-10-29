export {
  buildDynamicFormSchema,
  evaluateConditions,
  type DynamicFormFieldDefinition,
} from '@/shared/schemas/dynamic-form.schema'

import { buildDynamicFormSchema, type DynamicFormFieldDefinition } from '@/shared/schemas/dynamic-form.schema'

/**
 * Backward compatibility wrapper for createDynamicZodSchema.
 * Delegates to the canonical buildDynamicFormSchema.
 */
export function createDynamicZodSchema(
  fields: Array<{ field_key: string; field_type?: string; is_required: boolean; show_if?: any; label?: string }>,
  currentFormData?: Record<string, any>
) {
  const normalized: DynamicFormFieldDefinition[] = fields.map(f => ({
    field_key: f.field_key,
    label: f.label || f.field_key,
    field_type: f.field_type || 'text',
    is_required: Boolean(f.is_required),
    show_if: f.show_if,
  }))

  return buildDynamicFormSchema(normalized, currentFormData)
}
