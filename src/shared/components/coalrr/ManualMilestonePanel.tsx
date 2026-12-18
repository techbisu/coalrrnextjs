'use client'

import * as React from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { cn } from '@/lib/utils'
import { CardContent } from '@/shared/components/ui/card'
import { Button } from '@/shared/components/ui/button'
import { Plus, Trash2, Paperclip, Pencil, Download, CheckCircle2, Clock, XCircle, AlertCircle, FileUp, Lock } from 'lucide-react'
import { Badge } from '@/shared/components/ui/badge'
import { Label } from '@/shared/components/ui/label'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/shared/components/ui/dialog'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/shared/components/ui/alert-dialog'
import { DocumentUploader } from '@/shared/components/coalrr/DocumentUploader'
import { useAppTranslation } from '@/localization/hooks/useAppTranslation'
import { MODULE_CODES, CHECKABLE_ENTITY_TYPES } from '@/core/config/module-codes.config'
import { useAuth } from '@/core/authorization/providers/AuthProvider'
import { isPrivileged } from '@/core/authorization/privilege'
import type { WorkflowHeaderSummary } from '@/core/workflow/services/WorkflowHeaderService'
import { toast } from 'sonner'

/** Shape of definitions served by GET /api/milestones/definitions (DB-driven). */
export interface MilestoneDefinition {
  id: string
  label: string
  description?: string | null
  module_code?: string
  entity_type?: string
  requires: readonly string[]
}

/** Query key for DB-driven milestone definitions (exported for invalidation/prefetch). */
export const milestoneDefinitionsQueryKey = (moduleCode: string, entityType?: string, acqModeId?: number | string) =>
  ['milestone-definitions', moduleCode, entityType ?? null, acqModeId ? String(acqModeId) : null] as const

/**
 * Hook fetching DB-driven milestone definitions for a module and optional acquisition mode.
 * Replaces the former hardcoded `milestoneConfig` import (DB is the source of truth).
 * Uses TanStack Query for caching, retries, and request de-duplication.
 */
export function useMilestoneDefinitions(moduleCode: string, entityType?: string, acqModeId?: number | string) {
  const query = useQuery<readonly MilestoneDefinition[], Error>({
    queryKey: milestoneDefinitionsQueryKey(moduleCode, entityType, acqModeId),
    queryFn: async () => {
      const params = new URLSearchParams({ moduleCode })
      if (entityType) params.set('entityType', entityType)
      if (acqModeId !== undefined && acqModeId !== null) params.set('acqModeId', String(acqModeId))
      const res = await fetch(`/api/milestones/definitions?${params.toString()}`)
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      const data = await res.json()
      return Array.isArray(data.definitions) ? data.definitions : []
    },
    staleTime: 1000 * 60 * 60,
  })

  return {
    definitions: query.data ?? [],
    isLoading: query.isLoading,
  }
}

export interface Milestone {
  id: string
  milestone_type: string
  authority: string | null
  authority_name: string | null
  reference_no: string | null
  milestone_date: string
  outcome: string
  remarks: string | null
  document_id: string | null
  entry_ts: string
  entry_by: string
  sent_at?: string | null
  received_at?: string | null
  dispatch_memo_ref?: string | null
  dispatch_date?: string | null
  status?: string
}

export interface ManualMilestonePanelProps {
  milestones: Milestone[]
  onAddSubmit?: (milestone: {
    milestone_type: string
    authority: string
    reference_no?: string
    outcome: string
    remarks?: string
    document_id?: string | null
    dispatch_memo_ref?: string
    dispatch_date?: string
    received_at?: string
  }) => Promise<void> | void
  onEditSubmit?: (
    id: string,
    milestone: {
      milestone_type: string
      authority: string
      reference_no?: string
      outcome: string
      remarks?: string
      document_id?: string | null
      dispatch_memo_ref?: string
      dispatch_date?: string
      received_at?: string
    }
  ) => Promise<void> | void
  onDeleteSubmit?: (id: string) => Promise<void> | void
  readOnly?: boolean
  title?: string
  description?: string
  config?: readonly MilestoneDefinition[]
  entityType?: string
  entityId?: string
  /** Optional extra classes merged onto the root element. */
  className?: string
}

