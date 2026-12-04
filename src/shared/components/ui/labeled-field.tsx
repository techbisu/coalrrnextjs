"use client"

import * as React from "react"
import { Label } from "@/shared/components/ui/label"
import { Input } from "@/shared/components/ui/input"
import {
  Form,
  FormItem,
  FormLabel,
  FormControl,
  FormDescription,
  FormMessage,
  FormField,
} from "@/shared/components/ui/form"
import { cn } from "@/lib/utils"

/**
 * LabeledField — standardized form field wrapper.
 *
 * Enforces the Phase 2 form contract:
 *   • FormField → FormLabel → FormControl → FormDescription → FormMessage
 *   • aria-invalid + aria-describedby auto-bound via FormControl
 *   • Canonical h-9 (36px) input height; h-8 for compact variants
 *   • Label text-xs font-semibold; input text-sm; helper/error text-xs
 *   • Required marking: '*' suffix + aria-required
 */
interface LabeledFieldProps {
  name: string
  label: string
  required?: boolean
  helper?: string
  error?: string
  control?: any // react-hook-form Control
  children: React.ReactNode
  className?: string
}

export function LabeledField({
  name,
  label,
  required = false,
  helper,
  error,
  control,
  children,
  className,
}: LabeledFieldProps) {
  const inputHeight = "h-9"

  return (
    <FormItem className={cn("gap-4", className)}>
      <FormField
        name={name}
        control={control}
        render={({ field }) => (
          <>
            <FormLabel
              className={cn(
                "text-xs font-semibold text-foreground",
                required && "after:content-['*'] after:ml-0.5 after:text-destructive",
              )}
            >
              {label}
            </FormLabel>
            <FormControl
              className={cn(inputHeight, "rounded-md border border-input bg-background px-3 text-sm")}
              {...field}
            >
              {children}
            </FormControl>
            {helper && (
              <FormDescription>{helper}</FormDescription>
            )}
            {error && <FormMessage>{error}</FormMessage>}
          </>
        )}
      />
    </FormItem>
  )
}

/**
 * NumberField — standardized numeric input with tabular-nums + right alignment.
 * Defaults to 4 decimal places for acreage formatting.
 */
interface NumberFieldProps extends Omit<LabeledFieldProps, "children"> {
  value: string | number | undefined | null
  onChange: (value: string) => void
  decimals?: number
  min?: number
  max?: number
  step?: string
}

export function NumberField({
  name,
  label,
  value,
  onChange,
  decimals = 4,
  min,
  max,
  step = "any",
  required = false,
  helper,
  error,
  control,
  className,
}: NumberFieldProps) {
  const inputHeight = "h-9"
  const formatted =
    value != null && value !== ""
      ? Number(value).toFixed(decimals)
      : ""

  return (
    <LabeledField
      name={name}
      label={label}
      required={required}
      helper={helper}
      error={error}
      control={control}
      className={className}
    >
      <Input
        type="number"
        step={step}
        min={min}
        max={max}
        value={formatted}
        onChange={(e) => onChange(e.target.value)}
        className={cn(
          inputHeight,
          "rounded-md border border-input bg-background px-3 text-sm text-right tabular-nums font-mono",
          className,
        )}
      />
    </LabeledField>
  )
}
