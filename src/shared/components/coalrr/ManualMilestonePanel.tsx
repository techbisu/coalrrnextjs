'use client'

import * as React from 'react'
import { useQuery } from '@tanstack/react-query'
import { cn } from '@/lib/utils'
import { CardContent } from '@/shared/components/ui/card'
import { Button } from '@/shared/components/ui/button'
import { Plus, Trash2, Paperclip, Pencil } from 'lucide-react'
import { Badge } from '@/shared/components/ui/badge'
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
} from "@/shared/components/ui/alert-dialog"
import { DocumentUploader } from '@/shared/components/coalrr/DocumentUploader'
import { useAppTranslation } from '@/localization/hooks/useAppTranslation'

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
    // Definitions are DB-driven reference data that rarely changes — cache for an
    // hour like the other lookup data (see useMasterLookup).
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
  reference_no: string | null
  milestone_date: string
  outcome: string
  remarks: string | null
  document_id: string | null
  entry_ts: string
  entry_by: string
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
  }) => Promise<void> | void
  onEditSubmit?: (id: string, milestone: {
    milestone_type: string
    authority: string
    reference_no?: string
    outcome: string
    remarks?: string
    document_id?: string | null
  }) => Promise<void> | void
  onDeleteSubmit?: (id: string) => Promise<void> | void
  readOnly?: boolean
  title?: string
  description?: string
  config?: readonly MilestoneDefinition[]
  /** Optional extra classes merged onto the root element. */
  className?: string
}

