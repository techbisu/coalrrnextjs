'use client'

import React, { useState, useEffect, useCallback } from 'react'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/shared/components/ui/dialog'
import { Button } from '@/shared/components/ui/button'
import { Badge } from '@/shared/components/ui/badge'
import { Progress } from '@/shared/components/ui/progress'
import {
  Download,
  UploadCloud,
  CheckCircle2,
  FileCheck2,
  Sparkles,
  Lock,
  AlertCircle,
  Loader2,
} from 'lucide-react'
import { toast } from 'sonner'
import { cn } from '@/lib/utils'
import { useAppTranslation } from '@/localization/hooks/useAppTranslation'
import { DocumentUploader, type UploadedDoc } from '@/shared/components/coalrr'
import { MODULE_CODES, CHECKABLE_ENTITY_TYPES } from '@/core/config/module-codes.config'
import { EMPLOYMENT_STATES } from '@/core/workflow/flows/employment.flow'

const LOCKED_ALL_STATES: ReadonlySet<string> = new Set([
  EMPLOYMENT_STATES.ACCEPTED,
  EMPLOYMENT_STATES.UNIT_VERIFICATION,
  EMPLOYMENT_STATES.PROPOSAL_DRAFTED,
  EMPLOYMENT_STATES.AREA_VERIFICATION,
  EMPLOYMENT_STATES.HQ_SCREENING,
  EMPLOYMENT_STATES.WEBSITE_PUBLICATION,
  EMPLOYMENT_STATES.APPOINTED,
  EMPLOYMENT_STATES.REJECTED,
])

export interface NomineeDocumentCenterModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  poolId?: string | null
  applicationId?: string | null
  applicationCode?: string | null
  applicationState?: string | null
  /** @deprecated Form-A is uploaded during nomination prior to employment application. */
  signedFormADocId?: string | null
  /** @deprecated Form-A is uploaded during nomination prior to employment application. */
  onOpenFormAUpload?: () => void
  onUploadSuccess?: () => void
}

interface DocSlot {
  category: 'FORM_V' | 'FORM_VI' | 'AGE_PROOF' | 'AFFIDAVIT'
  title: string
  subtitle: string
  sopRequirement: string
  uploadedFileId?: string | null
  uploadedFileName?: string | null
  fileSizeKb?: number
  mimeType?: string
}

function getSlotConfig(
  category: DocSlot['category'],
  applicationId?: string | null,
  effectiveEntityId?: string
) {
  const entityId = applicationId || effectiveEntityId || ''
  switch (category) {
    case 'FORM_V':
      return {
        tag: 'SIGNED_FORM_V',
        entity_type: CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION,
        entity_id: entityId,
      }
    case 'FORM_VI':
      return {
        tag: 'SIGNED_FORM_VI',
        entity_type: CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION,
        entity_id: entityId,
      }
    case 'AGE_PROOF':
      return {
        tag: 'AGE_PROOF_MATRIC',
        entity_type: CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION,
        entity_id: entityId,
      }
    case 'AFFIDAVIT':
      return {
        tag: 'LAND_LOSER_AFFIDAVIT',
        entity_type: CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION,
        entity_id: entityId,
      }
  }
}

function getInitialDocSlots(t: ReturnType<typeof useAppTranslation>): DocSlot[] {
  return [
    {
      category: 'FORM_V',
      title: t('document_center.form_v_title'),
      subtitle: t('document_center.form_v_subtitle'),
      sopRequirement: t('document_center.form_v_sop'),
    },
    {
      category: 'FORM_VI',
      title: t('document_center.form_vi_title'),
      subtitle: t('document_center.form_vi_subtitle'),
      sopRequirement: t('document_center.form_vi_sop'),
    },
    {
      category: 'AGE_PROOF',
      title: t('document_center.age_proof_title'),
      subtitle: t('document_center.age_proof_subtitle'),
      sopRequirement: t('document_center.age_proof_sop'),
    },
    {
      category: 'AFFIDAVIT',
      title: t('document_center.affidavit_title'),
      subtitle: t('document_center.affidavit_subtitle'),
      sopRequirement: t('document_center.affidavit_sop'),
    },
  ]
}

