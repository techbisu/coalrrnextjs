'use client'

import * as React from 'react'
import { FileText, Pencil, ShieldCheck, Sparkles } from 'lucide-react'
import { WizardShell, type WizardStep } from './WizardShell'
import { Button } from '@/shared/components/ui/button'
import { Badge } from '@/shared/components/ui/badge'
import { evaluateConditions } from '@/shared/schemas/dynamic-form.schema'
import { useAppTranslation } from '@/localization/hooks/useAppTranslation'
import { cn } from '@/lib/utils'
import {
  DocumentFieldControl,
  formatFieldAnswer,
  isFieldAnswered,
  type DocumentFormField,
} from './DocumentFieldControl'

export interface DocumentFormStepperProps {
  fields: DocumentFormField[]
  templateLabel: string
  initialAnswers?: Record<string, unknown>
  submitting?: boolean
  submitLabel?: string
  /** Called with every answer once the user confirms the review step. */
  onSubmit: (answers: Record<string, unknown>) => void | Promise<void>
}

/**
 * Pre-generation "Additional Information" entry: one question per step, then a
 * review step. Reuses the shared WizardShell chrome; the answers are submitted in
 * a single payload because `POST /save-form` is a one-shot submit.
 */
export function DocumentFormStepper({
  fields,
  templateLabel,
  initialAnswers = {},
  submitting = false,
  submitLabel,
  onSubmit,
}: DocumentFormStepperProps) {
  const t = useAppTranslation('document_engine')
  const [answers, setAnswers] = React.useState<Record<string, unknown>>(initialAnswers)
  const [step, setStep] = React.useState(0)
  const [visited, setVisited] = React.useState(0)
  const [error, setError] = React.useState<string | null>(null)

  const visibleFields = React.useMemo(
    () => fields.filter((field) => evaluateConditions(answers, field.show_if ?? null)),
    [fields, answers],
  )

  const steps: WizardStep[] = React.useMemo(
    () => [
      { key: '__intro', title: t('form.step.overview', 'Overview'), icon: FileText },
      ...visibleFields.map((field) => ({ key: field.field_key, title: field.label })),
      { key: '__review', title: t('form.step.review', 'Review'), icon: ShieldCheck },
    ],
    [visibleFields, t],
  )

  const lastIndex = steps.length - 1
  const current = Math.min(step, lastIndex)
  const currentField = current >= 1 && current <= visibleFields.length ? visibleFields[current - 1] : null
  const answeredCount = visibleFields.filter((field) =>
    isFieldAnswered(answers[field.field_key]),
  ).length

  const canAdvance = !currentField || !currentField.is_required || isFieldAnswered(answers[currentField.field_key])

  const setAnswer = (key: string, value: string) => {
    setAnswers((prev) => ({ ...prev, [key]: value }))
    setError(null)
  }

  const goToStep = (target: number) => {
    const next = Math.max(0, Math.min(lastIndex, target))
    if (next > current && currentField?.is_required && !isFieldAnswered(answers[currentField.field_key])) {
      setError(t('form.error.required', 'This question is required before continuing.'))
      return
    }
    setError(null)
    setStep(next)
    setVisited((prev) => Math.max(prev, next))
  }

  const handleSubmit = async () => {
    const missingIndex = visibleFields.findIndex(
      (field) => field.is_required && !isFieldAnswered(answers[field.field_key]),
    )
    if (missingIndex >= 0) {
      const missing = visibleFields[missingIndex]
      setError(
        t('form.error.missingQuestion', {
          question: missing.label,
          defaultValue: 'Please answer “{question}” before submitting.',
        }),
      )
      setStep(missingIndex + 1)
      setVisited((prev) => Math.max(prev, missingIndex + 1))
      return
    }
    setError(null)
    await onSubmit(answers)
  }

  const intro = (
    <div className="space-y-4">
      <div className="rounded-lg border border-info/40 bg-info-soft p-4">
        <div className="flex items-start gap-3">
          <Sparkles className="mt-0.5 h-5 w-5 shrink-0 text-info-soft-foreground" />
          <div className="space-y-1">
            <p className="text-sm font-semibold text-info-soft-foreground">
              {t('form.intro.title', 'A few answers are needed before this document can be generated')}
            </p>
            <p className="text-xs text-info-soft-foreground/90">
              {t(
                'form.intro.body',
                {
                  count: visibleFields.length,
                  template: templateLabel,
                  defaultValue: 'You will answer {{count}} question(s) for {{template}}, then review and submit. Answers are locked once submitted, and the document is generated from them.',
                },
              )}
            </p>
          </div>
        </div>
      </div>

      <ol className="space-y-2 text-sm">
        {[
          t('form.intro.stepFill', 'Answer the questions — one per step'),
          t('form.intro.stepLock', 'Submit once — answers then lock'),
          t('form.intro.stepGenerate', 'The document generates from your answers'),
          t('form.intro.stepSign', 'Each role signs in sequence, then you download it'),
        ].map((label, index) => (
          <li key={label} className="flex items-center gap-3 text-muted-foreground">
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-semibold text-muted-foreground">
              {index + 1}
            </span>
            <span>{label}</span>
          </li>
        ))}
      </ol>
    </div>
  )

  const question = currentField && (
    <div className="space-y-4">
      <div className="flex items-center gap-2 text-xs text-muted-foreground">
        <Badge variant="outline" className="font-mono text-xs">
          {t('form.questionCounter', {
            current: current,
            total: visibleFields.length,
            defaultValue: 'Question {current} of {total}',
          })}
        </Badge>
        <span>
          {t('form.answeredCounter', {
            answered: answeredCount,
            defaultValue: '{answered} answered',
          })}
        </span>
      </div>
      <DocumentFieldControl
        field={currentField}
        value={answers[currentField.field_key]}
        onChange={(value) => setAnswer(currentField.field_key, value)}
        autoFocus
      />
    </div>
  )

  const review = (
    <div className="space-y-3">
      <p className="text-xs text-muted-foreground">
        {t(
          'form.review.hint',
          'Check every answer. Submitting locks the form permanently — you can still regenerate the document afterwards.',
        )}
      </p>
      <ul className="divide-y divide-border rounded-lg border border-border/60 bg-card">
        {visibleFields.map((field, index) => {
          const answered = isFieldAnswered(answers[field.field_key])
          return (
            <li key={field.field_key} className="flex items-start justify-between gap-3 p-3">
              <div className="min-w-0">
                <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                  {field.label}
                </p>
                <p
                  className={cn(
                    'mt-0.5 text-sm break-words',
                    answered ? 'text-foreground' : 'text-destructive',
                  )}
                >
                  {formatFieldAnswer(answers[field.field_key])}
                </p>
              </div>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-7 shrink-0 px-2 text-xs"
                onClick={() => goToStep(index + 1)}
              >
                <Pencil className="h-3 w-3" />
                {t('form.review.edit', 'Edit')}
              </Button>
            </li>
          )
        })}
      </ul>
    </div>
  )

  return (
    <div className="space-y-4">
      {error && (
        <p
          className="rounded-md border border-destructive/40 bg-destructive-soft px-3 py-2 text-xs font-medium text-destructive-soft-foreground"
          role="alert"
        >
          {error}
        </p>
      )}
      <WizardShell
        steps={steps}
        currentStep={current}
        maxVisitedStep={visited}
        onStepChange={goToStep}
        onSubmit={handleSubmit}
        submitting={submitting}
        submitLabel={submitLabel ?? t('form.submit', 'Submit & Generate')}
        nextLabel={t('common.next', 'Next')}
        backLabel={t('common.back', 'Back')}
        isSubmitDisabled={visibleFields.some(
          (field) => field.is_required && !isFieldAnswered(answers[field.field_key]),
        )}
        isNextDisabled={!canAdvance}
        autoSaved={false}
      >
        {current === 0 ? intro : current === lastIndex ? review : question}
      </WizardShell>
    </div>
  )
}