export function ManualMilestonePanel({
  milestones: milestonesProp,
  onAddSubmit,
  onEditSubmit,
  onDeleteSubmit,
  readOnly,
  title,
  description,
  config = [],
  entityType = CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
  entityId,
  className,
}: ManualMilestonePanelProps) {
  const milestones = Array.isArray(milestonesProp) ? milestonesProp : []
  const t = useAppTranslation('common')
  const queryClient = useQueryClient()
  const [open, setOpen] = React.useState(false)
  const [submitting, setSubmitting] = React.useState(false)
  const [editingId, setEditingId] = React.useState<string | null>(null)
  const [deletingId, setDeletingId] = React.useState<string | null>(null)
  const [confirmDeleteId, setConfirmDeleteId] = React.useState<string | null>(null)

  const { user } = useAuth()
  const currentUserId = user?.id ? Number(user.id) : null
  const privileged = isPrivileged(user)

  // Query workflow header summary if entityId is provided to verify desk claim exclusivity (BR-30)
  const { data: headerResponse } = useQuery<{ data: WorkflowHeaderSummary }>({
    queryKey: ['workflow-header', entityType, entityId],
    queryFn: async () => {
      if (!entityId) return null
      const res = await fetch(
        `/api/workflow/header-summary?entityType=${encodeURIComponent(entityType)}&entityId=${encodeURIComponent(entityId)}`
      )
      if (!res.ok) return null
      return res.json()
    },
    enabled: Boolean(entityId),
    staleTime: 15 * 1000,
  })

  const summary = headerResponse?.data
  const hasActiveProcess = Boolean(summary?.processId)
  const holderUsers = summary?.holder?.users || []
  const isClaimed = Boolean(summary?.claim?.isClaimed || holderUsers.length > 0)
  const claimantId = summary?.claim?.claimedBy ?? (holderUsers[0]?.id ? Number(holderUsers[0].id) : null)
  const claimantName = summary?.claim?.claimantName ?? holderUsers[0]?.name ?? (claimantId ? `Officer #${claimantId}` : undefined)

  const isTerminal = Boolean(
    summary?.currentState?.stateCode &&
    ['PUBLISHED', 'APPOINTED', 'REJECTED', 'CLOSED', 'ARCHIVED'].includes(summary.currentState.stateCode.toUpperCase())
  )

  const isClaimedByMe = Boolean(
    privileged || (!isTerminal && isClaimed && currentUserId !== null && claimantId === currentUserId)
  )

  const effectiveReadOnly = Boolean(readOnly || (hasActiveProcess && !isClaimedByMe))

  // Auto-resolve DB definitions if config prop is omitted
  const derivedModule =
    entityType === CHECKABLE_ENTITY_TYPES.COMPENSATION_PAYROLL
      ? MODULE_CODES.COMPENSATION_PAYROLL
      : entityType === CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION
      ? MODULE_CODES.EMPLOYMENT_APP
      : entityType === CHECKABLE_ENTITY_TYPES.RNR_PAYROLL
      ? MODULE_CODES.RNR_PAYROLL
      : entityType === CHECKABLE_ENTITY_TYPES.RNR_COLONY
      ? MODULE_CODES.RNR_COLONY
      : MODULE_CODES.LAND_SCHEDULE

  const { definitions: fetchedDefs } = useMilestoneDefinitions(
    derivedModule,
    entityType
  )

  const effectiveConfig = React.useMemo(() => {
    if (config && config.length > 0) return config
    if (fetchedDefs && fetchedDefs.length > 0) return fetchedDefs
    return []
  }, [config, fetchedDefs])

  const emptyForm = () => ({
    milestone_type: effectiveConfig[0]?.id || 'OTHER_MILESTONE',
    custom_title: '',
    authority: '',
    authority_name: '',
    reference_no: '',
    outcome: 'COMPLETED',
    remarks: '',
    document_id: null as string | null,
    dispatch_memo_ref: '',
    dispatch_date: new Date().toISOString().split('T')[0],
    received_date: new Date().toISOString().split('T')[0],
  })

  const [formData, setFormData] = React.useState(emptyForm)

  const handleDownloadDossier = (milestoneCode?: string) => {
    if (!entityId) {
      toast.error('Entity ID is required to download dossier docket')
      return
    }
    const codeParam = milestoneCode ? `&milestoneCode=${encodeURIComponent(milestoneCode)}` : ''
    const url = `/api/milestones/dossier?entityType=${encodeURIComponent(
      entityType
    )}&entityId=${encodeURIComponent(entityId)}${codeParam}`
    window.open(url, '_blank')
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    try {
      setSubmitting(true)

      const isOther = selectedType === 'OTHER_MILESTONE'
      const customTitle = (formData.custom_title ?? '').trim()
      const typeToSubmit = isOther && customTitle !== '' ? 'OTHER_MILESTONE' : selectedType

      const remarksToSubmit =
        isOther && customTitle !== ''
          ? formData.remarks
            ? `[${customTitle}] ${formData.remarks}`
            : `[${customTitle}]`
          : formData.remarks

      const payload = {
        milestone_type: typeToSubmit,
        authority: formData.authority,
        reference_no: formData.reference_no,
        outcome: formData.outcome,
        remarks: remarksToSubmit,
        document_id: formData.document_id,
        dispatch_memo_ref: formData.dispatch_memo_ref,
        dispatch_date: formData.dispatch_date,
        received_at: formData.received_date,
      }

      if (editingId && onEditSubmit) {
        await onEditSubmit(editingId, payload)
      } else if (onAddSubmit) {
        await onAddSubmit(payload)
      }

      // Auto-progression toast and query invalidations
      if (formData.outcome === 'APPROVED' || formData.outcome === 'COMPLETED') {
        toast.success(
          t('milestones_ui.milestone_completed_auto_advancing', {
            defaultValue: 'Milestone completed! Workflow state automatically advanced.',
          })
        )
        queryClient.invalidateQueries({ queryKey: ['proposal-workflow-header'] })
        queryClient.invalidateQueries({ queryKey: ['workflow-spine-route'] })
        queryClient.invalidateQueries({ queryKey: ['proposal-section-status'] })
        queryClient.invalidateQueries({ queryKey: ['workflow-spine-readiness'] })
      } else if (formData.outcome === 'IN_PROGRESS') {
        toast.success(
          t('milestones_ui.dispatch_in_progress', {
            defaultValue: 'Milestone dispatch recorded as in-progress.',
          })
        )
      }

      setOpen(false)
      setEditingId(null)
      setFormData(emptyForm())
    } catch (err: any) {
      console.error('Failed to submit milestone', err)
      toast.error(err.message || 'Failed to submit milestone')
    } finally {
      setSubmitting(false)
    }
  }

  const handleDelete = async (id: string) => {
    if (!onDeleteSubmit) return
    try {
      setDeletingId(id)
      await onDeleteSubmit(id)
      toast.success(t('milestones_ui.deleted', { defaultValue: 'Milestone removed' }))
    } catch (err: any) {
      console.error('Failed to delete milestone', err)
      toast.error(err.message || 'Failed to delete milestone')
    } finally {
      setDeletingId(null)
      setConfirmDeleteId(null)
    }
  }

  const handleEditClick = (m: Milestone) => {
    setEditingId(m.id)
    const isStandardType = effectiveConfig.some((c) => c.id === m.milestone_type)
    setFormData({
      milestone_type: isStandardType ? m.milestone_type : 'OTHER_MILESTONE',
      custom_title: isStandardType ? '' : m.milestone_type,
      authority: m.authority_name || m.authority || '',
      reference_no: m.reference_no || '',
      outcome: !m.outcome || m.outcome === 'APPROVED' ? 'COMPLETED' : m.outcome,
      remarks: m.remarks || '',
      document_id: m.document_id,
      dispatch_memo_ref: m.dispatch_memo_ref || (m.outcome === 'IN_PROGRESS' ? m.reference_no || '' : ''),
      dispatch_date: m.sent_at
        ? new Date(m.sent_at).toISOString().split('T')[0]
        : m.milestone_date ? new Date(m.milestone_date).toISOString().split('T')[0] : '',
      received_date: m.received_at
        ? new Date(m.received_at).toISOString().split('T')[0]
        : m.milestone_date ? new Date(m.milestone_date).toISOString().split('T')[0] : '',
      authority_name: m.authority_name || '',
    })
    setOpen(true)
  }

  // Determine which options are available based on sequential logic
  const approvedTypes = new Set(
    milestones
      .filter((m) => m.outcome === 'APPROVED' || m.outcome === 'COMPLETED')
      .map((m) => m.milestone_type)
  )
  const availableOptions = effectiveConfig.filter((opt) => {
    if (opt.id === 'OTHER_MILESTONE') return true
    return opt.requires.every((req) => approvedTypes.has(req))
  })

  // Ensure dropdown is never empty; deduplicate by id to prevent React key collisions
  const displayOptions = React.useMemo(() => {
    const seen = new Set<string>()
    const deduped = (availableOptions.length > 0 ? availableOptions : effectiveConfig.length > 0
      ? effectiveConfig.filter((c) => !c.requires || c.requires.length === 0)
      : []
    ).filter((opt) => {
      if (seen.has(opt.id)) return false
      seen.add(opt.id)
      return true
    })
    if (deduped.length > 0) return deduped
    return [
      {
        id: 'OTHER_MILESTONE',
        label: t('milestones_ui.other_milestone', { defaultValue: 'Other Statutory Milestone' }),
        requires: [] as readonly string[],
      },
    ]
  }, [availableOptions, effectiveConfig, t])

  const selectedType = displayOptions.some((o) => o.id === formData.milestone_type)
    ? formData.milestone_type
    : displayOptions[0]?.id ?? 'OTHER_MILESTONE'

  return (
    <div className={cn('space-y-4', className)}>
      <div className="flex flex-wrap items-center justify-between gap-3 pb-2">
        <div>
          {title && <h3 className="text-base font-semibold">{title}</h3>}
          {description && <p className="text-xs text-muted-foreground">{description}</p>}
        </div>

        <div className="flex items-center gap-2">
          {/* 1-Click Top-Level Download Dossier Docket */}
          {entityId && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => handleDownloadDossier()}
              className="h-8 gap-1.5 text-xs font-semibold shadow-xs border-primary/40 text-primary hover:bg-primary/10"
            >
              <Download className="h-3.5 w-3.5" />
              <span>{t('milestones_ui.download_dossier_btn', { defaultValue: 'Download Sealed Dossier Docket' })}</span>
            </Button>
          )}

          {!effectiveReadOnly && onAddSubmit && (
            <Button
              size="sm"
              onClick={() => {
                setEditingId(null)
                setFormData(emptyForm())
                setOpen(true)
              }}
              className="h-8 text-xs font-semibold shadow-xs"
            >
              <Plus className="mr-1.5 h-3.5 w-3.5" />
              {t('milestones_ui.add_btn', { defaultValue: 'Record Milestone' })}
            </Button>
          )}
        </div>
      </div>

      {readOnly ? (
        <div
          role="status"
          data-testid="milestones-readonly-banner"
          className="flex items-center gap-2 p-3 text-xs bg-warning-soft border border-warning/30 text-warning-soft-foreground rounded-lg"
        >
          <Lock className="h-4 w-4 shrink-0" />
          <span>
            {t('milestones_ui.locked_readonly', {
              defaultValue: 'Milestones are locked in read-only mode while the record is frozen or finalized.',
            })}
          </span>
        </div>
      ) : hasActiveProcess && !isClaimedByMe ? (
        <div className="flex items-center gap-2 p-3 text-xs bg-warning-soft border border-warning/30 text-warning-soft-foreground rounded-lg">
          <Lock className="h-4 w-4 shrink-0" />
          <span>
            {isTerminal
              ? t('milestones_ui.terminal_lock', { defaultValue: `Workflow is in terminal state (${summary?.currentState?.label || summary?.currentState?.stateCode}). Milestones cannot be added, edited, or deleted.` })
              : !isClaimed
              ? t('milestones_ui.unclaimed_lock', { defaultValue: 'Workflow process is not claimed. You must claim the workflow to your desk before adding, editing, or deleting milestones.' })
              : t('milestones_ui.other_claimant_lock', { defaultValue: `Workflow process is claimed by ${claimantName}. Only the claimant or administrator can add, edit, or delete milestones.` })}
          </span>
        </div>
      ) : null}

      <CardContent className="p-0">
        {milestones.length === 0 ? (
          <div className="text-center p-8 text-muted-foreground bg-muted/20 rounded-xl border border-dashed text-xs space-y-1">
            <p className="font-semibold text-foreground">
              {t('milestones_ui.empty', { defaultValue: 'No statutory milestones recorded yet.' })}
            </p>
            <p>{t('milestones_ui.empty_hint', { defaultValue: 'Record milestone dispatches and publications to unlock workflow transitions.' })}</p>
          </div>
        ) : (
          <div className="space-y-4">
            {milestones.map((m) => {
              const outcomeUpper = (m.outcome || '').toUpperCase()
              const isApproved = outcomeUpper === 'APPROVED' || outcomeUpper === 'COMPLETED'
              const isInProgress = outcomeUpper === 'IN_PROGRESS'
              const isRejected = outcomeUpper === 'REJECTED'
              const isPending = outcomeUpper === 'PENDING' || (!isApproved && !isInProgress && !isRejected)

              return (
                <div
                  key={m.id}
                  className="relative pl-6 pb-4 border-l last:border-l-0 last:pb-0 border-border group"
                >
                  <div
                    className={cn(
                      'absolute left-0 top-1 size-3 -translate-x-1/2 rounded-full border-2 border-background',
                      isApproved
                        ? 'bg-success-600'
                        : isInProgress
                          ? 'bg-warning-500 animate-pulse'
                          : isRejected
                            ? 'bg-destructive-600'
                            : 'bg-muted-foreground'
                    )}
                  />

                  <div className="flex flex-wrap justify-between items-start mb-1.5 gap-2">
                    <div>
                      <h4 className="font-semibold text-sm capitalize">
                        {(m.milestone_type ?? '').replace(/_/g, ' ').toLowerCase()}
                      </h4>
                      <p className="text-xs text-muted-foreground">
                        {m.milestone_date ? new Date(m.milestone_date).toLocaleDateString('en-IN', { dateStyle: 'medium' }) : ''}
                      </p>
                      {m.authority_name && (
                        <p className="text-xs text-muted-foreground">
                          {t('milestones_ui.authority', { defaultValue: 'Authority' })}: {m.authority_name}
                        </p>
                      )}
                    </div>

                    <div className="flex items-center gap-2">
                      {/* Milestone Lifecycle Badges */}
                      {isApproved && (
                        <Badge
                          variant="outline"
                          className="gap-1 px-2 py-0.5 text-xs font-semibold bg-success-500/15 text-success-800 dark:text-success-300 border-success-500/30"
                        >
                          <CheckCircle2 className="h-3 w-3 text-success-600" />
                          <span>{t('milestones_ui.status_completed', { defaultValue: 'COMPLETED' })}</span>
                        </Badge>
                      )}

                      {isInProgress && (
                        <Badge
                          variant="outline"
                          className="gap-1 px-2 py-0.5 text-xs font-semibold bg-warning-500/15 text-warning-800 dark:text-warning-300 border-warning-500/30 animate-pulse"
                        >
                          <Clock className="h-3 w-3 text-warning-600 animate-spin" />
                          <span>{t('milestones_ui.status_in_progress', { defaultValue: 'IN_PROGRESS' })}</span>
                        </Badge>
                      )}

                      {isPending && (
                        <Badge
                          variant="outline"
                          className="gap-1 px-2 py-0.5 text-xs font-semibold bg-muted-500/15 text-muted-700 dark:text-muted-300 border-muted-500/30"
                        >
                          <Clock className="h-3 w-3 text-muted-500" />
                          <span>{t('milestones_ui.status_pending', { defaultValue: 'PENDING' })}</span>
                        </Badge>
                      )}

                      {isRejected && (
                        <Badge variant="destructive" className="gap-1 px-2 py-0.5 text-xs font-semibold">
                          <XCircle className="h-3 w-3" />
                          <span>{t('milestones_ui.status_rejected', { defaultValue: 'REJECTED' })}</span>
                        </Badge>
                      )}

                      {/* Dossier Docket removed per user request */}

                      {!effectiveReadOnly && onEditSubmit && (
                        <Button
                          variant="ghost"
                          size="icon"
                          aria-label={t('milestones_ui.edit_aria', { defaultValue: 'Edit milestone' })}
                          className="size-8 text-muted-foreground opacity-70 transition-opacity hover:text-primary hover:opacity-100"
                          onClick={() => handleEditClick(m)}
                        >
                          <Pencil className="size-3.5" />
                        </Button>
                      )}

                      {!effectiveReadOnly && onDeleteSubmit && (
                        <Button
                          variant="ghost"
                          size="icon"
                          aria-label={t('milestones_ui.delete_aria', { defaultValue: 'Delete milestone' })}
                          className="size-8 text-muted-foreground opacity-70 transition-opacity hover:text-destructive hover:opacity-100"
                          onClick={() => setConfirmDeleteId(m.id)}
                          disabled={deletingId === m.id}
                        >
                          <Trash2 className="size-3.5" />
                        </Button>
                      )}
                    </div>
                  </div>

                  {/* Prominent IN_PROGRESS Dispatch Tracking Banner */}
                  {isInProgress && (
                    <div className="rounded-lg border border-warning-500/30 bg-warning-500/10 p-2.5 my-2 text-xs text-warning-900 dark:text-warning-200 space-y-1">
                      <div className="flex items-center gap-1.5 font-bold">
                        <Clock className="h-3.5 w-3.5 text-warning-600" />
                        <span>{t('milestones_ui.dispatch_memo_tracking', { defaultValue: 'Dispatch In Progress' })}</span>
                      </div>
                      <p className="text-xs leading-relaxed">
                        <strong>{t('milestones_ui.dispatch_ref', { defaultValue: 'Dispatch Memo No.' })}:</strong>{' '}
                        <span className="font-mono">{m.reference_no || m.dispatch_memo_ref || 'Under Dispatch'}</span>
                        {m.sent_at && (
                          <span> · {t('milestones_ui.dispatched_on', { defaultValue: 'Dispatched on' })} {new Date(m.sent_at).toLocaleDateString('en-IN', { dateStyle: 'medium' })}</span>
                        )}
                      </p>
                    </div>
                  )}

                  {(m.authority || m.reference_no || m.document_id) && !isInProgress && (
                    <div className="text-xs text-muted-foreground mt-2 bg-muted/60 p-3 rounded-lg space-y-1 border border-border/40">
                      {m.authority && (
                        <p>
                          <strong>{t('milestones_ui.authority', { defaultValue: 'Authority' })}:</strong> {m.authority}
                        </p>
                      )}
                      {m.reference_no && (
                        <p>
                          <strong>{t('milestones_ui.ref_no', { defaultValue: 'Ref No.' })}:</strong>{' '}
                          <span className="font-mono">{m.reference_no}</span>
                        </p>
                      )}
                      {m.document_id && (
                        <a
                          href={`/api/documents/${m.document_id}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 text-primary hover:underline font-medium pt-0.5"
                        >
                          <Paperclip className="size-3" /> {t('milestones_ui.view_attachment', { defaultValue: 'View Attached Gazette / Memo' })}
                        </a>
                      )}
                    </div>
                  )}

                  {m.remarks && (
                    <p className="text-xs mt-2 text-foreground/80 leading-relaxed italic bg-muted/20 p-2 rounded border border-border/30">
                      &ldquo;{m.remarks}&rdquo;
                    </p>
                  )}
                </div>
              )
            })}
          </div>
        )}
      </CardContent>

      {/* Record Milestone Modal with Integrated Dropzone */}
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-[520px] max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>
              {editingId
                ? t('milestones_ui.edit_title', { defaultValue: 'Edit Statutory Milestone' })
                : t('milestones_ui.add_title', { defaultValue: 'Record Statutory Milestone' })}
            </DialogTitle>
            <DialogDescription className="text-xs">
              {editingId
                ? t('milestones_ui.edit_desc', { defaultValue: 'Update dispatch tracking or record gazette notification receipt.' })
                : t('milestones_ui.add_desc', { defaultValue: 'Record statutory milestones, dispatch memo references, and upload signed orders.' })}
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSubmit} className="space-y-4 py-2">
            <div className="space-y-1.5">
              <Label htmlFor="milestone-type" className="text-xs font-semibold text-foreground">
                {t('milestones_ui.type_label', { defaultValue: 'Milestone Type' })}
              </Label>
              <select
                id="milestone-type"
                value={selectedType}
                onChange={(e) => setFormData({ ...formData, milestone_type: e.target.value })}
                className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
              >
                {displayOptions.map((opt) => (
                  <option key={opt.id} value={opt.id}>
                    {opt.label}
                  </option>
                ))}
              </select>
              {effectiveConfig.length > 0 && availableOptions.length < effectiveConfig.length && (
                <p className="text-xs text-muted-foreground">{t('milestones_ui.prereq_note', { defaultValue: 'Earlier statutory milestones must be completed first.' })}</p>
              )}
            </div>

            {selectedType === 'OTHER_MILESTONE' && (
              <div className="space-y-1.5">
                <Label htmlFor="milestone-custom-title" className="text-xs font-semibold text-foreground">
                  {t('milestones_ui.custom_label', { defaultValue: 'Custom Milestone Title' })}
                </Label>
                <input
                  id="milestone-custom-title"
                  type="text"
                  placeholder={t('milestones_ui.custom_ph', { defaultValue: 'e.g. Environmental Clearance NOC' })}
                  value={formData.custom_title}
                  onChange={(e) => setFormData({ ...formData, custom_title: e.target.value })}
                  className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
                  required
                />
              </div>
            )}

            {/* Lifecycle Stage / Outcome Selector */}
            <div className="space-y-1.5">
              <Label htmlFor="milestone-outcome" className="text-xs font-semibold text-foreground">
                {t('milestones_ui.status_lifecycle', { defaultValue: 'Milestone Lifecycle State' })}
              </Label>
              <select
                id="milestone-outcome"
                value={formData.outcome}
                onChange={(e) => setFormData({ ...formData, outcome: e.target.value })}
                className="h-8 w-full rounded-md border border-input bg-background px-3 text-xs font-medium"
              >
                <option value="COMPLETED">
                  {t('milestones_ui.opt_completed', { defaultValue: 'COMPLETED — Approved / Gazette Published' })}
                </option>
                <option value="IN_PROGRESS">
                  {t('milestones_ui.opt_in_progress', { defaultValue: 'IN_PROGRESS — Dispatched to External Authority' })}
                </option>
                <option value="PENDING">
                  {t('milestones_ui.opt_pending', { defaultValue: 'PENDING — Initiation Pending' })}
                </option>
                <option value="REJECTED">
                  {t('milestones_ui.opt_rejected', { defaultValue: 'REJECTED — Returned / Objections Raised' })}
                </option>
              </select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="milestone-authority" className="text-xs font-semibold text-foreground">
                {t('milestones_ui.authority_label', { defaultValue: 'Competent Authority / Recipient' })}
              </Label>
              <input
                id="milestone-authority"
                type="text"
                placeholder={t('milestones_ui.authority_ph', { defaultValue: 'e.g. Ministry of Coal / State Revenue Dept / District Magistrate' })}
                value={formData.authority}
                onChange={(e) => setFormData({ ...formData, authority: e.target.value })}
                className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
                required
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="milestone-reference-no" className="text-xs font-semibold text-foreground">
                  {formData.outcome === 'IN_PROGRESS'
                    ? t('milestones_ui.dispatch_memo_label', { defaultValue: 'Dispatch Memo Reference No.' })
                    : t('milestones_ui.ref_label', { defaultValue: 'Statutory Reference / Gazette No.' })}
                </Label>
                <input
                  id="milestone-reference-no"
                  type="text"
                  placeholder={
                    formData.outcome === 'IN_PROGRESS'
                      ? 'e.g. CIL/HQ/LA/2026/089'
                      : 'e.g. S.O. 1824(E)'
                  }
                  value={formData.reference_no}
                  onChange={(e) => setFormData({ ...formData, reference_no: e.target.value })}
                  className="h-8 w-full rounded-md border border-input bg-background px-3 text-xs font-mono"
                  required
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="milestone-date" className="text-xs font-semibold text-foreground">
                  {formData.outcome === 'IN_PROGRESS'
                    ? t('milestones_ui.dispatch_date_label', { defaultValue: 'Dispatch Date' })
                    : t('milestones_ui.effective_date_label', { defaultValue: 'Effective / Gazette Date' })}
                </Label>
                <input
                  id="milestone-date"
                  type="date"
                  value={formData.outcome === 'IN_PROGRESS' ? formData.dispatch_date : formData.received_date}
                  onChange={(e) =>
                    formData.outcome === 'IN_PROGRESS'
                      ? setFormData({ ...formData, dispatch_date: e.target.value })
                      : setFormData({ ...formData, received_date: e.target.value })
                  }
                  className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
                />
              </div>
            </div>

            {/* INTEGRATED DOCUMENT UPLOAD DROPZONE */}
            <div className="space-y-1.5 pt-1">
              <Label className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                <FileUp className="h-3.5 w-3.5 text-primary" />
                <span>
                  {formData.outcome === 'IN_PROGRESS'
                    ? t('milestones_ui.upload_dispatch_copy', { defaultValue: 'Physical Dispatch Memo / Courier Receipt (Dropzone)' })
                    : t('milestones_ui.upload_gazette_copy', { defaultValue: 'Published Gazette Notification / Signed Approval Copy (Dropzone)' })}
                </span>
              </Label>

              <DocumentUploader
                checklist_item_key="MILESTONE_STATUTORY_DOCUMENT"
                label={t('milestones_ui.doc_label', { defaultValue: 'Drag and drop physical memo or gazette publication PDF' })}
                mode="single"
                documents={
                  formData.document_id
                    ? [
                        {
                          file_name: 'Attached Statutory Milestone Document',
                          file_size_kb: 0,
                          mime_type: 'application/pdf',
                          virus_scan_status: 'clean',
                          id: formData.document_id,
                        },
                      ]
                    : []
                }
                onChange={(doc) => {
                  if (Array.isArray(doc)) return
                  setFormData((prev) => ({ ...prev, document_id: doc.id || null }))
                }}
                onRemove={() => {
                  setFormData((prev) => ({ ...prev, document_id: null }))
                }}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="milestone-remarks" className="text-xs font-semibold text-foreground">
                {t('milestones_ui.remarks_label', { defaultValue: 'Statutory Remarks & Notes' })}
              </Label>
              <textarea
                id="milestone-remarks"
                rows={2}
                placeholder={t('milestones_ui.remarks_ph', { defaultValue: 'Notes regarding dispatch courier, gazette notification volume, or conditions precedent...' })}
                value={formData.remarks}
                onChange={(e) => setFormData({ ...formData, remarks: e.target.value })}
                className="w-full rounded-md border border-input bg-background p-2.5 text-xs"
              />
            </div>

            <DialogFooter className="pt-2">
              <Button type="button" variant="outline" size="sm" onClick={() => setOpen(false)}>
                {t('cancel', { defaultValue: 'Cancel' })}
              </Button>
              <Button type="submit" size="sm" disabled={submitting}>
                {submitting
                  ? t('milestones_ui.saving', { defaultValue: 'Saving...' })
                  : t('milestones_ui.save_btn', { defaultValue: 'Record Milestone' })}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Delete Confirmation Alert */}
      <AlertDialog open={!!confirmDeleteId} onOpenChange={(isOpen) => !isOpen && setConfirmDeleteId(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t('milestones_ui.delete_title', { defaultValue: 'Delete Milestone' })}</AlertDialogTitle>
            <AlertDialogDescription className="text-xs">
              {t('milestones_ui.delete_desc', {
                defaultValue: 'Are you sure you want to remove this milestone record? This may revert any dependent workflow states.',
              })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={!!deletingId}>{t('cancel', { defaultValue: 'Cancel' })}</AlertDialogCancel>
            <AlertDialogAction
              onClick={(e) => {
                e.preventDefault()
                if (confirmDeleteId) handleDelete(confirmDeleteId)
              }}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90 text-xs"
            >
              {deletingId
                ? t('milestones_ui.deleting', { defaultValue: 'Deleting...' })
                : t('delete', { defaultValue: 'Delete' })}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