export function NomineeDocumentCenterModal({
  open,
  onOpenChange,
  poolId,
  applicationId,
  applicationCode,
  applicationState,
  onUploadSuccess,
}: NomineeDocumentCenterModalProps) {
  const t = useAppTranslation('nominee')

  const [liveAppState, setLiveAppState] = useState<string | null>(applicationState ?? null)
  const [docSlots, setDocSlots] = useState<DocSlot[]>(() => getInitialDocSlots(t))
  const [isLoadingDocs, setIsLoadingDocs] = useState(false)

  useEffect(() => {
    setLiveAppState(applicationState ?? null)
  }, [applicationState])

  const effectiveEntityId = applicationId || poolId || ''
  const downloadQuery = applicationId
    ? `application_id=${encodeURIComponent(applicationId)}`
    : `pool_id=${encodeURIComponent(effectiveEntityId)}`

  const isLockedAll = Boolean(liveAppState && LOCKED_ALL_STATES.has(liveAppState))
  const isFormVSubmitted = isLockedAll || liveAppState === EMPLOYMENT_STATES.FORM_V_SUBMITTED

  const isSlotLocked = useCallback(
    (slot: DocSlot) => {
      if (isLockedAll) return true
      if (liveAppState === EMPLOYMENT_STATES.FORM_V_SUBMITTED) {
        if (slot.category === 'FORM_V' || slot.category === 'FORM_VI') return true
        return Boolean(slot.uploadedFileId)
      }
      return false
    },
    [isLockedAll, liveAppState]
  )

  useEffect(() => {
    if (!open || (!applicationId && !poolId)) return

    let cancelled = false
    const hydrateSignedDocuments = async () => {
      setIsLoadingDocs(true)
      try {
        const params = new URLSearchParams()
        if (applicationId) params.set('application_id', applicationId)
        if (poolId) params.set('pool_id', poolId)

        const res = await fetch(`/api/citizen/documents/upload-signed?${params.toString()}`)
        if (!res.ok) return
        const data = await res.json().catch(() => null)
        if (cancelled || !data?.success) return

        if (data.state) {
          setLiveAppState(data.state)
        }

        const hydratedSlots = data.slots ?? {}
        setDocSlots((prev) =>
          prev.map((slot) => {
            const matched = hydratedSlots[slot.category]
            if (matched?.file_id) {
              return {
                ...slot,
                uploadedFileId: matched.file_id,
                uploadedFileName: matched.file_name || `${slot.title}.pdf`,
                fileSizeKb: typeof matched.file_size_kb === 'number' ? matched.file_size_kb : 0,
                mimeType: matched.mime_type || 'application/pdf',
              }
            }
            return {
              ...slot,
              uploadedFileId: null,
              uploadedFileName: null,
              fileSizeKb: undefined,
              mimeType: undefined,
            }
          })
        )
      } catch (err) {
        console.warn('[NomineeDocumentCenterModal] Failed to hydrate signed documents:', err)
      } finally {
        if (!cancelled) {
          setIsLoadingDocs(false)
        }
      }
    }

    hydrateSignedDocuments()
    return () => {
      cancelled = true
    }
  }, [open, applicationId, poolId])

  const handleSlotUploadComplete = async (category: DocSlot['category'], doc: UploadedDoc) => {
    const fileId = doc.id
    if (!fileId) return

    const currentSlot = docSlots.find((s) => s.category === category)
    if (currentSlot && isSlotLocked(currentSlot)) {
      toast.error(t('document_center.slot_locked_error', 'This document slot is locked and cannot be modified.'))
      return
    }

    let syncedFileId = fileId
    let syncedFileName = doc.file_name
    let syncedFileSizeKb = doc.file_size_kb ?? 0
    let syncedMimeType = doc.mime_type || 'application/pdf'
    let transitionedToSubmitted = false

    if (applicationId || poolId) {
      try {
        const res = await fetch('/api/citizen/documents/upload-signed', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            ...(applicationId ? { application_id: applicationId } : {}),
            ...(poolId ? { pool_id: poolId } : {}),
            document_type: category,
            file_id: fileId,
          }),
        })
        const resData = await res.json().catch(() => null)
        if (!res.ok || !resData?.success) {
          toast.error(resData?.error || t('document_center.upload_error', 'Failed to sync signed document'))
          return
        }
        if (resData.state) {
          setLiveAppState(resData.state)
        }
        syncedFileId = resData.file_id || fileId
        syncedFileName = resData.file_name || doc.file_name
        syncedFileSizeKb = typeof resData.file_size_kb === 'number' ? resData.file_size_kb : syncedFileSizeKb
        syncedMimeType = resData.mime_type || syncedMimeType
        transitionedToSubmitted = Boolean(
          resData.transitioned && resData.state === EMPLOYMENT_STATES.FORM_V_SUBMITTED
        )
      } catch (err) {
        console.warn('[NomineeDocumentCenterModal] Signed document sync error:', err)
        toast.error(t('document_center.upload_error', 'Failed to sync signed document'))
        return
      }
    }

    setDocSlots((prev) =>
      prev.map((slot) =>
        slot.category === category
          ? {
              ...slot,
              uploadedFileId: syncedFileId,
              uploadedFileName: syncedFileName || `${slot.title}.pdf`,
              fileSizeKb: syncedFileSizeKb,
              mimeType: syncedMimeType,
            }
          : slot
      )
    )

    if (transitionedToSubmitted) {
      toast.success(
        t(
          'document_center.signed_copies_submitted_locked',
          'Signed copies verified & application submitted (locked)'
        )
      )
    } else {
      toast.success(t('document_center.upload_success'))
    }
    onUploadSuccess?.()
  }

  const handleSlotFileRemove = async (category: DocSlot['category']) => {
    const currentSlot = docSlots.find((s) => s.category === category)
    if (currentSlot && isSlotLocked(currentSlot)) {
      toast.error(t('document_center.slot_locked_error', 'This document slot is locked and cannot be modified.'))
      return
    }

    setDocSlots((prev) =>
      prev.map((slot) =>
        slot.category === category
          ? {
              ...slot,
              uploadedFileId: null,
              uploadedFileName: null,
              fileSizeKb: undefined,
              mimeType: undefined,
            }
          : slot
      )
    )

    toast.info(t('document_center.upload_removed'))
    onUploadSuccess?.()
  }

  const uploadedCount = docSlots.filter((s) => Boolean(s.uploadedFileId)).length
  const completionPercentage = Math.round((uploadedCount / docSlots.length) * 100)
  const isDossierComplete = docSlots.every((slot) => Boolean(slot.uploadedFileId))

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto sm:max-w-4xl p-6">
        <DialogHeader className="border-b border-border/60 pb-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <DialogTitle className="flex items-center gap-2 text-lg font-bold text-foreground">
                <FileCheck2 className="h-5 w-5 text-brand" />
                {t('document_center.title')}
              </DialogTitle>
              <DialogDescription className="text-xs text-muted-foreground mt-0.5">
                {t('document_center.description')}
              </DialogDescription>
            </div>
            {applicationCode && (
              <Badge
                variant="outline"
                className="text-xs border-brand-soft-ring text-brand-soft-foreground dark:border-brand-foreground-strong dark:text-brand-soft self-start sm:self-auto font-mono"
              >
                {applicationCode}
              </Badge>
            )}
          </div>
        </DialogHeader>

        <div className="space-y-6 pt-2">
          {/* ─── SECTION 1: STATUTORY DOCUMENT GENERATION & DOWNLOAD ─── */}
          <div className="rounded-2xl border border-brand-soft-ring/80 bg-gradient-to-br from-brand-soft/70 via-card to-card p-5 shadow-xs dark:border-brand-foreground-strong/50 dark:from-brand-foreground-strong/20 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-brand-soft dark:border-brand-foreground-strong pb-3">
              <div>
                <h3 className="text-sm font-bold text-foreground flex items-center gap-2">
                  <Download className="h-4 w-4 text-brand" />
                  {t('document_center.section1_title')}
                </h3>
                <p className="text-xs text-muted-foreground">
                  {t('document_center.section1_desc')}
                </p>
              </div>
              <Badge
                variant="outline"
                className="border-success-300 text-success-700 bg-success-50 dark:bg-success-950/40 text-xs self-start sm:self-auto font-semibold"
              >
                {t('document_center.badge_docxengine')}
              </Badge>
            </div>

            <div className="rounded-xl border border-border/70 bg-background/80 p-3 text-xs flex items-start gap-3">
              <AlertCircle className="h-4 w-4 text-brand shrink-0 mt-0.5" />
              <div className="space-y-1 text-muted-foreground leading-relaxed">
                <p className="font-semibold text-foreground">
                  {t('document_center.sop_instructions')}
                </p>
                <ol className="list-decimal pl-4 space-y-0.5">
                  <li>{t('document_center.sop_1')}</li>
                  <li>{t('document_center.sop_2')}</li>
                  <li>{t('document_center.sop_3')}</li>
                  <li>{t('document_center.sop_4')}</li>
                </ol>
              </div>
            </div>

            {/* 2 Statutory Forms Generated by DocxEngine (Form-V & Form-VI) */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
              {/* Form-V Card */}
              <div className="rounded-xl border border-brand-soft bg-background/90 p-3.5 space-y-2 dark:border-brand-foreground-strong/60 flex flex-col justify-between">
                <div>
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-foreground">{t('document_center.form_v_card_title')}</span>
                    <Badge
                      variant="outline"
                      className="border-brand-soft-ring text-brand-soft-foreground bg-brand-soft dark:border-brand-foreground-strong dark:bg-brand-foreground-strong/40 dark:text-brand-soft text-xs flex items-center gap-1 font-mono font-semibold"
                    >
                      <Sparkles className="h-2.5 w-2.5 text-brand" />
                      DocxEngine
                    </Badge>
                  </div>
                  <p className="text-xs text-muted-foreground mt-1">
                    {t('document_center.form_v_card_desc')}
                  </p>
                </div>
                <div className="mt-2">
                  <Button
                    asChild
                    size="sm"
                    className="bg-brand hover:bg-brand-foreground-strong text-white text-xs h-8 gap-1.5 w-full cursor-pointer"
                  >
                    <a
                      href={`/api/employment/documents/download-form-v?${downloadQuery}`}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      <Download className="h-3.5 w-3.5" />
                      {t('document_center.download_form_v_pdf')}
                    </a>
                  </Button>
                </div>
              </div>

              {/* Form-VI Card */}
              <div className="rounded-xl border border-brand-soft bg-background/90 p-3.5 space-y-2 dark:border-brand-foreground-strong/60 flex flex-col justify-between">
                <div>
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-foreground">{t('document_center.form_vi_card_title')}</span>
                    <Badge
                      variant="outline"
                      className="border-brand-soft-ring text-brand-soft-foreground bg-brand-soft dark:border-brand-foreground-strong dark:bg-brand-foreground-strong/40 dark:text-brand-soft text-xs flex items-center gap-1 font-mono font-semibold"
                    >
                      <Sparkles className="h-2.5 w-2.5 text-brand" />
                      DocxEngine
                    </Badge>
                  </div>
                  <p className="text-xs text-muted-foreground mt-1">
                    {t('document_center.form_vi_card_desc')}
                  </p>
                </div>
                <div className="mt-2">
                  <Button
                    asChild
                    size="sm"
                    className="bg-brand hover:bg-brand-foreground-strong text-white text-xs h-8 gap-1.5 w-full cursor-pointer"
                  >
                    <a
                      href={`/api/employment/documents/download-form-vi?${downloadQuery}`}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      <Download className="h-3.5 w-3.5" />
                      {t('document_center.download_form_vi_pdf')}
                    </a>
                  </Button>
                </div>
              </div>
            </div>
          </div>

          {/* ─── SECTION 2: UPLOAD SIGNED STATUTORY DOCUMENTS (4 Slots Grid) ─── */}
          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-border/60 pb-2">
              <div>
                <h3 className="text-sm font-bold text-foreground flex items-center gap-2">
                  <UploadCloud className="h-4 w-4 text-brand" />
                  {t('document_center.section2_title')}
                </h3>
                <p className="text-xs text-muted-foreground">
                  {t('document_center.section2_desc')}
                </p>
              </div>
              <div className="flex items-center gap-2 self-start sm:self-auto">
                {isLoadingDocs && (
                  <span className="text-xs text-muted-foreground inline-flex items-center gap-1">
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    {t('document_center.loading_docs', 'Loading uploaded documents...')}
                  </span>
                )}
                <Badge
                  variant="outline"
                  className="text-xs font-semibold border-brand-soft-ring text-brand-soft-foreground dark:border-brand-foreground-strong dark:text-brand-soft"
                >
                  {t('document_center.uploaded_count', { count: uploadedCount, total: docSlots.length })}
                </Badge>
              </div>
            </div>

            {/* Locked Status Banner when FORM_V_SUBMITTED or beyond */}
            {isFormVSubmitted && (
              <div className="rounded-xl border border-brand-soft-ring bg-brand-soft/60 p-3.5 dark:border-brand-foreground-strong dark:bg-brand-foreground-strong/20 flex items-start gap-3">
                <Lock className="h-5 w-5 text-brand shrink-0 mt-0.5" />
                <div>
                  <h4 className="text-xs font-bold text-foreground">
                    {t('document_center.form_v_submitted_locked_title', 'Signed Form-V & Form-VI Submitted & Locked')}
                  </h4>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    {isLockedAll
                      ? t(
                          'document_center.all_slots_locked_desc',
                          'Your application has entered official verification and all statutory document slots are locked in read-only mode.'
                        )
                      : t(
                          'document_center.form_v_submitted_locked_desc',
                          'Your signed Form-V and Form-VI copies are verified and locked. Supporting documents (Age Proof and Affidavit) lock once uploaded or upon application acceptance.'
                        )}
                  </p>
                </div>
              </div>
            )}

            {/* Dossier Completion & Scrutiny Readiness Banner */}
            {isDossierComplete && (
              <div className="rounded-xl border border-success-300 bg-success-50/80 p-3.5 dark:border-success-800 dark:bg-success-950/30 flex items-center gap-3">
                <CheckCircle2 className="h-5 w-5 text-success-600 shrink-0" />
                <div>
                  <h4 className="text-xs font-bold text-success-900 dark:text-success-200">
                    {t('document_center.complete_title')}
                  </h4>
                  <p className="text-xs text-success-800/90 dark:text-success-300">
                    {t('document_center.complete_desc')}
                  </p>
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {docSlots.map((slot, index) => {
                const hasUploaded = Boolean(slot.uploadedFileId)
                const slotLocked = isSlotLocked(slot)
                const slotConfig = getSlotConfig(slot.category, applicationId, effectiveEntityId)

                return (
                  <div
                    key={slot.category}
                    className={cn(
                      'rounded-xl border p-4 shadow-2xs space-y-3 flex flex-col justify-between transition-all',
                      hasUploaded
                        ? 'border-success-300 bg-success-50/40 dark:border-success-900/60 dark:bg-success-950/20'
                        : 'border-border/80 bg-card hover:border-brand-soft-ring dark:hover:border-brand-foreground-strong'
                    )}
                  >
                    <div className="space-y-1.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span
                            className={cn(
                              'flex h-6 w-6 items-center justify-center rounded-full text-xs font-bold',
                              hasUploaded
                                ? 'bg-success-600 text-white'
                                : 'bg-brand-soft text-brand-soft-foreground dark:bg-brand-foreground-strong dark:text-brand-soft'
                            )}
                          >
                            {hasUploaded ? <CheckCircle2 className="h-3.5 w-3.5" /> : index + 1}
                          </span>
                          <div>
                            <h4 className="text-xs font-bold text-foreground">{slot.title}</h4>
                            <p className="text-xs text-brand-soft-foreground dark:text-brand font-medium">
                              {slot.subtitle}
                            </p>
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          {slotLocked && (
                            <Badge
                              variant="outline"
                              className="text-xs shrink-0 font-semibold border-muted-foreground/40 text-muted-foreground bg-muted/40 flex items-center gap-1"
                            >
                              <Lock className="h-3 w-3" />
                              {t('document_center.locked', 'Locked')}
                            </Badge>
                          )}
                          <Badge
                            variant="outline"
                            className={cn(
                              'text-xs shrink-0 font-semibold',
                              hasUploaded
                                ? 'border-success-300 text-success-700 bg-success-50 dark:bg-success-950/40'
                                : 'border-warning-300 text-warning-700 bg-warning-50 dark:bg-warning-950/40'
                            )}
                          >
                            {hasUploaded
                              ? t('document_center.uploaded')
                              : t('document_center.pending')}
                          </Badge>
                        </div>
                      </div>

                      <p className="text-xs text-muted-foreground leading-relaxed">
                        {slot.sopRequirement}
                      </p>
                    </div>

                    {/* Enterprise Global DocumentUploader with View / Replace / Remove */}
                    <div className="pt-2 border-t border-border/40 space-y-1.5">
                      {slotLocked && !hasUploaded ? (
                        <div className="rounded-lg border border-border/60 bg-muted/30 px-3 py-2 text-xs text-muted-foreground flex items-center gap-2">
                          <Lock className="h-3.5 w-3.5 shrink-0" />
                          <span>
                            {t('document_center.slot_locked_no_file', 'Submission locked — no document uploaded')}
                          </span>
                        </div>
                      ) : (
                        <DocumentUploader
                          checklist_item_key={slot.category}
                          label={slot.title}
                          mode="single"
                          disabled={slotLocked}
                          entity_type={slotConfig.entity_type}
                          entity_id={slotConfig.entity_id}
                          module={MODULE_CODES.EMPLOYMENT_APP}
                          tag={slotConfig.tag}
                          hideExisting={true} // Strict user directive: disable existing file select tab for citizen portal
                          accept=".pdf,.jpg,.jpeg,.png"
                          maxSizeMb={10}
                          className="[&>div:first-child]:hidden"
                          documents={
                            slot.uploadedFileId
                              ? [
                                  {
                                    id: slot.uploadedFileId,
                                    file_name: slot.uploadedFileName || `${slot.title}.pdf`,
                                    file_size_kb: slot.fileSizeKb ?? 0,
                                    mime_type: slot.mimeType || 'application/pdf',
                                    virus_scan_status: 'clean' as const,
                                  },
                                ]
                              : []
                          }
                          onChange={(docs: UploadedDoc | UploadedDoc[]) => {
                            const singleDoc = Array.isArray(docs) ? docs[0] : docs
                            if (singleDoc?.id) {
                              handleSlotUploadComplete(slot.category, singleDoc)
                            }
                          }}
                          onRemove={
                            slotLocked
                              ? undefined
                              : () => handleSlotFileRemove(slot.category)
                          }
                        />
                      )}
                    </div>
                  </div>
                )
              })}
            </div>
          </div>

          {/* ─── SECTION 3: COMPLETION STATUS & PIPELINE ─── */}
          <div className="rounded-xl border border-border/70 bg-muted/20 p-4 space-y-3 text-xs">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-foreground">
                {t('document_center.completeness', { count: uploadedCount, total: docSlots.length })}
              </span>
              <span className="font-bold text-brand-soft-foreground dark:text-brand-soft">{completionPercentage}%</span>
            </div>
            <Progress value={completionPercentage} className="h-2 bg-brand-soft dark:bg-brand-foreground-strong" />

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-border/40 text-xs text-muted-foreground">
              <div className="space-y-0.5">
                <p className="font-bold text-foreground">{t('document_center.stage1_title')}</p>
                <p>{t('document_center.stage1_desc')}</p>
              </div>
              <div className="space-y-0.5">
                <p className="font-bold text-foreground">{t('document_center.stage2_title')}</p>
                <p>{t('document_center.stage2_desc')}</p>
              </div>
              <div className="space-y-0.5">
                <p className="font-bold text-foreground">{t('document_center.stage3_title')}</p>
                <p>{t('document_center.stage3_desc')}</p>
              </div>
            </div>
          </div>
        </div>

        <DialogFooter className="pt-2">
          <Button
            size="sm"
            onClick={() => onOpenChange(false)}
            className="w-full sm:w-auto text-xs"
          >
            {t('document_center.close')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
