'use client'

import React, { useState, useEffect } from 'react'
import { useForm, Controller } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import {
  CitizenEmploymentApplySchema,
  type CitizenEmploymentApplyInput,
} from '@/shared/schemas/employment-application.schema'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/shared/components/ui/dialog'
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
} from 'lucide-react'
import { toast } from 'sonner'
import { cn } from '@/lib/utils'

export interface NomineeApplicationWizardModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  poolId?: string | null
  citizen?: {
    id: string
    full_name: string
    pan_last4?: string | null
    pan_number?: string | null
    pan_hash?: string | null
    kyc_status?: string | null
  }
  onSuccess?: () => void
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

export function NomineeApplicationWizardModal({
  open,
  onOpenChange,
  poolId,
  citizen,
  onSuccess,
}: NomineeApplicationWizardModalProps) {
  const [currentStep, setCurrentStep] = useState(0)
  const [maxVisitedStep, setMaxVisitedStep] = useState(0)
  const [isLoadingPrefill, setIsLoadingPrefill] = useState(false)
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [prefillMeta, setPrefillMeta] = useState<any>(null)
  const [hasRelative, setHasRelative] = useState(false)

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

  // Auto-population logic on modal open
  useEffect(() => {
    if (!open || !poolId) return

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
  }, [open, poolId, citizen])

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

      toast.success(
        `Application ${resData.application?.application_code || ''} successfully submitted for scrutiny!`
      )
      onSuccess?.()
      onOpenChange(false)
    } catch (err: any) {
      toast.error(err.message || 'Submission failed. Please check the entered data.')
    } finally {
      setIsSubmitting(false)
    }
  }

  const formData = form.watch()

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto sm:max-w-4xl p-6">
        <DialogHeader className="border-b border-border/60 pb-3">
          <div className="flex items-center justify-between gap-3">
            <div>
              <DialogTitle className="flex items-center gap-2 text-lg font-bold text-foreground">
                <Briefcase className="h-5 w-5 text-purple-600" />
                Land Loser Employment Application Wizard
              </DialogTitle>
              <DialogDescription className="text-xs text-muted-foreground mt-0.5">
                Statutory Form-V (Nominee Bio-Data) &amp; Form-VI (Declarations &amp; Permanent Employee Witnesses)
              </DialogDescription>
            </div>
            {prefillMeta?.pooled_acreage && (
              <Badge variant="outline" className="text-xs border-purple-300 text-purple-700 dark:border-purple-800 dark:text-purple-300">
                Pooled: {prefillMeta.pooled_acreage} Acres
              </Badge>
            )}
          </div>
        </DialogHeader>

        {isLoadingPrefill ? (
          <div className="flex flex-col items-center justify-center py-20 space-y-3">
            <Loader2 className="h-8 w-8 animate-spin text-purple-600" />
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
                onSubmit={form.handleSubmit(onSubmit)}
                submitting={isSubmitting}
                submitLabel="Submit Application (Form-V & VI)"
                nextLabel="Save & Continue"
                backLabel="Back"
              >
                {/* ─── STEP 1: CANDIDATE BIO-DATA (FORM-V) ─── */}
                {currentStep === 0 && (
                  <div className="space-y-5 animate-in fade-in-50 duration-200">
                    <div className="rounded-xl border border-purple-200/80 bg-purple-50/50 p-3.5 dark:border-purple-900/50 dark:bg-purple-950/20 text-xs flex items-center justify-between">
                      <div className="flex items-center gap-2 text-purple-900 dark:text-purple-200">
                        <Sparkles className="h-4 w-4 text-purple-600 shrink-0" />
                        <span>
                          {prefillMeta?.is_paf
                            ? 'Auto-populated from Project PAF Census & Landowner Registry'
                            : 'Auto-populated from Verified Citizen Profile'}
                        </span>
                      </div>
                      <Badge variant="outline" className="border-purple-300 text-purple-700 text-[10px]">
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
                              <span className="text-[10px] text-emerald-600 font-medium flex items-center gap-1">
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
                            <FormMessage className="text-[11px] min-h-[1.25rem]" />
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
                            <FormMessage className="text-[11px] min-h-[1.25rem]" />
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
                            <FormMessage className="text-[11px] min-h-[1.25rem]" />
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
                            <FormMessage className="text-[11px] min-h-[1.25rem]" />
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
                            <FormMessage className="text-[11px] min-h-[1.25rem]" />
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
                            <FormMessage className="text-[11px] min-h-[1.25rem]" />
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
                            <FormMessage className="text-[11px] min-h-[1.25rem]" />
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
                            <FormMessage className="text-[11px] min-h-[1.25rem]" />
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
                            <FormControl>
                              <Input {...field} placeholder="e.g. Matriculation (10th) / Higher Secondary" className="h-8 text-xs" />
                            </FormControl>
                            <FormMessage className="text-[11px] min-h-[1.25rem]" />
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
                            <FormMessage className="text-[11px] min-h-[1.25rem]" />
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
                            <FormMessage className="text-[11px] min-h-[1.25rem]" />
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
                            <FormMessage className="text-[11px] min-h-[1.25rem]" />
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
                            <FormMessage className="text-[11px] min-h-[1.25rem]" />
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
                            <FormMessage className="text-[11px] min-h-[1.25rem]" />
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
                          <FormMessage className="text-[11px] min-h-[1.25rem]" />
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
                          <p className="text-[11px] text-muted-foreground">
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
                        <div className="grid grid-cols-2 gap-3 pt-2 border-t border-border/40">
                          <FormField
                            control={form.control}
                            name="form_v.relative_ecl_employee.name"
                            render={({ field }) => (
                              <FormItem className="space-y-1">
                                <FormLabel className="text-[11px] font-medium">Relative Employee Name *</FormLabel>
                                <FormControl>
                                  <Input {...field} value={field.value || ''} placeholder="Full Name" className="h-8 text-xs" />
                                </FormControl>
                                <FormMessage className="text-[11px] min-h-[1.25rem]" />
                              </FormItem>
                            )}
                          />

                          <FormField
                            control={form.control}
                            name="form_v.relative_ecl_employee.designation"
                            render={({ field }) => (
                              <FormItem className="space-y-1">
                                <FormLabel className="text-[11px] font-medium">Designation / Cadre *</FormLabel>
                                <FormControl>
                                  <Input {...field} value={field.value || ''} placeholder="e.g. Dumper Operator" className="h-8 text-xs" />
                                </FormControl>
                                <FormMessage className="text-[11px] min-h-[1.25rem]" />
                              </FormItem>
                            )}
                          />

                          <FormField
                            control={form.control}
                            name="form_v.relative_ecl_employee.colliery"
                            render={({ field }) => (
                              <FormItem className="space-y-1">
                                <FormLabel className="text-[11px] font-medium">Colliery / Mine Unit *</FormLabel>
                                <FormControl>
                                  <Input {...field} value={field.value || ''} placeholder="e.g. Sonepur Bazari OCP" className="h-8 text-xs" />
                                </FormControl>
                                <FormMessage className="text-[11px] min-h-[1.25rem]" />
                              </FormItem>
                            )}
                          />

                          <FormField
                            control={form.control}
                            name="form_v.relative_ecl_employee.relationship"
                            render={({ field }) => (
                              <FormItem className="space-y-1">
                                <FormLabel className="text-[11px] font-medium">Relationship *</FormLabel>
                                <FormControl>
                                  <Input {...field} value={field.value || ''} placeholder="e.g. Elder Brother / Uncle" className="h-8 text-xs" />
                                </FormControl>
                                <FormMessage className="text-[11px] min-h-[1.25rem]" />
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
                        <FormItem className="space-y-1 rounded-xl border border-teal-200 bg-teal-50/50 p-3.5 dark:border-teal-900/40 dark:bg-teal-950/20">
                          <div className="flex items-start gap-3">
                            <FormControl>
                              <Checkbox
                                checked={field.value}
                                onCheckedChange={field.onChange}
                                className="mt-0.5"
                              />
                            </FormControl>
                            <div className="space-y-0.5">
                              <FormLabel className="text-xs font-bold text-teal-950 dark:text-teal-200 cursor-pointer">
                                Medical Fitness Standard A-1 Declaration (Mandatory) *
                              </FormLabel>
                              <p className="text-[11px] text-muted-foreground leading-relaxed">
                                I affirm that I possess sound health, good vision, and physical fitness to undertake underground and surface mining employment duties in accordance with the Coal Mines Regulations (Standard A-1).
                              </p>
                            </div>
                          </div>
                          <FormMessage className="text-[11px] min-h-[1.25rem] text-destructive ml-7" />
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
                            Statutory Land Pooling Schedule (≥ 2.0000 Acres)
                          </h4>
                          <p className="text-[11px] text-muted-foreground">
                            Consolidated landholding surrendered under Coal India R&amp;R Policy 2012
                          </p>
                        </div>
                        <Badge variant="outline" className="text-xs font-bold border-emerald-400 bg-emerald-50 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
                          Pooled: {prefillMeta?.pooled_acreage || '2.0000'} Acres
                        </Badge>
                      </div>

                      <div className="rounded-lg border border-border/60 overflow-hidden text-xs">
                        <table className="w-full text-left">
                          <thead className="bg-muted/50 border-b border-border/60 text-[11px] font-semibold text-muted-foreground">
                            <tr>
                              <th className="p-2.5">Project / Colliery</th>
                              <th className="p-2.5">Nomination Pool ID</th>
                              <th className="p-2.5">Total Share (Acres)</th>
                              <th className="p-2.5">Gate Status</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-border/40">
                            <tr>
                              <td className="p-2.5 font-medium">{prefillMeta?.project_name || prefillMeta?.proj_cd || 'ECL Colliery'}</td>
                              <td className="p-2.5 font-mono text-[11px] text-muted-foreground truncate max-w-[150px]">
                                {prefillMeta?.pool_id || poolId}
                              </td>
                              <td className="p-2.5 font-bold text-foreground">{prefillMeta?.pooled_acreage || '2.0000'}</td>
                              <td className="p-2.5">
                                <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-300 font-semibold text-[11px]">
                                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                                  Statutory Threshold Satisfied
                                </span>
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
                          <p className="text-[11px] text-muted-foreground">
                            Specify genealogical lineage or legal nomination status as per Land Records
                          </p>
                          <FormMessage className="text-[11px] min-h-[1.25rem]" />
                        </FormItem>
                      )}
                    />

                    {/* Form-VI Statutory Affirmation 1: Never Employed */}
                    <FormField
                      control={form.control}
                      name="form_vi.never_employed_declaration"
                      render={({ field }) => (
                        <FormItem className="space-y-1 rounded-xl border border-amber-300/80 bg-amber-50/60 p-4 dark:border-amber-900/50 dark:bg-amber-950/20">
                          <div className="flex items-start gap-3">
                            <FormControl>
                              <Checkbox
                                checked={field.value}
                                onCheckedChange={field.onChange}
                                className="mt-0.5"
                              />
                            </FormControl>
                            <div className="space-y-1">
                              <FormLabel className="text-xs font-bold text-amber-950 dark:text-amber-200 cursor-pointer">
                                Statutory Affirmation: Lifetime Single-Job Limit (BR-1 / Policy 2012) *
                              </FormLabel>
                              <p className="text-[11px] text-muted-foreground leading-relaxed">
                                I solemnly declare that neither I nor any member of my family has ever been provided permanent employment in Coal India Limited or any of its subsidiary companies against this holding, nor have I claimed employment against any other land acquisition elsewhere.
                              </p>
                            </div>
                          </div>
                          <FormMessage className="text-[11px] min-h-[1.25rem] text-destructive ml-7" />
                        </FormItem>
                      )}
                    />

                    {/* Form-VI Statutory Affirmation 2: XOR Compensation Waiver */}
                    <FormField
                      control={form.control}
                      name="form_vi.xor_acknowledgment"
                      render={({ field }) => (
                        <FormItem className="space-y-1 rounded-xl border border-blue-300/80 bg-blue-50/60 p-4 dark:border-blue-900/50 dark:bg-blue-950/20">
                          <div className="flex items-start gap-3">
                            <FormControl>
                              <Checkbox
                                checked={field.value}
                                onCheckedChange={field.onChange}
                                className="mt-0.5"
                              />
                            </FormControl>
                            <div className="space-y-1">
                              <FormLabel className="text-xs font-bold text-blue-950 dark:text-blue-200 cursor-pointer">
                                Statutory Mutual Exclusivity Acknowledgement (XOR Burn Norm) *
                              </FormLabel>
                              <p className="text-[11px] text-muted-foreground leading-relaxed">
                                I acknowledge and agree that employment is claimed in lieu of cash compensation/annuity for the pooled landholding under the R&amp;R Norms, and that opting for employment permanently burns cash compensation rights for the pooled acreage.
                              </p>
                            </div>
                          </div>
                          <FormMessage className="text-[11px] min-h-[1.25rem] text-destructive ml-7" />
                        </FormItem>
                      )}
                    />
                  </div>
                )}

                {/* ─── STEP 3: PERMANENT ECL EMPLOYEE WITNESSES (FORM-VI) ─── */}
                {currentStep === 2 && (
                  <div className="space-y-5 animate-in fade-in-50 duration-200">
                    <div className="rounded-xl border border-purple-200/80 bg-purple-50/50 p-3.5 dark:border-purple-900/50 dark:bg-purple-950/20 text-xs flex items-center justify-between">
                      <div className="flex items-center gap-2 text-purple-900 dark:text-purple-200">
                        <Users className="h-4 w-4 text-purple-600 shrink-0" />
                        <span>
                          SOP Form-VI Mandate: Two permanent ECL employees must identify and witness candidate credentials.
                        </span>
                      </div>
                      <Badge variant="outline" className="border-purple-300 text-purple-700 text-[10px]">
                        2 Witnesses Required
                      </Badge>
                    </div>

                    {/* Witness 1 Card */}
                    <div className="rounded-xl border border-border/80 bg-card p-4 space-y-3">
                      <div className="flex items-center justify-between border-b border-border/50 pb-2">
                        <h4 className="text-xs font-bold text-foreground flex items-center gap-2">
                          <span className="flex h-5 w-5 items-center justify-center rounded-full bg-purple-100 text-purple-700 text-[10px] font-bold">1</span>
                          Permanent ECL Employee Witness 1
                        </h4>
                        <span className="text-[10px] text-muted-foreground">Permanent Colliery Staff</span>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        <FormField
                          control={form.control}
                          name="form_vi.witness_1.name"
                          render={({ field }) => (
                            <FormItem className="space-y-1">
                              <FormLabel className="text-[11px] font-semibold">Witness 1 Full Name *</FormLabel>
                              <FormControl>
                                <Input {...field} value={field.value || ''} placeholder="Full legal name" className="h-8 text-xs" />
                              </FormControl>
                              <FormMessage className="text-[11px] min-h-[1.25rem]" />
                            </FormItem>
                          )}
                        />

                        <FormField
                          control={form.control}
                          name="form_vi.witness_1.designation"
                          render={({ field }) => (
                            <FormItem className="space-y-1">
                              <FormLabel className="text-[11px] font-semibold">Designation / Cadre *</FormLabel>
                              <FormControl>
                                <Input {...field} value={field.value || ''} placeholder="e.g. Overman / Clerk / Mazdoor" className="h-8 text-xs" />
                              </FormControl>
                              <FormMessage className="text-[11px] min-h-[1.25rem]" />
                            </FormItem>
                          )}
                        />

                        <FormField
                          control={form.control}
                          name="form_vi.witness_1.um_no"
                          render={({ field }) => (
                            <FormItem className="space-y-1">
                              <FormLabel className="text-[11px] font-semibold">ECL UM No. / Employee Code *</FormLabel>
                              <FormControl>
                                <Input {...field} value={field.value || ''} placeholder="e.g. UM-102948" className="h-8 text-xs font-mono" />
                              </FormControl>
                              <FormMessage className="text-[11px] min-h-[1.25rem]" />
                            </FormItem>
                          )}
                        />

                        <FormField
                          control={form.control}
                          name="form_vi.witness_1.place_of_posting"
                          render={({ field }) => (
                            <FormItem className="space-y-1">
                              <FormLabel className="text-[11px] font-semibold">Place of Posting / Colliery *</FormLabel>
                              <FormControl>
                                <Input {...field} value={field.value || ''} placeholder="e.g. Sonepur Bazari Colliery" className="h-8 text-xs" />
                              </FormControl>
                              <FormMessage className="text-[11px] min-h-[1.25rem]" />
                            </FormItem>
                          )}
                        />
                      </div>
                    </div>

                    {/* Witness 2 Card */}
                    <div className="rounded-xl border border-border/80 bg-card p-4 space-y-3">
                      <div className="flex items-center justify-between border-b border-border/50 pb-2">
                        <h4 className="text-xs font-bold text-foreground flex items-center gap-2">
                          <span className="flex h-5 w-5 items-center justify-center rounded-full bg-purple-100 text-purple-700 text-[10px] font-bold">2</span>
                          Permanent ECL Employee Witness 2
                        </h4>
                        <span className="text-[10px] text-muted-foreground">Permanent Colliery Staff</span>
                      </div>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        <FormField
                          control={form.control}
                          name="form_vi.witness_2.name"
                          render={({ field }) => (
                            <FormItem className="space-y-1">
                              <FormLabel className="text-[11px] font-semibold">Witness 2 Full Name *</FormLabel>
                              <FormControl>
                                <Input {...field} value={field.value || ''} placeholder="Full legal name" className="h-8 text-xs" />
                              </FormControl>
                              <FormMessage className="text-[11px] min-h-[1.25rem]" />
                            </FormItem>
                          )}
                        />

                        <FormField
                          control={form.control}
                          name="form_vi.witness_2.designation"
                          render={({ field }) => (
                            <FormItem className="space-y-1">
                              <FormLabel className="text-[11px] font-semibold">Designation / Cadre *</FormLabel>
                              <FormControl>
                                <Input {...field} value={field.value || ''} placeholder="e.g. Mining Sirdar / Surveyor" className="h-8 text-xs" />
                              </FormControl>
                              <FormMessage className="text-[11px] min-h-[1.25rem]" />
                            </FormItem>
                          )}
                        />

                        <FormField
                          control={form.control}
                          name="form_vi.witness_2.um_no"
                          render={({ field }) => (
                            <FormItem className="space-y-1">
                              <FormLabel className="text-[11px] font-semibold">ECL UM No. / Employee Code *</FormLabel>
                              <FormControl>
                                <Input {...field} value={field.value || ''} placeholder="e.g. UM-204859" className="h-8 text-xs font-mono" />
                              </FormControl>
                              <FormMessage className="text-[11px] min-h-[1.25rem]" />
                            </FormItem>
                          )}
                        />

                        <FormField
                          control={form.control}
                          name="form_vi.witness_2.place_of_posting"
                          render={({ field }) => (
                            <FormItem className="space-y-1">
                              <FormLabel className="text-[11px] font-semibold">Place of Posting / Colliery *</FormLabel>
                              <FormControl>
                                <Input {...field} value={field.value || ''} placeholder="e.g. Jhanjra Area Office" className="h-8 text-xs" />
                              </FormControl>
                              <FormMessage className="text-[11px] min-h-[1.25rem]" />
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
                    <div className="rounded-xl border border-emerald-300/80 bg-emerald-50/50 p-4 dark:border-emerald-900/50 dark:bg-emerald-950/20 text-xs space-y-1">
                      <p className="font-bold text-emerald-900 dark:text-emerald-200 flex items-center gap-1.5">
                        <CheckCircle2 className="h-4 w-4 text-emerald-600" />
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
                          <User className="h-4 w-4 text-purple-600" />
                          Candidate Bio-Data Summary (Form-V)
                        </h4>
                        <Badge variant="outline" className="text-[10px] border-purple-300 text-purple-700">
                          {formData.form_v?.nominee_gender === 'M' ? 'Male' : formData.form_v?.nominee_gender === 'F' ? 'Female' : 'Transgender'} • {formData.form_v?.marital_status}
                        </Badge>
                      </div>

                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
                        <div>
                          <p className="text-[11px] text-muted-foreground">Full Name</p>
                          <p className="font-semibold text-foreground">{formData.form_v?.nominee_name || '—'}</p>
                        </div>
                        <div>
                          <p className="text-[11px] text-muted-foreground">Father / Husband</p>
                          <p className="font-semibold text-foreground">{formData.form_v?.nominee_father_name || '—'}</p>
                        </div>
                        <div>
                          <p className="text-[11px] text-muted-foreground">PAN Number</p>
                          <p className="font-mono font-bold text-foreground">{formData.form_v?.nominee_pan || '—'}</p>
                        </div>
                        <div>
                          <p className="text-[11px] text-muted-foreground">Date of Birth</p>
                          <p className="font-medium text-foreground">{formData.form_v?.nominee_dob || '—'}</p>
                        </div>
                        <div>
                          <p className="text-[11px] text-muted-foreground">Caste Category</p>
                          <p className="font-medium text-foreground">{formData.form_v?.nominee_category || '—'}</p>
                        </div>
                        <div>
                          <p className="text-[11px] text-muted-foreground">Contact Mobile</p>
                          <p className="font-medium text-foreground">{formData.form_v?.nominee_phone || '—'}</p>
                        </div>
                        <div className="col-span-2 sm:col-span-3">
                          <p className="text-[11px] text-muted-foreground">Residential Address</p>
                          <p className="font-medium text-foreground">{formData.form_v?.nominee_address || '—'}</p>
                        </div>
                        <div>
                          <p className="text-[11px] text-muted-foreground">Educational Qualifications</p>
                          <p className="font-medium text-foreground">{formData.form_v?.nominee_education || '—'}</p>
                        </div>
                        <div>
                          <p className="text-[11px] text-muted-foreground">Identification Mark 1</p>
                          <p className="font-medium text-foreground">{formData.form_v?.identification_mark_1 || '—'}</p>
                        </div>
                        <div>
                          <p className="text-[11px] text-muted-foreground">Medical Fitness</p>
                          <p className="font-semibold text-emerald-600 flex items-center gap-1">
                            <Check className="h-3 w-3" /> Standard A-1 Fit
                          </p>
                        </div>
                      </div>
                    </div>

                    {/* Summary Card 2: Relationship & Declarations (Form-VI) */}
                    <div className="rounded-xl border border-border/80 bg-card p-4 space-y-3">
                      <div className="flex items-center justify-between border-b border-border/60 pb-2">
                        <h4 className="text-xs font-bold text-foreground flex items-center gap-2">
                          <FileCheck2 className="h-4 w-4 text-purple-600" />
                          Declarations &amp; Plot Schedule (Form-VI)
                        </h4>
                        <Badge variant="outline" className="text-[10px] border-emerald-300 text-emerald-700">
                          Pooled: {prefillMeta?.pooled_acreage || '2.0000'} Acres
                        </Badge>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                        <div>
                          <p className="text-[11px] text-muted-foreground">Relationship to Landloser</p>
                          <p className="font-semibold text-foreground">{formData.form_vi?.relationship_with_landloser || '—'}</p>
                        </div>
                        <div>
                          <p className="text-[11px] text-muted-foreground">Colliery Project</p>
                          <p className="font-medium text-foreground">{prefillMeta?.project_name || 'ECL Colliery'}</p>
                        </div>
                        <div className="sm:col-span-2 space-y-1">
                          <div className="flex items-center gap-1.5 text-emerald-700 dark:text-emerald-300 text-[11px]">
                            <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                            <span>Never employed in CIL/subsidiaries declaration confirmed.</span>
                          </div>
                          <div className="flex items-center gap-1.5 text-blue-700 dark:text-blue-300 text-[11px]">
                            <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-blue-600" />
                            <span>Mutual exclusivity (XOR burn of monetary compensation) confirmed.</span>
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* Summary Card 3: Employee Witnesses */}
                    <div className="rounded-xl border border-border/80 bg-card p-4 space-y-3">
                      <h4 className="text-xs font-bold text-foreground flex items-center gap-2 border-b border-border/60 pb-2">
                        <Users className="h-4 w-4 text-purple-600" />
                        Permanent ECL Employee Witnesses
                      </h4>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                        <div className="rounded-lg border border-border/60 p-3 space-y-1 bg-muted/20">
                          <p className="font-bold text-foreground">Witness 1: {formData.form_vi?.witness_1?.name || 'Not provided'}</p>
                          <p className="text-[11px] text-muted-foreground">
                            {formData.form_vi?.witness_1?.designation || '—'} ({formData.form_vi?.witness_1?.um_no || '—'})
                          </p>
                          <p className="text-[11px] text-muted-foreground">{formData.form_vi?.witness_1?.place_of_posting || '—'}</p>
                        </div>

                        <div className="rounded-lg border border-border/60 p-3 space-y-1 bg-muted/20">
                          <p className="font-bold text-foreground">Witness 2: {formData.form_vi?.witness_2?.name || 'Not provided'}</p>
                          <p className="text-[11px] text-muted-foreground">
                            {formData.form_vi?.witness_2?.designation || '—'} ({formData.form_vi?.witness_2?.um_no || '—'})
                          </p>
                          <p className="text-[11px] text-muted-foreground">{formData.form_vi?.witness_2?.place_of_posting || '—'}</p>
                        </div>
                      </div>
                    </div>

                    {/* Final Declaration Acceptance Statement */}
                    <div className="rounded-xl border border-border/70 bg-muted/30 p-3 text-[11px] text-muted-foreground leading-relaxed">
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
      </DialogContent>
    </Dialog>
  )
}
