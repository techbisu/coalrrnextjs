'use client'

import React, { useState, useEffect } from 'react'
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
  AlertCircle,
  FileCheck2,
  Sparkles,
} from 'lucide-react'
import { toast } from 'sonner'
import { cn } from '@/lib/utils'
import { DocumentUploader, type UploadedDoc } from '@/shared/components/coalrr'
import { MODULE_CODES, CHECKABLE_ENTITY_TYPES } from '@/core/config/module-codes.config'

export interface NomineeDocumentCenterModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  poolId?: string | null
  applicationId?: string | null
  applicationCode?: string | null
  signedFormADocId?: string | null
  onOpenFormAUpload?: () => void
  onUploadSuccess?: () => void
}

interface DocSlot {
  category: 'FORM_A' | 'FORM_V' | 'FORM_VI' | 'AGE_PROOF' | 'AFFIDAVIT'
  title: string
  subtitle: string
  sopRequirement: string
  uploadedFileId?: string | null
  uploadedFileName?: string | null
}

const INITIAL_DOC_SLOTS: DocSlot[] = [
  {
    category: 'FORM_A',
    title: 'Signed Form-A (Nomination Legal Instrument)',
    subtitle: 'Executed by Candidate, Landowner & 2 Witnesses',
    sopRequirement: 'Physical wet-ink signed printout of Form-A generated dynamically via DocxEngine, bearing signatures of candidate, landowner, and two independent witnesses.',
  },
  {
    category: 'FORM_V',
    title: 'Signed Form-V (Nominee Bio-Data)',
    subtitle: 'Official Application with Attested Photograph',
    sopRequirement: 'Physical printout of Form-V with candidate passport photograph, candidate signature, and landowner countersignature.',
  },
  {
    category: 'FORM_VI',
    title: 'Signed Form-VI (Declarations & Witnesses)',
    subtitle: 'With 2 Permanent ECL Employee Signatures & Stamps',
    sopRequirement: 'Physical printout of Form-VI bearing signatures & official colliery stamps of two permanent ECL employee witnesses.',
  },
  {
    category: 'AGE_PROOF',
    title: '10th / Matriculation Certificate (Age Proof)',
    subtitle: 'Statutory Age Verification Instrument',
    sopRequirement: 'Madhyamik / Class 10th admit card or passing certificate issued by recognized Board of Secondary Education.',
  },
  {
    category: 'AFFIDAVIT',
    title: '₹100 Non-Judicial Land Loser Affidavit',
    subtitle: 'Notarized Lifetime Single-Job & Waiver Affidavit',
    sopRequirement: 'Executed on ₹100 non-judicial stamp paper affirmed before 1st Class Judicial Magistrate or Executive Magistrate / Notary.',
  },
]

function getSlotConfig(
  category: DocSlot['category'],
  poolId?: string | null,
  applicationId?: string | null,
  effectiveEntityId?: string
) {
  switch (category) {
    case 'FORM_A':
      return {
        tag: 'SIGNED_FORM_A',
        entity_type: CHECKABLE_ENTITY_TYPES.NOMINEE_POOL,
        entity_id: poolId || effectiveEntityId || '',
      }
    case 'FORM_V':
      return {
        tag: 'SIGNED_FORM_V',
        entity_type: CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION,
        entity_id: applicationId || effectiveEntityId || '',
      }
    case 'FORM_VI':
      return {
        tag: 'SIGNED_FORM_VI',
        entity_type: CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION,
        entity_id: applicationId || effectiveEntityId || '',
      }
    case 'AGE_PROOF':
      return {
        tag: 'AGE_PROOF_MATRIC',
        entity_type: CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION,
        entity_id: applicationId || effectiveEntityId || '',
      }
    case 'AFFIDAVIT':
      return {
        tag: 'LAND_LOSER_AFFIDAVIT',
        entity_type: CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION,
        entity_id: applicationId || effectiveEntityId || '',
      }
  }
}

