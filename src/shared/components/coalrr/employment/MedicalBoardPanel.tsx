'use client'

import * as React from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { SectionCard } from '@/shared/components/coalrr'
import { Button } from '@/shared/components/ui/button'
import { Input } from '@/shared/components/ui/input'
import { Label } from '@/shared/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/shared/components/ui/select'
import { DocumentUploader, type UploadedDoc } from '@/shared/components/coalrr'
import { Badge } from '@/shared/components/ui/badge'
import { Alert, AlertDescription } from '@/shared/components/ui/alert'
import { toast } from 'sonner'
import { cn } from '@/lib/utils'
import {
  Calendar,
  Building2,
  Stethoscope,
  FileText,
  CheckCircle2,
  XCircle,
  Clock,
  AlertCircle,
  Loader2,
  Save,
  UploadCloud,
  Eye,
  Award,
  ShieldCheck,
  FileCheck2,
  Scale,
} from 'lucide-react'
import { useAppTranslation } from '@/localization/hooks/useAppTranslation'
import { MODULE_CODES, CHECKABLE_ENTITY_TYPES } from '@/core/config/module-codes.config'
import { EMPLOYMENT_STATES } from '@/core/workflow/flows/employment.flow'
import { employmentConfig } from '@/core/config/employment.config'

interface MedicalBoardPanelProps {
  applicationId: string
  currentState: string
  screeningData?: any
  onUpdate?: () => void
}

interface MedicalBoardData {
  hospital_name?: string
  hospital_address?: string
  exam_date?: string
  reporting_time?: string
  fitness_standard?: string
  board_schedule_note?: string
  slip_ref_no?: string
  medical_status?: 'SCHEDULED' | 'FIT' | 'UNFIT' | 'DEFERRED'
  form_o_doc_id?: string
  board_members?: string[]
  restrictions?: string
  assigned_by?: string
  assigned_ts?: number
}

const STATUS_CONFIG = {
  SCHEDULED: { label: 'Scheduled', color: 'bg-info-50 text-info-700 border-info-300 dark:bg-info-950/40 dark:text-info-300', icon: Calendar },
  FIT: { label: 'Fit', color: 'bg-success-50 text-success-700 border-success-300 dark:bg-success-950/40 dark:text-success-300', icon: CheckCircle2 },
  UNFIT: { label: 'Unfit', color: 'bg-destructive-50 text-destructive-700 border-destructive-300 dark:bg-destructive-950/40 dark:text-destructive-300', icon: XCircle },
  DEFERRED: { label: 'Deferred', color: 'bg-warning-50 text-warning-700 border-warning-300 dark:bg-warning-950/40 dark:text-warning-300', icon: AlertCircle },
  PENDING: { label: 'Not Scheduled', color: 'bg-muted text-muted-foreground border-border', icon: Clock },
} as const

const MEDICAL_STANDARDS = [
  { value: 'A-1', label: 'Category A-1 (Underground Fit)' },
  { value: 'B-1', label: 'Category B-1 (Surface Fit)' },
  { value: 'A-2', label: 'Category A-2 (Underground with Restrictions)' },
  { value: 'B-2', label: 'Category B-2 (Surface with Restrictions)' },
] as const

const DEFAULT_HOSPITALS = [
  { name: 'ECL Central Hospital, Sanctoria', address: 'P.O. Dishergarh, Dist. Paschim Bardhaman, West Bengal' },
  { name: 'ECL Central Hospital, Kalla', address: 'P.O. Kalla, Dist. Paschim Bardhaman, West Bengal' },
] as const

