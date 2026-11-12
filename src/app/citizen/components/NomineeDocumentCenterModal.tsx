'use client'

import React, { useState } from 'react'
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
  FileText,
  Download,
  UploadCloud,
  CheckCircle2,
  Clock,
  Eye,
  Loader2,
  AlertCircle,
  FileCheck2,
  ShieldCheck,
  Building2,
  ArrowRight,
  ExternalLink,
} from 'lucide-react'
import { toast } from 'sonner'
import { cn } from '@/lib/utils'
import { MAX_FILE_SIZE_BYTES, MAX_FILE_SIZE_MB } from '@/shared/schemas/document-upload.schema'
import { MODULE_CODES, CHECKABLE_ENTITY_TYPES } from '@/core/config/module-codes.config'

export interface NomineeDocumentCenterModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  poolId?: string | null
  applicationId?: string | null
  applicationCode?: string | null
  onUploadSuccess?: () => void
}

interface DocSlot {
  category: 'FORM_V' | 'FORM_VI' | 'AGE_PROOF' | 'AFFIDAVIT'
  title: string
  subtitle: string
  sopRequirement: string
  uploadedFileId?: string | null
  uploadedFileName?: string | null
}

const INITIAL_DOC_SLOTS: DocSlot[] = [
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

export function NomineeDocumentCenterModal({
  open,
  onOpenChange,
  poolId,
  applicationId,
  applicationCode,
  onUploadSuccess,
}: NomineeDocumentCenterModalProps) {
  const [docSlots, setDocSlots] = useState<DocSlot[]>(INITIAL_DOC_SLOTS)
  const [uploadingCategory, setUploadingCategory] = useState<string | null>(null)

  const effectiveEntityId = applicationId || poolId || ''

  const handleFileUpload = async (category: string, file: File) => {
    if (!effectiveEntityId) {
      toast.error('No active nomination pool or application ID found')
      return
    }

    if (file.size > MAX_FILE_SIZE_BYTES) {
      toast.error(`File size exceeds maximum limit of ${MAX_FILE_SIZE_MB} MB`)
      return
    }

    const allowedMime = ['application/pdf', 'image/jpeg', 'image/png']
    if (!allowedMime.includes(file.type)) {
      toast.error('Only PDF, JPG, and PNG files are accepted')
      return
    }

    setUploadingCategory(category)
    try {
      const formData = new FormData()
      formData.append('file', file)
      formData.append('module', MODULE_CODES.EMPLOYMENT_APP)
      formData.append('entity_type', CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION)
      formData.append('entity_id', effectiveEntityId)

      const res = await fetch('/api/files/upload', {
        method: 'POST',
        body: formData,
      })

      const data = await res.json()
      if (!res.ok || !data.file_id) {
        throw new Error(data.error || 'Upload failed')
      }

      setDocSlots((prev) =>
        prev.map((slot) =>
          slot.category === category
            ? { ...slot, uploadedFileId: data.file_id, uploadedFileName: file.name }
            : slot
        )
      )

      toast.success('Document successfully uploaded and attached to application dossier!')
      onUploadSuccess?.()
    } catch (err: any) {
      toast.error(err.message || 'Failed to upload document')
    } finally {
      setUploadingCategory(null)
    }
  }

  const uploadedCount = docSlots.filter((s) => Boolean(s.uploadedFileId)).length
  const completionPercentage = Math.round((uploadedCount / docSlots.length) * 100)

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto sm:max-w-4xl p-6">
        <DialogHeader className="border-b border-border/60 pb-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <DialogTitle className="flex items-center gap-2 text-lg font-bold text-foreground">
                <FileCheck2 className="h-5 w-5 text-purple-600" />
                Statutory Document Center (Form-V &amp; Form-VI)
              </DialogTitle>
              <DialogDescription className="text-xs text-muted-foreground mt-0.5">
                Download pre-filled statutory instruments strictly in PDF format and upload signed copies with required proofs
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
                  1. Statutory PDF Document Generation
                </h3>
                <p className="text-xs text-muted-foreground">
                  Statutory anti-tampering rule: official forms are delivered strictly in immutable PDF format
                </p>
              </div>
              <Badge variant="outline" className="border-emerald-300 text-emerald-700 bg-emerald-50 dark:bg-emerald-950/40 text-[10px] self-start sm:self-auto">
                Official Form Templates
              </Badge>
            </div>

            <div className="rounded-xl border border-border/70 bg-background/80 p-3 text-xs flex items-start gap-3">
              <AlertCircle className="h-4 w-4 text-purple-600 shrink-0 mt-0.5" />
              <div className="space-y-1 text-muted-foreground leading-relaxed">
                <p className="font-semibold text-foreground">
                  Statutory Standard Operating Procedure (SOP §4.1) Instructions:
                </p>
                <ol className="list-decimal pl-4 space-y-0.5">
                  <li>Download and print both Form-V and Form-VI on legal-size bond paper.</li>
                  <li>Affix 1 passport-size color photograph of candidate attested across by Gazetted Officer.</li>
                  <li>Candidate and contributing landowners sign Form-V and Form-VI.</li>
                  <li>Obtain signatures, UM Nos., and colliery seal of two permanent ECL employee witnesses on Form-VI.</li>
                </ol>
              </div>
            </div>

            {/* Strict PDF Download Buttons (Strictly PDF only - no docx) */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
              <div className="rounded-xl border border-purple-200 bg-background/90 p-3.5 space-y-2 dark:border-purple-900/60 flex flex-col justify-between">
                <div>
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-foreground">Form-V (Candidate Bio-Data)</span>
                    <Badge className="bg-purple-600 text-white text-[9px]">PDF Format</Badge>
                  </div>
                  <p className="text-[11px] text-muted-foreground mt-1">
                    Pre-populated personal bio-data, educational credentials, and identification marks
                  </p>
                </div>
                <Button asChild size="sm" className="bg-purple-600 hover:bg-purple-700 text-white text-xs h-8 gap-1.5 w-full cursor-pointer mt-2">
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

              <div className="rounded-xl border border-purple-200 bg-background/90 p-3.5 space-y-2 dark:border-purple-900/60 flex flex-col justify-between">
                <div>
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-foreground">Form-VI (Self-Declaration)</span>
                    <Badge className="bg-purple-600 text-white text-[9px]">PDF Format</Badge>
                  </div>
                  <p className="text-[11px] text-muted-foreground mt-1">
                    Pre-populated plot schedule (≥ 2.0000 ac), affirmations &amp; 2 employee witness sections
                  </p>
                </div>
                <Button asChild size="sm" className="bg-purple-600 hover:bg-purple-700 text-white text-xs h-8 gap-1.5 w-full cursor-pointer mt-2">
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

          {/* ─── SECTION 2: UPLOAD SIGNED STATUTORY DOCUMENTS (4 Cards Grid) ─── */}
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

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {docSlots.map((slot, index) => {
                const isUploadingThis = uploadingCategory === slot.category
                const hasUploaded = Boolean(slot.uploadedFileId)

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
                            'text-[10px] shrink-0',
                            hasUploaded
                              ? 'border-emerald-300 text-emerald-700 bg-emerald-50 dark:bg-emerald-950/40'
                              : 'border-amber-300 text-amber-700 bg-amber-50 dark:bg-amber-950/40'
                          )}
                        >
                          {hasUploaded ? 'Uploaded' : 'Pending'}
                        </Badge>
                      </div>

                      <p className="text-[11px] text-muted-foreground leading-relaxed">
                        {slot.sopRequirement}
                      </p>

                      {hasUploaded && (
                        <div className="rounded-lg border border-emerald-200 bg-emerald-50/80 p-2 dark:border-emerald-900/40 dark:bg-emerald-950/40 text-xs flex items-center justify-between">
                          <div className="flex items-center gap-1.5 text-emerald-800 dark:text-emerald-300 truncate max-w-[200px]">
                            <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                            <span className="truncate font-medium text-[11px]">{slot.uploadedFileName || 'Document Attached'}</span>
                          </div>
                          <a
                            href={`/api/files/${slot.uploadedFileId}/download`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-[11px] font-semibold text-emerald-700 hover:underline dark:text-emerald-300 flex items-center gap-1 shrink-0"
                          >
                            <Eye className="h-3 w-3" /> View
                          </a>
                        </div>
                      )}
                    </div>

                    {/* Upload / Replace Action */}
                    <div className="pt-2 border-t border-border/40 flex items-center justify-between">
                      <span className="text-[10px] text-muted-foreground">PDF, JPG, PNG &le; 10 MB</span>
                      <div>
                        <input
                          id={`file-input-${slot.category}`}
                          type="file"
                          accept=".pdf,.jpg,.jpeg,.png"
                          className="hidden"
                          disabled={isUploadingThis}
                          onChange={(e) => {
                            const file = e.target.files?.[0]
                            if (file) handleFileUpload(slot.category, file)
                          }}
                        />
                        <Button
                          size="sm"
                          variant={hasUploaded ? 'outline' : 'default'}
                          disabled={isUploadingThis}
                          onClick={() => document.getElementById(`file-input-${slot.category}`)?.click()}
                          className={cn(
                            'h-7 text-xs gap-1.5 cursor-pointer',
                            hasUploaded
                              ? 'border-border text-foreground hover:bg-muted'
                              : 'bg-purple-600 hover:bg-purple-700 text-white'
                          )}
                        >
                          {isUploadingThis ? (
                            <>
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              Uploading…
                            </>
                          ) : (
                            <>
                              <UploadCloud className="h-3.5 w-3.5" />
                              {hasUploaded ? 'Replace Document' : 'Upload Document'}
                            </>
                          )}
                        </Button>
                      </div>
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