export function NomineeDocumentCenterModal({
  open,
  onOpenChange,
  poolId,
  applicationId,
  applicationCode,
  signedFormADocId,
  onOpenFormAUpload,
  onUploadSuccess,
}: NomineeDocumentCenterModalProps) {
  const [docSlots, setDocSlots] = useState<DocSlot[]>(() =>
    INITIAL_DOC_SLOTS.map((slot) => {
      if (slot.category === 'FORM_A' && signedFormADocId) {
        return {
          ...slot,
          uploadedFileId: signedFormADocId,
          uploadedFileName: 'Signed_Form-A_Execution.pdf',
        }
      }
      return slot
    })
  )

  useEffect(() => {
    if (signedFormADocId) {
      setDocSlots((prev) =>
        prev.map((slot) =>
          slot.category === 'FORM_A'
            ? {
                ...slot,
                uploadedFileId: signedFormADocId,
                uploadedFileName: slot.uploadedFileName || 'Signed_Form-A_Execution.pdf',
              }
            : slot
        )
      )
    }
  }, [signedFormADocId])

  const effectiveEntityId = applicationId || poolId || ''

  const handleSlotUploadComplete = async (category: DocSlot['category'], fileId: string, fileName?: string) => {
    setDocSlots((prev) =>
      prev.map((slot) =>
        slot.category === category
          ? {
              ...slot,
              uploadedFileId: fileId,
              uploadedFileName: fileName || `${slot.title}.pdf`,
            }
          : slot
      )
    )

    if (category === 'FORM_A') {
      const poolTargetId = poolId || effectiveEntityId
      if (poolTargetId) {
        await fetch('/api/claims/nomination-form-a', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            pool_id: poolTargetId,
            signed_form_a_doc_id: fileId,
          }),
        }).catch((err) => console.warn('[NomineeDocumentCenterModal] Form-A sync error:', err))
      }
    }

    toast.success('Document uploaded and attached to application dossier!')
    onUploadSuccess?.()
  }

  const handleSlotFileRemove = async (category: DocSlot['category']) => {
    setDocSlots((prev) =>
      prev.map((slot) =>
        slot.category === category
          ? {
              ...slot,
              uploadedFileId: null,
              uploadedFileName: null,
            }
          : slot
      )
    )

    if (category === 'FORM_A') {
      const poolTargetId = poolId || effectiveEntityId
      if (poolTargetId) {
        await fetch('/api/claims/nomination-form-a', {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            pool_id: poolTargetId,
            signed_form_a_doc_id: null,
          }),
        }).catch((err) => console.warn('[NomineeDocumentCenterModal] Form-A remove sync error:', err))
      }
    }

    toast.info('Document removed from dossier')
    onUploadSuccess?.()
  }

  const uploadedCount = docSlots.filter((s) => Boolean(s.uploadedFileId)).length
  const completionPercentage = Math.round((uploadedCount / docSlots.length) * 100)
  const isDossierComplete = docSlots.every((s) => Boolean(s.uploadedFileId))

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto sm:max-w-4xl p-6">
        <DialogHeader className="border-b border-border/60 pb-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <DialogTitle className="flex items-center gap-2 text-lg font-bold text-foreground">
                <FileCheck2 className="h-5 w-5 text-purple-600" />
                Statutory Document Center (Form-A, Form-V &amp; Form-VI)
              </DialogTitle>
              <DialogDescription className="text-xs text-muted-foreground mt-0.5">
                Download pre-filled statutory instruments generated dynamically by DocxEngine and upload wet-ink signed copies with required proofs
              </DialogDescription>
            </div>
            {applicationCode && (
              <Badge variant="outline" className="text-xs border-purple-300 text-purple-700 dark:border-purple-800 dark:text-purple-300 self-start sm:self-auto font-mono">
                {applicationCode}
              </Badge>
            )}
          </div>
        </DialogHeader>

        <div className="space-y-6 pt-2">
          {/* ─── SECTION 1: STATUTORY DOCUMENT GENERATION & DOWNLOAD ─── */}
          <div className="rounded-2xl border border-purple-200/80 bg-gradient-to-br from-purple-50/70 via-card to-card p-5 shadow-xs dark:border-purple-900/50 dark:from-purple-950/20 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-purple-100 dark:border-purple-900/60 pb-3">
              <div>
                <h3 className="text-sm font-bold text-foreground flex items-center gap-2">
                  <Download className="h-4 w-4 text-purple-600" />
                  1. Statutory Document Generation (DocxEngine)
                </h3>
                <p className="text-xs text-muted-foreground">
                  Statutory instruments pre-filled dynamically from official templates via DocxEngine under Coal India R&amp;R Norms
                </p>
              </div>
              <Badge variant="outline" className="border-emerald-300 text-emerald-700 bg-emerald-50 dark:bg-emerald-950/40 text-[10px] self-start sm:self-auto font-semibold">
                Official DocxEngine Forms
              </Badge>
            </div>

            <div className="rounded-xl border border-border/70 bg-background/80 p-3 text-xs flex items-start gap-3">
              <AlertCircle className="h-4 w-4 text-purple-600 shrink-0 mt-0.5" />
              <div className="space-y-1 text-muted-foreground leading-relaxed">
                <p className="font-semibold text-foreground">
                  Statutory Standard Operating Procedure (SOP §4.1) Instructions:
                </p>
                <ol className="list-decimal pl-4 space-y-0.5">
                  <li>Download and print Form-A (Nomination Deed), Form-V (Candidate Bio-Data), and Form-VI (Plots Schedule) on legal-size bond paper.</li>
                  <li>Form-A: Candidate and contributing landowner sign in wet-ink before two independent witnesses.</li>
                  <li>Form-V: Affix 1 passport-size color photograph of candidate attested across by Gazetted Officer.</li>
                  <li>Form-VI: Obtain signatures, UM Nos., and colliery seal of two permanent ECL employee witnesses.</li>
                  <li>Upload all physically executed instruments below to attach to your digital application dossier.</li>
                </ol>
              </div>
            </div>

            {/* 3 Statutory Forms Generated by DocxEngine */}
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-1">
              {/* Form-A Card */}
              <div className="rounded-xl border border-purple-200 bg-background/90 p-3.5 space-y-2 dark:border-purple-900/60 flex flex-col justify-between">
                <div>
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-foreground">Form-A (Nomination Instrument)</span>
                    <Badge variant="outline" className="border-purple-300 text-purple-700 bg-purple-50 dark:border-purple-800 dark:bg-purple-950/40 dark:text-purple-300 text-[9px] flex items-center gap-1 font-mono font-semibold">
                      <Sparkles className="h-2.5 w-2.5 text-purple-600" />
                      DocxEngine
                    </Badge>
                  </div>
                  <p className="text-[11px] text-muted-foreground mt-1">
                    Pre-filled nomination deed linking candidate, landowner &amp; pooled plots (≥ 2.0000 ac)
                  </p>
                </div>
                <div className="space-y-1.5 mt-2">
                  <Button asChild size="sm" className="bg-purple-600 hover:bg-purple-700 text-white text-xs h-8 gap-1.5 w-full cursor-pointer">
                    <a
                      href={`/api/claims/nomination-form-a/download?pool_id=${encodeURIComponent(poolId || effectiveEntityId)}&format=pdf`}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      <Download className="h-3.5 w-3.5" />
                      Download Form-A (PDF)
                    </a>
                  </Button>
                  <Button asChild size="sm" variant="ghost" className="text-purple-700 hover:text-purple-800 dark:text-purple-300 text-[11px] h-6 w-full cursor-pointer">
                    <a
                      href={`/api/claims/nomination-form-a/download?pool_id=${encodeURIComponent(poolId || effectiveEntityId)}&format=docx`}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      Download Word (DOCX)
                    </a>
                  </Button>
                </div>
              </div>

              {/* Form-V Card */}
              <div className="rounded-xl border border-purple-200 bg-background/90 p-3.5 space-y-2 dark:border-purple-900/60 flex flex-col justify-between">
                <div>
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-foreground">Form-V (Candidate Bio-Data)</span>
                    <Badge variant="outline" className="border-purple-300 text-purple-700 bg-purple-50 dark:border-purple-800 dark:bg-purple-950/40 dark:text-purple-300 text-[9px] flex items-center gap-1 font-mono font-semibold">
                      <Sparkles className="h-2.5 w-2.5 text-purple-600" />
                      DocxEngine
                    </Badge>
                  </div>
                  <p className="text-[11px] text-muted-foreground mt-1">
                    Pre-populated personal bio-data, educational credentials, and identification marks
                  </p>
                </div>
                <div className="mt-2">
                  <Button asChild size="sm" className="bg-purple-600 hover:bg-purple-700 text-white text-xs h-8 gap-1.5 w-full cursor-pointer">
                    <a
                      href={`/api/employment/documents/download-form-v?pool_id=${encodeURIComponent(effectiveEntityId)}`}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      <Download className="h-3.5 w-3.5" />
                      Download Form-V (PDF)
                    </a>
                  </Button>
                </div>
              </div>

              {/* Form-VI Card */}
              <div className="rounded-xl border border-purple-200 bg-background/90 p-3.5 space-y-2 dark:border-purple-900/60 flex flex-col justify-between">
                <div>
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-foreground">Form-VI (Self-Declaration &amp; Plots)</span>
                    <Badge variant="outline" className="border-purple-300 text-purple-700 bg-purple-50 dark:border-purple-800 dark:bg-purple-950/40 dark:text-purple-300 text-[9px] flex items-center gap-1 font-mono font-semibold">
                      <Sparkles className="h-2.5 w-2.5 text-purple-600" />
                      DocxEngine
                    </Badge>
                  </div>
                  <p className="text-[11px] text-muted-foreground mt-1">
                    Pre-populated plot schedule (≥ 2.0000 ac), affirmations &amp; 2 employee witness sections
                  </p>
                </div>
                <div className="mt-2">
                  <Button asChild size="sm" className="bg-purple-600 hover:bg-purple-700 text-white text-xs h-8 gap-1.5 w-full cursor-pointer">
                    <a
                      href={`/api/employment/documents/download-form-vi?pool_id=${encodeURIComponent(effectiveEntityId)}`}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      <Download className="h-3.5 w-3.5" />
                      Download Form-VI (PDF)
                    </a>
                  </Button>
                </div>
              </div>
            </div>
          </div>

          {/* ─── SECTION 2: UPLOAD SIGNED STATUTORY DOCUMENTS (5 Slots Grid) ─── */}
          <div className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-border/60 pb-2">
              <div>
                <h3 className="text-sm font-bold text-foreground flex items-center gap-2">
                  <UploadCloud className="h-4 w-4 text-purple-600" />
                  2. Upload Physically Signed Documents &amp; Proofs
                </h3>
                <p className="text-xs text-muted-foreground">
                  Scanned documents must be clear, legally legible, and under 10 MB (PDF, JPG, or PNG)
                </p>
              </div>
              <Badge variant="outline" className="text-xs font-semibold border-purple-300 text-purple-700 dark:border-purple-700 dark:text-purple-300 self-start sm:self-auto">
                {uploadedCount} of {docSlots.length} Uploaded
              </Badge>
            </div>

            {/* Dossier Completion & Scrutiny Readiness Banner */}
            {isDossierComplete && (
              <div className="rounded-xl border border-emerald-300 bg-emerald-50/80 p-3.5 dark:border-emerald-800 dark:bg-emerald-950/30 flex items-center gap-3">
                <CheckCircle2 className="h-5 w-5 text-emerald-600 shrink-0" />
                <div>
                  <h4 className="text-xs font-bold text-emerald-900 dark:text-emerald-200">
                    All Statutory Instruments &amp; Proofs Attached
                  </h4>
                  <p className="text-[11px] text-emerald-800/90 dark:text-emerald-300">
                    Your application dossier is complete and ready for physical verification by the ECL Land Cell &amp; Scrutiny Committee.
                  </p>
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {docSlots.map((slot, index) => {
                const hasUploaded = Boolean(slot.uploadedFileId)
                const slotConfig = getSlotConfig(slot.category, poolId, applicationId, effectiveEntityId)

                return (
                  <div
                    key={slot.category}
                    className={cn(
                      'rounded-xl border p-4 shadow-2xs space-y-3 flex flex-col justify-between transition-all',
                      hasUploaded
                        ? 'border-emerald-300 bg-emerald-50/40 dark:border-emerald-900/60 dark:bg-emerald-950/20'
                        : 'border-border/80 bg-card hover:border-purple-300 dark:hover:border-purple-800'
                    )}
                  >
                    <div className="space-y-1.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span
                            className={cn(
                              'flex h-6 w-6 items-center justify-center rounded-full text-xs font-bold',
                              hasUploaded
                                ? 'bg-emerald-600 text-white'
                                : 'bg-purple-100 text-purple-700 dark:bg-purple-900/60 dark:text-purple-300'
                            )}
                          >
                            {hasUploaded ? <CheckCircle2 className="h-3.5 w-3.5" /> : index + 1}
                          </span>
                          <div>
                            <h4 className="text-xs font-bold text-foreground">{slot.title}</h4>
                            <p className="text-[10px] text-purple-700 dark:text-purple-400 font-medium">
                              {slot.subtitle}
                            </p>
                          </div>
                        </div>
                        <Badge
                          variant="outline"
                          className={cn(
                            'text-[10px] shrink-0 font-semibold',
                            hasUploaded
                              ? 'border-emerald-300 text-emerald-700 bg-emerald-50 dark:bg-emerald-950/40'
                              : 'border-amber-300 text-amber-700 bg-amber-50 dark:bg-amber-950/40'
                          )}
                        >
                          {hasUploaded ? (slot.category === 'FORM_A' ? 'Signed Copy Attached' : 'Uploaded') : 'Pending'}
                        </Badge>
                      </div>

                      <p className="text-[11px] text-muted-foreground leading-relaxed">
                        {slot.sopRequirement}
                      </p>
                    </div>

                    {/* Enterprise Global DocumentUploader with View / Replace / Remove */}
                    <div className="pt-2 border-t border-border/40 space-y-1.5">
                      <DocumentUploader
                        checklist_item_key={slot.category}
                        label={slot.title}
                        mode="single"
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
                                  file_size_kb: 0,
                                  mime_type: 'application/pdf',
                                  virus_scan_status: 'clean' as const,
                                },
                              ]
                            : []
                        }
                        onChange={(docs: any) => {
                          const singleDoc = Array.isArray(docs) ? docs[0] : docs
                          if (singleDoc?.id) {
                            handleSlotUploadComplete(slot.category, singleDoc.id, singleDoc.file_name)
                          }
                        }}
                        onRemove={() => handleSlotFileRemove(slot.category)}
                      />
                      {slot.category === 'FORM_A' && onOpenFormAUpload && !hasUploaded && (
                        <div className="text-right">
                          <button
                            type="button"
                            onClick={onOpenFormAUpload}
                            className="text-[11px] text-purple-600 hover:text-purple-700 hover:underline dark:text-purple-400 font-medium cursor-pointer"
                          >
                            Or upload with witness details &rarr;
                          </button>
                        </div>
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
                Document Dossier Completeness: {uploadedCount} of {docSlots.length} Uploaded
              </span>
              <span className="font-bold text-purple-700 dark:text-purple-300">{completionPercentage}%</span>
            </div>
            <Progress value={completionPercentage} className="h-2 bg-purple-100 dark:bg-purple-950" />

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-border/40 text-[11px] text-muted-foreground">
              <div className="space-y-0.5">
                <p className="font-bold text-foreground">Stage 1: Unit Scrutiny</p>
                <p>Physical certificates verified against Land Acq dockets.</p>
              </div>
              <div className="space-y-0.5">
                <p className="font-bold text-foreground">Stage 2: Area Land Cell</p>
                <p>Genealogical title clearance &amp; legal scrutiny.</p>
              </div>
              <div className="space-y-0.5">
                <p className="font-bold text-foreground">Stage 3: Medical Board</p>
                <p>CMR Standard A-1 underground fitness check at Sanctoria.</p>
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
            Close Document Center
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
