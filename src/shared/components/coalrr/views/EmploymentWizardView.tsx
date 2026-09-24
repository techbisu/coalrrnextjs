'use client'

import * as React from 'react'
import { useForm, Controller } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import {
  FormVSchema,
  FormVISchema,
  type FormVInput,
  type FormVIInput,
} from '@/shared/schemas/employment-application.schema'
import {
  Form,
  FormField,
  FormItem,
  FormLabel,
  FormControl,
  FormMessage,
  FormDescription,
} from '@/shared/components/ui/form'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { SectionCard, StateBadge, StatusTimeline, DocumentUploader } from '@/shared/components/coalrr'
import type { TimelineNode } from '@/shared/components/coalrr'
import { formatNumber, timeAgo } from '@/lib/utils/formatters'
import { useAuth } from '@/authorization/providers/AuthProvider'
import { useUiState } from '@/providers/UiStateProvider'
import { Button } from '@/shared/components/ui/button'
import { BackButton } from '@/shared/components/ui/back-button'
import { Input } from '@/shared/components/ui/input'
import { Label } from '@/shared/components/ui/label'
import { Badge } from '@/shared/components/ui/badge'
import { format } from 'date-fns'
import { DatePicker } from '@/shared/components/ui/date-picker'
import { Progress } from '@/shared/components/ui/progress'
import { Alert, AlertDescription } from '@/shared/components/ui/alert'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/shared/components/ui/select'
import { Checkbox } from '@/shared/components/ui/checkbox'
import { Separator } from '@/shared/components/ui/separator'
import { toast } from 'sonner'
import {
  Briefcase, CheckCircle2, Clock, AlertCircle, Loader2, ArrowLeft, ArrowRight,
  ShieldCheck, Upload, Users, FileText,
} from 'lucide-react'
import { useAppTranslation } from '@/localization/hooks/useAppTranslation'

// ─── Types ───────────────────────────────────────────────────────────────────

interface nominee_pool {
  id: string
  projectName: string
  nominee_name: string
  nominee_pan_hash?: string
  nominee_pan_last4?: string
  pooled_acreage: string
  threshold: string
  hasCrossedThreshold: boolean
  remainingToThreshold: string
  contributionCount: number
  exception_flags: string | null
  state: string
}

interface employment_application {
  id: string
  application_code: string
  pool_id: string
  projectName: string
  nominee_name: string
  state: string
  bioData?: string | null
  form_v_data?: Record<string, unknown> | null
  form_vi_data?: Record<string, unknown> | null
  selfDeclarationConfirmed?: boolean
  submitted_at: string | null
  transparency_window_ends_at: string | null
  hqApprovedAt: string | null
  entry_ts: string
  updt_ts: string
}

// ─── API helpers ─────────────────────────────────────────────────────────────

async function fetchPools(): Promise<nominee_pool[]> {
  const r = await fetch('/api/nominee-pools')
  if (!r.ok) throw new Error('Failed to load nominee pools')
  return r.json()
}

async function fetchPoolDetail(id: string): Promise<nominee_pool> {
  const r = await fetch(`/api/nominee-pools/${id}`)
  if (!r.ok) throw new Error('Failed to load pool detail')
  return r.json()
}

async function createDraftApplication(pool_id: string): Promise<employment_application> {
  const r = await fetch('/api/employment/apply', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ pool_id }),
  })
  const data = await r.json()
  if (!r.ok) throw new Error(data.error ?? 'Failed to create draft application')
  return data
}

