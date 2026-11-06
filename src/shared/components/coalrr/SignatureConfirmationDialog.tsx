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
import { Checkbox } from '@/shared/components/ui/checkbox'
import { SignaturePad } from '@/shared/components/coalrr/SignaturePad'
import { PenTool, ShieldCheck, AlertCircle, Loader2 } from 'lucide-react'
import { useAppTranslation } from '@/localization/hooks/useAppTranslation'
import type { WorkflowTaskItemDto } from '@/domain/repositories/IWorkflowTaskRepository'

export interface SignatureConfirmationDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  task: WorkflowTaskItemDto | null
  onSuccess?: () => void
}

export function SignatureConfirmationDialog({
  open,
  onOpenChange,
  task,
  onSuccess,
}: SignatureConfirmationDialogProps) {
  const t = useAppTranslation('workflow_inbox')
  const [signatureData, setSignatureData] = React.useState<string>('')
  const [isAffirmed, setIsAffirmed] = React.useState(false)
  const [remarks, setRemarks] = React.useState('')
  const [submitting, setSubmitting] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)

  React.useEffect(() => {
    if (open) {
      setSignatureData('')
      setIsAffirmed(false)
      setRemarks('')
      setError(null)
    }
  }, [open, task])

  if (!task) return null

  const isSubmitDisabled = submitting || !isAffirmed || !signatureData

  const handleSubmit = async () => {
    if (!signatureData) {
      setError(t('signature_required', 'Please draw or affix your digital signature before continuing.'))
      return
    }
    if (!isAffirmed) {
      setError(t('statutory_affirmation_required', 'You must affirm the statutory declaration to proceed.'))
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
          decision: 'SIGNED',
          remarks: remarks.trim() || t('signed_and_sealed', 'Digitally signed and sealed'),
          metadata: {
            taskType: 'SIGNATURE',
            taskLabel: task.task_label,
            phaseCode: task.phase_code,
            proposalNo: task.proposal?.proposal_no,
            hasDigitalSignature: true,
            signatureLength: signatureData.length,
            signatoryRole: task.assigned_role,
            signedAt: new Date().toISOString(),
          },
        }),
      })

      const data = await res.json()
      if (!res.ok || !data.ok) {
        throw new Error(data.error || t('failed_to_sign_task', 'Failed to complete digital signature'))
      }

      onOpenChange(false)
      onSuccess?.()
    } catch (err: any) {
      setError(err.message || t('failed_to_sign_task', 'Failed to complete digital signature'))
    } finally {
      setSubmitting(false)
    }
  }

  const proposalNo = task.proposal?.proposal_no || task.process_instance?.entity_id
  const projectName = task.proposal?.project_name

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <div className="flex items-center gap-2">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div>
              <DialogTitle className="text-base font-semibold">
                {t('digital_signature_title', 'Digital Signature Ceremony')}
              </DialogTitle>
              <DialogDescription className="text-xs text-muted-foreground">
                {task.task_label || t('signature_task', 'Workflow Statutory Signature')}
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        {/* Task Details */}
        <div className="rounded-lg border bg-muted/40 p-3 text-xs space-y-1.5">
          <div className="flex justify-between items-center">
            <span className="text-muted-foreground">{t('col_phase', 'Workflow Phase')}:</span>
            <Badge variant="outline" className="font-mono text-[11px]">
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
              <span className="text-muted-foreground">{t('col_role', 'Signatory Authority')}:</span>
              <span className="font-semibold text-emerald-700 dark:text-emerald-300">{task.assigned_role}</span>
            </div>
          )}
        </div>

        {error && (
          <Alert variant="destructive" className="py-2 text-xs">
            <AlertCircle className="h-4 w-4" />
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}

        {/* Signature Pad */}
        <div className="space-y-1.5">
          <SignaturePad
            value={signatureData}
            onChange={setSignatureData}
            label={t('affix_signature_label', 'Affix Digital Signature')}
            required
            height={140}
          />
        </div>

        {/* Statutory Affirmation Checkbox */}
        <div className="flex items-start space-x-2.5 rounded-md border border-border/80 bg-background p-3">
          <Checkbox
            id="statutory-affirmation"
            checked={isAffirmed}
            onCheckedChange={(checked) => setIsAffirmed(!!checked)}
            className="mt-0.5"
          />
          <label
            htmlFor="statutory-affirmation"
            className="text-xs leading-relaxed text-muted-foreground cursor-pointer select-none"
          >
            <span className="font-medium text-foreground">
              {t('statutory_affirmation_prefix', 'Statutory Declaration:')}{' '}
            </span>
            {t(
              'statutory_affirmation_text',
              'I hereby certify and confirm that the records, boundaries, and schedules in this stage have been authenticated in compliance with the Land Acquisition Act and statutory guidelines.'
            )}
          </label>
        </div>

        {/* Optional remarks */}
        <div className="space-y-1.5">
          <Label htmlFor="sig-remarks" className="text-xs">
            {t('signature_remarks_label', 'Endorsement Remarks (Optional)')}
          </Label>
          <Textarea
            id="sig-remarks"
            placeholder={t('signature_remarks_placeholder', 'Add optional endorsement observations...')}
            value={remarks}
            onChange={(e) => setRemarks(e.target.value)}
            rows={2}
            className="text-xs resize-none"
            maxLength={500}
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
            className="bg-emerald-600 hover:bg-emerald-700 text-white"
          >
            {submitting ? (
              <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
            ) : (
              <PenTool className="mr-1.5 h-3.5 w-3.5" />
            )}
            {t('affix_and_complete', 'Affix Signature & Seal')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
