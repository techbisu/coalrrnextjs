'use client'

import React, { useState } from 'react'
import { Button } from '@/shared/components/ui/button'
import { Badge } from '@/shared/components/ui/badge'
import { Input } from '@/shared/components/ui/input'
import { CheckCircle2, Edit3, Send, Loader2, Lock, Hash } from 'lucide-react'
import { z } from 'zod'
import { WORKFLOW_STAGE } from '@/core/config/workflow-stages'

interface NumberInputFieldProps {
  ruleId: string;
  title: string;
  description?: string;
  isMandatory?: boolean;
  inputSchema?: {
    min?: number;
    max?: number;
    unit?: string;
    placeholder?: string;
    source_field?: string;
    auto_populated?: boolean;
    label?: string;
  };
  sourceFieldValue?: number | string | null;
  submission?: {
    status: string;
    userInput?: any;
    updtTs?: string;
  } | null;
  onSubmit: (requirementId: string, documentId?: string, userInput?: any) => Promise<void>;
  readonly?: boolean;
}

export function NumberInputField({
  ruleId,
  title,
  description,
  isMandatory,
  inputSchema,
  sourceFieldValue,
  submission,
  onSubmit,
  readonly = false
}: NumberInputFieldProps) {
  const existingValue = typeof submission?.userInput === 'number'
    ? String(submission.userInput)
    : submission?.userInput?.value != null ? String(submission.userInput.value)
    : (inputSchema?.auto_populated && sourceFieldValue != null ? String(sourceFieldValue) : '');

  const [value, setValue] = useState(existingValue);
  const [isEditing, setIsEditing] = useState(!submission);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Auto-submit on mount if auto_populated and no existing submission
  React.useEffect(() => {
    if (inputSchema?.auto_populated && sourceFieldValue != null && !submission) {
      const autoVal = Number(sourceFieldValue);
      if (!isNaN(autoVal) && autoVal >= 0) {
        onSubmit(ruleId, undefined, { value: autoVal, unit: inputSchema?.unit, autoPopulated: true }).catch(() => {});
      }
    }
  }, []);

  const isSatisfied = submission?.status === WORKFLOW_STAGE.SUBMITTED || submission?.status === WORKFLOW_STAGE.AUTO_SATISFIED || submission?.status === WORKFLOW_STAGE.APPROVED;

  const handleSave = async () => {
    // Zod Client-Side Numeric Validation
    let schema = z.coerce.number({ message: 'Please enter a valid number' });

    if (inputSchema?.min != null) {
      schema = schema.min(inputSchema.min, `Value must be at least ${inputSchema.min}`);
    }
    if (inputSchema?.max != null) {
      schema = schema.max(inputSchema.max, `Value must be at most ${inputSchema.max}`);
    }

    const numVal = parseFloat(value);
    if (isNaN(numVal) && isMandatory) {
      setErrorMsg('A numeric value is required');
      return;
    }

    const parseRes = schema.safeParse(numVal);
    if (!parseRes.success) {
      setErrorMsg(parseRes.error.issues[0]?.message || 'Invalid number');
      return;
    }

    setErrorMsg(null);
    setIsSubmitting(true);
    try {
      await onSubmit(ruleId, undefined, { value: parseRes.data, unit: inputSchema?.unit });
      setIsEditing(false);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className={`p-4 rounded-xl border transition-all duration-200 ${
      isSatisfied && !isEditing
        ? 'bg-success-soft/40 border-success/80 dark:bg-success-soft/40 dark:border-success/40'
        : 'bg-card border-border shadow-sm hover:border-info'
    }`}>
      <div className="flex items-start justify-between gap-3 mb-2">
        <div className="space-y-1">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="font-semibold text-sm text-foreground">{title}</span>
            <Badge variant="outline" className="bg-info-soft text-info-soft-foreground border-info dark:bg-info-soft dark:text-info-soft-foreground dark:border-info text-xs py-0 h-4">
              <Hash className="w-2.5 h-2.5 mr-0.5" />
              Numeric Data
            </Badge>
            {isMandatory && (
              <Badge variant="destructive" className="text-xs py-0 h-4 uppercase tracking-wider">
                Required
              </Badge>
            )}
          </div>
          {description && <p className="text-xs text-muted-foreground leading-relaxed">{description}</p>}
        </div>

        {isSatisfied && !isEditing && (
          <Badge className="bg-success-solid text-success-foreground gap-1 shrink-0 text-xs">
            <CheckCircle2 className="w-3.5 h-3.5" /> Satisfied
          </Badge>
        )}
      </div>

      <div className="pt-3 border-t border-border/60 mt-3">
        {isSatisfied && !isEditing ? (
          <div className="flex items-center justify-between gap-3">
            <div className="space-y-1">
              <p className="text-sm font-semibold font-mono text-foreground">
                {existingValue} {inputSchema?.unit || ''}
              </p>
              <span className="text-xs text-muted-foreground">
                Submitted on {submission?.updtTs ? new Date(submission.updtTs).toLocaleDateString('en-IN', { dateStyle: 'medium' }) : 'system'}
              </span>
            </div>

            {readonly ? (
              <div className="flex items-center text-xs text-muted-foreground bg-muted px-2.5 py-1.5 rounded-md font-medium border border-border">
                <Lock className="w-3 h-3 mr-1.5" />
                Locked
              </div>
            ) : (
              <Button variant="ghost" size="sm" onClick={() => setIsEditing(true)} className="h-8 text-xs text-muted-foreground">
                <Edit3 className="mr-1.5 h-3.5 w-3.5" /> Edit
              </Button>
            )}
          </div>
        ) : (
          <div className="space-y-2">
            <div className="relative">
              <Input
                type="number"
                step="any"
                value={value}
                onChange={(e) => {
                  setValue(e.target.value);
                  if (errorMsg) setErrorMsg(null);
                }}
                placeholder={inputSchema?.placeholder || "Enter numeric value..."}
                className="text-sm pr-12 font-mono"
              />
              {inputSchema?.unit && (
                <span className="absolute right-3 top-2.5 text-xs text-muted-foreground font-mono">
                  {inputSchema.unit}
                </span>
              )}
            </div>

            {errorMsg && (
              <p className="text-xs text-destructive font-medium">{errorMsg}</p>
            )}

            <div className="flex justify-end gap-2 pt-1">
              {isSatisfied && (
                <Button variant="ghost" size="sm" onClick={() => setIsEditing(false)} className="h-8 text-xs">
                  Cancel
                </Button>
              )}
              {readonly ? (
                <div className="flex items-center text-xs text-muted-foreground bg-muted px-2.5 py-1.5 rounded-md font-medium border border-border">
                  <Lock className="w-3 h-3 mr-1.5" />
                  Locked
                </div>
              ) : (
                <Button size="sm" onClick={handleSave} disabled={isSubmitting || readonly} className="h-8 text-xs">
                  {isSubmitting ? <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" /> : <Send className="mr-1.5 h-3.5 w-3.5" />}
                  Submit Value
                </Button>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