async function updateApplication(
  id: string,
  payload: Record<string, unknown>,
): Promise<employment_application> {
  const r = await fetch(`/api/employment/${id}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })
  const data = await r.json()
  if (!r.ok) throw new Error(data.error ?? 'Failed to update application')
  return data
}

async function fetchApplication(id: string): Promise<employment_application> {
  const r = await fetch(`/api/employment/${id}`)
  if (!r.ok) throw new Error('Failed to load application')
  return r.json()
}

// ─── Constants ───────────────────────────────────────────────────────────────

const EMPLOYMENT_THRESHOLD = 2.0

const EDUCATION_OPTIONS = [
  { value: 'none', label: 'None' },
  { value: 'matric', label: 'Matric' },
  { value: 'intermediate', label: 'Intermediate' },
  { value: 'graduate', label: 'Graduate' },
  { value: 'post_graduate', label: 'Post-Graduate' },
]

const GENDER_OPTIONS = [
  { value: 'male', label: 'Male' },
  { value: 'female', label: 'Female' },
  { value: 'other', label: 'Other' },
]

const DOCUMENT_CHECKLIST = [
  { key: 'EDU_CERT', label: 'Education Certificate', required: true },
  { key: 'IDENTITY_PROOF', label: 'Identity Proof (PAN / EPIC / Passport)', required: true },
  { key: 'ADDRESS_PROOF', label: 'Address Proof', required: true },
  { key: 'PASSPORT_PHOTO', label: 'Passport Photo', required: true },
] as const

const WIZARD_STEPS = [
  { key: 'pool-select', title: 'Pool Selection', description: 'Choose nominee pool', icon: Users },
  { key: 'eligibility', title: 'Eligibility', description: 'PUB-M10-01', icon: ShieldCheck },
  { key: 'form-vi', title: 'Form-V/VI', description: 'PUB-M10-02', icon: FileText },
  { key: 'documents', title: 'Documents', description: 'PUB-M10-03', icon: Upload },
  { key: 'status', title: 'Status', description: 'PUB-M10-04', icon: Briefcase },
] as const

// ─── Helpers ─────────────────────────────────────────────────────────────────

function buildTimelineNodes(app: employment_application, exception_flags: Record<string, unknown> | null): TimelineNode[] {
  const nodes: TimelineNode[] = [
    {
      state: 'Submitted',
      label: 'Application Submitted',
      status: ['Submitted', 'MathVerification', 'CL4Checklist', 'HQApproval', 'TransparencyWindow', 'AppointmentLetter'].includes(app.state) ? 'done' : 'pending',
      timestamp: app.submitted_at ?? undefined,
    },
    {
      state: 'MathVerification',
      label: 'Math Engine Verification',
      status: ['MathVerification', 'CL4Checklist', 'HQApproval', 'TransparencyWindow', 'AppointmentLetter'].includes(app.state) ? 'done' : app.state === 'Submitted' ? 'current' : 'pending',
      actor: 'System',
    },
    {
      state: 'CL4Checklist',
      label: 'CL-4 Checklist',
      status: ['CL4Checklist', 'HQApproval', 'TransparencyWindow', 'AppointmentLetter'].includes(app.state) ? 'done' : app.state === 'MathVerification' ? 'current' : 'pending',
      actor: 'CL-4 Officer',
    },
    {
      state: 'HQApproval',
      label: 'HQ Approval',
      status: ['HQApproval', 'TransparencyWindow', 'AppointmentLetter'].includes(app.state) ? 'done' : app.state === 'CL4Checklist' ? 'current' : 'pending',
      actor: 'HQ Manager',
      timestamp: app.hqApprovedAt ?? undefined,
    },
    {
      state: 'TransparencyWindow',
      label: 'Transparency Window (21 days)',
      status: ['TransparencyWindow', 'AppointmentLetter'].includes(app.state) ? (app.state === 'TransparencyWindow' ? 'current' : 'done') : app.state === 'HQApproval' ? 'current' : 'pending',
      timestamp: app.transparency_window_ends_at ?? undefined,
    },
    {
      state: 'AppointmentLetter',
      label: 'Appointment Letter',
      status: app.state === 'AppointmentLetter' ? 'current' : 'pending',
    },
  ]

  // Insert conditional branch node for female nominee counseling (Form-XXIII)
  if (exception_flags?.femaleNomineeCounseling) {
    nodes.splice(4, 0, {
      state: 'FormXXIII_Counseling',
      label: 'Form-XXIII Female Counseling',
      status: 'done',
      isBranch: true,
      note: 'Conditional exception — female nominee counseling completed',
    })
  }

  return nodes
}

function daysRemaining(endIso: string): number {
  return Math.ceil((new Date(endIso).getTime() - Date.now()) / 86400000)
}

// ─── Component ───────────────────────────────────────────────────────────────

export function EmploymentWizardView() {
  const t = useAppTranslation('employment_wizard')
  const qc = useQueryClient()
  const { user } = useAuth()

  // Wizard state
  const [step, setStep] = React.useState(0)
  const [maxVisited, setMaxVisited] = React.useState(0)
  const [selectedPoolId, setSelectedPoolId] = React.useState<string | null>(null)
  const [applicationId, setApplicationId] = React.useState<string | null>(null)
  const [submitting, setSubmitting] = React.useState(false)

  // React Hook Form for Form-V with strict zodResolver, mode onTouched, reValidateMode onChange
  const form = useForm<FormVInput>({
    resolver: zodResolver(FormVSchema),
    mode: 'onTouched',
    reValidateMode: 'onChange',
    defaultValues: {
      nominee_name: '',
      nominee_gender: 'M',
      nominee_dob: '',
      nominee_education: 'matric',
      nominee_pan: '',
      nominee_address: '',
      nominee_phone: '',
      technical_skills: '',
      work_experience: '',
      nominee_category: 'General',
      medical_fitness: true,
    },
  })

  // Form-VI declaration state
  const [declaration, setDeclaration] = React.useState<FormVIInput>({
    relationship_with_landloser: 'Self',
    never_employed_declaration: false,
    xor_acknowledgment: false,
  })

  // Upload state (step 3)
  const [uploadedDocs, setUploadedDocs] = React.useState<Record<string, Array<{ file_name: string; file_size_kb: number; mime_type: string; virus_scan_status: 'clean' | 'scanning'; uploadedAt: string }>>>({})

  // ── Queries ──

  const { data: pools, isLoading: poolsLoading, error: poolsError } = useQuery({
    queryKey: ['nominee-pools'],
    queryFn: fetchPools,
  })

  const { data: poolDetail, isLoading: poolLoading } = useQuery({
    queryKey: ['nominee-pools', selectedPoolId],
    queryFn: () => fetchPoolDetail(selectedPoolId!),
    enabled: !!selectedPoolId,
  })

  // Prefill nominee data from pool when loaded
  React.useEffect(() => {
    if (poolDetail) {
      if (poolDetail.nominee_name) {
        form.setValue('nominee_name', poolDetail.nominee_name, { shouldValidate: true })
      }
    }
  }, [poolDetail, form])

  const { data: application, isLoading: appLoading } = useQuery({
    queryKey: ['employment-application', applicationId],
    queryFn: () => fetchApplication(applicationId!),
    enabled: !!applicationId,
  })

  // ── Mutations ──

  const createAppMutation = useMutation({
    mutationFn: (pool_id: string) => createDraftApplication(pool_id),
    onSuccess: (app) => {
      setApplicationId(app.id)
      toast.success(t('draft_created'), {
        description: `${t('reference_label')}: ${app.application_code}`,
      })
      qc.invalidateQueries({ queryKey: ['nominee-pools'] })
      qc.invalidateQueries({ queryKey: ['employment-application'] })
    },
    onError: (e: Error) => toast.error(t('create_failed'), { description: e.message }),
  })

  const saveBioDataMutation = useMutation({
    mutationFn: (appId: string) => {
      const v = form.getValues()
      return updateApplication(appId, {
        form_v_data: v,
        form_vi_data: declaration,
        nominee_name: v.nominee_name,
        nominee_gender: v.nominee_gender,
        nominee_dob: v.nominee_dob,
        nominee_education: v.nominee_education,
        nominee_pan: v.nominee_pan,
        nominee_address: v.nominee_address,
        nominee_phone: v.nominee_phone,
        nominee_category: v.nominee_category,
        bioData: JSON.stringify(v),
        selfDeclarationConfirmed: declaration.never_employed_declaration && declaration.xor_acknowledgment,
      })
    },
    onSuccess: () => {
      toast.success(t('bio_saved'), { description: t('bio_saved_desc') })
      qc.invalidateQueries({ queryKey: ['employment-application'] })
    },
    onError: (e: Error) => toast.error(t('save_failed'), { description: e.message }),
  })

  const submitApplicationMutation = useMutation({
    mutationFn: (appId: string) => {
      const v = form.getValues()
      return updateApplication(appId, {
        form_v_data: v,
        form_vi_data: declaration,
        nominee_name: v.nominee_name,
        nominee_gender: v.nominee_gender,
        nominee_dob: v.nominee_dob,
        nominee_education: v.nominee_education,
        nominee_pan: v.nominee_pan,
        nominee_address: v.nominee_address,
        nominee_phone: v.nominee_phone,
        nominee_category: v.nominee_category,
        bioData: JSON.stringify(v),
        selfDeclarationConfirmed: true,
        state: 'FORM_V_SUBMITTED',
      })
    },
    onSuccess: (app) => {
      toast.success(t('submitted_toast', { code: app.application_code }), {
        description: t('submitted_toast_desc'),
      })
      qc.invalidateQueries({ queryKey: ['employment-application'] })
      qc.invalidateQueries({ queryKey: ['nominee-pools'] })
      qc.invalidateQueries({ queryKey: ['dashboard'] })
      handleStepChange(4)
    },
    onError: (e: Error) => toast.error(t('submission_failed'), { description: e.message }),
    onSettled: () => setSubmitting(false),
  })

  // ── Handlers ──

  const handleStepChange = React.useCallback((next: number) => {
    setStep(next)
    setMaxVisited((m) => Math.max(m, next))
    toast.info(t('step_auto_saved'), { description: t('draft_persisted', { step: next + 1 }) })
  }, [t])

  const handlePoolSelect = React.useCallback((pool_id: string, hasCrossed: boolean) => {
    if (!hasCrossed) {
      toast.warning(t('threshold_not_met'), {
        description: t('threshold_not_met_desc'),
      })
      return
    }
    setSelectedPoolId(pool_id)
    handleStepChange(1)
  }, [handleStepChange, t])

  const handleStartApplication = React.useCallback(() => {
    if (!selectedPoolId) return
    createAppMutation.mutate(selectedPoolId)
  }, [selectedPoolId, createAppMutation])

  const handleBioDataNext = React.useCallback(() => {
    if (!applicationId) return
    saveBioDataMutation.mutate(applicationId)
    handleStepChange(3)
  }, [applicationId, saveBioDataMutation, handleStepChange])

  const handleDocUpload = React.useCallback((docKey: string, docs: any | any[]) => {
    setUploadedDocs((prev) => ({
      ...prev,
      [docKey]: [
        ...(prev[docKey] ?? []),
        ...(Array.isArray(docs) ? docs : [docs]),
      ],
    }))
  }, [])

  const handleDocRemove = React.useCallback((docKey: string, file_name: string) => {
    setUploadedDocs((prev) => ({
      ...prev,
      [docKey]: (prev[docKey] ?? []).filter((d) => d.file_name !== file_name),
    }))
  }, [])

  const handleSubmit = React.useCallback(() => {
    if (!applicationId) return
    setSubmitting(true)
    submitApplicationMutation.mutate(applicationId)
  }, [applicationId, submitApplicationMutation])

  // If draft was created, advance to step 2
  React.useEffect(() => {
    if (createAppMutation.isSuccess && applicationId && step === 1) {
      handleStepChange(2)
    }
  }, [createAppMutation.isSuccess, applicationId, step, handleStepChange])

  // ── Derived state ──

  const pooled_acreage = poolDetail ? Number(poolDetail.pooled_acreage) || 0 : 0
  const thresholdPct = Math.min(100, (pooled_acreage / EMPLOYMENT_THRESHOLD) * 100)
  const thresholdMet = pooled_acreage >= EMPLOYMENT_THRESHOLD
  const hasExceptionFemale = poolDetail?.exception_flags
    ? JSON.parse(poolDetail.exception_flags)?.femaleNomineeCounseling === true
    : false

  const isSubmitted = application?.state === 'Submitted' ||
    application?.state === 'FORM_V_SUBMITTED' ||
    ['MathVerification', 'CL4Checklist', 'HQApproval', 'TransparencyWindow', 'AppointmentLetter', 'UNIT_VERIFICATION', 'AREA_VERIFICATION', 'HQ_SCREENING', 'WEBSITE_PUBLICATION', 'APPOINTED'].includes(application?.state ?? '')
  const allRequiredDocsUploaded = DOCUMENT_CHECKLIST.every(
    (d) => !(d as any).required || (uploadedDocs[d.key]?.length ?? 0) > 0,
  )

  const formValid = form.formState.isValid
  const declarationValid = declaration.never_employed_declaration && declaration.xor_acknowledgment && declaration.relationship_with_landloser.trim() !== ''

  // Navigation guards per step
  const canNext = React.useMemo(() => {
    switch (step) {
      case 0: return false // Pool selection uses its own buttons
      case 1: return createAppMutation.isSuccess
      case 2: return formValid && declarationValid
      case 3: return allRequiredDocsUploaded
      case 4: return false // Last step
      default: return false
    }
  }, [step, createAppMutation.isSuccess, formValid, declarationValid, allRequiredDocsUploaded])

  const isLastStep = step === WIZARD_STEPS.length - 1

  const onStepChange = React.useCallback(
    (next: number) => {
      if (next <= maxVisited) handleStepChange(next)
    },
    [maxVisited, handleStepChange],
  )

  const handleNext = React.useCallback(async () => {
    if (step === 1 && !createAppMutation.isSuccess && selectedPoolId) {
      handleStartApplication()
      return
    }
    if (step === 2) {
      const isFormValid = await form.trigger()
      if (!isFormValid || !declarationValid) {
        toast.warning(t('formvi.fix_validation_errors', 'Please correct the validation errors before proceeding'))
        return
      }
      handleBioDataNext()
      return
    }
    if (step === 3) {
      handleSubmit()
      return
    }
    if (canNext && step < WIZARD_STEPS.length - 1) {
      handleStepChange(step + 1)
    }
  }, [step, canNext, selectedPoolId, createAppMutation.isSuccess, handleStartApplication, handleBioDataNext, handleSubmit, handleStepChange, form, declarationValid, t])

  // ─── Countdown widget ──
  // Derived active-flag (render-time, no effect needed for the "off" case).
  const isCountdownActive = Boolean(
    application?.transparency_window_ends_at && application.state === 'TransparencyWindow'
  )
  const [countdown, setCountdown] = React.useState<{ d: number; h: number; m: number; s: number } | null>(null)

  React.useEffect(() => {
    // Sync with an external system (the wall clock). All setState calls happen
    // inside the interval callback or its immediate fire-and-forget timeout —
    // never synchronously in the effect body (react-hooks/set-state-in-effect).
    if (!isCountdownActive || !application?.transparency_window_ends_at) {
      const t = setTimeout(() => setCountdown(null), 0)
      return () => clearTimeout(t)
    }
    const tick = () => {
      const diff = new Date(application.transparency_window_ends_at!).getTime() - Date.now()
      if (diff <= 0) {
        setCountdown({ d: 0, h: 0, m: 0, s: 0 })
        return
      }
      setCountdown({
        d: Math.floor(diff / 86400000),
        h: Math.floor((diff % 86400000) / 3600000),
        m: Math.floor((diff % 3600000) / 60000),
        s: Math.floor((diff % 60000) / 1000),
      })
    }
    const initial = setTimeout(tick, 0)
    const id = setInterval(tick, 1000)
    return () => {
      clearTimeout(initial)
      clearInterval(id)
    }
  }, [isCountdownActive, application?.transparency_window_ends_at])

  // ─── Render ────────────────────────────────────────────────────────────────

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-xl font-bold tracking-tight">{t('title')}</h2>
          <p className="text-sm text-muted-foreground">
            {t('subtitle')}
          </p>
        </div>
      </div>

      {/* Step Indicator (4 dots) */}
      <div className="rounded-lg border border-border/60 bg-card p-4">
        <div className="flex items-center justify-between gap-2">
          {WIZARD_STEPS.map((s, i) => {
            const Icon = s.icon
            const st = i < step ? 'complete' : i === step ? 'active' : 'pending'
            const clickable = i <= maxVisited
            return (
              <React.Fragment key={s.key}>
                <button
                  type="button"
                  disabled={!clickable}
                  onClick={() => clickable && onStepChange(i)}
                  className={`group flex flex-1 flex-col items-center gap-1.5 text-center transition ${clickable ? 'cursor-pointer' : 'cursor-default'}`}
                >
                  <span
                    className={`flex h-9 w-9 items-center justify-center rounded-full border-2 text-sm font-semibold transition ${
                      st === 'complete'
                        ? 'border-success bg-success-solid text-success-foreground'
                        : st === 'active'
                          ? 'border-warning bg-warning-soft0 text-white ring-4 ring-brand-ring dark:ring-brand-ring'
                          : 'border-border bg-background text-muted-foreground'
                    }`}
                  >
                    {st === 'complete' ? <CheckCircle2 className="h-4 w-4" /> : Icon ? <Icon className="h-4 w-4" /> : i + 1}
                  </span>
                  <span className={`hidden text-xs font-medium sm:block ${st === 'active' ? 'text-foreground' : 'text-muted-foreground'}`}>
                    {t(`wstep.${s.key}`, s.title)}
                  </span>
                </button>
                {i < WIZARD_STEPS.length - 1 && (
                  <div className={`h-0.5 flex-1 rounded-full transition ${i < step ? 'bg-success-soft400' : 'bg-border'}`} />
                )}
              </React.Fragment>
            )
          })}
        </div>
        <div className="mt-3 text-center text-xs text-muted-foreground sm:hidden">
          {t('step_of', { current: step + 1, total: WIZARD_STEPS.length })}:{' '}
          <span className="font-medium text-foreground">{t(`wstep.${WIZARD_STEPS[step].key}`, WIZARD_STEPS[step].title)}</span>
        </div>
      </div>

      {/* ── Step Content ── */}
      <div className="min-h-[320px]">
        {/* ─── Step 0: Pool Selection ─── */}
        {step === 0 && (
          <PoolSelectionStep
            pools={pools}
            isLoading={poolsLoading}
            error={poolsError}
            onSelect={handlePoolSelect}
          />
        )}

        {/* ─── Step 1: Eligibility Check (PUB-M10-01) ─── */}
        {step === 1 && (
          <EligibilityStep
            pool={poolDetail}
            isLoading={poolLoading}
            pooled_acreage={pooled_acreage}
            thresholdPct={thresholdPct}
            thresholdMet={thresholdMet}
            creating={createAppMutation.isPending}
            onStart={handleStartApplication}
            onBack={() => handleStepChange(0)}
          />
        )}

        {/* ─── Step 2: Form-V/VI Capture (PUB-M10-02) ─── */}
        {step === 2 && (
          <FormVICaptureStep
            form={form}
            declaration={declaration}
            onDeclarationChange={(field, val) => setDeclaration((prev) => ({ ...prev, [field]: val }))}
            saving={saveBioDataMutation.isPending}
          />
        )}

        {/* ─── Step 3: document Upload (PUB-M10-03) ─── */}
        {step === 3 && (
          <DocumentUploadStep
            uploadedDocs={uploadedDocs}
            onChange={handleDocUpload}
            onRemove={handleDocRemove}
            hasFemaleException={hasExceptionFemale}
          />
        )}

        {/* ─── Step 4: Status Tracker (PUB-M10-04) ─── */}
        {step === 4 && (
          <StatusTrackerStep
            application={application}
            isLoading={appLoading}
            exception_flags={poolDetail?.exception_flags ?? null}
            countdown={countdown}
          />
        )}
      </div>

      {/* ── Navigation Footer ── */}
      <div className="flex items-center justify-between gap-3 border-t border-border pt-4">
        <Button
          type="button"
          variant="outline"
          onClick={() => step > 0 && handleStepChange(step - 1)}
          disabled={step === 0}
        >
          <ArrowLeft className="h-4 w-4" />
          {t('back')}
        </Button>

        <div className="text-xs text-muted-foreground">
          {step + 1} / {WIZARD_STEPS.length}
        </div>

        {step === 3 ? (
          <Button
            type="button"
            onClick={handleSubmit}
            disabled={!allRequiredDocsUploaded || submitting || submitApplicationMutation.isPending}
            className="bg-brand hover:bg-brand/90"
          >
            {submitting || submitApplicationMutation.isPending ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <CheckCircle2 className="h-4 w-4" />
            )}
            {t('submit_application')}
          </Button>
        ) : step < WIZARD_STEPS.length - 1 && step > 0 ? (
          <Button
            type="button"
            onClick={handleNext}
            disabled={!canNext}
            className="bg-brand hover:bg-brand/90"
          >
            {step === 1 && createAppMutation.isPending ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : step === 2 && saveBioDataMutation.isPending ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : null}
            {step === 1 && !createAppMutation.isSuccess ? t('start_my_application') : t('next')}
            {step === 1 && !createAppMutation.isPending && <ArrowRight className="h-4 w-4" />}
          </Button>
        ) : step === 0 ? (
          <div />
        ) : null}
      </div>
    </div>
  )
}

// ─── Step 0: Pool Selection ──────────────────────────────────────────────────

function PoolSelectionStep({
  pools,
  isLoading,
  error,
  onSelect,
}: {
  pools: nominee_pool[] | undefined
  isLoading: boolean
  error: Error | null
  onSelect: (pool_id: string, hasCrossed: boolean) => void
}) {
  const t = useAppTranslation('employment_wizard')
  if (isLoading) {
    return (
      <div className="flex flex-col items-center justify-center gap-3 py-12">
        <Loader2 className="h-8 w-8 animate-spin text-brand" />
        <p className="text-sm text-muted-foreground">{t('pool.loading')}</p>
      </div>
    )
  }

  if (error) {
    return (
      <Alert variant="destructive" className="border-destructive bg-destructive-soft dark:bg-destructive-soft">
        <AlertCircle className="h-4 w-4 text-destructive" />
        <AlertDescription className="text-destructive-soft-foreground dark:text-destructive-soft-foreground">
          {t('pool.load_failed')}: {error.message}
        </AlertDescription>
      </Alert>
    )
  }

  if (!pools || pools.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center gap-3 py-12">
        <Users className="h-10 w-10 text-muted-foreground/40" />
        <p className="text-sm font-medium text-muted-foreground">{t('pool.none_found')}</p>
        <p className="text-xs text-muted-foreground/70">
          {t('pool.none_found_hint')}
        </p>
      </div>
    )
  }

  return (
    <div className="space-y-4">
      <SectionCard
        title={t('pool.select_title')}
        icon={Users}
        description={t('pool.select_desc')}
      >
        <div className="space-y-3">
          {pools.map((pool) => {
            const pooled = Number(pool.pooled_acreage) || 0
            const pct = Math.min(100, (pooled / EMPLOYMENT_THRESHOLD) * 100)
            const met = pool.hasCrossedThreshold

            return (
              <div
                key={pool.id}
                className="rounded-lg border border-border/60 bg-muted/20 p-4 transition hover:border-warning hover:bg-warning-soft/30 dark:hover:bg-warning-soft950/20"
              >
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <p className="truncate text-sm font-semibold">{pool.projectName}</p>
                      <StateBadge state={pool.state} />
                    </div>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      {t('pool.nominee')}: <span className="font-medium text-foreground">{pool.nominee_name}</span>
                      {' · '}{t('pool.contributions')}: {pool.contributionCount}
                    </p>
                    <div className="mt-2 space-y-1">
                      <div className="flex items-baseline justify-between text-xs">
                        <span className="text-muted-foreground">
                          {t('pool.pooled')}: <span className="font-mono font-semibold tabular-nums text-foreground">{formatNumber(pool.pooled_acreage, 4)}</span>{' '}
                          / {formatNumber(EMPLOYMENT_THRESHOLD, 4)} {t('pool.acres')}
                        </span>
                        <span className={`font-medium tabular-nums ${met ? 'text-success' : 'text-warning'}`}>{pct.toFixed(1)}%</span>
                      </div>
                      <Progress
                        value={pct}
                        className="h-2"
                        indicatorClassName={met ? 'bg-success/10' : 'bg-warning-soft0'}
                      />
                    </div>
                  </div>
                  <Button
                    onClick={() => onSelect(pool.id, met)}
                    disabled={!met}
                    className="bg-brand hover:bg-brand/90 shrink-0"
                  >
                    {met ? (
                      <>
                        <Briefcase className="h-4 w-4" />
                        {t('pool.apply')}
                      </>
                    ) : (
                      <>
                        <AlertCircle className="h-4 w-4" />
                        {t('pool.threshold_not_met')}
                      </>
                    )}
                  </Button>
                </div>
              </div>
            )
          })}
        </div>
      </SectionCard>
    </div>
  )
}

// ─── Step 1: Eligibility Check (PUB-M10-01) ──────────────────────────────────

function EligibilityStep({
  pool,
  isLoading,
  pooled_acreage,
  thresholdPct,
  thresholdMet,
  creating,
  onStart,
  onBack,
}: {
  pool: nominee_pool | undefined
  isLoading: boolean
  pooled_acreage: number
  thresholdPct: number
  thresholdMet: boolean
  creating: boolean
  onStart: () => void
  onBack: () => void
}) {
  const t = useAppTranslation('employment_wizard')
  if (isLoading) {
    return (
      <div className="flex flex-col items-center justify-center gap-3 py-12">
        <Loader2 className="h-8 w-8 animate-spin text-brand" />
        <p className="text-sm text-muted-foreground">{t('elig.loading')}</p>
      </div>
    )
  }

  if (!pool) {
    return (
      <Alert variant="destructive" className="border-destructive bg-destructive-soft dark:bg-destructive-soft">
        <AlertCircle className="h-4 w-4 text-destructive" />
        <AlertDescription className="text-destructive-soft-foreground dark:text-destructive-soft-foreground">
          {t('elig.pool_unavailable')}
        </AlertDescription>
      </Alert>
    )
  }

  return (
    <div className="space-y-4">
      <SectionCard
        title={t('elig.title')}
        icon={ShieldCheck}
        description={t('elig.desc')}
      >
        <div className="space-y-5">
          {/* Pool info */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <InfoTile label={t('elig.field_project')} value={pool.projectName} />
            <InfoTile label={t('elig.field_nominee')} value={pool.nominee_name} />
            <InfoTile label={t('elig.field_state')} value={pool.state} />
            <InfoTile label={t('elig.field_contributions')} value={String(pool.contributionCount)} />
          </div>

          <Separator />

          {/* Large progress bar */}
          <div className="space-y-3">
            <div className="flex items-baseline justify-between">
              <div>
                <p className="text-3xl font-bold tabular-nums">{formatNumber(pooled_acreage, 4)}</p>
                <p className="text-xs text-muted-foreground">
                  {t('elig.pooled_total')}: <span className="font-mono font-semibold">{formatNumber(pooled_acreage, 4)}</span>{' '}
                  / {formatNumber(EMPLOYMENT_THRESHOLD, 4)} {t('pool.acres')}
                </p>
              </div>
              <div className="text-right">
                <p className="text-sm text-muted-foreground">{t('elig.threshold')}</p>
                <p className="text-lg font-semibold tabular-nums">{formatNumber(EMPLOYMENT_THRESHOLD, 2)} {t('pool.unit_ac')}</p>
              </div>
            </div>

            <Progress
              value={thresholdPct}
              className="h-4"
              indicatorClassName={thresholdMet ? 'bg-success/10' : 'bg-warning-soft0'}
            />

            <div className="flex items-center justify-between text-xs">
              <span className={thresholdMet ? 'text-success-soft-foreground' : 'text-brand-foreground-strong'}>
                {thresholdMet ? (
                  <span className="flex items-center gap-1.5">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    ✓ {t('elig.crossed')}
                  </span>
                ) : (
                  <span className="flex items-center gap-1.5">
                    <AlertCircle className="h-3.5 w-3.5" />
                    ⚠ {t('elig.short', { value: formatNumber(EMPLOYMENT_THRESHOLD - pooled_acreage, 4) })}
                  </span>
                )}
              </span>
              <span className="font-medium tabular-nums">{thresholdPct.toFixed(1)}%</span>
            </div>
          </div>

          <Alert className="border-warning bg-warning-soft dark:bg-warning-soft">
            <ShieldCheck className="h-4 w-4 text-warning" />
            <AlertDescription className="text-warning-soft-foreground dark:text-warning-soft-foreground">
              <strong>{t('elig.defense_title')}:</strong> {t('elig.defense_desc')}
            </AlertDescription>
          </Alert>

          <div className="flex items-center justify-between">
            <BackButton variant="outline" onClick={onBack}>
              {t('elig.back_to_pools')}
            </BackButton>
            <Button
              onClick={onStart}
              disabled={!thresholdMet || creating}
              className="bg-brand hover:bg-brand/90"
            >
              {creating ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Briefcase className="h-4 w-4" />
              )}
              {t('start_my_application')}
            </Button>
          </div>
        </div>
      </SectionCard>
    </div>
  )
}

// ─── Step 2: Form-V/VI Capture (PUB-M10-02) ─────────────────────────────────

function FormVICaptureStep({
  form,
  declaration,
  onDeclarationChange,
  saving,
}: {
  form: any
  declaration: FormVIInput
  onDeclarationChange: (field: keyof FormVIInput, value: any) => void
  saving: boolean
}) {
  const t = useAppTranslation('employment_wizard')

  return (
    <div className="space-y-4">
      <SectionCard
        title={t('formvi.title', 'Form-V Nominee Biodata & Form-VI Undertaking')}
        icon={FileText}
        description={t('formvi.desc', 'PUB-M10-02: Statutory employment bio-data and family declarations')}
      >
        <Form {...form}>
          <div className="space-y-5">
            <Alert className="border-warning bg-warning-soft dark:bg-warning-soft">
              <AlertCircle className="h-4 w-4 text-warning" />
              <AlertDescription className="text-warning-soft-foreground dark:text-warning-soft-foreground">
                {t('formvi.mandatory_notice', 'All Form-V bio-data and Form-VI declarations are legally binding under the CBA Act / CIL R&R Policy.')}
              </AlertDescription>
            </Alert>

            {/* Row 1: Nominee Name + DOB */}
            <div className="grid gap-3 sm:grid-cols-2">
              <FormField
                control={form.control}
                name="nominee_name"
                render={({ field, fieldState }) => (
                  <FormItem className="space-y-1">
                    <FormLabel className="text-xs font-medium">{t('formvi.full_name', 'Full Name of Nominee')} *</FormLabel>
                    <FormControl>
                      <Input
                        placeholder={t('formvi.name_placeholder', 'Enter nominee full name')}
                        aria-invalid={!!fieldState.error}
                        {...field}
                      />
                    </FormControl>
                    <FormMessage className="min-h-[1.25rem] text-xs" />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="nominee_dob"
                render={({ field, fieldState }) => (
                  <FormItem className="space-y-1">
                    <FormLabel className="text-xs font-medium">{t('formvi.dob', 'Date of Birth (DOB)')} *</FormLabel>
                    <FormControl>
                      <DatePicker
                        value={field.value ? new Date(field.value) : undefined}
                        onChange={(date) => field.onChange(date ? format(date, 'yyyy-MM-dd') : '')}
                      />
                    </FormControl>
                    <FormMessage className="min-h-[1.25rem] text-xs" />
                  </FormItem>
                )}
              />
            </div>

            {/* Row 2: Gender + Category */}
            <div className="grid gap-3 sm:grid-cols-2">
              <FormField
                control={form.control}
                name="nominee_gender"
                render={({ field, fieldState }) => (
                  <FormItem className="space-y-1">
                    <FormLabel className="text-xs font-medium">{t('formvi.gender', 'Gender')} *</FormLabel>
                    <Select value={field.value} onValueChange={field.onChange}>
                      <FormControl>
                        <SelectTrigger className="w-full">
                          <SelectValue placeholder={t('formvi.select_gender', 'Select gender')} />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        <SelectItem value="M">Male</SelectItem>
                        <SelectItem value="F">Female</SelectItem>
                        <SelectItem value="T">Transgender</SelectItem>
                      </SelectContent>
                    </Select>
                    <FormMessage className="min-h-[1.25rem] text-xs" />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="nominee_category"
                render={({ field, fieldState }) => (
                  <FormItem className="space-y-1">
                    <FormLabel className="text-xs font-medium">{t('formvi.category', 'Social Category')} *</FormLabel>
                    <Select value={field.value} onValueChange={field.onChange}>
                      <FormControl>
                        <SelectTrigger className="w-full">
                          <SelectValue placeholder={t('formvi.select_category', 'Select category')} />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        <SelectItem value="General">General</SelectItem>
                        <SelectItem value="SC">Scheduled Caste (SC)</SelectItem>
                        <SelectItem value="ST">Scheduled Tribe (ST)</SelectItem>
                        <SelectItem value="OBC">Other Backward Class (OBC)</SelectItem>
                        <SelectItem value="EWS">Economically Weaker Section (EWS)</SelectItem>
                      </SelectContent>
                    </Select>
                    <FormMessage className="min-h-[1.25rem] text-xs" />
                  </FormItem>
                )}
              />
            </div>

            {/* Row 3: Education + PAN */}
            <div className="grid gap-3 sm:grid-cols-2">
              <FormField
                control={form.control}
                name="nominee_education"
                render={({ field, fieldState }) => (
                  <FormItem className="space-y-1">
                    <FormLabel className="text-xs font-medium">{t('formvi.education', 'Highest Qualification')} *</FormLabel>
                    <Select value={field.value} onValueChange={field.onChange}>
                      <FormControl>
                        <SelectTrigger className="w-full">
                          <SelectValue placeholder={t('formvi.select_education', 'Select qualification')} />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        {EDUCATION_OPTIONS.map((opt) => (
                          <SelectItem key={opt.value} value={opt.value}>
                            {opt.label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <FormMessage className="min-h-[1.25rem] text-xs" />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="nominee_pan"
                render={({ field, fieldState }) => (
                  <FormItem className="space-y-1">
                    <FormLabel className="text-xs font-medium">{t('formvi.pan', 'Nominee PAN (Sole Identity Key)')} *</FormLabel>
                    <FormControl>
                      <Input
                        placeholder="ABCDE1234F"
                        maxLength={10}
                        className="font-mono uppercase tracking-wider"
                        aria-invalid={!!fieldState.error}
                        value={field.value}
                        onChange={(e) => field.onChange(e.target.value.toUpperCase())}
                      />
                    </FormControl>
                    <FormMessage className="min-h-[1.25rem] text-xs" />
                  </FormItem>
                )}
              />
            </div>

            {/* Row 4: Phone + Address */}
            <div className="grid gap-3 sm:grid-cols-2">
              <FormField
                control={form.control}
                name="nominee_phone"
                render={({ field, fieldState }) => (
                  <FormItem className="space-y-1">
                    <FormLabel className="text-xs font-medium">{t('formvi.mobile', 'Mobile Number (10 digits)')} *</FormLabel>
                    <FormControl>
                      <Input
                        placeholder="9876543210"
                        maxLength={10}
                        className="font-mono"
                        aria-invalid={!!fieldState.error}
                        value={field.value}
                        onChange={(e) => field.onChange(e.target.value.replace(/\D/g, '').slice(0, 10))}
                      />
                    </FormControl>
                    <FormMessage className="min-h-[1.25rem] text-xs" />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="nominee_address"
                render={({ field, fieldState }) => (
                  <FormItem className="space-y-1">
                    <FormLabel className="text-xs font-medium">{t('formvi.address', 'Permanent Residential Address')} *</FormLabel>
                    <FormControl>
                      <Input
                        placeholder={t('formvi.address_placeholder', 'Village, Post, PS, District, PIN')}
                        aria-invalid={!!fieldState.error}
                        {...field}
                      />
                    </FormControl>
                    <FormMessage className="min-h-[1.25rem] text-xs" />
                  </FormItem>
                )}
              />
            </div>

            {/* Row 5: Technical Skills + Experience */}
            <div className="grid gap-3 sm:grid-cols-2">
              <FormField
                control={form.control}
                name="technical_skills"
                render={({ field, fieldState }) => (
                  <FormItem className="space-y-1">
                    <FormLabel className="text-xs font-medium">{t('formvi.technical_skills', 'Technical / Vocational Skills (ITI/Trade)')}</FormLabel>
                    <FormControl>
                      <Input
                        placeholder={t('formvi.skills_placeholder', 'e.g. Fitter, Welder, Electrician, Heavy Driver')}
                        {...field}
                      />
                    </FormControl>
                    <FormMessage className="min-h-[1.25rem] text-xs" />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="work_experience"
                render={({ field, fieldState }) => (
                  <FormItem className="space-y-1">
                    <FormLabel className="text-xs font-medium">{t('formvi.experience', 'Work Experience (Years / Role)')}</FormLabel>
                    <FormControl>
                      <Input
                        placeholder={t('formvi.exp_placeholder', 'e.g. 2 years apprentice at workshop')}
                        {...field}
                      />
                    </FormControl>
                    <FormMessage className="min-h-[1.25rem] text-xs" />
                  </FormItem>
                )}
              />
            </div>

            {/* Row 6: Medical Fitness */}
            <FormField
              control={form.control}
              name="medical_fitness"
              render={({ field }) => (
                <FormItem className="flex items-start gap-3 rounded-lg border border-border/60 bg-muted/20 p-3 space-y-0">
                  <FormControl>
                    <Checkbox
                      checked={field.value}
                      onCheckedChange={field.onChange}
                      className="mt-0.5"
                    />
                  </FormControl>
                  <div className="space-y-0.5 leading-none">
                    <FormLabel className="text-xs font-medium cursor-pointer">
                      {t('formvi.medical_fitness_title', 'Declaration of Medical Fitness')} *
                    </FormLabel>
                    <FormDescription className="text-xs text-muted-foreground">
                      {t('formvi.medical_fitness_desc', 'I declare that I am physically and mentally fit to undertake employment in mining / coal operations.')}
                    </FormDescription>
                  </div>
                </FormItem>
              )}
            />

            <Separator className="my-4" />

            {/* ─── Form-VI: Statutory Self-Declarations ─── */}
            <div className="space-y-4">
              <h4 className="text-sm font-semibold text-foreground flex items-center gap-1.5">
                <ShieldCheck className="h-4 w-4 text-warning" />
                {t('formvi.declaration_section_title', 'Form-VI: Statutory Relationship & Exclusivity Undertaking')}
              </h4>

              {/* Relationship with Landloser */}
              <div className="space-y-1">
                <Label className="text-xs font-medium text-muted-foreground">
                  {t('formvi.relationship_label', 'Relationship with Primary Landloser')} *
                </Label>
                <Select
                  value={declaration.relationship_with_landloser}
                  onValueChange={(val) => onDeclarationChange('relationship_with_landloser', val)}
                >
                  <SelectTrigger className="w-full sm:w-1/2">
                    <SelectValue placeholder="Select relationship" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="Self">Self (Landloser)</SelectItem>
                    <SelectItem value="Son">Son</SelectItem>
                    <SelectItem value="Daughter">Daughter</SelectItem>
                    <SelectItem value="Spouse">Spouse</SelectItem>
                    <SelectItem value="Brother">Brother</SelectItem>
                    <SelectItem value="Legal Heir">Legal Heir (Other)</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              {/* Never employed declaration */}
              <div className="flex items-start gap-3 rounded-lg border border-border/60 bg-muted/20 p-3">
                <Checkbox
                  id="never-employed"
                  checked={declaration.never_employed_declaration}
                  onCheckedChange={(checked) => onDeclarationChange('never_employed_declaration', checked === true)}
                  className="mt-0.5"
                />
                <Label htmlFor="never-employed" className="text-xs leading-relaxed font-normal cursor-pointer">
                  <strong>{t('formvi.never_employed_title', 'Never-Employed Undertaking: ')}</strong>
                  {t('formvi.never_employed_desc', 'I solemnly affirm that neither I nor any member of my dependent family has previously received or availed employment benefits against this acquired land schedule in ECL or any other CIL subsidiary.')}
                </Label>
              </div>

              {/* XOR Acknowledgment */}
              <div className="flex items-start gap-3 rounded-lg border border-border/60 bg-muted/20 p-3">
                <Checkbox
                  id="xor-acknowledgment"
                  checked={declaration.xor_acknowledgment}
                  onCheckedChange={(checked) => onDeclarationChange('xor_acknowledgment', checked === true)}
                  className="mt-0.5"
                />
                <Label htmlFor="xor-acknowledgment" className="text-xs leading-relaxed font-normal cursor-pointer">
                  <strong>{t('formvi.xor_title', 'Mutual Exclusivity (XOR) Acknowledgment: ')}</strong>
                  {t('formvi.xor_desc', 'I acknowledge that nomination for employment is mutually exclusive with lump-sum cash in lieu of employment / annuity. Upon job appointment, the corresponding acreage is consumed permanently.')}
                </Label>
              </div>
            </div>
          </div>
        </Form>
      </SectionCard>
    </div>
  )
}

// ─── Step 3: document Upload (PUB-M10-03) ────────────────────────────────────

function DocumentUploadStep({
  uploadedDocs,
  onChange,
  onRemove,
  hasFemaleException,
}: {
  uploadedDocs: Record<string, any[]>
  onChange: (docKey: string, docs: any | any[]) => void
  onRemove: (docKey: string, file_name: string) => void
  hasFemaleException: boolean
}) {
  const t = useAppTranslation('employment_wizard')
  const allDocs = hasFemaleException
    ? [...DOCUMENT_CHECKLIST, { key: 'FORM_XXIII_COUNSELING', label: t('docs.xxiii_label'), required: true }]
    : [...DOCUMENT_CHECKLIST]

  return (
    <div className="space-y-4">
      <SectionCard
        title={t('docs.title')}
        icon={Upload}
        description={t('docs.desc')}
      >
        <div className="space-y-4">
          <Alert className="border-warning bg-warning-soft dark:bg-warning-soft">
            <ShieldCheck className="h-4 w-4 text-warning" />
            <AlertDescription className="text-warning-soft-foreground dark:text-warning-soft-foreground">
              {t('docs.validation_notice')}
            </AlertDescription>
          </Alert>

          <div className="grid gap-4 sm:grid-cols-2">
            {allDocs.map((doc) => (
              <div
                key={doc.key}
                className="rounded-lg border border-border/60 bg-card p-3"
              >
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-sm font-medium">
                    {t(`docs.${doc.key}`, doc.label)}
                    {doc.required && <span className="ml-1 text-destructive">*</span>}
                  </span>
                  {(uploadedDocs[doc.key]?.length ?? 0) > 0 ? (
                    <Badge className="gap-1 border-success bg-success-soft text-xs text-success-soft-foreground hover:bg-success-soft">
                      <CheckCircle2 className="h-2.5 w-2.5" />
                      {t('docs.uploaded')}
                    </Badge>
                  ) : (
                    <Badge variant="outline" className="text-xs text-muted-foreground">
                      {t('docs.pending')}
                    </Badge>
                  )}
                </div>
                <DocumentUploader
                  checklist_item_key={doc.key}
                  label=""
                  mode="multiple"
                  documents={uploadedDocs[doc.key] ?? []}
                  onChange={(docs) => onChange(doc.key, docs)}
                  onRemove={(d) => onRemove(doc.key, d.file_name)}
                />
              </div>
            ))}
          </div>

          {hasFemaleException && (
            <Alert className="border-info bg-info-soft dark:bg-info-soft">
              <AlertCircle className="h-4 w-4 text-info" />
              <AlertDescription className="text-info-soft-foreground dark:text-info-soft-foreground">
                <strong>{t('docs.conditional_title')}:</strong> {t('docs.conditional_desc')}
              </AlertDescription>
            </Alert>
          )}

          <div className="rounded-md border border-border/60 bg-muted/30 px-3 py-2">
            <p className="text-xs text-muted-foreground">
              <strong>{t('docs.accepted_formats')}:</strong> {t('docs.format_detail')}
            </p>
          </div>
        </div>
      </SectionCard>
    </div>
  )
}

// ─── Step 4: Status Tracker (PUB-M10-04) ─────────────────────────────────────

function StatusTrackerStep({
  application,
  isLoading,
  exception_flags,
  countdown,
}: {
  application: employment_application | undefined
  isLoading: boolean
  exception_flags: string | null
  countdown: { d: number; h: number; m: number; s: number } | null
}) {
  const t = useAppTranslation('employment_wizard')
  if (isLoading) {
    return (
      <div className="flex flex-col items-center justify-center gap-3 py-12">
        <Loader2 className="h-8 w-8 animate-spin text-brand" />
        <p className="text-sm text-muted-foreground">{t('status.loading')}</p>
      </div>
    )
  }

  if (!application) {
    return (
      <div className="flex flex-col items-center justify-center gap-3 py-12">
        <Briefcase className="h-10 w-10 text-muted-foreground/40" />
        <p className="text-sm font-medium text-muted-foreground">{t('status.none_found')}</p>
        <p className="text-xs text-muted-foreground/70">
          {t('status.none_found_hint')}
        </p>
      </div>
    )
  }

  const flags = exception_flags ? JSON.parse(exception_flags) as Record<string, unknown> : null
  const timelineNodes = buildTimelineNodes(application, flags).map((n) => ({
    ...n,
    label: t(`tl.${n.state}`, n.label),
    actor: n.actor ? t(`actor.${n.actor}`, n.actor) : undefined,
    note: n.note ? t(`note.${n.state}`, n.note) : undefined,
  }))

  return (
    <div className="space-y-4">
      <SectionCard
        title={t('status.title')}
        icon={Briefcase}
        description={t('status.desc')}
      >
        <div className="space-y-4">
          {/* Application summary bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border/60 bg-muted/20 p-3">
            <div>
              <div className="flex items-center gap-2">
                <span className="font-mono text-sm font-semibold">{application.application_code}</span>
                <StateBadge state={application.state} />
              </div>
              <p className="mt-0.5 text-xs text-muted-foreground">
                {application.projectName} · {application.nominee_name}
                {application.submitted_at && (
                  <> · {t('status.submitted')} {timeAgo(application.submitted_at)}</>
                )}
              </p>
            </div>
            {application.submitted_at && (
              <div className="text-right">
                <p className="text-xs uppercase tracking-wide text-muted-foreground">{t('status.submitted_on')}</p>
                <p className="text-sm font-medium tabular-nums">
                  {new Date(application.submitted_at).toLocaleDateString('en-IN', {
                    day: '2-digit',
                    month: 'short',
                    year: 'numeric',
                  })}
                </p>
              </div>
            )}
          </div>

          {/* Countdown widget for Transparency Window */}
          {countdown && application.state === 'TransparencyWindow' && (
            <div className="rounded-lg border border-warning bg-warning-soft p-4 dark:bg-warning-soft/30">
              <div className="flex items-center gap-2 mb-3">
                <Clock className="h-4 w-4 text-warning" />
                <p className="text-sm font-semibold text-warning-soft-foreground dark:text-warning-soft-foreground">
                  {t('status.countdown_title')}
                </p>
              </div>
              <div className="grid grid-cols-2 gap-2 text-center sm:grid-cols-4">
                {[
                  { value: countdown.d, label: t('status.unit_days') },
                  { value: countdown.h, label: t('status.unit_hours') },
                  { value: countdown.m, label: t('status.unit_minutes') },
                  { value: countdown.s, label: t('status.unit_seconds') },
                ].map((unit) => (
                  <div key={unit.label} className="rounded-md border border-warning bg-card px-2 py-2 dark:border-warning dark:bg-warning-soft/50">
                    <p className="text-2xl font-bold tabular-nums text-warning-soft-foreground dark:text-warning-soft-foreground">
                      {String(unit.value).padStart(2, '0')}
                    </p>
                    <p className="text-xs uppercase tracking-wide text-warning/70">{unit.label}</p>
                  </div>
                ))}
              </div>
              <p className="mt-2 text-xs text-brand-foreground-strong/70">
                {t('status.window_ends')}:{' '}
                {application.transparency_window_ends_at
                  ? new Date(application.transparency_window_ends_at).toLocaleDateString('en-IN', {
                      day: '2-digit',
                      month: 'short',
                      year: 'numeric',
                    })
                  : '—'}
              </p>
            </div>
          )}

          {/* Timeline */}
          <StatusTimeline nodes={timelineNodes} maxheight={420} />

          {/* Exception flags note */}
          {flags && Object.keys(flags).length > 0 && (
            <>
              <Separator />
              <div className="rounded-md border border-border/60 bg-muted/30 px-3 py-2">
                <p className="mb-1.5 text-xs font-medium">{t('status.active_flags')}</p>
                <div className="flex flex-wrap gap-2">
                  {Object.entries(flags).map(([k, v]) => (
                    <Badge
                      key={k}
                      variant="outline"
                      className={
                        v
                          ? 'border-warning bg-warning-soft text-warning-soft-foreground'
                          : 'border-border bg-muted text-muted-foreground'
                      }
                    >
                      {k}: {v ? t('status.triggered') : t('status.na')}
                    </Badge>
                  ))}
                </div>
              </div>
            </>
          )}
        </div>
      </SectionCard>
    </div>
  )
}

// ─── Shared sub-components ───────────────────────────────────────────────────

function Field({
  label,
  hint,
  children,
}: {
  label: string
  hint?: string
  children: React.ReactNode
}) {
  return (
    <div className="space-y-1">
      <Label className="text-xs font-medium text-muted-foreground">{label}</Label>
      {children}
      {hint && <p className="text-xs text-muted-foreground/70">{hint}</p>}
    </div>
  )
}

function InfoTile({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-md border border-border/60 bg-muted/30 p-2.5">
      <p className="text-xs uppercase tracking-wide text-muted-foreground">{label}</p>
      <p className="mt-0.5 text-sm font-medium">{value}</p>
    </div>
  )
}
export default EmploymentWizardView