export function ManualMilestonePanel({
  milestones,
  onAddSubmit,
  onEditSubmit,
  onDeleteSubmit,
  readOnly,
  title,
  description,
  config = [],
  className,
}: ManualMilestonePanelProps) {
  const t = useAppTranslation('common')
  const [open, setOpen] = React.useState(false)
  const [submitting, setSubmitting] = React.useState(false)
  const [editingId, setEditingId] = React.useState<string | null>(null)
  const [deletingId, setDeletingId] = React.useState<string | null>(null)
  const [confirmDeleteId, setConfirmDeleteId] = React.useState<string | null>(null)
  
  // Pristine "add" form shape. The form is reset in event handlers (opening the
  // Add dialog, successful submit) instead of in an effect, so the dialog never
  // clobbers in-progress input and we avoid setState-in-effect (react-hooks).
  const emptyForm = () => ({
    milestone_type: config[0]?.id || 'OTHER_MILESTONE',
    custom_title: '',
    authority: '',
    reference_no: '',
    outcome: 'APPROVED',
    remarks: '',
    document_id: null as string | null,
  })

  const [formData, setFormData] = React.useState(emptyForm)

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    try {
      setSubmitting(true)
      
      const isOther = selectedType === 'OTHER_MILESTONE'
      const customTitle = formData.custom_title.trim()
      const typeToSubmit = isOther && customTitle !== ''
        ? 'OTHER_MILESTONE'
        : selectedType

      const remarksToSubmit = isOther && customTitle !== ''
        ? (formData.remarks ? `[${customTitle}] ${formData.remarks}` : `[${customTitle}]`)
        : formData.remarks

      if (editingId && onEditSubmit) {
        await onEditSubmit(editingId, {
          milestone_type: typeToSubmit,
          authority: formData.authority,
          reference_no: formData.reference_no,
          outcome: formData.outcome,
          remarks: remarksToSubmit,
          document_id: formData.document_id
        })
      } else if (onAddSubmit) {
        await onAddSubmit({
          milestone_type: typeToSubmit,
          authority: formData.authority,
          reference_no: formData.reference_no,
          outcome: formData.outcome,
          remarks: remarksToSubmit,
          document_id: formData.document_id
        })
      }
      
      setOpen(false)
      setEditingId(null)
      setFormData(emptyForm())
    } catch (err) {
      console.error('Failed to submit milestone', err)
    } finally {
      setSubmitting(false)
    }
  }

  const handleDelete = async (id: string) => {
    if (!onDeleteSubmit) return
    try {
      setDeletingId(id)
      await onDeleteSubmit(id)
    } catch (err) {
      console.error('Failed to delete milestone', err)
    } finally {
      setDeletingId(null)
      setConfirmDeleteId(null)
    }
  }

  const handleEditClick = (m: Milestone) => {
    setEditingId(m.id)
    const isStandardType = config.some(c => c.id === m.milestone_type)
    setFormData({
      milestone_type: isStandardType ? m.milestone_type : 'OTHER_MILESTONE',
      custom_title: isStandardType ? '' : m.milestone_type,
      authority: m.authority || '',
      reference_no: m.reference_no || '',
      outcome: m.outcome,
      remarks: m.remarks || '',
      document_id: m.document_id,
    })
    setOpen(true)
  }

  // Determine which options are available based on sequential logic
  const approvedTypes = new Set(milestones.filter(m => m.outcome === 'APPROVED').map(m => m.milestone_type))
  const availableOptions = config.filter(opt => {
    if (opt.id === 'OTHER_MILESTONE') return true
    return opt.requires.every(req => approvedTypes.has(req))
  })

  // Ensure dropdown is never empty: if availableOptions is empty, offer unblocked items or OTHER_MILESTONE fallback
  const displayOptions = React.useMemo(() => {
    if (availableOptions.length > 0) return availableOptions
    if (config.length > 0) {
      const unblocked = config.filter(c => !c.requires || c.requires.length === 0)
      if (unblocked.length > 0) return unblocked
    }
    return [
      {
        id: 'OTHER_MILESTONE',
        label: t('milestones_ui.other_milestone', { defaultValue: 'Other Statutory Milestone' }),
        requires: [] as readonly string[],
      }
    ]
  }, [availableOptions, config, t])

  // Keep the selected type valid by deriving it during render instead of
  // correcting state in an effect (react-hooks/set-state-in-effect).
  const selectedType = displayOptions.some(o => o.id === formData.milestone_type)
    ? formData.milestone_type
    : displayOptions[0]?.id ?? 'OTHER_MILESTONE'

  return (
    <div className={cn('space-y-4', className)}>
      {(title || !readOnly) && (
        <div className="flex flex-row items-center justify-between pb-2">
          <div>
            {title && <h3 className="text-base font-semibold">{title}</h3>}
            {description && <p className="text-xs text-muted-foreground">{description}</p>}
          </div>
          {!readOnly && onAddSubmit && (
            <Button size="sm" onClick={() => {
              setEditingId(null)
              setFormData(emptyForm())
              setOpen(true)
            }}>
              <Plus className="me-2 size-4" />
              {t('milestones_ui.add_btn')}
            </Button>
          )}
        </div>
      )}
      <CardContent className="p-0">
        {milestones.length === 0 ? (
          <div className="text-center p-6 text-muted-foreground bg-muted/20 rounded-md border border-dashed text-sm">
            {t('milestones_ui.empty')}
          </div>
        ) : (
          <div className="space-y-4">
            {milestones.map((m) => (
              <div key={m.id} className="relative pl-6 pb-4 border-l last:border-l-0 last:pb-0 border-border group">
                <div className="absolute left-0 top-1 size-2.5 -translate-x-1/2 rounded-full bg-primary" />
                <div className="flex justify-between items-start mb-1 gap-2">
                  <div>
                    <h4 className="font-semibold text-sm capitalize">{m.milestone_type.replace(/_/g, ' ').toLowerCase()}</h4>
                    <p className="text-xs text-muted-foreground">{new Date(m.milestone_date).toLocaleDateString('en-IN', { dateStyle: 'medium' })}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge variant={m.outcome === 'APPROVED' ? 'default' : m.outcome === 'REJECTED' ? 'destructive' : 'secondary'}>
                      {m.outcome}
                    </Badge>
                    {!readOnly && onEditSubmit && (
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label={t('milestones_ui.edit_aria')}
                        className="size-8 text-muted-foreground opacity-60 transition-opacity hover:text-primary hover:opacity-100 focus-visible:opacity-100 sm:opacity-0 sm:pointer-fine:group-hover:opacity-100 sm:pointer-fine:focus-visible:opacity-100"
                        onClick={() => handleEditClick(m)}
                      >
                        <Pencil className="size-3.5" />
                      </Button>
                    )}
                    {!readOnly && onDeleteSubmit && (
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label={t('milestones_ui.delete_aria')}
                        className="size-8 text-muted-foreground opacity-60 transition-opacity hover:text-destructive hover:opacity-100 focus-visible:opacity-100 sm:opacity-0 sm:pointer-fine:group-hover:opacity-100 sm:pointer-fine:focus-visible:opacity-100"
                        onClick={() => setConfirmDeleteId(m.id)}
                        disabled={deletingId === m.id}
                      >
                        <Trash2 className="size-4" />
                      </Button>
                    )}
                  </div>
                </div>
                {(m.authority || m.reference_no || m.document_id) && (
                  <div className="text-xs text-muted-foreground mt-2 bg-muted/60 p-3 rounded-md space-y-1">
                    {m.authority && <p><strong>{t('milestones_ui.authority')}:</strong> {m.authority}</p>}
                    {m.reference_no && <p><strong>{t('milestones_ui.ref_no')}:</strong> {m.reference_no}</p>}
                    {m.document_id && (
                      <a
                        href={`/api/documents/${m.document_id}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-primary hover:underline focus-visible:underline"
                      >
                        <Paperclip className="size-3" /> {t('milestones_ui.view_attachment')}
                      </a>
                    )}
                  </div>
                )}
                {m.remarks && (
                  <p className="text-xs mt-2 text-foreground/80 leading-relaxed">{m.remarks}</p>
                )}
              </div>
            ))}
          </div>
        )}
      </CardContent>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-[480px]">
          <DialogHeader>
            <DialogTitle>{editingId ? t('milestones_ui.edit_title') : t('milestones_ui.add_title')}</DialogTitle>
            <DialogDescription>
              {editingId ? t('milestones_ui.edit_desc') : t('milestones_ui.add_desc')}
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleSubmit} className="space-y-4 py-2">
            <div className="space-y-1.5">
              <label htmlFor="milestone-type" className="text-xs font-medium text-foreground">{t('milestones_ui.type_label')}</label>
              <select
                id="milestone-type"
                value={selectedType}
                onChange={(e) => setFormData({ ...formData, milestone_type: e.target.value })}
                className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
              >
                {displayOptions.map(opt => (
                  <option key={opt.id} value={opt.id}>{opt.label}</option>
                ))}
              </select>
              {config.length > 0 && availableOptions.length < config.length && (
                <p className="text-xs text-muted-foreground">{t('milestones_ui.prereq_note')}</p>
              )}
            </div>

            {selectedType === 'OTHER_MILESTONE' && (
              <div className="space-y-1.5">
                <label htmlFor="milestone-custom-title" className="text-xs font-medium text-foreground">{t('milestones_ui.custom_label')}</label>
                <input
                  id="milestone-custom-title"
                  type="text"
                  placeholder={t('milestones_ui.custom_ph')}
                  value={formData.custom_title}
                  onChange={(e) => setFormData({ ...formData, custom_title: e.target.value })}
                  className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
                  required
                />
              </div>
            )}

            <div className="space-y-1.5">
              <label htmlFor="milestone-authority" className="text-xs font-medium text-foreground">{t('milestones_ui.authority_label')}</label>
              <input
                id="milestone-authority"
                type="text"
                placeholder={t('milestones_ui.authority_ph')}
                value={formData.authority}
                onChange={(e) => setFormData({ ...formData, authority: e.target.value })}
                className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
                required
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <label htmlFor="milestone-reference-no" className="text-xs font-medium text-foreground">{t('milestones_ui.ref_label')}</label>
                <input
                  id="milestone-reference-no"
                  type="text"
                  placeholder={t('milestones_ui.ref_ph')}
                  value={formData.reference_no}
                  onChange={(e) => setFormData({ ...formData, reference_no: e.target.value })}
                  className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="milestone-outcome" className="text-xs font-medium text-foreground">{t('milestones_ui.outcome_label')}</label>
                <select
                  id="milestone-outcome"
                  value={formData.outcome}
                  onChange={(e) => setFormData({ ...formData, outcome: e.target.value })}
                  className="h-9 w-full rounded-md border border-input bg-background px-3 text-sm"
                >
                  <option value="APPROVED">APPROVED</option>
                  <option value="PENDING">PENDING</option>
                  <option value="REJECTED">REJECTED</option>
                </select>
              </div>
            </div>

            <div className="space-y-1.5">
              <DocumentUploader
                checklist_item_key="MILESTONE_DOCUMENT"
                label={t('milestones_ui.doc_label')}
                mode="single"
                documents={formData.document_id ? [{ file_name: 'Existing Document', file_size_kb: 0, mime_type: '', virus_scan_status: 'clean', id: formData.document_id }] : []}
                onChange={(doc) => {
                  if (Array.isArray(doc)) return;
                  setFormData(prev => ({ ...prev, document_id: doc.id || null }))
                }}
                onRemove={() => {
                  setFormData(prev => ({ ...prev, document_id: null }))
                }}
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="milestone-remarks" className="text-xs font-medium text-foreground">{t('milestones_ui.remarks_label')}</label>
              <textarea
                id="milestone-remarks"
                rows={3}
                placeholder={t('milestones_ui.remarks_ph')}
                value={formData.remarks}
                onChange={(e) => setFormData({ ...formData, remarks: e.target.value })}
                className="w-full rounded-md border border-input bg-background p-3 text-sm"
              />
            </div>

            <DialogFooter className="pt-2">
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>
                {t('cancel')}
              </Button>
              <Button type="submit" disabled={submitting}>
                {submitting ? t('milestones_ui.saving') : t('milestones_ui.save_btn')}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
      <AlertDialog open={!!confirmDeleteId} onOpenChange={(isOpen) => !isOpen && setConfirmDeleteId(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t('milestones_ui.delete_title')}</AlertDialogTitle>
            <AlertDialogDescription>
              {t('milestones_ui.delete_desc')}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={!!deletingId}>{t('cancel')}</AlertDialogCancel>
            <AlertDialogAction 
              onClick={(e) => {
                e.preventDefault()
                if (confirmDeleteId) handleDelete(confirmDeleteId)
              }}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              {deletingId ? t('milestones_ui.deleting') : t('delete')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