export function MedicalBoardPanel({ applicationId, currentState, screeningData, onUpdate }: MedicalBoardPanelProps) {
  const queryClient = useQueryClient()

  // Derive medical board data from screening_data
  const medicalBoard: MedicalBoardData = screeningData?.medical_board || {}
  const currentStatus = medicalBoard.medical_status || 'PENDING'
  const statusConfig = STATUS_CONFIG[currentStatus] || STATUS_CONFIG.PENDING
  const hasFormO = !!medicalBoard.form_o_doc_id
  const isFit = medicalBoard.medical_status === 'FIT'

  // Check if current user can edit (HQ officers at HQ_SCREENING or WEBSITE_PUBLICATION)
  const canEdit = ['HQ_SCREENING', 'WEBSITE_PUBLICATION'].includes(currentState)
  const canUploadFormO = ['HQ_SCREENING', 'WEBSITE_PUBLICATION'].includes(currentState)
  const canSchedule = ['HQ_SCREENING', 'WEBSITE_PUBLICATION'].includes(currentState)

  // --- Mutations ---
  const updateMutation = useMutation({
    mutationFn: async (data: Partial<MedicalBoardData>) => {
      const res = await fetch(`/api/employment/${applicationId}/medical-board`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
      })
      if (!res.ok) {
        const err = await res.json().catch(() => ({}))
        throw new Error(err.error || 'Failed to update medical board')
      }
      return res.json()
    },
    onSuccess: () => {
      toast.success('Medical board details saved')
      queryClient.invalidateQueries({ queryKey: ['employment', applicationId] })
      onUpdate?.()
    },
    onError: (err: Error) => toast.error(err.message),
  })

  const uploadFormOMutation = useMutation({
    mutationFn: async (file: File) => {
      const formData = new FormData()
      formData.append('file', file)
      formData.append('module', 'EMPLOYMENT_APP')
      formData.append('entity_type', 'EMPLOYMENT_APPLICATION')
      formData.append('entity_id', applicationId)
      formData.append('tag', 'MEDICAL_FITNESS_CERTIFICATE')
      formData.append('tags', JSON.stringify(['FORM_O', 'MEDICAL_FITNESS']))

      const res = await fetch('/api/files/upload', {
        method: 'POST',
        body: formData,
      })
      if (!res.ok) throw new Error('Failed to upload Form-O')
      return res.json()
    },
    onSuccess: async (fileData) => {
      // Auto-update screening_data with form_o_doc_id
      await fetch(`/api/employment/${applicationId}/medical-board`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          form_o_doc_id: fileData.file_id,
          medical_status: 'FIT',
        }),
      })
      toast.success('Form-O uploaded successfully')
      queryClient.invalidateQueries({ queryKey: ['employment', applicationId] })
      onUpdate?.()
    },
    onError: (err: Error) => toast.error(err.message),
  })

  const handleFormOUpload = (docs: UploadedDoc | UploadedDoc[]) => {
    const doc = Array.isArray(docs) ? docs[0] : docs
    if (doc?.id) {
      uploadFormOMutation.mutate({ id: doc.id, file_name: doc.file_name } as any)
    }
  }

  const handleStatusChange = (status: 'SCHEDULED' | 'FIT' | 'UNFIT' | 'DEFERRED') => {
    updateMutation.mutate({ medical_status: status })
  }

  const formatDate = (dateStr?: string) => {
    if (!dateStr) return '—'
    try {
      return new Date(dateStr).toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })
    } catch {
      return dateStr
    }
  }

  return (
    <SectionCard
      title="Medical Board & Fitness Status"
      icon={Stethoscope}
      description="Schedule, track, and record medical board examination results."
    >
      {/* Status Header */}
      <div className="rounded-xl border p-4 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className={cn('flex h-12 w-12 items-center justify-center rounded-xl', statusConfig.color)}>
              <statusConfig.icon className="h-6 w-6" />
            </div>
            <div>
              <h3 className="text-lg font-bold text-foreground">
                Medical Status
              </h3>
              <p className="text-sm text-muted-foreground">
                {statusConfig.label}
              </p>
            </div>
          </div>
          <Badge variant="outline" className={cn('text-xs font-semibold', statusConfig.color)}>
            <statusConfig.icon className="h-3 w-3 mr-1" />
            {statusConfig.label}
          </Badge>
        </div>

        {/* Scheduling Section */}
        <div className="rounded-xl border border-border/60 bg-muted/20 p-4 space-y-4">
          <h4 className="text-xs font-bold text-foreground flex items-center gap-2">
            <Calendar className="h-4 w-4 text-brand" />
            Board Scheduling
          </h4>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <Label className="text-xs font-medium text-muted-foreground">
                Hospital
              </Label>
              <Select
                value={medicalBoard.hospital_name || DEFAULT_HOSPITALS[0].name}
                onValueChange={(v) => updateMutation.mutate({ hospital_name: v })}
                disabled={!canEdit}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Select Hospital" />
                </SelectTrigger>
                <SelectContent>
                  {DEFAULT_HOSPITALS.map((h) => (
                    <SelectItem key={h.name} value={h.name}>{h.name}</SelectItem>
                  ))}
                  <SelectItem value="other">Other</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div>
              <Label className="text-xs font-medium text-muted-foreground">
                Examination Date
              </Label>
              <Input
                type="date"
                value={medicalBoard.exam_date || ''}
                onChange={(e) => updateMutation.mutate({ exam_date: e.target.value })}
                disabled={!canEdit}
                className="h-9 text-xs"
              />
            </div>

            <div>
              <Label className="text-xs font-medium text-muted-foreground">
                Reporting Time
              </Label>
              <Input
                type="time"
                value={medicalBoard.reporting_time || '08:30'}
                onChange={(e) => updateMutation.mutate({ reporting_time: e.target.value })}
                disabled={!canEdit}
                className="h-9 text-xs"
              />
            </div>

            <div>
              <Label className="text-xs font-medium text-muted-foreground">
                Fitness Standard
              </Label>
              <Select
                value={medicalBoard.fitness_standard || 'A-1'}
                onValueChange={(v) => updateMutation.mutate({ fitness_standard: v })}
                disabled={!canEdit}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Select Standard" />
                </SelectTrigger>
                <SelectContent>
                  {MEDICAL_STANDARDS.map((s) => (
                    <SelectItem key={s.value} value={s.value}>{s.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="sm:col-span-2">
              <Label className="text-xs font-medium text-muted-foreground">
                Board Schedule Note
              </Label>
              <Input
                value={medicalBoard.board_schedule_note || 'Tuesdays & Thursdays (09:00 AM)'}
                onChange={(e) => updateMutation.mutate({ board_schedule_note: e.target.value })}
                disabled={!canEdit}
                placeholder="Tuesdays & Thursdays (09:00 AM)"
                className="h-9 text-xs"
              />
            </div>

            <div className="sm:col-span-2">
              <Label className="text-xs font-medium text-muted-foreground">
                Call Slip Reference No.
              </Label>
              <Input
                value={medicalBoard.slip_ref_no || ''}
                onChange={(e) => updateMutation.mutate({ slip_ref_no: e.target.value })}
                disabled={!canEdit}
                placeholder="e.g., MED-2024-001"
                className="h-9 text-xs"
              />
            </div>
          </div>

          {canSchedule && (
            <div className="pt-2 border-t border-border/50">
              <Button
                variant={medicalBoard.medical_status === 'SCHEDULED' ? 'secondary' : 'outline'}
                className="w-full gap-2"
                onClick={() => handleStatusChange('SCHEDULED')}
                disabled={!canEdit}
              >
                <Calendar className="h-4 w-4" />
                <span>
                  {medicalBoard.medical_status === 'SCHEDULED' ? 'Scheduled' : 'Mark as Scheduled'}
                </span>
              </Button>
            </div>
          )}
        </div>

        {/* Form-O Upload Section */}
        <div className="rounded-xl border border-border/60 bg-muted/20 p-4 space-y-4">
          <h4 className="text-xs font-bold text-foreground flex items-center gap-2">
            <FileText className="h-4 w-4 text-success-600" />
            Form-O: Medical Fitness Certificate
          </h4>

          <p className="text-xs text-muted-foreground">
            Upload the scanned Form-O Medical Fitness Certificate signed by the Medical Board.
          </p>

          <div className="space-y-3">
            <DocumentUploader
              checklist_item_key="form_o_upload"
              label="Form-O Certificate"
              mode="single"
              entity_type={CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION}
              entity_id={applicationId}
              module="EMPLOYMENT_APP"
              tag="MEDICAL_FITNESS_CERTIFICATE"
              tags={['FORM_O', 'MEDICAL_FITNESS']}
              accept=".pdf"
              maxSizeMb={10}
              disabled={!canUploadFormO || hasFormO}
              onChange={handleFormOUpload}
            />

            {hasFormO && (
              <div className="rounded-lg border border-success-300 bg-success-50/50 p-3 dark:bg-success-950/30 dark:border-success-800">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <CheckCircle2 className="h-5 w-5 text-success-600" />
                    <span className="font-medium text-success-800 dark:text-success-200">
                      Form-O Uploaded
                    </span>
                  </div>
                  <Badge variant="success" className="text-xs">
                    Verified
                  </Badge>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Medical Result Section */}
        <div className="rounded-xl border border-border/60 bg-muted/20 p-4 space-y-4">
          <h4 className="text-xs font-bold text-foreground flex items-center gap-2">
            <Stethoscope className="h-4 w-4 text-brand" />
            Medical Board Result
          </h4>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {(['SCHEDULED', 'FIT', 'UNFIT', 'DEFERRED'] as const).map((status) => {
              const config = STATUS_CONFIG[status]
              const isActive = currentStatus === status
              return (
                <Button
                  key={status}
                  variant={isActive ? 'default' : 'outline'}
                  className={cn('h-10 gap-2', config.color)}
                  onClick={() => handleStatusChange(status)}
                  disabled={!canEdit || !hasFormO}
                >
                  <config.icon className="h-4 w-4" />
                  {config.label}
                </Button>
              )
            })}
          </div>

          {medicalBoard.restrictions && (
            <div>
              <Label className="text-xs font-medium text-muted-foreground">
                Restrictions / Remarks
              </Label>
              <Input
                value={medicalBoard.restrictions}
                onChange={(e) => updateMutation.mutate({ restrictions: e.target.value })}
                disabled={!canEdit}
                placeholder="e.g., Surface duties only, No underground work"
                className="h-9 text-xs"
              />
            </div>
          )}

          <div>
            <Label className="text-xs font-medium text-muted-foreground">
              Board Members
            </Label>
            <Input
              value={medicalBoard.board_members?.join(', ') || ''}
              onChange={(e) => updateMutation.mutate({ board_members: e.target.value.split(',').map(s => s.trim()) })}
              disabled={!canEdit}
              placeholder="Dr. A, Dr. B, Dr. C"
              className="h-9 text-xs"
            />
          </div>
        </div>

        {/* Action Buttons */}
        <div className="flex flex-col sm:flex-row gap-3 pt-2 border-t border-border/50">
          {isFit && canEdit && (
            <Button
              className="w-full sm:w-auto bg-success-600 hover:bg-success-700 text-white gap-2 font-semibold shadow-xs"
              onClick={() => {
                // The appointment action is handled by the main EmploymentView
                // This panel just ensures medical data is ready
              }}
            >
              <Award className="h-4 w-4" />
              Ready for Appointment
            </Button>
          )}

          {!hasFormO && canUploadFormO && (
            <Alert className="border-warning-300 bg-warning-50/60 dark:border-warning-800 dark:bg-warning-950/20">
              <AlertCircle className="h-4 w-4 text-warning-600" />
              <AlertDescription className="text-xs text-warning-800 dark:text-warning-300">
                Upload Form-O to proceed with appointment.
              </AlertDescription>
            </Alert>
          )}
        </div>
      </div>
    </SectionCard>
  )
}