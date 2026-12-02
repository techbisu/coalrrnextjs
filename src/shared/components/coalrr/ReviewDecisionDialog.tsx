'use client'

import * as React from 'react'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/shared/components/ui/dialog'
import { Button } from '@/shared/components/ui/button'
import { Label } from '@/shared/components/ui/label'
import { Textarea } from '@/shared/components/ui/textarea'
import { Badge } from '@/shared/components/ui/badge'
import { Alert, AlertDescription } from '@/shared/components/ui/alert'
import { CheckCircle2, XCircle, HelpCircle, AlertCircle, Loader2, FileCheck } from 'lucide-react'
import { useAppTranslation } from '@/localization/hooks/useAppTranslation'
import type { WorkflowTaskItemDto } from '@/domain/repositories/IWorkflowTaskRepository'

export interface ReviewDecisionDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  task: WorkflowTaskItemDto | null
  onSuccess?: () => void
}

type DecisionOption = 'APPROVED' | 'REJECTED' | 'QUERY_RAISED'

export function ReviewDecisionDialog({
  open,
  onOpenChange,
  task,
  onSuccess,
}: ReviewDecisionDialogProps) {
  const t = useAppTranslation('workflow_inbox')
  const [decision, setDecision] = React.useState<DecisionOption>('APPROVED')
  const [remarks, setRemarks] = React.useState('')
  const [submitting, setSubmitting] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)

  React.useEffect(() => {
    if (open) {
      setDecision('APPROVED')
      setRemarks('')
      setError(null)
    }
  }, [open, task])

  if (!task) return null

  const isRemarksRequired = decision === 'REJECTED' || decision === 'QUERY_RAISED'
  const isSubmitDisabled = submitting || (isRemarksRequired && remarks.trim().length < 5)

  const handleSubmit = async () => {
    if (isRemarksRequired && remarks.trim().length < 5) {
      setError(t('remarks_min_length', 'Remarks must be at least 5 characters for this decision.'))
      return
    }

    try {
      setSubmitting(true)
      setError(null)

      const res = await fetch('/api/workflow/tasks/complete', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          taskId: task.workflow_task_id,
          decision,
          remarks: remarks.trim(),
          metadata: {
            decision,
            taskLabel: task.task_label,
            phaseCode: task.phase_code,
            proposalNo: task.proposal?.proposal_no,
            submittedAt: new Date().toISOString(),
          },
        }),
      })

      const data = await res.json()
      if (!res.ok || !data.ok) {
        throw new Error(data.error || t('failed_to_complete_task', 'Failed to complete review task'))
      }

      onOpenChange(false)
      onSuccess?.()
    } catch (err: any) {
      setError(err.message || t('failed_to_complete_task', 'Failed to complete review task'))
    } finally {
      setSubmitting(false)
    }
  }

  const proposalNo = task.proposal?.proposal_no || task.process_instance?.entity_id
  const projectName = task.proposal?.project_name

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <div className="flex items-center gap-2">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary/10 text-primary">
              <FileCheck className="h-5 w-5" />
            </div>
            <div>
              <DialogTitle className="text-base font-semibold">
                {t('review_decision_title', 'Review & Decision')}
              </DialogTitle>
              <DialogDescription className="text-xs text-muted-foreground">
                {task.task_label || t('review_task', 'Workflow Review Task')}
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        {/* Task Context Details */}
        <div className="rounded-lg border bg-muted/40 p-3 text-xs space-y-1.5">
          <div className="flex justify-between items-center">
            <span className="text-muted-foreground">{t('col_phase', 'Workflow Phase')}:</span>
            <Badge variant="outline" className="font-mono text-xs">
              {task.phase_code}
            </Badge>
          </div>
          {proposalNo && (
            <div className="flex justify-between items-center">
              <span className="text-muted-foreground">{t('col_proposal', 'Proposal / Ref')}:</span>
              <span className="font-mono font-medium">{proposalNo}</span>
            </div>
          )}
          {projectName && (
            <div className="flex justify-between items-center">
              <span className="text-muted-foreground">{t('col_project', 'Project')}:</span>
              <span className="font-medium">{projectName}</span>
            </div>
          )}
          {task.assigned_role && (
            <div className="flex justify-between items-center">
              <span className="text-muted-foreground">{t('col_role', 'Assigned Role')}:</span>
              <span className="font-medium text-foreground">{task.assigned_role}</span>
            </div>
          )}
        </div>

        {error && (
          <Alert variant="destructive" className="py-2 text-xs">
            <AlertCircle className="h-4 w-4" />
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}

        {/* Decision Selection */}
        <div className="space-y-2">
          <Label className="text-xs font-semibold">
            {t('decision_label', 'Decision')} <span className="text-destructive">*</span>
          </Label>
          <div className="grid grid-cols-3 gap-2">
            <button
              type="button"
              onClick={() => setDecision('APPROVED')}
              className={`flex flex-col items-center justify-center gap-1.5 rounded-lg border p-2.5 text-xs font-medium transition-all ${
                decision === 'APPROVED'
                  ? 'border-success-600 bg-success-50 text-success-900 shadow-sm dark:bg-success-950/40 dark:text-success-200'
                  : 'border-border bg-card text-muted-foreground hover:bg-muted/50'
              }`}
            >
              <CheckCircle2 className={`h-4 w-4 ${decision === 'APPROVED' ? 'text-success-600' : 'text-muted-foreground'}`} />
              <span>{t('decision_approve', 'Approve')}</span>
            </button>

            <button
              type="button"
              onClick={() => setDecision('QUERY_RAISED')}
              className={`flex flex-col items-center justify-center gap-1.5 rounded-lg border p-2.5 text-xs font-medium transition-all ${
                decision === 'QUERY_RAISED'
                  ? 'border-warning-500 bg-warning-50 text-warning-900 shadow-sm dark:bg-warning-950/40 dark:text-warning-200'
                  : 'border-border bg-card text-muted-foreground hover:bg-muted/50'
              }`}
            >
              <HelpCircle className={`h-4 w-4 ${decision === 'QUERY_RAISED' ? 'text-warning-500' : 'text-muted-foreground'}`} />
              <span>{t('decision_query', 'Query / Return')}</span>
            </button>

            <button
              type="button"
              onClick={() => setDecision('REJECTED')}
              className={`flex flex-col items-center justify-center gap-1.5 rounded-lg border p-2.5 text-xs font-medium transition-all ${
                decision === 'REJECTED'
                  ? 'border-destructive-600 bg-destructive-50 text-destructive-900 shadow-sm dark:bg-destructive-950/40 dark:text-destructive-200'
                  : 'border-border bg-card text-muted-foreground hover:bg-muted/50'
              }`}
            >
              <XCircle className={`h-4 w-4 ${decision === 'REJECTED' ? 'text-destructive-600' : 'text-muted-foreground'}`} />
              <span>{t('decision_reject', 'Reject')}</span>
            </button>
          </div>
        </div>

        {/* Remarks Input */}
        <div className="space-y-1.5">
          <div className="flex justify-between items-center">
            <Label htmlFor="review-remarks" className="text-xs font-semibold">
              {t('remarks_label', 'Remarks / Justification')}
              {isRemarksRequired && <span className="text-destructive ml-1">*</span>}
            </Label>
            <span className="text-xs text-muted-foreground">
              {remarks.length} / 2000
            </span>
          </div>
          <Textarea
            id="review-remarks"
            placeholder={
              decision === 'APPROVED'
                ? t('remarks_approve_placeholder', 'Enter approval observations or remarks (optional)...')
                : decision === 'QUERY_RAISED'
                ? t('remarks_query_placeholder', 'Describe the discrepancies or query details that need clarification...')
                : t('remarks_reject_placeholder', 'State statutory grounds or reasons for rejection...')
            }
            value={remarks}
            onChange={(e) => setRemarks(e.target.value)}
            rows={3}
            className="text-xs resize-none"
            maxLength={2000}
          />
        </div>

        <DialogFooter className="gap-2 sm:gap-0">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => onOpenChange(false)}
            disabled={submitting}
          >
            {t('cancel', 'Cancel')}
          </Button>
          <Button
            type="button"
            size="sm"
            onClick={handleSubmit}
            disabled={isSubmitDisabled}
            className={
              decision === 'APPROVED'
                ? 'bg-success-600 hover:bg-success-700 text-white'
                : decision === 'REJECTED'
                ? 'bg-destructive-600 hover:bg-destructive-700 text-white'
                : 'bg-warning-600 hover:bg-warning-700 text-white'
            }
          >
            {submitting && <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />}
            {decision === 'APPROVED'
              ? t('confirm_approve', 'Confirm Approval')
              : decision === 'REJECTED'
              ? t('confirm_reject', 'Confirm Rejection')
              : t('submit_query', 'Submit Query')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
