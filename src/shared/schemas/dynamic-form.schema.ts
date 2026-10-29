import { z } from 'zod'

export interface DynamicFormFieldDefinition {
  field_key: string
  label?: string
  field_type: string
  is_required: boolean
  show_if?: Record<string, any> | string | null
  options?: any
}

/**
 * Evaluates conditional display logic (show_if) against current form values.
 * Supports logical operators ($and, $or) and comparison operators ($eq, $neq, $gt, $lt, $gte, $lte, $in, $notIn).
 */
export function evaluateConditions(
  formData: Record<string, any>,
  rules: Record<string, any> | string | null | undefined
): boolean {
  if (!rules) return true

  let parsedRules = rules
  if (typeof rules === 'string') {
    try {
      parsedRules = JSON.parse(rules)
    } catch {
      return true
    }
  }

  if (typeof parsedRules !== 'object' || parsedRules === null) return true
  const form = formData || {}

  const evaluate = (rule: any): boolean => {
    if (typeof rule !== 'object' || rule === null) return true

    if (rule.$and && Array.isArray(rule.$and)) {
      return rule.$and.every((subRule: any) => evaluate(subRule))
    }
    if (rule.$or && Array.isArray(rule.$or)) {
      return rule.$or.some((subRule: any) => evaluate(subRule))
    }

    for (const [key, condition] of Object.entries(rule)) {
      if (key === '$and' || key === '$or') continue

      const value = form[key]

      // Handle simple string/primitive equality: e.g. { "CompetentApprovalStatus": "Yes" }
      if (typeof condition !== 'object' || condition === null) {
        if (value !== condition) return false
        continue
      }

      const cond = condition as Record<string, any>
      const eqVal = cond.$eq !== undefined ? cond.$eq : cond['']
      if (eqVal !== undefined) {
        if (value !== eqVal) return false
      }
      if (cond.$neq !== undefined) {
        if (value === cond.$neq) return false
      }
      if (cond.$gt !== undefined) {
        if (Number(value) <= Number(cond.$gt)) return false
      }
      if (cond.$lt !== undefined) {
        if (Number(value) >= Number(cond.$lt)) return false
      }
      if (cond.$gte !== undefined) {
        if (Number(value) < Number(cond.$gte)) return false
      }
      if (cond.$lte !== undefined) {
        if (Number(value) > Number(cond.$lte)) return false
      }
      if (cond.$in !== undefined && Array.isArray(cond.$in)) {
        if (!cond.$in.includes(value)) return false
      }
      if (cond.$notIn !== undefined && Array.isArray(cond.$notIn)) {
        if (cond.$notIn.includes(value)) return false
      }
    }
    return true
  }

  try {
    return evaluate(parsedRules)
  } catch (e) {
    console.error('[DynamicFormSchema] Condition evaluation error:', e)
    return true
  }
}

/**
 * Builds a dynamic Zod schema from document_template_field rows at runtime.
 *
 * Rules:
 * - Error messages are strictly i18n translation keys per validation.md:
 *   'validation.required', 'validation.invalid_number', 'validation.invalid_date', 'validation.file_required'.
 * - If show_if condition is unmet in currentFormData, field is marked optional.
 * - Callers must use .safeParse() — .parse() is banned.
 */
export function buildDynamicFormSchema(
  fields: DynamicFormFieldDefinition[],
  currentFormData?: Record<string, any>
): z.ZodObject<any> {
  const schemaShape: Record<string, z.ZodTypeAny> = {}

  for (const field of fields) {
    const isVisible = field.show_if
      ? evaluateConditions(currentFormData || {}, field.show_if)
      : true
    const effectiveRequired = field.is_required && isVisible

    switch (field.field_type) {
      case 'file': {
        if (effectiveRequired) {
          schemaShape[field.field_key] = z.any().superRefine((val, ctx) => {
            if (val === undefined || val === null || val === '') {
              ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'validation.file_required' })
            }
          })
        } else {
          schemaShape[field.field_key] = z.any().nullable().optional()
        }
        break
      }

      case 'number': {
        const numValidator = z.any().superRefine((val, ctx) => {
          if (val === undefined || val === null || (typeof val === 'string' && val.trim() === '')) {
            if (effectiveRequired) {
              ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'validation.required' })
            }
            return
          }

          if (typeof val === 'number') {
            if (isNaN(val)) {
              ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'validation.invalid_number' })
            }
            return
          }

          if (typeof val === 'string') {
            const parsed = Number(val)
            if (isNaN(parsed) || isNaN(parseFloat(val))) {
              ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'validation.invalid_number' })
            }
            return
          }

          ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'validation.invalid_number' })
        })
        schemaShape[field.field_key] = effectiveRequired ? numValidator : numValidator.optional().nullable()
        break
      }

      case 'date': {
        const dateValidator = z.any().superRefine((val, ctx) => {
          if (val === undefined || val === null || (typeof val === 'string' && val.trim() === '')) {
            if (effectiveRequired) {
              ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'validation.required' })
            }
            return
          }

          if (val instanceof Date) {
            if (isNaN(val.getTime())) {
              ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'validation.invalid_date' })
            }
            return
          }

          if (typeof val === 'string') {
            if (isNaN(Date.parse(val))) {
              ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'validation.invalid_date' })
            }
            return
          }

          ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'validation.invalid_date' })
        })
        schemaShape[field.field_key] = effectiveRequired ? dateValidator : dateValidator.optional().nullable()
        break
      }

      case 'checkbox': {
        if (effectiveRequired) {
          schemaShape[field.field_key] = z.any().superRefine((val, ctx) => {
            if (val === undefined || val === null || val === '') {
              ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'validation.required' })
            }
          })
        } else {
          schemaShape[field.field_key] = z.any().nullable().optional()
        }
        break
      }

      case 'text':
      case 'textarea':
      case 'select':
      default: {
        if (effectiveRequired) {
          schemaShape[field.field_key] = z.any().superRefine((val, ctx) => {
            if (val === undefined || val === null || (typeof val === 'string' && val.trim() === '')) {
              ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'validation.required' })
            }
          })
        } else {
          schemaShape[field.field_key] = z.any().nullable().optional()
        }
        break
      }
    }
  }

  return z.object(schemaShape)
}
