'use client'

import * as React from 'react'
import { Input } from '@/shared/components/ui/input'
import { Label } from '@/shared/components/ui/label'
import { cn } from '@/lib/utils'

/** A document-template field as returned by `POST /api/document-engine/workspace`. */
export interface DocumentFormField {
  field_key: string
  label: string
  field_type?: string | null
  is_required?: boolean
  options?: unknown[] | null
  show_if?: Record<string, unknown> | null
  hint?: string | null
}

const controlClassName =
  'h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm shadow-xs focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:opacity-60 disabled:cursor-not-allowed'

/** True when the user has supplied a value for a field (used for step gating). */
export function isFieldAnswered(value: unknown): boolean {
  if (value === undefined || value === null) return false
  if (typeof value === 'string') return value.trim().length > 0
  if (Array.isArray(value)) return value.length > 0
  return true
}

function normalizeOptions(options: unknown[] | null | undefined) {
  if (!Array.isArray(options)) return []
  return options.map((opt, index) => {
    if (opt && typeof opt === 'object') {
      const record = opt as Record<string, unknown>
      const value = String(record.value ?? record.label ?? index)
      return { value, label: String(record.label ?? record.value ?? value) }
    }
    return { value: String(opt), label: String(opt) }
  })
}

/** Human-readable representation of an answer, for the review step. */
export function formatFieldAnswer(value: unknown): string {
  if (!isFieldAnswered(value)) return '—'
  if (Array.isArray(value)) return value.map((v) => String(v)).join(', ')
  return String(value)
}

export interface DocumentFieldControlProps {
  field: DocumentFormField
  value: unknown
  onChange: (value: string) => void
  disabled?: boolean
  error?: string | null
  autoFocus?: boolean
  idPrefix?: string
}

/**
 * Single source of styling/markup for a dynamic document field, shared by the
 * pre-generation stepper and the inline DynamicForm.
 */
export function DocumentFieldControl({
  field,
  value,
  onChange,
  disabled = false,
  error,
  autoFocus = false,
  idPrefix = 'doc-field',
}: DocumentFieldControlProps) {
  const inputId = `${idPrefix}-${field.field_key}`
  const fieldType = (field.field_type || 'text').toLowerCase()
  const options = normalizeOptions(field.options)
  const stringValue = value === undefined || value === null ? '' : String(value)

  return (
    <div className="space-y-1.5">
      <Label htmlFor={inputId} className="text-sm font-semibold text-foreground">
        {field.label}
        {field.is_required && <span className="ml-1 text-destructive">*</span>}
      </Label>

      {fieldType === 'select' ? (
        <select
          id={inputId}
          value={stringValue}
          onChange={(e) => onChange(e.target.value)}
          disabled={disabled}
          aria-invalid={Boolean(error)}
          className={cn(controlClassName, error && 'border-destructive')}
        >
          <option value="">Select option…</option>
          {options.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>
      ) : fieldType === 'textarea' ? (
        <textarea
          id={inputId}
          value={stringValue}
          onChange={(e) => onChange(e.target.value)}
          disabled={disabled}
          rows={4}
          autoFocus={autoFocus}
          aria-invalid={Boolean(error)}
          placeholder="Enter details…"
          className={cn(
            controlClassName,
            'h-auto py-2',
            error && 'border-destructive',
          )}
        />
      ) : (
        <Input
          id={inputId}
          type={fieldType === 'date' ? 'date' : fieldType === 'number' ? 'number' : 'text'}
          value={stringValue}
          onChange={(e) => onChange(e.target.value)}
          disabled={disabled}
          autoFocus={autoFocus}
          aria-invalid={Boolean(error)}
          placeholder={fieldType === 'file' ? 'Attach via the document tab and paste the reference' : undefined}
          className={cn('text-sm', error && 'border-destructive')}
        />
      )}

      {field.hint && !error && (
        <p className="text-xs text-muted-foreground">{field.hint}</p>
      )}
      {error && (
        <p className="text-xs font-medium text-destructive" role="alert">
          {error}
        </p>
      )}
    </div>
  )
}
