'use client'

import React, { useState, useEffect, useRef } from 'react'
import { useForm, Controller } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import {
  CitizenEmploymentApplySchema,
  type CitizenEmploymentApplyInput,
} from '@/shared/schemas/employment-application.schema'
import { WizardShell, type WizardStep } from '@/shared/components/coalrr'
import { Button } from '@/shared/components/ui/button'
import { Input } from '@/shared/components/ui/input'
import { Label } from '@/shared/components/ui/label'
import { Badge } from '@/shared/components/ui/badge'
import { Checkbox } from '@/shared/components/ui/checkbox'
import { Switch } from '@/shared/components/ui/switch'
import { Textarea } from '@/shared/components/ui/textarea'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/shared/components/ui/select'
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/shared/components/ui/form'
import {
  User,
  FileCheck2,
  Users,
  ShieldCheck,
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Check,
  Lock,
  Building2,
  Briefcase,
  Phone,
  Calendar,
  MapPin,
  Loader2,
  Sparkles,
  Info,
  FileText,
  FileSignature,
  Eye,
  Download,
  UploadCloud,
  Maximize2,
  Minimize2,
  X,
} from 'lucide-react'
import { toast } from 'sonner'
import { cn } from '@/lib/utils'
import { formatFixedNumber, calculateAge } from '@/lib/utils/formatters'
import { Skeleton } from '@/shared/components/ui/skeleton'
import { employmentConfig } from '@/core/config/employment.config'
import { NomineeSubmissionSuccessDialog } from '@/shared/components/coalrr/employment/NomineeSubmissionSuccessDialog'

export interface ContributingPlotItem {
  contribution_id: string
  plot_no: string
  khatian_no: string
  mouza: string
  jl_no: string
  share_acres: number
  status: string
  landowner_name: string
}

export interface PrefillMeta {
  pool_id?: string
  proj_cd?: string
  project_name?: string
  pooled_acreage?: string
  is_paf?: boolean
  application_code?: string | null
  state?: string | null
  form_v?: any
  form_vi?: any
  contributing_plots?: ContributingPlotItem[]
  signed_form_a_doc_id?: string | null
}

export interface NomineeApplicationWizardViewProps {
  poolId?: string | null
  citizen?: {
    id?: string
    full_name?: string
    pan_last4?: string | null
    pan_number?: string | null
    pan_hash?: string | null
    kyc_status?: string | null
  }
  signedFormADocId?: string | null
  onBack?: () => void
  onSuccess?: (app?: any) => void
}

const wizardSteps: WizardStep[] = [
  {
    key: 'candidate_biodata',
    title: 'Candidate Bio-Data (Form-V)',
    description: 'Personal, demographic, and educational details',
    icon: User,
  },
  {
    key: 'declarations',
    title: 'Relationship & Declarations (Form-VI)',
    description: 'Statutory affirmations & contributing plots',
    icon: FileCheck2,
  },
  {
    key: 'witnesses',
    title: 'Employee Witnesses',
    description: 'Permanent ECL colliery employee witnesses',
    icon: Users,
  },
  {
    key: 'review',
    title: 'Review & Submit',
    description: 'Final verification & official intake submission',
    icon: ShieldCheck,
  },
]

