'use client'

import { useState, useEffect, useId } from 'react'
import { Controller, useForm, useWatch } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { createDynamicZodSchema, evaluateConditions } from '@/modules/document-engine/application/utils/validation'
import { Button } from '@/shared/components/ui/button'
import { Input } from '@/shared/components/ui/input'
import { Label } from '@/shared/components/ui/label'
import { Textarea } from '@/shared/components/ui/textarea'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/shared/components/ui/select'
import { z } from 'zod'

interface DynamicFormField {
  field_key: string;
  label: string;
  field_type: string;
  is_required: boolean;
  show_if?: Record<string, any> | null;
  options?: Array<string | { value?: string; label?: string }> | null;
}

interface DynamicFormProps {
  instanceId: string;
  fields: DynamicFormField[];
  onSuccess?: () => void;
  defaultValues?: Record<string, any>;
  isLocked?: boolean;
  submittedAt?: string | null;
  lockReason?: string;
}

export function DynamicForm({
  instanceId,
  fields,
  onSuccess,
  defaultValues = {},
  isLocked = false,
  submittedAt = null,
  lockReason,
}: DynamicFormProps) {
  const formId = useId()
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // Generate Zod schema dynamically
  const schema = createDynamicZodSchema(fields)
  type FormData = z.infer<typeof schema>

  const form = useForm<FormData>({
    resolver: zodResolver(schema),
    mode: 'onTouched',
    reValidateMode: 'onChange',
    defaultValues
  })

  // Reset form when saved values arrive from the server (async)
  useEffect(() => {
    if (defaultValues && Object.keys(defaultValues).length > 0) {
      form.reset(defaultValues)
    }
  }, [JSON.stringify(defaultValues)])

  // Watch all values to re-evaluate conditions
  const watchedValues = useWatch({ control: form.control })

  const onSubmit = async (data: FormData) => {
    if (isLocked) return
    setIsSubmitting(true)
    setError(null)

    try {
      const response = await fetch('/api/document-engine/save-form', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ instanceId, formData: data })
      });
      const result = await response.json();
      
      setIsSubmitting(false)
      if (result.success) {
        onSuccess?.()
      } else {
        setError(result.error || 'Failed to save form')
      }
    } catch (err: any) {
      setIsSubmitting(false)
      setError(err.message)
    }
  }

  return (
    <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
      {isLocked && (
        <div className="text-xs font-medium text-success-800 bg-success-50 p-2.5 rounded border border-success-200">
          {lockReason ||
            `Form submitted${submittedAt ? ` on ${new Date(submittedAt).toLocaleString()}` : ''}. Fields are locked against further edits.`}
        </div>
      )}
      {error && <div className="text-destructive text-xs font-semibold bg-destructive-soft p-2.5 rounded border border-destructive">{error}</div>}
      
      {fields.map((field) => {
        // Evaluate conditional rendering logic
        const shouldShow = evaluateConditions(watchedValues, field.show_if || null);
        
        if (!shouldShow) return null;

        const isSelect = field.field_type === 'select';
        const isTextarea = field.field_type === 'textarea';
        const fieldId = `${formId}-${field.field_key}`;
        const errorId = `${fieldId}-error`;
        const fieldError = form.formState.errors[field.field_key];

        const normalizedOptions = isSelect && Array.isArray(field.options)
          ? field.options
              .map((opt, idx) => {
                const val =
                  typeof opt === 'object' && opt !== null
                    ? (opt.value ?? opt.label ?? String(idx))
                    : String(opt);
                const lbl =
                  typeof opt === 'object' && opt !== null
                    ? (opt.label ?? opt.value ?? String(opt))
                    : String(opt);
                return {
                  key: `${String(val)}-${idx}`,
                  value: String(val),
                  label: String(lbl),
                };
              })
              .filter((opt) => opt.value !== '')
          : [];

        return (
          <div key={field.field_key} className="flex flex-col space-y-1">
            <Label htmlFor={fieldId} className="text-xs font-semibold text-foreground">
              {field.label} {field.is_required && <span className="text-destructive">*</span>}
            </Label>
            {isSelect ? (
              <Controller
                control={form.control}
                name={field.field_key}
                render={({ field: controllerField }) => {
                  const currentValue =
                    controllerField.value === undefined || controllerField.value === null
                      ? ''
                      : String(controllerField.value);

                  return (
                    <Select
                      value={currentValue}
                      onValueChange={(val) => {
                        controllerField.onChange(val);
                        controllerField.onBlur();
                      }}
                      disabled={isLocked || isSubmitting}
                    >
                      <SelectTrigger
                        id={fieldId}
                        aria-invalid={Boolean(fieldError)}
                        aria-describedby={fieldError ? errorId : undefined}
                        onBlur={controllerField.onBlur}
                        className="h-9 w-full bg-background text-foreground text-xs"
                      >
                        <SelectValue placeholder="Select option..." />
                      </SelectTrigger>
                      <SelectContent className="bg-popover text-popover-foreground">
                        {normalizedOptions.map((opt) => (
                          <SelectItem key={opt.key} value={opt.value}>
                            {opt.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  );
                }}
              />
            ) : isTextarea ? (
              <Textarea
                id={fieldId}
                {...form.register(field.field_key)}
                disabled={isLocked || isSubmitting}
                rows={3}
                aria-invalid={Boolean(fieldError)}
                aria-describedby={fieldError ? errorId : undefined}
                className="w-full bg-background text-foreground p-2.5 text-xs"
                placeholder="Enter details..."
              />
            ) : (
              <Input
                id={fieldId}
                type={field.field_type === 'date' ? 'date' : 'text'}
                disabled={isLocked || isSubmitting}
                aria-invalid={Boolean(fieldError)}
                aria-describedby={fieldError ? errorId : undefined}
                {...form.register(field.field_key)}
                className="text-xs h-9 bg-background text-foreground"
              />
            )}
            <div className="min-h-[1.25rem]">
              {fieldError && (
                <span
                  id={errorId}
                  className="text-destructive text-xs font-medium block"
                  role="alert"
                >
                  {String(fieldError.message ?? '')}
                </span>
              )}
            </div>
          </div>
        );
      })}
      
      <Button 
        type="submit" 
        disabled={isLocked || isSubmitting}
        className="w-full mt-4"
      >
        {isLocked ? 'Form Submitted & Locked' : isSubmitting ? 'Saving...' : 'Save & Update Document'}
      </Button>
    </form>
  )
}

