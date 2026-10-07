'use client'

import * as React from 'react'
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
  SheetFooter,
} from '@/shared/components/ui/sheet'
import { Button } from '@/shared/components/ui/button'
import { Label } from '@/shared/components/ui/label'
import { Textarea } from '@/shared/components/ui/textarea'
import { Badge } from '@/shared/components/ui/badge'
import { Checkbox } from '@/shared/components/ui/checkbox'
import { Progress } from '@/shared/components/ui/progress'
import { Alert, AlertDescription } from '@/shared/components/ui/alert'
import { ListChecks, CheckCircle2, AlertCircle, Loader2, ClipboardCheck } from 'lucide-react'
import { useAppTranslation } from '@/localization/hooks/useAppTranslation'
import type { WorkflowTaskItemDto } from '@/domain/repositories/IWorkflowTaskRepository'

export interface ChecklistActionDrawerProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  task: WorkflowTaskItemDto | null
  onSuccess?: () => void
}

interface ChecklistItemEntry {
  id: string
  label: string
  description?: string
  required?: boolean
  checked: boolean
  remarks?: string
}

const DEFAULT_CHECKLIST_ITEMS: Omit<ChecklistItemEntry, 'checked'>[] = [
  {
    id: 'c1',
    label: 'Revenue & Cadastral Records Verified',
    description: 'Khatian, plot number, and mouza boundary cross-matched with land records registry.',
    required: true,
  },
  {
    id: 'c2',
    label: 'Statutory Notice / Gazette Compliance Checked',
    description: 'Publication in official gazette and local newspapers verified for statutory timeframes.',
    required: true,
  },
  {
    id: 'c3',
    label: 'Joint Demarcation & Boundary Pillars Validated',
    description: 'Field survey geo-coordinates verified by surveying team.',
    required: true,
  },
  {
    id: 'c4',
    label: 'Tenancy / Ownership Title Clearance Confirmed',
    description: 'No pending title disputes or court injunctions blocking stage advancement.',
    required: false,
  },
]