export function NomineeApplicationWizardView({
  poolId,
  citizen,
  signedFormADocId,
  onBack,
  onSuccess,
}: NomineeApplicationWizardViewProps) {
  const [currentStep, setCurrentStep] = useState(0)
  const [maxVisitedStep, setMaxVisitedStep] = useState(0)
  const [isLoadingPrefill, setIsLoadingPrefill] = useState(false)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [prefillMeta, setPrefillMeta] = useState<PrefillMeta | null>(null)
  const [hasRelative, setHasRelative] = useState(false)
  const [previewDoc, setPreviewDoc] = useState<'form-v' | 'form-vi' | null>(null)
  const [isFullscreenPreview, setIsFullscreenPreview] = useState(false)
  const [submittedApp, setSubmittedApp] = useState<any | null>(null)
  const [showSuccessDialog, setShowSuccessDialog] = useState(false)
  const [showSignedDocUpload, setShowSignedDocUpload] = useState(false)
  const [isUploadingSignedDoc, setIsUploadingSignedDoc] = useState(false)
  const signedDocInputRef = useRef<HTMLInputElement>(null)

  const form = useForm<CitizenEmploymentApplyInput>({
    resolver: zodResolver(CitizenEmploymentApplySchema),
    mode: 'onTouched',
    reValidateMode: 'onChange',
    defaultValues: {
      pool_id: poolId || '',
      form_v: {
        nominee_name: citizen?.full_name || '',
        nominee_father_name: '',
        nominee_gender: 'M',
        nominee_dob: '',
        nominee_category: 'General',
        nominee_education: '',
        technical_skills: '',
        work_experience: '',
        identification_mark_1: '',
        identification_mark_2: '',
        voter_epic: '',
        nominee_pan: citizen?.pan_number || '',
        nominee_address: '',
        nominee_phone: '',
        marital_status: 'Single',
        relative_ecl_employee: null,
        medical_fitness: true,
      },
      form_vi: {
        relationship_with_landloser: '',
        never_employed_declaration: false,
        xor_acknowledgment: false,
        witness_1: null,
        witness_2: null,
      },
    },
  })

  // Auto-population logic on component mount or poolId change
  useEffect(() => {
    if (!poolId) return

    let isMounted = true
    setIsLoadingPrefill(true)

    fetch(`/api/citizen/employment/apply?pool_id=${encodeURIComponent(poolId)}`)
      .then((res) => {
        if (!res.ok) {
          return res.json().then((err) => Promise.reject(new Error(err.error || 'Failed to fetch candidate profile')))
        }
        return res.json()
      })
      .then((data) => {
        if (!isMounted) return
        if (data.success && data.prefill_data) {
          const d = data.prefill_data
          setPrefillMeta(d)

          const formV = d.form_v || {}
          const formVI = d.form_vi || {}

          const pan = formV.nominee_pan || citizen?.pan_number || ''
          const relative = formV.relative_ecl_employee
          if (relative && (relative.name || relative.designation)) {
            setHasRelative(true)
          }

          form.reset({
            pool_id: d.pool_id || poolId,
            form_v: {
              nominee_name: formV.nominee_name || citizen?.full_name || '',
              nominee_father_name: formV.nominee_father_name || '',
              nominee_gender: formV.nominee_gender || 'M',
              nominee_dob: formV.nominee_dob || '',
              nominee_category: formV.nominee_category || 'General',
              nominee_education: formV.nominee_education || '',
              technical_skills: formV.technical_skills || '',
              work_experience: formV.work_experience || '',
              identification_mark_1: formV.identification_mark_1 || '',
              identification_mark_2: formV.identification_mark_2 || '',
              voter_epic: formV.voter_epic || '',
              nominee_pan: pan,
              nominee_address: formV.nominee_address || '',
              nominee_phone: formV.nominee_phone || '',
              marital_status: formV.marital_status || 'Single',
              relative_ecl_employee: relative || null,
              medical_fitness: formV.medical_fitness ?? true,
            },
            form_vi: {
              relationship_with_landloser: formVI.relationship_with_landloser || (d.is_paf ? 'Family Member' : 'Son/Daughter of Landowner'),
              never_employed_declaration: Boolean(formVI.never_employed_declaration),
              xor_acknowledgment: Boolean(formVI.xor_acknowledgment),
              witness_1: formVI.witness_1 || {
                name: '',
                designation: '',
                um_no: '',
                place_of_posting: '',
              },
              witness_2: formVI.witness_2 || {
                name: '',
                designation: '',
                um_no: '',
                place_of_posting: '',
              },
            },
          })
        }
      })
      .catch((err: any) => {
        if (!isMounted) return
        toast.error(err.message || 'Error loading pre-filled candidate data')
      })
      .finally(() => {
        if (isMounted) setIsLoadingPrefill(false)
      })

    return () => {
      isMounted = false
    }
  }, [poolId, citizen])

  // Step progression validation
  const handleStepChange = async (targetStep: number) => {
    if (targetStep < currentStep) {
      setCurrentStep(targetStep)
      return
    }

    if (currentStep === 0) {
      const step1Valid = await form.trigger([
        'form_v.nominee_name',
        'form_v.nominee_father_name',
        'form_v.nominee_gender',
        'form_v.nominee_dob',
        'form_v.nominee_category',
        'form_v.nominee_education',
        'form_v.identification_mark_1',
        'form_v.nominee_pan',
        'form_v.nominee_address',
        'form_v.nominee_phone',
        'form_v.marital_status',
        'form_v.medical_fitness',
      ])

      if (hasRelative) {
        const relativeValid = await form.trigger([
          'form_v.relative_ecl_employee.name',
          'form_v.relative_ecl_employee.designation',
          'form_v.relative_ecl_employee.colliery',
          'form_v.relative_ecl_employee.relationship',
        ])
        if (!relativeValid) {
          toast.error('Please complete all relative details or turn off the relative toggle')
          return
        }
      }

      if (!step1Valid) {
        toast.error('Please complete all required fields in Candidate Bio-Data')
        return
      }
    } else if (currentStep === 1) {
      const step2Valid = await form.trigger([
        'form_vi.relationship_with_landloser',
        'form_vi.never_employed_declaration',
        'form_vi.xor_acknowledgment',
      ])
      if (!step2Valid) {
        toast.error('Please complete relationship details and check both statutory affirmations')
        return
      }
    } else if (currentStep === 2) {
      const w1 = form.getValues('form_vi.witness_1')
      const w2 = form.getValues('form_vi.witness_2')
      const fieldsToTrigger: any[] = []

      if (w1?.name || w1?.designation || w1?.um_no || w1?.place_of_posting) {
        fieldsToTrigger.push(
          'form_vi.witness_1.name',
          'form_vi.witness_1.designation',
          'form_vi.witness_1.um_no',
          'form_vi.witness_1.place_of_posting'
        )
      }
      if (w2?.name || w2?.designation || w2?.um_no || w2?.place_of_posting) {
        fieldsToTrigger.push(
          'form_vi.witness_2.name',
          'form_vi.witness_2.designation',
          'form_vi.witness_2.um_no',
          'form_vi.witness_2.place_of_posting'
        )
      }

      if (fieldsToTrigger.length > 0) {
        const step3Valid = await form.trigger(fieldsToTrigger as any)
        if (!step3Valid) {
          toast.error('Please complete all entered witness fields (Name, Designation, UM No, Place of Posting)')
          return
        }
      }
    }

    setCurrentStep(targetStep)
    setMaxVisitedStep((prev) => Math.max(prev, targetStep))
  }

  // Final Form Submission
  const onSubmit = async (values: CitizenEmploymentApplyInput) => {
    setIsSubmitting(true)

    // Pre-submission gate: Form-A signed copy must be uploaded first
    const signedFormADocIdVal = signedFormADocId || prefillMeta?.signed_form_a_doc_id || null
    if (!signedFormADocIdVal) {
      setIsSubmitting(false)
      toast.error(
        'Form-A Signed Copy Required: Please upload your physically signed Form-A copy before submitting the employment application.',
      )
      return
    }

    try {
      // Clean up empty optional fields
      const w1 = values.form_vi.witness_1
      const cleanW1 =
        w1?.name?.trim() && w1?.designation?.trim() && w1?.um_no?.trim() && w1?.place_of_posting?.trim()
          ? {
            name: w1.name.trim(),
            designation: w1.designation.trim(),
            um_no: w1.um_no.trim(),
            place_of_posting: w1.place_of_posting.trim(),
          }
          : null

      const w2 = values.form_vi.witness_2
      const cleanW2 =
        w2?.name?.trim() && w2?.designation?.trim() && w2?.um_no?.trim() && w2?.place_of_posting?.trim()
          ? {
            name: w2.name.trim(),
            designation: w2.designation.trim(),
            um_no: w2.um_no.trim(),
            place_of_posting: w2.place_of_posting.trim(),
          }
          : null

      const relative = values.form_v.relative_ecl_employee
      const cleanRelative =
        hasRelative &&
          relative?.name?.trim() &&
          relative?.designation?.trim() &&
          relative?.colliery?.trim() &&
          relative?.relationship?.trim()
          ? {
            name: relative.name.trim(),
            designation: relative.designation.trim(),
            colliery: relative.colliery.trim(),
            relationship: relative.relationship.trim(),
          }
          : null

      const payload = {
        pool_id: values.pool_id,
        form_v: {
          ...values.form_v,
          technical_skills: values.form_v.technical_skills?.trim() || null,
          work_experience: values.form_v.work_experience?.trim() || null,
          identification_mark_2: values.form_v.identification_mark_2?.trim() || null,
          voter_epic: values.form_v.voter_epic?.trim() || null,
          relative_ecl_employee: cleanRelative,
        },
        form_vi: {
          ...values.form_vi,
          witness_1: cleanW1,
          witness_2: cleanW2,
        },
      }

      const res = await fetch('/api/citizen/employment/apply', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })

      const resData = await res.json()

      if (!res.ok || !resData.success) {
        throw new Error(resData.error || 'Failed to submit employment application')
      }

      const createdApp = {
        application_id: resData.application?.application_id || resData.application_id,
        application_code: resData.application?.application_code || resData.application_code,
        nominee_name: resData.application?.nominee_name || values.form_v.nominee_name,
        pooled_acreage: resData.application?.pooled_acreage ?? prefillMeta?.pooled_acreage,
        project_name: resData.application?.project_name ?? prefillMeta?.project_name,
        state: resData.application?.state || employmentConfig.appStates.SIGNED_COPY_PENDING,
        pool_id: resData.application?.pool_id || effectivePoolId,
      }

      setSubmittedApp(createdApp)
      setShowSuccessDialog(true)
      setShowSignedDocUpload(true)
    } catch (err: any) {
      toast.error(err.message || 'Submission failed. Please check the entered data.')
    } finally {
      setIsSubmitting(false)
    }
  }

  // Upload signed Form-VI document (stamp paper scan)
  const handleSignedDocUpload = async (file: File) => {
    setIsUploadingSignedDoc(true)
    try {
      const formData = new FormData()
      formData.append('file', file)
      if (submittedApp?.application_id) {
        formData.append('application_id', submittedApp.application_id)
      }
      if (effectivePoolId) {
        formData.append('pool_id', effectivePoolId)
      }
      formData.append('document_type', 'signed_form_vi')

      const res = await fetch('/api/citizen/documents/upload-signed', {
        method: 'POST',
        body: formData,
      })

      const resData = await res.json().catch(() => null)

      if (!res.ok || !resData?.success) {
        throw new Error(resData?.error || 'Failed to upload signed document')
      }

      const updatedApp = submittedApp
        ? { ...submittedApp, state: resData.state || submittedApp.state }
        : submittedApp
      setSubmittedApp(updatedApp)

      toast.success(
        resData.transitioned
          ? 'Signed Form-VI uploaded and application submitted for Unit verification.'
          : 'Signed Form-VI uploaded successfully. Upload signed Form-V in the Document Center to complete submission.'
      )
      setShowSignedDocUpload(false)
      onSuccess?.(updatedApp)
    } catch (err: any) {
      toast.error(err.message || 'Upload failed. Please try again.')
    } finally {
      setIsUploadingSignedDoc(false)
    }
  }

  const formData = form.watch()
  const effectivePoolId = poolId || prefillMeta?.pool_id || formData.pool_id || ''
  const candidateAge = calculateAge(formData.form_v?.nominee_dob)
  const contributingPlots = prefillMeta?.contributing_plots || []
  const totalPooledAcres = contributingPlots.length > 0
    ? contributingPlots.reduce((sum, p) => sum + Number(p.share_acres || 0), 0)
    : (prefillMeta?.pooled_acreage ? Number(prefillMeta.pooled_acreage) : 0)

  const rawPooledAcreage = prefillMeta?.pooled_acreage != null && prefillMeta.pooled_acreage !== ''
    ? Number(prefillMeta.pooled_acreage)
    : null
  const effectivePooledAcres = contributingPlots.length > 0
    ? totalPooledAcres
    : rawPooledAcreage
  const isAcreageLoaded = !isLoadingPrefill && effectivePooledAcres !== null && !isNaN(effectivePooledAcres)
  const isThresholdMet = isAcreageLoaded && effectivePooledAcres >= employmentConfig.minPoolAcreage
  const displayPooledAcreage = isAcreageLoaded
    ? formatFixedNumber(effectivePooledAcres, 4)
    : '—'
  const shortfallAcreage = isAcreageLoaded
    ? formatFixedNumber(Math.max(0, employmentConfig.minPoolAcreage - effectivePooledAcres), 4)
    : formatFixedNumber(employmentConfig.minPoolAcreage, 4)

  return (
    <div className="space-y-6">
      <div className="rounded-2xl border border-border/70 bg-card p-6 sm:p-8 shadow-xs space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-border/60 pb-5">
          <div className="flex items-start gap-3.5">
            <div className="rounded-xl bg-brand-soft p-2.5 text-brand-soft-foreground dark:bg-brand-foreground-strong/40 dark:text-brand-soft shrink-0">
              <Briefcase className="h-6 w-6" />
            </div>
            <div>
              <h1 className="text-xl font-bold tracking-tight text-foreground flex items-center gap-2">
                Land Loser Employment Application Wizard
                <Badge className="bg-brand text-white text-xs">Form-V &amp; VI</Badge>
              </h1>
              <p className="text-xs text-muted-foreground mt-0.5">
                Statutory Form-V (Nominee Bio-Data) &amp; Form-VI (Declarations &amp; Permanent Employee Witnesses) · CIL R&amp;R Policy 2012
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            {prefillMeta?.project_name && (
              <Badge variant="secondary" className="text-xs py-1 px-2.5">
                <Building2 className="h-3.5 w-3.5 mr-1" />
                {prefillMeta.project_name}
              </Badge>
            )}
            {isLoadingPrefill ? (
              <Skeleton className="h-7 w-28 rounded-md" />
            ) : isAcreageLoaded ? (
              <Badge
                variant="outline"
                className={cn(
                  "text-xs font-semibold py-1 px-2.5",
                  isThresholdMet
                    ? "border-success-300 bg-success-50 text-success-700 dark:border-success-800 dark:bg-success-950 dark:text-success-300"
                    : "border-warning-300 bg-warning-50 text-warning-700 dark:border-warning-800 dark:bg-warning-950 dark:text-warning-300"
                )}
              >
                Pooled: {displayPooledAcreage} Acres
              </Badge>
            ) : null}
            {onBack && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={onBack}
                className="gap-1.5 text-xs h-8 cursor-pointer"
              >
                Cancel &amp; Return
              </Button>
            )}
          </div>
        </div>

        {isLoadingPrefill ? (
          <div className="flex flex-col items-center justify-center py-24 space-y-3">
            <Loader2 className="h-8 w-8 animate-spin text-brand" />
            <p className="text-xs font-medium text-muted-foreground">
              Retrieving verified citizen identity &amp; nomination pool records…
            </p>
          </div>
        ) : (
          <Form {...form}>
            <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-6 pt-2">
              <WizardShell
                steps={wizardSteps}
                currentStep={currentStep}
                onStepChange={handleStepChange}
                maxVisitedStep={maxVisitedStep}
                onSubmit={form.handleSubmit(onSubmit, (errors) => {
                  toast.error('Please fix the highlighted errors before submitting.')
                })}
                submitting={isSubmitting}
                submitLabel="Submit Application (Form-V & VI)"
                nextLabel="Save & Continue"
                backLabel="Back"
              >
                {/* ─── STEP 1: CANDIDATE BIO-DATA (FORM-V) ─── */}
                {currentStep === 0 && (
                  <div className="space-y-5 animate-in fade-in-50 duration-200">
                    <div className="rounded-xl border border-brand-soft-ring/80 bg-brand-soft/50 p-3.5 dark:border-brand-foreground-strong/50 dark:bg-brand-foreground-strong/20 text-xs flex items-center justify-between">
                      <div className="flex items-center gap-2 text-brand-foreground-strong dark:text-brand-soft">
                        <Sparkles className="h-4 w-4 text-brand shrink-0" />
                        <span>
                          {prefillMeta?.is_paf
                            ? 'Auto-populated from Project PAF Census & Landowner Registry'
                            : 'Auto-populated from Verified Citizen Profile'}
                        </span>
                      </div>
                      <Badge variant="outline" className="border-brand-soft-ring text-brand-soft-foreground text-xs">
                        Form-V Bio-Data
                      </Badge>
                    </div>

                    {/* Personal Demographics */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {/* Read-only PAN with cryptographic badge */}
                      <FormField
                        control={form.control}
                        name="form_v.nominee_pan"
                        render={({ field }) => (
                          <FormItem className="space-y-1">
                            <FormLabel className="text-xs font-semibold flex items-center justify-between">
                              <span>Verified PAN Number</span>
                              <span className="text-xs text-success-600 font-medium flex items-center gap-1">
                                <Lock className="h-3 w-3" /> Cryptographically Verified
                              </span>
                            </FormLabel>
                            <FormControl>
                              <div className="relative">
                                <Input
                                  {...field}
                                  readOnly
                                  disabled
                                  className="h-8 text-xs font-mono font-bold bg-muted/60 text-foreground cursor-not-allowed uppercase"
                                />
                                <Lock className="absolute right-2.5 top-2 h-4 w-4 text-muted-foreground" />
                              </div>
                            </FormControl>
                            <FormMessage className="text-xs min-h-[1.25rem]" />
                          </FormItem>
                        )}
                      />

                      {/* Candidate Full Name */}
                      <FormField
                        control={form.control}
                        name="form_v.nominee_name"
                        render={({ field }) => (
                          <FormItem className="space-y-1">
                            <FormLabel className="text-xs font-semibold">Candidate Full Name *</FormLabel>
                            <FormControl>
                              <Input {...field} placeholder="As per Matriculation / PAN" className="h-8 text-xs" />
                            </FormControl>
                            <FormMessage className="text-xs min-h-[1.25rem]" />
                          </FormItem>
                        )}
                      />

                      {/* Father / Husband Name */}
                      <FormField
                        control={form.control}
                        name="form_v.nominee_father_name"
                        render={({ field }) => (
                          <FormItem className="space-y-1">
                            <FormLabel className="text-xs font-semibold">Father's / Husband's Name *</FormLabel>
                            <FormControl>
                              <Input {...field} placeholder="Full legal name" className="h-8 text-xs" />
                            </FormControl>
                            <FormMessage className="text-xs min-h-[1.25rem]" />
                          </FormItem>
                        )}
                      />

                      {/* Gender */}
                      <FormField
                        control={form.control}
                        name="form_v.nominee_gender"
                        render={({ field }) => (
                          <FormItem className="space-y-1">
                            <FormLabel className="text-xs font-semibold">Gender *</FormLabel>
                            <Select onValueChange={field.onChange} value={field.value}>
                              <FormControl>
                                <SelectTrigger className="h-8 text-xs w-full">
                                  <SelectValue placeholder="Select gender" />
                                </SelectTrigger>
                              </FormControl>
                              <SelectContent>
                                <SelectItem value="M">Male (M)</SelectItem>
                                <SelectItem value="F">Female (F)</SelectItem>
                                <SelectItem value="T">Transgender (T)</SelectItem>
                              </SelectContent>
                            </Select>
                            <FormMessage className="text-xs min-h-[1.25rem]" />
                          </FormItem>
                        )}
                      />

                      {/* Date of Birth */}
                      <FormField
                        control={form.control}
                        name="form_v.nominee_dob"
                        render={({ field }) => (
                          <FormItem className="space-y-1">
                            <FormLabel className="text-xs font-semibold">Date of Birth (as per 10th Certificate) *</FormLabel>
                            <FormControl>
                              <Input {...field} type="date" className="h-8 text-xs" />
                            </FormControl>
                            <FormMessage className="text-xs min-h-[1.25rem]" />
                          </FormItem>
                        )}
                      />

                      {/* Social Caste Category */}
                      <FormField
                        control={form.control}
                        name="form_v.nominee_category"
                        render={({ field }) => (
                          <FormItem className="space-y-1">
                            <FormLabel className="text-xs font-semibold">Caste Category *</FormLabel>
                            <Select onValueChange={field.onChange} value={field.value}>
                              <FormControl>
                                <SelectTrigger className="h-8 text-xs w-full">
                                  <SelectValue placeholder="Select caste category" />
                                </SelectTrigger>
                              </FormControl>
                              <SelectContent>
                                <SelectItem value="General">General / Unreserved</SelectItem>
                                <SelectItem value="SC">Scheduled Caste (SC)</SelectItem>
                                <SelectItem value="ST">Scheduled Tribe (ST)</SelectItem>
                                <SelectItem value="OBC">Other Backward Class (OBC)</SelectItem>
                              </SelectContent>
                            </Select>
                            <FormMessage className="text-xs min-h-[1.25rem]" />
                          </FormItem>
                        )}
                      />

                      {/* Mobile Phone */}
                      <FormField
                        control={form.control}
                        name="form_v.nominee_phone"
                        render={({ field }) => (
                          <FormItem className="space-y-1">
                            <FormLabel className="text-xs font-semibold">Primary Contact Mobile *</FormLabel>
                            <FormControl>
                              <Input {...field} placeholder="10-digit mobile number" maxLength={10} className="h-8 text-xs" />
                            </FormControl>
                            <FormMessage className="text-xs min-h-[1.25rem]" />
                          </FormItem>
                        )}
                      />

                      {/* Marital Status */}
                      <FormField
                        control={form.control}
                        name="form_v.marital_status"
                        render={({ field }) => (
                          <FormItem className="space-y-1">
                            <FormLabel className="text-xs font-semibold">Marital Status *</FormLabel>
                            <Select onValueChange={field.onChange} value={field.value}>
                              <FormControl>
                                <SelectTrigger className="h-8 text-xs w-full">
                                  <SelectValue placeholder="Select status" />
                                </SelectTrigger>
                              </FormControl>
                              <SelectContent>
                                <SelectItem value="Single">Single / Unmarried</SelectItem>
                                <SelectItem value="Married">Married</SelectItem>
                                <SelectItem value="Divorced">Divorced</SelectItem>
                                <SelectItem value="Widowed">Widowed</SelectItem>
                              </SelectContent>
                            </Select>
                            <FormMessage className="text-xs min-h-[1.25rem]" />
                          </FormItem>
                        )}
                      />
                    </div>

                    {/* Educational & Professional Qualifications */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-1 border-t border-border/50">
                      <FormField
                        control={form.control}
                        name="form_v.nominee_education"
                        render={({ field }) => (
                          <FormItem className="space-y-1">
                            <FormLabel className="text-xs font-semibold">Educational Qualifications *</FormLabel>
                            <Select value={field.value || ''} onValueChange={field.onChange}>
                              <FormControl>
                                <SelectTrigger className="h-8 text-xs w-full">
                                  <SelectValue placeholder="Select qualification" />
                                </SelectTrigger>
                              </FormControl>
                              <SelectContent>
                                <SelectItem value="none">None</SelectItem>
                                <SelectItem value="matric">Matric (10th)</SelectItem>
                                <SelectItem value="intermediate">Intermediate (12th)</SelectItem>
                                <SelectItem value="graduate">Graduate</SelectItem>
                                <SelectItem value="post_graduate">Post-Graduate</SelectItem>
                              </SelectContent>
                            </Select>
                            <FormMessage className="text-xs min-h-[1.25rem]" />
                          </FormItem>
                        )}
                      />

                      <FormField
                        control={form.control}
                        name="form_v.technical_skills"
                        render={({ field }) => (
                          <FormItem className="space-y-1">
                            <FormLabel className="text-xs font-semibold">Technical Qualifications / ITI Trade (Optional)</FormLabel>
                            <FormControl>
                              <Input {...field} value={field.value || ''} placeholder="e.g. ITI Fitter, Electrician, Heavy Vehicle Driving" className="h-8 text-xs" />
                            </FormControl>
                            <FormMessage className="text-xs min-h-[1.25rem]" />
                          </FormItem>
                        )}
                      />

                      <FormField
                        control={form.control}
                        name="form_v.work_experience"
                        render={({ field }) => (
                          <FormItem className="space-y-1">
                            <FormLabel className="text-xs font-semibold">Prior Work Experience (Optional)</FormLabel>
                            <FormControl>
                              <Input {...field} value={field.value || ''} placeholder="e.g. 2 years private mechanic" className="h-8 text-xs" />
                            </FormControl>
                            <FormMessage className="text-xs min-h-[1.25rem]" />
                          </FormItem>
                        )}
                      />

                      <FormField
                        control={form.control}
                        name="form_v.voter_epic"
                        render={({ field }) => (
                          <FormItem className="space-y-1">
                            <FormLabel className="text-xs font-semibold">Voter EPIC Number (Optional)</FormLabel>
                            <FormControl>
                              <Input {...field} value={field.value || ''} placeholder="e.g. WB/01/001/123456" className="h-8 text-xs uppercase" />
                            </FormControl>
                            <FormMessage className="text-xs min-h-[1.25rem]" />
                          </FormItem>
                        )}
                      />
                    </div>

                    {/* Marks of Identification */}
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-1 border-t border-border/50">
                      <FormField
                        control={form.control}
                        name="form_v.identification_mark_1"
                        render={({ field }) => (
                          <FormItem className="space-y-1">
                            <FormLabel className="text-xs font-semibold">Permanent Identification Mark 1 *</FormLabel>
                            <FormControl>
                              <Input {...field} placeholder="e.g. Mole on left cheek / Scar on right forehead" className="h-8 text-xs" />
                            </FormControl>
                            <FormMessage className="text-xs min-h-[1.25rem]" />
                          </FormItem>
                        )}
                      />

                      <FormField
                        control={form.control}
                        name="form_v.identification_mark_2"
                        render={({ field }) => (
                          <FormItem className="space-y-1">
                            <FormLabel className="text-xs font-semibold">Permanent Identification Mark 2 (Optional)</FormLabel>
                            <FormControl>
                              <Input {...field} value={field.value || ''} placeholder="e.g. Birthmark on left arm" className="h-8 text-xs" />
                            </FormControl>
                            <FormMessage className="text-xs min-h-[1.25rem]" />
                          </FormItem>
                        )}
                      />
                    </div>

                    {/* Present Address */}
                    <FormField
                      control={form.control}
                      name="form_v.nominee_address"
                      render={({ field }) => (
                        <FormItem className="space-y-1">
                          <FormLabel className="text-xs font-semibold">Present Residential Address *</FormLabel>
                          <FormControl>
                            <Textarea
                              {...field}
                              placeholder="Village / Ward, Post Office, Police Station, District, State, PIN"
                              className="text-xs min-h-[60px]"
                            />
                          </FormControl>
                          <FormMessage className="text-xs min-h-[1.25rem]" />
                        </FormItem>
                      )}
                    />

                    {/* Relative Working in ECL / CIL Toggle */}
                    <div className="rounded-xl border border-border/80 p-4 space-y-3 bg-muted/20">
                      <div className="flex items-center justify-between">
                        <div className="space-y-0.5">
                          <Label className="text-xs font-bold text-foreground">
                            Close Relative Working in ECL / Coal India
                          </Label>
                          <p className="text-xs text-muted-foreground">
                            Declare whether candidate has any immediate family member employed in ECL/CIL
                          </p>
                        </div>
                        <Switch
                          checked={hasRelative}
                          onCheckedChange={(checked) => {
                            setHasRelative(checked)
                            if (!checked) {
                              form.setValue('form_v.relative_ecl_employee', null)
                            }
                          }}
                        />
                      </div>

                      {hasRelative && (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-border/40">
                          <FormField
                            control={form.control}
                            name="form_v.relative_ecl_employee.name"
                            render={({ field }) => (
                              <FormItem className="space-y-1">
                                <FormLabel className="text-xs font-medium">Relative Employee Name *</FormLabel>
                                <FormControl>
                                  <Input {...field} value={field.value || ''} placeholder="Full Name" className="h-8 text-xs" />
                                </FormControl>
                                <FormMessage className="text-xs min-h-[1.25rem]" />
                              </FormItem>
                            )}
                          />

                          <FormField
                            control={form.control}
                            name="form_v.relative_ecl_employee.designation"
                            render={({ field }) => (
                              <FormItem className="space-y-1">
                                <FormLabel className="text-xs font-medium">Designation / Cadre *</FormLabel>
                                <FormControl>
                                  <Input {...field} value={field.value || ''} placeholder="e.g. Dumper Operator" className="h-8 text-xs" />
                                </FormControl>
                                <FormMessage className="text-xs min-h-[1.25rem]" />
                              </FormItem>
                            )}
                          />

                          <FormField
                            control={form.control}
                            name="form_v.relative_ecl_employee.colliery"
                            render={({ field }) => (
                              <FormItem className="space-y-1">
                                <FormLabel className="text-xs font-medium">Colliery / Mine Unit *</FormLabel>
                                <FormControl>
                                  <Input {...field} value={field.value || ''} placeholder="e.g. Sonepur Bazari OCP" className="h-8 text-xs" />
                                </FormControl>
                                <FormMessage className="text-xs min-h-[1.25rem]" />
                              </FormItem>
                            )}
                          />

                          <FormField
                            control={form.control}
                            name="form_v.relative_ecl_employee.relationship"
                            render={({ field }) => (
                              <FormItem className="space-y-1">
                                <FormLabel className="text-xs font-medium">Relationship *</FormLabel>
                                <FormControl>
                                  <Input {...field} value={field.value || ''} placeholder="e.g. Elder Brother / Uncle" className="h-8 text-xs" />
                                </FormControl>
                                <FormMessage className="text-xs min-h-[1.25rem]" />
                              </FormItem>
                            )}
                          />
                        </div>
                      )}
                    </div>

                    {/* Medical Fitness Standard A-1 Affirmation */}
                    <FormField
                      control={form.control}
                      name="form_v.medical_fitness"
                      render={({ field }) => (
                        <FormItem className="space-y-1 rounded-xl border border-brand-200 bg-brand-50/50 p-3.5 dark:border-brand-900/40 dark:bg-brand-950/20">
                          <div className="flex items-start gap-3">
                            <FormControl>
                              <Checkbox
                                checked={field.value}
                                onCheckedChange={field.onChange}
                                className="mt-0.5"
                              />
                            </FormControl>
                            <div className="space-y-0.5">
                              <FormLabel className="text-xs font-bold text-brand-950 dark:text-brand-200 cursor-pointer">
                                Medical Fitness Standard A-1 Declaration (Mandatory) *
                              </FormLabel>
                              <p className="text-xs text-muted-foreground leading-relaxed">
                                I affirm that I possess sound health, good vision, and physical fitness to undertake underground and surface mining employment duties in accordance with the Coal Mines Regulations (Standard A-1).
                              </p>
                            </div>
                          </div>
                          <FormMessage className="text-xs min-h-[1.25rem] text-destructive ml-7" />
                        </FormItem>
                      )}
                    />
                  </div>
                )}

                {/* ─── STEP 2: LAND LOSER RELATIONSHIP & DECLARATIONS (FORM-VI) ─── */}
                {currentStep === 1 && (
                  <div className="space-y-5 animate-in fade-in-50 duration-200">
                    {/* Contributing Plots Schedule Summary Table */}
                    <div className="rounded-xl border border-border/80 bg-card p-4 space-y-3">
                      <div className="flex items-center justify-between">
                        <div>
                          <h4 className="text-xs font-bold text-foreground">
                            Statutory Land Pooling Schedule (≥ {employmentConfig.minPoolAcreage.toFixed(4)} Acres)
                          </h4>
                          <p className="text-xs text-muted-foreground">
                            Consolidated landholding surrendered under Coal India R&amp;R Policy 2012
                          </p>
                        </div>
                        {isLoadingPrefill ? (
                          <Skeleton className="h-6 w-28 rounded-md" />
                        ) : (
                          <Badge
                            variant="outline"
                            className={cn(
                              "text-xs font-bold",
                              isThresholdMet
                                ? "border-success-400 bg-success-50 text-success-800 dark:bg-success-950/60 dark:text-success-300"
                                : "border-warning-400 bg-warning-50 text-warning-800 dark:bg-warning-950/60 dark:text-warning-300"
                            )}
                          >
                            {isAcreageLoaded
                              ? `Pooled: ${displayPooledAcreage} Acres`
                              : 'Pooled: —'}
                          </Badge>
                        )}
                      </div>

                      <div className="rounded-lg border border-border/60 overflow-hidden text-xs">
                        <table className="w-full text-left">
                          <thead className="bg-muted/50 border-b border-border/60 text-xs font-semibold text-muted-foreground">
                            <tr>
                              <th className="p-2.5">Project / Colliery</th>
                              <th className="p-2.5">Nomination Pool ID</th>
                              <th className="p-2.5">Total Share (Acres)</th>
                              <th className="p-2.5">Gate Status</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-border/40">
                            <tr>
                              <td className="p-2.5 font-medium">{prefillMeta?.project_name || prefillMeta?.proj_cd || (isLoadingPrefill ? 'Loading...' : '—')}</td>
                              <td className="p-2.5 font-mono text-xs text-muted-foreground truncate max-w-[150px]">
                                {prefillMeta?.pool_id || poolId || (isLoadingPrefill ? 'Loading...' : '—')}
                              </td>
                              <td className="p-2.5 font-bold text-foreground">
                                {isLoadingPrefill ? (
                                  <Skeleton className="h-4 w-12" />
                                ) : (
                                  displayPooledAcreage
                                )}
                              </td>
                              <td className="p-2.5">
                                {isLoadingPrefill ? (
                                  <span className="inline-flex items-center gap-1 text-muted-foreground text-xs">
                                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                    Verifying Threshold...
                                  </span>
                                ) : isThresholdMet ? (
                                  <span className="inline-flex items-center gap-1 text-success-700 dark:text-success-300 font-semibold text-xs">
                                    <CheckCircle2 className="h-3.5 w-3.5 text-success-600" />
                                    Statutory Threshold Satisfied
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center gap-1 text-warning-700 dark:text-warning-300 font-semibold text-xs">
                                    <AlertCircle className="h-3.5 w-3.5 text-warning-600" />
                                    {isAcreageLoaded
                                      ? `Pending Threshold (${shortfallAcreage} Acres shortfall)`
                                      : 'Pending Threshold (Acreage Unavailable)'}
                                  </span>
                                )}
                              </td>
                            </tr>
                          </tbody>
                        </table>
                      </div>
                    </div>

                    {/* Relationship with Landloser */}
                    <FormField
                      control={form.control}
                      name="form_vi.relationship_with_landloser"
                      render={({ field }) => (
                        <FormItem className="space-y-1">
                          <FormLabel className="text-xs font-semibold">
                            Relationship with Primary Landloser(s) *
                          </FormLabel>
                          <FormControl>
                            <Input
                              {...field}
                              placeholder="e.g. Son of Sri Ramesh Chandra Das / Grandson of Sri..."
                              className="h-8 text-xs"
                            />
                          </FormControl>
                          <p className="text-xs text-muted-foreground">
                            Specify genealogical lineage or legal nomination status as per Land Records
                          </p>
                          <FormMessage className="text-xs min-h-[1.25rem]" />
                        </FormItem>
                      )}
                    />

                    {/* Form-VI Statutory Affirmation 1: Never Employed */}
                    <FormField
                      control={form.control}
                      name="form_vi.never_employed_declaration"
                      render={({ field }) => (
                        <FormItem className="space-y-1 rounded-xl border border-warning-300/80 bg-warning-50/60 p-4 dark:border-warning-900/50 dark:bg-warning-950/20">
                          <div className="flex items-start gap-3">
                            <FormControl>
                              <Checkbox
                                checked={field.value}
                                onCheckedChange={field.onChange}
                                className="mt-0.5"
                              />
                            </FormControl>
                            <div className="space-y-1">
                              <FormLabel className="text-xs font-bold text-warning-950 dark:text-warning-200 cursor-pointer">
                                Statutory Affirmation: Lifetime Single-Job Limit (BR-1 / Policy 2012) *
                              </FormLabel>
                              <p className="text-xs text-muted-foreground leading-relaxed">
                                I solemnly declare that neither I nor any member of my family has ever been provided permanent employment in Coal India Limited or any of its subsidiary companies against this holding, nor have I claimed employment against any other land acquisition elsewhere.
                              </p>
                            </div>
                          </div>
                          <FormMessage className="text-xs min-h-[1.25rem] text-destructive ml-7" />
                        </FormItem>
                      )}
                    />

                    {/* Form-VI Statutory Affirmation 2: XOR Compensation Waiver */}
                    <FormField
                      control={form.control}
                      name="form_vi.xor_acknowledgment"
                      render={({ field }) => (
                        <FormItem className="space-y-1 rounded-xl border border-info-300/80 bg-info-50/60 p-4 dark:border-info-900/50 dark:bg-info-950/20">
                          <div className="flex items-start gap-3">
                            <FormControl>
                              <Checkbox
                                checked={field.value}
                                onCheckedChange={field.onChange}
                                className="mt-0.5"
                              />
                            </FormControl>
                            <div className="space-y-1">
                              <FormLabel className="text-xs font-bold text-info-950 dark:text-info-200 cursor-pointer">
                                Statutory Mutual Exclusivity Acknowledgement (XOR Burn Norm) *
                              </FormLabel>
                              <p className="text-xs text-muted-foreground leading-relaxed">
                                I acknowledge and agree that employment is claimed in lieu of cash compensation/annuity for the pooled landholding under the R&amp;R Norms, and that opting for employment permanently burns cash compensation rights for the pooled acreage.
                              </p>
                            </div>
                          </div>
                          <FormMessage className="text-xs min-h-[1.25rem] text-destructive ml-7" />
                        </FormItem>
                      )}
                    />
                  </div>
                )}

                {/* ─── STEP 3: PERMANENT ECL EMPLOYEE WITNESSES (FORM-VI) ─── */}
                {currentStep === 2 && (
                  <div className="space-y-5 animate-in fade-in-50 duration-200">
                    <div className="rounded-xl border border-brand-soft-ring/80 bg-brand-soft/50 p-3.5 dark:border-brand-foreground-strong/50 dark:bg-brand-foreground-strong/20 text-xs flex items-center justify-between">
                      <div className="flex items-center gap-2 text-brand-foreground-strong dark:text-brand-soft">
                        <Users className="h-4 w-4 text-brand shrink-0" />
                        <span>
                          SOP Form-VI Mandate: Two permanent ECL employees must identify and witness candidate credentials.
                        </span>
                      </div>
                      <Badge variant="outline" className="border-brand-soft-ring text-brand-soft-foreground text-xs">
                        2 Witnesses Required
                      </Badge>
                    </div>

                    {/* Witness 1 Card */}
                    <div className="rounded-xl border border-border/80 bg-card p-4 space-y-3">
                      <div className="flex items-center justify-between border-b border-border/50 pb-2">
                        <h4 className="text-xs font-bold text-foreground flex items-center gap-2">
                          <span className="flex h-5 w-5 items-center justify-center rounded-full bg-brand-soft text-brand-soft-foreground text-xs font-bold">1</span>
                          Permanent ECL Employee Witness 1
                        </h4>
                        <span className="text-xs text-muted-foreground">Permanent Colliery Staff</span>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        <FormField
                          control={form.control}
                          name="form_vi.witness_1.name"
                          render={({ field }) => (
                            <FormItem className="space-y-1">
                              <FormLabel className="text-xs font-semibold">Witness 1 Full Name *</FormLabel>
                              <FormControl>
                                <Input {...field} value={field.value || ''} placeholder="Full legal name" className="h-8 text-xs" />
                              </FormControl>
                              <FormMessage className="text-xs min-h-[1.25rem]" />
                            </FormItem>
                          )}
                        />

                        <FormField
                          control={form.control}
                          name="form_vi.witness_1.designation"
                          render={({ field }) => (
                            <FormItem className="space-y-1">
                              <FormLabel className="text-xs font-semibold">Designation / Cadre *</FormLabel>
                              <FormControl>
                                <Input {...field} value={field.value || ''} placeholder="e.g. Overman / Clerk / Mazdoor" className="h-8 text-xs" />
                              </FormControl>
                              <FormMessage className="text-xs min-h-[1.25rem]" />
                            </FormItem>
                          )}
                        />

                        <FormField
                          control={form.control}
                          name="form_vi.witness_1.um_no"
                          render={({ field }) => (
                            <FormItem className="space-y-1">
                              <FormLabel className="text-xs font-semibold">ECL UM No. / Employee Code *</FormLabel>
                              <FormControl>
                                <Input {...field} value={field.value || ''} placeholder="e.g. UM-102948" className="h-8 text-xs font-mono" />
                              </FormControl>
                              <FormMessage className="text-xs min-h-[1.25rem]" />
                            </FormItem>
                          )}
                        />

                        <FormField
                          control={form.control}
                          name="form_vi.witness_1.place_of_posting"
                          render={({ field }) => (
                            <FormItem className="space-y-1">
                              <FormLabel className="text-xs font-semibold">Place of Posting / Colliery *</FormLabel>
                              <FormControl>
                                <Input {...field} value={field.value || ''} placeholder="e.g. Sonepur Bazari Colliery" className="h-8 text-xs" />
                              </FormControl>
                              <FormMessage className="text-xs min-h-[1.25rem]" />
                            </FormItem>
                          )}
                        />
                      </div>
                    </div>

                    {/* Witness 2 Card */}
                    <div className="rounded-xl border border-border/80 bg-card p-4 space-y-3">
                      <div className="flex items-center justify-between border-b border-border/50 pb-2">
                        <h4 className="text-xs font-bold text-foreground flex items-center gap-2">
                          <span className="flex h-5 w-5 items-center justify-center rounded-full bg-brand-soft text-brand-soft-foreground text-xs font-bold">2</span>
                          Permanent ECL Employee Witness 2
                        </h4>
                        <span className="text-xs text-muted-foreground">Permanent Colliery Staff</span>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        <FormField
                          control={form.control}
                          name="form_vi.witness_2.name"
                          render={({ field }) => (
                            <FormItem className="space-y-1">
                              <FormLabel className="text-xs font-semibold">Witness 2 Full Name *</FormLabel>
                              <FormControl>
                                <Input {...field} value={field.value || ''} placeholder="Full legal name" className="h-8 text-xs" />
                              </FormControl>
                              <FormMessage className="text-xs min-h-[1.25rem]" />
                            </FormItem>
                          )}
                        />

                        <FormField
                          control={form.control}
                          name="form_vi.witness_2.designation"
                          render={({ field }) => (
                            <FormItem className="space-y-1">
                              <FormLabel className="text-xs font-semibold">Designation / Cadre *</FormLabel>
                              <FormControl>
                                <Input {...field} value={field.value || ''} placeholder="e.g. Mining Sirdar / Surveyor" className="h-8 text-xs" />
                              </FormControl>
                              <FormMessage className="text-xs min-h-[1.25rem]" />
                            </FormItem>
                          )}
                        />

                        <FormField
                          control={form.control}
                          name="form_vi.witness_2.um_no"
                          render={({ field }) => (
                            <FormItem className="space-y-1">
                              <FormLabel className="text-xs font-semibold">ECL UM No. / Employee Code *</FormLabel>
                              <FormControl>
                                <Input {...field} value={field.value || ''} placeholder="e.g. UM-204859" className="h-8 text-xs font-mono" />
                              </FormControl>
                              <FormMessage className="text-xs min-h-[1.25rem]" />
                            </FormItem>
                          )}
                        />

                        <FormField
                          control={form.control}
                          name="form_vi.witness_2.place_of_posting"
                          render={({ field }) => (
                            <FormItem className="space-y-1">
                              <FormLabel className="text-xs font-semibold">Place of Posting / Colliery *</FormLabel>
                              <FormControl>
                                <Input {...field} value={field.value || ''} placeholder="e.g. Jhanjra Area Office" className="h-8 text-xs" />
                              </FormControl>
                              <FormMessage className="text-xs min-h-[1.25rem]" />
                            </FormItem>
                          )}
                        />
                      </div>
                    </div>
                  </div>
                )}

                {/* ─── STEP 4: REVIEW & FINAL SUBMISSION ─── */}
                {currentStep === 3 && (
                  <div className="space-y-5 animate-in fade-in-50 duration-200">
                    <div className="rounded-xl border border-success-300/80 bg-success-50/50 p-4 dark:border-success-900/50 dark:bg-success-950/20 text-xs space-y-1">
                      <p className="font-bold text-success-900 dark:text-success-200 flex items-center gap-1.5">
                        <CheckCircle2 className="h-4 w-4 text-success-600" />
                        Application Ready for Official Intake Submission
                      </p>
                      <p className="text-muted-foreground leading-relaxed">
                        Please verify all details carefully. Once submitted, an official application code (e.g. EMP/KOC/0001) will be issued and registered in the internal ECL Employment Registry for Committee Scrutiny.
                      </p>
                    </div>

                    {/* Summary Card 1: Bio-Data (Form-V) */}
                    <div className="rounded-xl border border-border/80 bg-card p-4 space-y-3">
                      <div className="flex items-center justify-between border-b border-border/60 pb-2">
                        <h4 className="text-xs font-bold text-foreground flex items-center gap-2">
                          <User className="h-4 w-4 text-brand" />
                          Candidate Bio-Data Summary (Form-V)
                        </h4>
                        <Badge variant="outline" className="text-xs border-brand-soft-ring text-brand-soft-foreground">
                          {formData.form_v?.nominee_gender === 'M' ? 'Male' : formData.form_v?.nominee_gender === 'F' ? 'Female' : 'Transgender'} • {formData.form_v?.marital_status}
                        </Badge>
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
                        <div>
                          <p className="text-xs text-muted-foreground">Full Name</p>
                          <p className="font-semibold text-foreground">{formData.form_v?.nominee_name || '—'}</p>
                        </div>
                        <div>
                          <p className="text-xs text-muted-foreground">Father / Husband</p>
                          <p className="font-semibold text-foreground">{formData.form_v?.nominee_father_name || '—'}</p>
                        </div>
                        <div>
                          <p className="text-xs text-muted-foreground">PAN Number</p>
                          <p className="font-mono font-bold text-foreground">{formData.form_v?.nominee_pan || '—'}</p>
                        </div>
                        <div>
                          <p className="text-xs text-muted-foreground">Date of Birth</p>
                          <p className="font-medium text-foreground">
                            {formData.form_v?.nominee_dob || '—'}
                            {candidateAge !== null && (
                              <span className="ml-1.5 text-xs text-muted-foreground font-semibold">
                                (Age: {candidateAge} Yrs)
                              </span>
                            )}
                          </p>
                        </div>
                        <div>
                          <p className="text-xs text-muted-foreground">Caste Category</p>
                          <p className="font-medium text-foreground">{formData.form_v?.nominee_category || '—'}</p>
                        </div>
                        <div>
                          <p className="text-xs text-muted-foreground">Contact Mobile</p>
                          <p className="font-medium text-foreground">{formData.form_v?.nominee_phone || '—'}</p>
                        </div>
                        <div className="col-span-2 sm:col-span-3">
                          <p className="text-xs text-muted-foreground">Residential Address</p>
                          <p className="font-medium text-foreground">{formData.form_v?.nominee_address || '—'}</p>
                        </div>
                        <div>
                          <p className="text-xs text-muted-foreground">Educational Qualifications</p>
                          <p className="font-medium text-foreground">{formData.form_v?.nominee_education || '—'}</p>
                        </div>
                        <div>
                          <p className="text-xs text-muted-foreground">Technical Skills</p>
                          <p className="font-medium text-foreground">{formData.form_v?.technical_skills || 'None declared'}</p>
                        </div>
                        <div>
                          <p className="text-xs text-muted-foreground">Work Experience</p>
                          <p className="font-medium text-foreground">{formData.form_v?.work_experience || 'None declared'}</p>
                        </div>
                        <div>
                          <p className="text-xs text-muted-foreground">Identification Mark 1</p>
                          <p className="font-medium text-foreground">{formData.form_v?.identification_mark_1 || '—'}</p>
                        </div>
                        <div>
                          <p className="text-xs text-muted-foreground">Identification Mark 2</p>
                          <p className="font-medium text-foreground">{formData.form_v?.identification_mark_2 || '—'}</p>
                        </div>
                        <div>
                          <p className="text-xs text-muted-foreground">Medical Fitness</p>
                          <p className="font-semibold text-success-600 flex items-center gap-1">
                            <Check className="h-3 w-3" /> Standard A-1 Fit
                          </p>
                        </div>
                      </div>

                      {/* Close Relative Sub-Section */}
                      <div className="pt-3 border-t border-border/60">
                        {hasRelative && formData.form_v?.relative_ecl_employee?.name ? (
                          <div className="rounded-lg border border-brand-soft-ring/80 bg-brand-soft/40 dark:border-brand-foreground-strong/40 dark:bg-brand-foreground-strong/20 p-3 space-y-2">
                            <div className="flex items-center justify-between">
                              <span className="text-xs font-bold text-foreground flex items-center gap-1.5">
                                <Building2 className="h-3.5 w-3.5 text-brand" />
                                Close Relative Employed in ECL
                              </span>
                              <Badge variant="outline" className="text-xs border-brand-soft-ring text-brand-soft-foreground">
                                {formData.form_v.relative_ecl_employee.relationship || 'Relative'}
                              </Badge>
                            </div>
                            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-xs">
                              <div>
                                <p className="text-xs text-muted-foreground">Full Name</p>
                                <p className="font-semibold text-foreground">{formData.form_v.relative_ecl_employee.name}</p>
                              </div>
                              <div>
                                <p className="text-xs text-muted-foreground">Designation</p>
                                <p className="font-medium text-foreground">{formData.form_v.relative_ecl_employee.designation}</p>
                              </div>
                              <div>
                                <p className="text-xs text-muted-foreground">Colliery / Unit of Posting</p>
                                <p className="font-medium text-foreground">{formData.form_v.relative_ecl_employee.colliery}</p>
                              </div>
                            </div>
                          </div>
                        ) : (
                          <div className="flex items-center gap-2">
                            <Badge variant="outline" className="text-xs border-border text-muted-foreground bg-muted/40 font-normal py-1 px-2.5">
                              No close relative currently employed in ECL/CIL
                            </Badge>
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Summary Card 2: Relationship & Declarations (Form-VI) */}
                    <div className="rounded-xl border border-border/80 bg-card p-4 space-y-4">
                      <div className="flex items-center justify-between border-b border-border/60 pb-2">
                        <h4 className="text-xs font-bold text-foreground flex items-center gap-2">
                          <FileCheck2 className="h-4 w-4 text-brand" />
                          Declarations &amp; Plot Schedule (Form-VI)
                        </h4>
                        <Badge variant="outline" className="text-xs border-success-300 text-success-700 bg-success-50/50 dark:bg-success-950/20">
                          Total Pooled: {formatFixedNumber(totalPooledAcres, 4)} Acres
                        </Badge>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                        <div>
                          <p className="text-xs text-muted-foreground">Relationship to Landloser</p>
                          <p className="font-semibold text-foreground">{formData.form_vi?.relationship_with_landloser || '—'}</p>
                        </div>
                        <div>
                          <p className="text-xs text-muted-foreground">Colliery Project</p>
                          <p className="font-medium text-foreground">{prefillMeta?.project_name || 'ECL Colliery'}</p>
                        </div>
                        <div className="sm:col-span-2 space-y-1">
                          <div className="flex items-center gap-1.5 text-success-700 dark:text-success-300 text-xs">
                            <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-success-600" />
                            <span>Never employed in CIL/subsidiaries declaration confirmed.</span>
                          </div>
                          <div className="flex items-center gap-1.5 text-info-700 dark:text-info-300 text-xs">
                            <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-info-600" />
                            <span>Mutual exclusivity (XOR burn of monetary compensation) confirmed.</span>
                          </div>
                        </div>
                      </div>

                      {/* Contributing Land Plots Table */}
                      <div className="pt-2 space-y-2 border-t border-border/60">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-bold text-foreground">
                            Itemized Contributing Land Plots
                          </span>
                          <span className="text-xs text-muted-foreground">
                            {contributingPlots.length} {contributingPlots.length === 1 ? 'Plot' : 'Plots'} Contributed
                          </span>
                        </div>

                        {contributingPlots.length > 0 ? (
                          <div className="overflow-x-auto rounded-lg border border-border/70">
                            <table className="w-full text-left text-xs">
                              <thead className="bg-muted/50 border-b border-border/70 text-xs text-muted-foreground font-semibold">
                                <tr>
                                  <th className="py-2 px-2.5 w-8">#</th>
                                  <th className="py-2 px-2.5">Mouza (JL No)</th>
                                  <th className="py-2 px-2.5">Khatian No</th>
                                  <th className="py-2 px-2.5">Plot No</th>
                                  <th className="py-2 px-2.5 text-right">Share Acreage (Acres)</th>
                                  <th className="py-2 px-2.5">Landowner</th>
                                  <th className="py-2 px-2.5 text-center">Status</th>
                                </tr>
                              </thead>
                              <tbody className="divide-y divide-border/50 text-xs">
                                {contributingPlots.map((plot, idx) => (
                                  <tr key={plot.contribution_id || idx} className="hover:bg-muted/30 transition-colors">
                                    <td className="py-2 px-2.5 font-medium text-muted-foreground">{idx + 1}</td>
                                    <td className="py-2 px-2.5 font-medium text-foreground">
                                      {plot.mouza && plot.mouza !== 'NA' ? plot.mouza : '—'}
                                      {plot.jl_no && plot.jl_no !== 'NA' ? ` (JL No: ${plot.jl_no})` : ''}
                                    </td>
                                    <td className="py-2 px-2.5 font-mono">{plot.khatian_no || 'NA'}</td>
                                    <td className="py-2 px-2.5 font-mono font-medium">{plot.plot_no || 'NA'}</td>
                                    <td className="py-2 px-2.5 text-right font-mono font-semibold text-foreground">
                                      {formatFixedNumber(plot.share_acres, 4)}
                                    </td>
                                    <td className="py-2 px-2.5 text-muted-foreground">{plot.landowner_name}</td>
                                    <td className="py-2 px-2.5 text-center">
                                      <Badge variant="outline" className="text-xs py-0 px-1.5 border-success-300 text-success-700 bg-success-50/50 dark:bg-success-950/20">
                                        {plot.status || 'ACTIVE'}
                                      </Badge>
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                              <tfoot className="bg-muted/40 border-t border-border/80 text-xs font-semibold">
                                <tr>
                                  <td colSpan={4} className="py-2 px-2.5 text-foreground">
                                    Total Pooled Land Acreage:
                                  </td>
                                  <td className="py-2 px-2.5 text-right font-mono font-bold text-success-700 dark:text-success-400">
                                    {formatFixedNumber(totalPooledAcres, 4)} Acres
                                  </td>
                                  <td colSpan={2} className="py-2 px-2.5 text-right">
                                    {isThresholdMet ? (
                                      <Badge className="text-xs bg-success-600 text-white font-medium">
                                        Threshold Met (&gt;= {employmentConfig.minPoolAcreage.toFixed(4)} Acres)
                                      </Badge>
                                    ) : (
                                      <Badge variant="outline" className="text-xs border-warning-500 text-warning-700 dark:text-warning-300 bg-warning-50 dark:bg-warning-950/40 font-medium">
                                        Threshold Pending (&lt; {employmentConfig.minPoolAcreage.toFixed(4)} Acres)
                                      </Badge>
                                    )}
                                  </td>
                                </tr>
                              </tfoot>
                            </table>
                          </div>
                        ) : (
                          <div className="rounded-lg border border-dashed border-border p-3 text-center text-xs text-muted-foreground flex items-center justify-center gap-2">
                            <span>Pooled Acreage:</span>
                            {isLoadingPrefill ? (
                              <Skeleton className="h-4 w-14 inline-block" />
                            ) : (
                              <span className="font-semibold text-foreground">
                                {isAcreageLoaded ? `${displayPooledAcreage} Acres` : '—'}
                              </span>
                            )}
                            {!isLoadingPrefill && (
                              isThresholdMet ? (
                                <Badge className="text-xs bg-success-600 text-white font-medium ml-1">
                                  Threshold Satisfied
                                </Badge>
                              ) : (
                                <Badge variant="outline" className="text-xs border-warning-500 text-warning-700 dark:text-warning-300 bg-warning-50 dark:bg-warning-950/40 font-medium ml-1">
                                  {isAcreageLoaded ? 'Threshold Shortfall' : 'Acreage Unavailable'}
                                </Badge>
                              )
                            )}
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Summary Card 3: Employee Witnesses */}
                    <div className="rounded-xl border border-border/80 bg-card p-4 space-y-3">
                      <h4 className="text-xs font-bold text-foreground flex items-center gap-2 border-b border-border/60 pb-2">
                        <Users className="h-4 w-4 text-brand" />
                        Permanent ECL Employee Witnesses
                      </h4>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                        <div className="rounded-lg border border-border/60 p-3 space-y-1 bg-muted/20">
                          <p className="font-bold text-foreground">Witness 1: {formData.form_vi?.witness_1?.name || 'Not provided'}</p>
                          <p className="text-xs text-muted-foreground">
                            {formData.form_vi?.witness_1?.designation || '—'} ({formData.form_vi?.witness_1?.um_no || '—'})
                          </p>
                          <p className="text-xs text-muted-foreground">{formData.form_vi?.witness_1?.place_of_posting || '—'}</p>
                        </div>

                        <div className="rounded-lg border border-border/60 p-3 space-y-1 bg-muted/20">
                          <p className="font-bold text-foreground">Witness 2: {formData.form_vi?.witness_2?.name || 'Not provided'}</p>
                          <p className="text-xs text-muted-foreground">
                            {formData.form_vi?.witness_2?.designation || '—'} ({formData.form_vi?.witness_2?.um_no || '—'})
                          </p>
                          <p className="text-xs text-muted-foreground">{formData.form_vi?.witness_2?.place_of_posting || '—'}</p>
                        </div>
                      </div>
                    </div>

                    {/* ─── STATUTORY PHYSICAL EXECUTION PROTOCOL (CIL SOP MANDATE) ─── */}
                    <div className="rounded-xl border border-brand-soft bg-gradient-to-r from-brand-soft/70 via-brand-soft/40 to-brand-soft/70 dark:border-brand-foreground-strong/50 dark:from-brand-foreground-strong/30 dark:via-brand-foreground-strong/20 dark:to-brand-foreground-strong/30 p-4 space-y-3">
                      <div className="flex items-center justify-between border-b border-brand-soft-ring/60 dark:border-brand-foreground-strong/60 pb-2">
                        <div className="flex items-center gap-2">
                          <FileSignature className="h-4 w-4 text-brand dark:text-brand-foreground-strong" />
                          <h4 className="text-xs font-bold text-brand-foreground-strong dark:text-brand-soft">
                            Statutory Physical Execution Protocol (CIL SOP Mandate)
                          </h4>
                        </div>
                        <Badge variant="outline" className="border-brand-soft-ring text-brand-soft-foreground dark:border-brand-foreground-strong dark:text-brand-soft text-xs bg-brand-soft/50 dark:bg-brand-foreground-strong/30">
                          Wet-Ink Signature Required
                        </Badge>
                      </div>
                      <p className="text-xs text-muted-foreground leading-relaxed">
                        Under Coal India Land Loser Employment Guidelines, digital intake submission must be followed by physical execution of statutory forms:
                      </p>
                      <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-2.5 pt-1">
                        <div className="rounded-lg border border-brand-soft-ring/70 dark:border-brand-foreground-strong/40 bg-white/70 dark:bg-card/70 p-2.5 space-y-1">
                          <div className="flex items-center gap-1.5 font-bold text-xs text-brand-foreground-strong dark:text-brand-soft">
                            <span className="flex h-5 w-5 items-center justify-center rounded-full bg-brand-soft dark:bg-brand-foreground-strong/60 text-xs text-brand-soft-foreground dark:text-brand-soft">A</span>
                            <span>Download Forms</span>
                          </div>
                          <p className="text-xs text-muted-foreground">Download pre-filled Form-V and Form-VI generated by DocxEngine.</p>
                        </div>
                        <div className="rounded-lg border border-brand-soft-ring/70 dark:border-brand-foreground-strong/40 bg-white/70 dark:bg-card/70 p-2.5 space-y-1">
                          <div className="flex items-center gap-1.5 font-bold text-xs text-brand-foreground-strong dark:text-brand-soft">
                            <span className="flex h-5 w-5 items-center justify-center rounded-full bg-brand-soft dark:bg-brand-foreground-strong/60 text-xs text-brand-soft-foreground dark:text-brand-soft">B</span>
                            <span>Print on Bond</span>
                          </div>
                          <p className="text-xs text-muted-foreground">Print both generated forms clearly on standard legal bond paper.</p>
                        </div>
                        <div className="rounded-lg border border-brand-soft-ring/70 dark:border-brand-foreground-strong/40 bg-white/70 dark:bg-card/70 p-2.5 space-y-1">
                          <div className="flex items-center gap-1.5 font-bold text-xs text-brand-foreground-strong dark:text-brand-soft">
                            <span className="flex h-5 w-5 items-center justify-center rounded-full bg-brand-soft dark:bg-brand-foreground-strong/60 text-xs text-brand-soft-foreground dark:text-brand-soft">C</span>
                            <span>Wet-Ink Sign</span>
                          </div>
                          <p className="text-xs text-muted-foreground">Affix manual signatures (Candidate signature, Colliery Employee Witnesses signatures).</p>
                        </div>
                        <div className="rounded-lg border border-brand-soft-ring/70 dark:border-brand-foreground-strong/40 bg-white/70 dark:bg-card/70 p-2.5 space-y-1">
                          <div className="flex items-center gap-1.5 font-bold text-xs text-brand-foreground-strong dark:text-brand-soft">
                            <span className="flex h-5 w-5 items-center justify-center rounded-full bg-brand-soft dark:bg-brand-foreground-strong/60 text-xs text-brand-soft-foreground dark:text-brand-soft">D</span>
                            <span>Upload Scans</span>
                          </div>
                          <p className="text-xs text-muted-foreground">Upload the physically signed scans in the Statutory Document Center to complete the submission dossier.</p>
                        </div>
                      </div>
                    </div>

                    {/* ─── LIVE STATUTORY DOCUMENT PREVIEWS ─── */}
                    <div className="rounded-xl border border-border/80 bg-card p-4 space-y-4">
                      <div className="flex items-center justify-between border-b border-border/60 pb-2">
                        <div>
                          <h4 className="text-xs font-bold text-foreground flex items-center gap-2">
                            <FileText className="h-4 w-4 text-brand" />
                            Live Statutory Document Previews
                          </h4>
                          <p className="text-xs text-muted-foreground mt-0.5">
                            Inspect pre-filled statutory documents in real-time or download immediately for physical signatures.
                          </p>
                        </div>
                        <Badge variant="outline" className="text-xs border-success-300 text-success-700 bg-success-50 dark:bg-success-950/30">
                          Real-Time DocxEngine
                        </Badge>
                      </div>

                      {/* Clarified Statutory Pre-filled Document Notice Banner */}
                      <div className="rounded-lg border border-brand-soft-ring/80 bg-brand-soft/60 dark:border-brand-foreground-strong/50 dark:bg-brand-foreground-strong/20 p-3 text-xs space-y-1">
                        <div className="flex items-center gap-1.5 font-bold text-brand-foreground-strong dark:text-brand-soft">
                          <Info className="h-4 w-4 text-brand shrink-0" />
                          <span>Statutory Pre-filled Document Notice</span>
                        </div>
                        <p className="text-xs text-muted-foreground leading-relaxed">
                          This preview is generated from official nomination pool data recorded in the system. Upon clicking &apos;Submit Application&apos;, all your newly entered bio-data, relative details, and witness declarations will be irrevocably compiled into your official Form-V &amp; Form-VI dossiers.
                        </p>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        {/* Form-V Trigger Card */}
                        <div className="rounded-xl border border-brand-soft-ring/80 bg-brand-soft/30 dark:border-brand-foreground-strong/40 dark:bg-brand-foreground-strong/20 p-3.5 flex flex-col justify-between space-y-3">
                          <div className="space-y-1.5">
                            <div className="flex items-center justify-between">
                              <span className="text-xs font-bold text-foreground flex items-center gap-1.5">
                                <FileText className="h-4 w-4 text-brand shrink-0" />
                                Form-V (Bio-Data)
                              </span>
                              <Badge className="text-xs bg-brand hover:bg-brand-foreground-strong text-white font-medium">
                                Live PDF
                              </Badge>
                            </div>
                            <p className="text-xs text-muted-foreground leading-normal">
                              Personal credentials, verified PAN, educational qualifications, identification marks, and medical fitness affirmations.
                            </p>
                          </div>
                          <div className="flex items-center gap-2 pt-1">
                            <Button
                              type="button"
                              size="sm"
                              variant={previewDoc === 'form-v' ? 'default' : 'outline'}
                              className={cn(
                                'text-xs h-8 flex-1 flex items-center justify-center gap-1.5',
                                previewDoc === 'form-v' ? 'bg-brand hover:bg-brand-foreground-strong text-white' : 'border-brand-soft-ring text-brand-soft-foreground dark:border-brand-foreground-strong dark:text-brand-soft'
                              )}
                              onClick={() => {
                                if (!effectivePoolId) {
                                  toast.error('Preview is generated from saved pool record. No nomination pool record found.')
                                  return
                                }
                                setPreviewDoc((prev) => (prev === 'form-v' ? null : 'form-v'))
                              }}
                            >
                              <Eye className="h-3.5 w-3.5" />
                              {previewDoc === 'form-v' ? 'Hide Preview' : 'Preview Form-V (Bio-Data)'}
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              className="text-xs h-8 border-border text-foreground flex items-center gap-1"
                              disabled={!effectivePoolId}
                              onClick={() => {
                                if (!effectivePoolId) {
                                  toast.error('Preview is generated from saved pool record')
                                  return
                                }
                                window.open(`/api/employment/documents/download-form-v?pool_id=${encodeURIComponent(effectivePoolId)}`, '_blank')
                              }}
                              title="Download & Print Form-V (PDF)"
                            >
                              <Download className="h-3.5 w-3.5 text-muted-foreground" />
                              <span className="hidden sm:inline">Download</span>
                            </Button>
                          </div>
                        </div>

                        {/* Form-VI Trigger Card */}
                        <div className="rounded-xl border border-info-200/80 bg-info-50/30 dark:border-info-900/40 dark:bg-info-950/20 p-3.5 flex flex-col justify-between space-y-3">
                          <div className="space-y-1.5">
                            <div className="flex items-center justify-between">
                              <span className="text-xs font-bold text-foreground flex items-center gap-1.5">
                                <FileCheck2 className="h-4 w-4 text-info-600 shrink-0" />
                                Form-VI (Declarations)
                              </span>
                              <Badge className="text-xs bg-info-600 hover:bg-info-700 text-white font-medium">
                                Live PDF
                              </Badge>
                            </div>
                            <p className="text-xs text-muted-foreground leading-normal">
                              Genealogical lineage, never employed declaration, XOR cash compensation waiver, and 2 permanent ECL employee witnesses.
                            </p>
                          </div>
                          <div className="flex items-center gap-2 pt-1">
                            <Button
                              type="button"
                              size="sm"
                              variant={previewDoc === 'form-vi' ? 'default' : 'outline'}
                              className={cn(
                                'text-xs h-8 flex-1 flex items-center justify-center gap-1.5',
                                previewDoc === 'form-vi' ? 'bg-info-600 hover:bg-info-700 text-white' : 'border-info-300 text-info-700 dark:border-info-700 dark:text-info-300'
                              )}
                              onClick={() => {
                                if (!effectivePoolId) {
                                  toast.error('Preview is generated from saved pool record. No nomination pool record found.')
                                  return
                                }
                                setPreviewDoc((prev) => (prev === 'form-vi' ? null : 'form-vi'))
                              }}
                            >
                              <Eye className="h-3.5 w-3.5" />
                              {previewDoc === 'form-vi' ? 'Hide Preview' : 'Preview Form-VI (Declarations)'}
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              className="text-xs h-8 border-border text-foreground flex items-center gap-1"
                              disabled={!effectivePoolId}
                              onClick={() => {
                                if (!effectivePoolId) {
                                  toast.error('Preview is generated from saved pool record')
                                  return
                                }
                                window.open(`/api/employment/documents/download-form-vi?pool_id=${encodeURIComponent(effectivePoolId)}`, '_blank')
                              }}
                              title="Download & Print Form-VI (PDF)"
                            >
                              <Download className="h-3.5 w-3.5 text-muted-foreground" />
                              <span className="hidden sm:inline">Download</span>
                            </Button>
                          </div>
                        </div>
                      </div>

                      {/* In-Wizard Expandable Preview Drawer */}
                      {previewDoc && (
                        <div className="rounded-xl border border-brand-soft-ring dark:border-brand-foreground-strong bg-background shadow-sm overflow-hidden animate-in fade-in-50 zoom-in-95 duration-200">
                          {/* Header */}
                          <div className="bg-muted/40 px-3.5 py-2.5 border-b border-border flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                              {previewDoc === 'form-v' ? (
                                <FileText className="h-4 w-4 text-brand" />
                              ) : (
                                <FileCheck2 className="h-4 w-4 text-info-600" />
                              )}
                              <span className="text-xs font-bold text-foreground">
                                {previewDoc === 'form-v'
                                  ? 'Live Document Preview: Form-V (Bio-Data)'
                                  : 'Live Document Preview: Form-VI (Declarations & Witnesses)'}
                              </span>
                              <Badge variant="outline" className="text-xs border-success-300 text-success-700 bg-success-50 dark:bg-success-950/30">
                                Live PDF
                              </Badge>
                            </div>
                            <div className="flex items-center gap-1.5">
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                className="h-7 text-xs px-2.5 flex items-center gap-1.5 text-foreground hover:bg-muted"
                                onClick={() => {
                                  const url = `/api/employment/documents/download-${previewDoc}?pool_id=${encodeURIComponent(effectivePoolId)}`
                                  window.open(url, '_blank')
                                }}
                              >
                                <Download className="h-3.5 w-3.5 text-muted-foreground" />
                                <span>Download &amp; Print {previewDoc === 'form-v' ? 'Form-V' : 'Form-VI'} (PDF)</span>
                              </Button>
                              <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                className="h-7 w-7 p-0 text-muted-foreground hover:text-foreground"
                                onClick={() => setIsFullscreenPreview(true)}
                                title="Expand Fullscreen"
                              >
                                <Maximize2 className="h-3.5 w-3.5" />
                              </Button>
                              <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                className="h-7 w-7 p-0 text-muted-foreground hover:text-destructive"
                                onClick={() => setPreviewDoc(null)}
                                title="Close Preview"
                              >
                                <X className="h-3.5 w-3.5" />
                              </Button>
                            </div>
                          </div>

                          {/* Instruction Banner */}
                          <div className="bg-warning-500/10 border-b border-warning-500/20 px-3.5 py-2 text-xs text-warning-900 dark:text-warning-200 flex items-center gap-2">
                            <AlertCircle className="h-3.5 w-3.5 text-warning-600 shrink-0" />
                            <span>
                              <strong>Manual wet-ink signature required:</strong> After download, print and physically sign before uploading scanned copy.
                            </span>
                          </div>

                          {/* Pre-filled Notice Banner */}
                          <div className="bg-brand-500/10 border-b border-brand-500/20 px-3.5 py-2 text-xs text-brand-foreground-strong dark:text-brand-soft flex items-center gap-2">
                            <Info className="h-3.5 w-3.5 text-brand shrink-0" />
                            <span>
                              <strong>Statutory Pre-filled Document Notice:</strong> This preview is generated from official nomination pool data recorded in the system. Upon clicking &apos;Submit Application&apos;, all your newly entered bio-data, relative details, and witness declarations will be irrevocably compiled into your official Form-V &amp; Form-VI dossiers.
                            </span>
                          </div>

                          {/* PDF View Frame */}
                          {effectivePoolId ? (
                            <div className="p-3 bg-muted/10">
                              <iframe
                                src={`/api/employment/documents/download-${previewDoc}?pool_id=${encodeURIComponent(effectivePoolId)}&inline=true`}
                                className="w-full h-[500px] rounded-lg border border-border/80 bg-white shadow-inner"
                                title={previewDoc === 'form-v' ? 'Form-V Bio-Data Document' : 'Form-VI Declarations Document'}
                              />
                            </div>
                          ) : (
                            <div className="p-8 text-center space-y-2">
                              <AlertCircle className="h-8 w-8 mx-auto text-warning-500" />
                              <p className="text-xs font-semibold text-foreground">Preview is generated from saved pool record</p>
                              <p className="text-xs text-muted-foreground">No saved nomination pool ID detected. Please ensure candidate pool is registered first.</p>
                            </div>
                          )}
                        </div>
                      )}
                    </div>

                    {/* Final Declaration Acceptance Statement */}
                    <div className="rounded-xl border border-border/70 bg-muted/30 p-3 text-xs text-muted-foreground leading-relaxed">
                      <p>
                        <span className="font-semibold text-foreground">Solemn Statutory Undertaking:</span> By clicking "Submit Application", I hereby solemnly declare under the Indian Penal Code that all information, particulars, and declarations submitted above in Form-V and Form-VI are true, accurate, and authentic. I understand that submitting false particulars or misrepresenting landloser lineage will lead to immediate cancellation of nomination and criminal prosecution.
                      </p>
                    </div>
                  </div>
                )}
              </WizardShell>
            </form>
          </Form>
        )}

        {/* Fullscreen Document Preview Modal */}
        {isFullscreenPreview && previewDoc && (
          <div className="fixed inset-0 z-[100] bg-background/95 backdrop-blur-md flex flex-col p-4 sm:p-6 animate-in fade-in duration-200">
            <div className="flex items-center justify-between border-b border-border pb-3 mb-3">
              <div className="flex items-center gap-2.5">
                {previewDoc === 'form-v' ? (
                  <FileText className="h-5 w-5 text-brand" />
                ) : (
                  <FileCheck2 className="h-5 w-5 text-info-600" />
                )}
                <div>
                  <h3 className="text-sm font-bold text-foreground flex items-center gap-2">
                    {previewDoc === 'form-v' ? 'Live Preview: Form-V (Candidate Bio-Data)' : 'Live Preview: Form-VI (Declarations & Witnesses)'}
                    <Badge className="text-xs bg-brand hover:bg-brand-foreground-strong text-white">Live PDF</Badge>
                  </h3>
                  <p className="text-xs text-muted-foreground">
                    Manual wet-ink signature required: After download, print and physically sign before uploading scanned copy.
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  size="sm"
                  className="text-xs h-8 gap-1.5 bg-brand hover:bg-brand-foreground-strong text-white"
                  onClick={() => {
                    const url = `/api/employment/documents/download-${previewDoc}?pool_id=${encodeURIComponent(effectivePoolId)}`
                    window.open(url, '_blank')
                  }}
                >
                  <Download className="h-3.5 w-3.5" />
                  Download &amp; Print {previewDoc === 'form-v' ? 'Form-V' : 'Form-VI'} (PDF)
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-8 w-8 p-0"
                  onClick={() => setIsFullscreenPreview(false)}
                  title="Exit Fullscreen"
                >
                  <Minimize2 className="h-4 w-4" />
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-8 w-8 p-0"
                  onClick={() => {
                    setIsFullscreenPreview(false)
                    setPreviewDoc(null)
                  }}
                  title="Close Preview"
                >
                  <X className="h-4 w-4" />
                </Button>
              </div>
            </div>
            <div className="flex-1 w-full rounded-lg border border-border overflow-hidden bg-white shadow-lg">
              <iframe
                src={`/api/employment/documents/download-${previewDoc}?pool_id=${encodeURIComponent(effectivePoolId)}&inline=true`}
                className="w-full h-full"
                title="Fullscreen Statutory Document Preview"
              />
            </div>
          </div>
        )}
      </div>

      <NomineeSubmissionSuccessDialog
        open={showSuccessDialog}
        application={submittedApp}
        onClose={() => {
          setShowSuccessDialog(false)
          onSuccess?.(submittedApp)
        }}
        onProceedToUpload={(app) => {
          setShowSuccessDialog(false)
          onSuccess?.(app || submittedApp)
        }}
      />

      {/* ─── SIGNED DOCUMENT UPLOAD (Form-VI Stamp Paper) ─── */}
      {showSignedDocUpload && submittedApp && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 backdrop-blur-sm p-4 sm:p-6 animate-in fade-in duration-200"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowSignedDocUpload(false)
          }}
        >
          <div className="bg-card dark:bg-muted-900 border border-border dark:border-muted-800 rounded-2xl shadow-2xl w-full max-w-md p-6">
            <div className="flex items-start gap-3 mb-4">
              <div className="bg-warning-100 dark:bg-warning-900/30 p-2 rounded-lg text-warning-600 dark:text-warning-400">
                <AlertTriangle className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-foreground">
                  Upload Signed Documents (Statutory Requirement)
                </h3>
                <p className="text-xs text-muted-foreground mt-1">
                  Form-VI must be executed on Rs. 100 non-judicial stamp paper with candidate signature and two permanent ECL employee witnesses before upload.
                </p>
              </div>
            </div>

            <div className="space-y-3 mb-6">
              <div className="border border-dashed border-border rounded-lg p-4 text-center">
                <UploadCloud className="h-6 w-6 text-muted-foreground mb-2" />
                <p className="text-xs text-muted-foreground">
                  Click to upload signed Form-VI scan (PDF/JPG, max 10 MB)
                </p>
                <input
                  ref={signedDocInputRef}
                  type="file"
                  accept=".pdf,.jpg,.jpeg,.png"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0]
                    e.target.value = ''
                    if (file) {
                      handleSignedDocUpload(file)
                    }
                  }}
                />
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={isUploadingSignedDoc}
                  onClick={() => signedDocInputRef.current?.click()}
                  className="w-full text-xs"
                >
                  {isUploadingSignedDoc ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <UploadCloud className="h-3.5 w-3.5 mr-1.5" />
                  )}
                  {isUploadingSignedDoc ? 'Uploading...' : 'Choose File'}
                </Button>
                <p className="text-xs text-muted-foreground mt-1">
                  Stamp paper signed scans only — no digital signatures accepted.
                </p>
              </div>
            </div>

            <div className="flex items-center justify-between gap-3">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setShowSignedDocUpload(false)}
                className="flex-1 text-xs"
              >
                I'll Upload Later
              </Button>
              <Button
                type="button"
                variant="default"
                size="sm"
                disabled={isUploadingSignedDoc}
                onClick={() => {
                  setShowSignedDocUpload(false)
                  onSuccess?.(submittedApp)
                }}
                className="flex-1 text-xs"
              >
                Done
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
