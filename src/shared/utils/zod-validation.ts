/**
 * Shared Zod form-validation helpers (client + server safe — no React imports).
 *
 * Two-way validation: forms call `validateForm` with the SAME shared schema the
 * server use case runs, so client errors and server errors can never drift.
 */
import type { z } from 'zod';

export type FieldErrors = Record<string, string>;

/**
 * Parse `values` against a Zod schema and flatten failures into
 * `{ fieldName: message }` (absent field = valid). Returns `null` on success.
 *
 * @example
 * const errors = validateForm(AddPayrollLineSchema, values);
 * if (errors) { setFieldErrors(errors); return; }
 */
export function validateForm<S extends z.ZodType>(
  schema: S,
  values: unknown
): FieldErrors | null {
  const result = schema.safeParse(values);
  if (result.success) return null;
  const out: FieldErrors = {};
  for (const issue of result.error.issues) {
    const key = issue.path.length > 0 ? issue.path.join('.') : '_form';
    if (!out[key]) out[key] = issue.message;
  }
  return out;
}