export function ChecklistActionDrawer({
  open,
  onOpenChange,
  task,
  onSuccess,
}: ChecklistActionDrawerProps) {
  const t = useAppTranslation('workflow_inbox')
  const [items, setItems] = React.useState<ChecklistItemEntry[]>([])
  const [generalRemarks, setGeneralRemarks] = React.useState('')
  const [submitting, setSubmitting] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)

  React.useEffect(() => {
    if (open && task) {
      setError(null)
      setGeneralRemarks('')

      // Extract existing items from task metadata if present
      const metaItems = task.metadata_json?.checklist_items
      if (Array.isArray(metaItems) && metaItems.length > 0) {
        setItems(
          metaItems.map((mi: any, idx: number) => ({
            id: mi.id || `item-${idx}`,
            label: mi.label || mi.title || `Item ${idx + 1}`,
            description: mi.description,
            required: mi.required ?? true,
            checked: mi.checked ?? mi.completed ?? false,
            remarks: mi.remarks || '',
          }))
        )
      } else {
        setItems(DEFAULT_CHECKLIST_ITEMS.map((item) => ({ ...item, checked: false, remarks: '' })))
      }
    }
  }, [open, task])

  if (!task) return null

  const totalRequired = items.filter((i) => i.required).length
  const checkedRequired = items.filter((i) => i.required && i.checked).length
  const completedTotal = items.filter((i) => i.checked).length
  const progressPercent = items.length > 0 ? Math.round((completedTotal / items.length) * 100) : 0
  const canComplete = totalRequired === checkedRequired

  const toggleItem = (id: string) => {
    setItems((prev) =>
      prev.map((item) => (item.id === id ? { ...item, checked: !item.checked } : item))
    )
  }

  const handleComplete = async () => {
    if (!canComplete) {
      setError(t('all_required_must_be_checked', 'All mandatory checklist items must be verified.'))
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
          decision: 'COMPLETED',
          remarks: generalRemarks.trim() || t('checklist_verified_and_completed', 'Checklist items verified and completed'),
          metadata: {
            taskType: 'CHECKLIST',
            taskLabel: task.task_label,
            phaseCode: task.phase_code,
            checklistAnswers: items.map((i) => ({
              id: i.id,
              label: i.label,
              checked: i.checked,
              required: i.required,
            })),
            completedCount: completedTotal,
            totalCount: items.length,
            completedAt: new Date().toISOString(),
          },
        }),
      })

      const data = await res.json()
      if (!res.ok || !data.ok) {
        throw new Error(data.error || t('failed_to_complete_checklist', 'Failed to complete checklist task'))
      }

      onOpenChange(false)
      onSuccess?.()
    } catch (err: any) {
      setError(err.message || t('failed_to_complete_checklist', 'Failed to complete checklist task'))
    } finally {
      setSubmitting(false)
    }
  }

  const proposalNo = task.proposal?.proposal_no || task.process_instance?.entity_id
  const projectName = task.proposal?.project_name

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent side="right" className="flex flex-col w-full sm:max-w-md md:max-w-lg p-0">
        <SheetHeader className="p-4 border-b bg-muted/20">
          <div className="flex items-center gap-2">
            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary/10 text-primary">
              <ClipboardCheck className="h-5 w-5" />
            </div>
            <div>
              <SheetTitle className="text-base font-semibold">
                {t('checklist_action_title', 'Checklist Verification')}
              </SheetTitle>
              <SheetDescription className="text-xs text-muted-foreground">
                {task.task_label || t('checklist_task', 'Workflow Compliance Checklist')}
              </SheetDescription>
            </div>
          </div>
        </SheetHeader>

        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {/* Task Info Pill */}
          <div className="rounded-lg border bg-muted/40 p-3 text-xs space-y-1.5">
            <div className="flex justify-between items-center">
              <span className="text-muted-foreground">{t('col_phase', 'Phase')}:</span>
              <Badge variant="outline" className="font-mono text-[11px]">
                {task.phase_code}
              </Badge>
            </div>
            {proposalNo && (
              <div className="flex justify-between items-center">
                <span className="text-muted-foreground">{t('col_proposal', 'Proposal Ref')}:</span>
                <span className="font-mono font-medium">{proposalNo}</span>
              </div>
            )}
            {projectName && (
              <div className="flex justify-between items-center">
                <span className="text-muted-foreground">{t('col_project', 'Project')}:</span>
                <span className="font-medium">{projectName}</span>
              </div>
            )}
          </div>

          {error && (
            <Alert variant="destructive" className="py-2 text-xs">
              <AlertCircle className="h-4 w-4" />
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}

          {/* Progress Header */}
          <div className="space-y-1.5">
            <div className="flex justify-between items-center text-xs">
              <span className="font-medium text-foreground">
                {t('checklist_progress', 'Verification Progress')}
              </span>
              <span className="font-mono text-muted-foreground">
                {completedTotal}/{items.length} ({progressPercent}%)
              </span>
            </div>
            <Progress value={progressPercent} className="h-2" />
          </div>

          {/* Checklist Items */}
          <div className="space-y-2">
            <Label className="text-xs font-semibold">
              {t('verification_items_label', 'Verification Items')}
            </Label>
            <div className="space-y-2.5">
              {items.map((item) => (
                <div
                  key={item.id}
                  onClick={() => toggleItem(item.id)}
                  className={`flex items-start gap-3 rounded-lg border p-3 transition-colors cursor-pointer select-none ${
                    item.checked
                      ? 'border-emerald-500/50 bg-emerald-50/50 dark:bg-emerald-950/20'
                      : 'border-border bg-card hover:bg-muted/40'
                  }`}
                >
                  <Checkbox
                    id={`chk-${item.id}`}
                    checked={item.checked}
                    onCheckedChange={() => toggleItem(item.id)}
                    className="mt-0.5"
                  />
                  <div className="flex-1 space-y-1 text-xs">
                    <div className="flex items-center justify-between">
                      <span className={`font-medium ${item.checked ? 'text-emerald-900 dark:text-emerald-200' : 'text-foreground'}`}>
                        {item.label}
                      </span>
                      {item.required ? (
                        <Badge variant="outline" className="text-[10px] text-destructive border-destructive/40">
                          {t('required', 'Required')}
                        </Badge>
                      ) : (
                        <Badge variant="secondary" className="text-[10px]">
                          {t('optional', 'Optional')}
                        </Badge>
                      )}
                    </div>
                    {item.description && (
                      <p className="text-[11px] text-muted-foreground leading-relaxed">
                        {item.description}
                      </p>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* General Remarks */}
          <div className="space-y-1.5">
            <Label htmlFor="chk-remarks" className="text-xs font-semibold">
              {t('general_remarks_label', 'Verification Observations / Remarks')}
            </Label>
            <Textarea
              id="chk-remarks"
              placeholder={t('checklist_remarks_placeholder', 'Add any observations, references, or verification notes...')}
              value={generalRemarks}
              onChange={(e) => setGeneralRemarks(e.target.value)}
              rows={2}
              className="text-xs resize-none"
              maxLength={1000}
            />
          </div>
        </div>

        <SheetFooter className="p-4 border-t bg-muted/20 gap-2 sm:gap-0">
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
            onClick={handleComplete}
            disabled={!canComplete || submitting}
            className="bg-emerald-600 hover:bg-emerald-700 text-white"
          >
            {submitting ? (
              <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
            ) : (
              <CheckCircle2 className="mr-1.5 h-3.5 w-3.5" />
            )}
            {t('complete_checklist', 'Verify & Complete')}
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  )
}
