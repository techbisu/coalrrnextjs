'use client'

import React, { useEffect, useRef, useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { useTranslations } from 'next-intl'
import { Step1Schema, type Step1Input } from '@/shared/schemas/paf.schema'
import { Button } from '@/shared/components/ui/button'
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/shared/components/ui/form'
import { Input } from '@/shared/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/shared/components/ui/select'
import { Switch } from '@/shared/components/ui/switch'
import { Textarea } from '@/shared/components/ui/textarea'
import { PAF_CATEGORIES, PAF_SC_ST_OBC_CATEGORIES, PAF_DRAFT_AUTOSAVE_DEBOUNCE_MS, PAF_PAN_CHECK_DEBOUNCE_MS, PAF_FILE_ENTITY_TYPES } from '@/core/config/paf.config'
import { PAF_CENSUS_DOC_TYPES } from '@/core/config/paf-census-doc-types'
import { usePafDraft } from '@/modules/paf/hooks/usePafDraft'
import { usePanCheck } from '@/modules/paf/hooks/usePanCheck'
import { DocumentUploader } from '@/shared/components/coalrr'
import { debounce } from '@/shared/utils/debounce'
import { toast } from 'sonner'

import { Loader2, CheckCircle2, AlertTriangle, Landmark, ShieldAlert } from 'lucide-react'

export function Step1Identification({
  proposalId,
  pafId,
  onNext,
}: {
  proposalId: string
  pafId?: string
  onNext: (pafId: string) => void
}) {
  const t = useTranslations('paf_census')
  const { saveDraft } = usePafDraft(pafId)
  const { checkPan, isChecking: isCheckingPan, result: panCheckResult } = usePanCheck(proposalId)

  const [cutOffDate, setCutOffDate] = useState<string | null>(null)

  const form = useForm<Step1Input>({
    resolver: zodResolver(Step1Schema) as any,
    mode: 'onTouched',
    reValidateMode: 'onChange',
    defaultValues: {
          family_head_name: '',
          gender: 'M',
          pan: '',
          aadhaar: '',
          category: 'LANDOWNER',
          category_description: '',
          sc_st_obc: null,
          is_bpl: false,
          is_female_headed: false,
          has_disabled_member: false,
          income_source: '',
          occupation: '',
          bank_name: '',
          account_number: '',
          ifsc_code: '',
          branch_name: '',
          account_type: 'SAVINGS',
          verification_file_id: '',
          pan_card_file_id: '',
          bpl_cert_file_id: '',
          disability_cert_file_id: '',
          passbook_file_id: '',
          caste_cert_file_id: '',
          pan_verified: false,
          is_preverified: false,
          matched_source: null,
          owner_id: null,
        },
  })

  // Fetch proposal metadata to initialize statutory cut-off date
  useEffect(() => {
    if (proposalId) {
      fetch(`/api/proposals/${encodeURIComponent(proposalId)}`)
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => {
          const prop = d?.data || d
          if (prop?.notification_date) {
            setCutOffDate(prop.notification_date)
          }
        })
        .catch(() => {})
    }
  }, [proposalId])

  // Finding #33: 800ms PAN debounce
  const debouncedCheckPan = useRef(
    debounce((val: string) => {
      if (val && !val.includes('•') && val.length === 10) {
        checkPan(val)
      }
    }, PAF_PAN_CHECK_DEBOUNCE_MS)
  ).current

  // Enforce vulnerability rule: auto-derive is_female_headed when gender is female
  const watchedGender = form.watch('gender')
  useEffect(() => {
    if (watchedGender === 'F') {
      form.setValue('is_female_headed', true, { shouldValidate: true })
    }
  }, [watchedGender, form])

  // Auto-fill from cross-DB identity preverification (Module 7 Cross-DB Identity Verification)
  useEffect(() => {
    if (panCheckResult?.is_preverified) {
      const prof = panCheckResult.profile
      if (prof) {
        // Auto-fill family_head_name if empty or default
        const currentHead = form.getValues('family_head_name')
        if (!currentHead || currentHead.trim() === '') {
          if (prof.family_head_name) {
            form.setValue('family_head_name', prof.family_head_name, { shouldValidate: true })
          }
        }

        // Auto-fill gender if provided in profile (and auto-derive is_female_headed)
        if (prof.gender) {
          const gUpper = prof.gender.toUpperCase()
          const g: 'M' | 'F' | 'O' = gUpper.startsWith('F') ? 'F' : gUpper.startsWith('M') ? 'M' : 'O'
          form.setValue('gender', g, { shouldValidate: true })
          if (g === 'F') {
            form.setValue('is_female_headed', true, { shouldValidate: true })
          }
        }

        // Auto-fill sc_st_obc if present and currently empty
        if (prof.caste_category && !form.getValues('sc_st_obc')) {
          const catUpper = prof.caste_category.toUpperCase()
          if (PAF_SC_ST_OBC_CATEGORIES.includes(catUpper as any)) {
            form.setValue('sc_st_obc', catUpper as any, { shouldValidate: true })
          }
        }

        // Auto-fill occupation if present and currently empty
        if (prof.occupation && !form.getValues('occupation')) {
          form.setValue('occupation', prof.occupation, { shouldValidate: true })
        }

        // Auto-fill bank details if present and currently empty
        if (prof.bank_details) {
          const b = prof.bank_details
          if (b.bank_name && !form.getValues('bank_name')) {
            form.setValue('bank_name', b.bank_name, { shouldValidate: true })
          }
          if (b.account_number && !form.getValues('account_number')) {
            form.setValue('account_number', b.account_number, { shouldValidate: true })
          }
          if (b.ifsc_code && !form.getValues('ifsc_code')) {
            form.setValue('ifsc_code', b.ifsc_code, { shouldValidate: true })
          }
          if (b.branch_name && !form.getValues('branch_name')) {
            form.setValue('branch_name', b.branch_name, { shouldValidate: true })
          }
          if (b.account_type && !form.getValues('account_type')) {
            const accType = b.account_type.toUpperCase() === 'CURRENT' ? 'CURRENT' : 'SAVINGS'
            form.setValue('account_type', accType, { shouldValidate: true })
          }
        }
      }

      form.setValue('pan_verified', true, { shouldValidate: true })
      form.setValue('is_preverified', true)
      if (panCheckResult.matched_source) {
        form.setValue('matched_source', panCheckResult.matched_source)
      }
      if (panCheckResult.matched_owner_id) {
        form.setValue('owner_id', panCheckResult.matched_owner_id)
      }
    }
  }, [panCheckResult, form])

  // Watch for changes to autosave (only if pafId exists)
  useEffect(() => {
    if (!pafId) return
    const subscription = form.watch((value, { name }) => {
      // Don't auto-save while typing PAN or Aadhaar as they might be incomplete
      if (name === 'pan' || name === 'aadhaar') return
      
      const parsed = Step1Schema.safeParse(value)
      if (parsed.success) {
        saveDraft({ step1: parsed.data })
      }
    })
    return () => subscription.unsubscribe()
  }, [form, pafId, saveDraft])

  // Fetch initial data if pafId exists (Finding #5, #9, #16)
  useEffect(() => {
    if (pafId) {
      fetch(`/api/paf/family/${pafId}`)
        .then((res) => {
          if (!res.ok) return null
          return res.json()
        })
        .then((data) => {
          if (!data) return
          const payload = data?.data || data
          if (payload && payload.paf_id) {
            if (payload.cut_off_date) {
              setCutOffDate(payload.cut_off_date)
            }
            const bank = payload.socioeconomic?.bank_details || {}
            const isFemale = payload.gender === 'F' || Boolean(payload.is_female_headed)
            form.reset({
                          family_head_name: payload.family_head_name || '',
                          gender: payload.gender || (payload.is_female_headed ? 'F' : 'M'),
                          pan: payload.pan_last4 ? `••••••••${payload.pan_last4}` : '', // Masked
                          aadhaar: payload.aadhaar_last4 ? `••••••••${payload.aadhaar_last4}` : '', // Masked
                          category: payload.category || 'LANDOWNER',
                          category_description: payload.category_description || '',
                          sc_st_obc: payload.sc_st_obc || payload.sc_st_obc_category || null,
                          is_bpl: Boolean(payload.is_bpl),
                          is_female_headed: isFemale,
                          has_disabled_member: Boolean(payload.has_disabled_member),
                          income_source: payload.income_source || '',
                          occupation: payload.occupation || '',
                          bank_name: payload.bank_name || bank.bank_name || '',
                          account_number: payload.account_number || bank.account_number || '',
                          ifsc_code: payload.ifsc_code || bank.ifsc_code || '',
                          branch_name: payload.branch_name || bank.branch_name || '',
                          account_type: payload.account_type || bank.account_type || 'SAVINGS',
                          verification_file_id: payload.verification_file_id || bank.verification_file_id || '',
                          pan_card_file_id: payload.socioeconomic?.pan_card_file_id || payload.pan_card_file_id || '',
                          bpl_cert_file_id: payload.socioeconomic?.bpl_cert_file_id || payload.bpl_cert_file_id || '',
                          disability_cert_file_id: payload.socioeconomic?.disability_cert_file_id || payload.disability_cert_file_id || '',
                          passbook_file_id: payload.socioeconomic?.passbook_file_id || bank.passbook_file_id || payload.passbook_file_id || bank.verification_file_id || '',
                          caste_cert_file_id: payload.socioeconomic?.caste_cert_file_id || payload.caste_cert_file_id || '',
                        })
          }
        })
        .catch(() => {})
    }
  }, [pafId, form])

  const handleTranslateError = (key: string) => {
    const clean = key.replace(/^paf\./, '').replace(/^paf_census\./, '')
    return t(`errors.${clean}` as any, { defaultMessage: t(key as any, { defaultMessage: key }) })
  }

  const onSubmit = async (data: Step1Input) => {
    if (pafId) {
      // Already exists, sanitize masked fields before PATCH
      const step1Payload = { ...data }
      if (step1Payload.pan?.includes('•') || step1Payload.pan?.includes('*')) delete (step1Payload as any).pan
      if (step1Payload.aadhaar?.includes('•') || step1Payload.aadhaar?.includes('*')) delete (step1Payload as any).aadhaar
      try {
        const res = await fetch(`/api/paf/family/${pafId}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ step1: step1Payload }),
        })
        const result = await res.json().catch(() => ({}))
        if (!res.ok) {
          const errKey = result.error || 'Failed to update family'
          toast.error(handleTranslateError(errKey))
          return
        }
        onNext(pafId)
      } catch (err) {
        toast.error('Failed to update family')
      }
    } else {
      // Create new PAF
      try {
        const res = await fetch('/api/paf/family', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ proposal_id: proposalId, step1: data }),
        })
        const result = await res.json()
        if (!res.ok) {
          const errKey = result.error || 'Failed to register family'
          toast.error(handleTranslateError(errKey))
          return
        }
        const newPafId = result.data?.paf_id || result.paf_id
        if (newPafId) {
          onNext(newPafId)
        } else {
          toast.error('Failed to register family')
        }
      } catch (err) {
        toast.error('Failed to register family')
      }
    }
  }

  const selectedCategory = form.watch('category')
  const isBpl = form.watch('is_bpl')
  const hasDisabled = form.watch('has_disabled_member')
  const watchedScStObc = form.watch('sc_st_obc')

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-semibold">{t('step1.title', { defaultMessage: 'Family Identification' })}</h2>
        <p className="text-sm text-muted-foreground">
          {t('step1.description', { defaultMessage: 'Enter basic demographics and PAN information.' })}
        </p>
      </div>

      {/* Statutory Baseline: Cut-off Date Banner */}
      <div className="flex items-center justify-between rounded-xl border border-primary/20 bg-primary/5 p-4 shadow-sm">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <span className="text-xs font-bold uppercase tracking-wider text-primary">
              {t('step1.statutory_baseline', { defaultMessage: 'Statutory Baseline' })}
            </span>
            <span className="inline-flex items-center px-2 py-0.5 rounded text-xs font-medium bg-primary/10 text-primary">
              {t('step1.baseline_active', { defaultMessage: 'Active' })}
            </span>
          </div>
          <h4 className="text-sm font-semibold">
            {t('fields.cut_off_date', { defaultMessage: 'Cut-off Date' })}: {cutOffDate ? new Date(cutOffDate).toLocaleDateString() : t('step1.cut_off_pending', { defaultMessage: 'Gazette Preliminary Notification Pending' })}
          </h4>
          <p className="text-xs text-muted-foreground">
            {t('step1.cut_off_description', { defaultMessage: 'All eligibility criteria (major member age, non-titleholder 3-year dependency, asset baseline) evaluate against this date.' })}
          </p>
        </div>
        <Landmark className="w-8 h-8 text-primary/40 shrink-0" />
      </div>

      <Form {...form}>
        <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <FormField
              control={form.control}
              name="family_head_name"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>{t('fields.family_head_name', { defaultMessage: 'Family Head Name' })}</FormLabel>
                  <FormControl>
                    <Input {...field} aria-invalid={!!form.formState.errors.family_head_name} />
                  </FormControl>
                  <FormMessage className="min-h-[1.25rem]" />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="gender"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>{t('fields.gender', { defaultMessage: 'Gender of Head' })}</FormLabel>
                  <Select
                    onValueChange={(val) => {
                      field.onChange(val)
                      // Auto-derive is_female_headed when gender is female
                      if (val === 'F') {
                        form.setValue('is_female_headed', true, { shouldValidate: true })
                      } else {
                        form.setValue('is_female_headed', false, { shouldValidate: true })
                      }
                    }}
                    value={field.value || 'M'}
                  >
                    <FormControl>
                      <SelectTrigger aria-invalid={!!form.formState.errors.gender}>
                        <SelectValue placeholder={t('placeholders.select_gender', { defaultMessage: 'Select gender' })} />
                      </SelectTrigger>
                    </FormControl>
                    <SelectContent>
                      <SelectItem value="M">{t('gender.m', { defaultMessage: 'Male' })}</SelectItem>
                      <SelectItem value="F">{t('gender.f', { defaultMessage: 'Female' })}</SelectItem>
                      <SelectItem value="O">{t('gender.o', { defaultMessage: 'Other' })}</SelectItem>
                    </SelectContent>
                  </Select>
                  <FormMessage className="min-h-[1.25rem]" />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="pan"
              render={({ field }) => (
                <FormItem>
                  <div className="flex items-center justify-between">
                    <FormLabel>{t('fields.pan', { defaultMessage: 'PAN Number' })}</FormLabel>
                    {isCheckingPan && (
                      <span className="flex items-center text-xs text-muted-foreground gap-1">
                        <Loader2 className="w-3 h-3 animate-spin" /> {t('pan.checking', { defaultMessage: 'Checking PAN...' })}
                      </span>
                    )}
                  </div>
                  <FormControl>
                    <Input 
                      {...field} 
                      disabled={!!pafId} // Cannot edit PAN after initial creation
                      aria-invalid={!!form.formState.errors.pan} 
                      placeholder="ABCDE1234F"
                      onChange={(e) => {
                        field.onChange(e)
                        if (!pafId) debouncedCheckPan(e.target.value)
                      }}
                    />
                  </FormControl>
                  {/* PAN Verification Feedback */}
                  {!pafId && panCheckResult && (
                    <div className="mt-1 space-y-1">
                      {panCheckResult.is_preverified && (
                        <span className="text-xs text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 rounded px-2 py-0.5 flex items-center gap-1 font-medium">
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                          ✓ Verified Identity in COALRR Registry ({panCheckResult.matched_source}) — PAN Auto-Attested
                        </span>
                      )}
                      {panCheckResult.status === 'ok' && !panCheckResult.is_preverified && (
                        <span className="text-xs text-success dark:text-success flex items-center gap-1 font-medium">
                          <CheckCircle2 className="w-3.5 h-3.5" /> {t('pan.available', { defaultMessage: 'PAN is valid & available' })}
                        </span>
                      )}
                      {panCheckResult.status === 'DUPLICATE_IN_PROPOS' && (
                        <span className="text-xs text-destructive flex items-center gap-1 font-medium">
                          <ShieldAlert className="w-3.5 h-3.5" />
                          {t('pan.duplicate', { 
                            defaultMessage: 'PAN already exists in this proposal ({pafId})',
                            pafId: panCheckResult.existingPafId || '' 
                          })}
                        </span>
                      )}
                      {panCheckResult.status === 'WARNING_CROSS_PROJECT' && (
                        <span className="text-xs text-warning dark:text-warning flex items-center gap-1 font-medium">
                          <AlertTriangle className="w-3.5 h-3.5" />
                          {t('pan.cross_project_warning', { 
                            defaultMessage: 'Warning: PAN is associated with another project.' 
                          })}
                        </span>
                      )}
                    </div>
                  )}
                  <FormMessage className="min-h-[1.25rem]" />
                </FormItem>
              )}
            />

            {/* PAN Card Physical Document Attachment */}
            <FormField
              control={form.control}
              name="pan_card_file_id"
              render={({ field }) => (
                <FormItem className="col-span-1 md:col-span-2">
                  <FormLabel>{t('fields.pan_card_document', { defaultMessage: 'Attach PAN Card Scan / Photo' })}</FormLabel>
                  <DocumentUploader
                    checklist_item_key="paf_pan_card"
                    mode="single"
                    label={t('step1.upload_pan_card', { defaultMessage: 'Attach PAN Card (PDF/Image)' })}
                    fileId={field.value || undefined}
                    entity_type={PAF_FILE_ENTITY_TYPES.FAMILY}
                    entity_id={pafId || 'draft-pan'}
                    module="paf"
                    tag={PAF_CENSUS_DOC_TYPES.PAN_CARD}
                    tags={[PAF_CENSUS_DOC_TYPES.PAN_CARD]}
                    onChange={(doc) => {
                      const d = Array.isArray(doc) ? doc[0] : doc
                      if (d?.id) {
                        form.setValue('pan_card_file_id', d.id, { shouldValidate: true, shouldDirty: true })
                      }
                    }}
                    onRemove={() => {
                      form.setValue('pan_card_file_id', '', { shouldValidate: true, shouldDirty: true })
                    }}
                  />
                  <span className="text-[11px] text-muted-foreground">
                    {t('step1.pan_document_hint', { defaultMessage: 'Required for verification officer authentication.' })}
                  </span>
                  <FormMessage className="min-h-[1.25rem]" />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="aadhaar"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>{t('fields.aadhaar', { defaultMessage: 'Aadhaar (Optional)' })}</FormLabel>
                  <FormControl>
                    <Input 
                      {...field} 
                      value={field.value || ''}
                      disabled={!!pafId && !!field.value && field.value.includes('•')} // Cannot edit if masked
                      aria-invalid={!!form.formState.errors.aadhaar} 
                      placeholder="123412341234"
                    />
                  </FormControl>
                  <FormMessage className="min-h-[1.25rem]" />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="category"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>{t('fields.category', { defaultMessage: 'Category' })}</FormLabel>
                  <Select onValueChange={field.onChange} value={field.value}>
                    <FormControl>
                      <SelectTrigger aria-invalid={!!form.formState.errors.category}>
                        <SelectValue placeholder={t('placeholders.select_category', { defaultMessage: 'Select a category' })} />
                      </SelectTrigger>
                    </FormControl>
                    <SelectContent>
                      {PAF_CATEGORIES.map((cat) => (
                        <SelectItem key={cat} value={cat}>
                          {t(`categories.${cat}`, { defaultMessage: cat })}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <FormMessage className="min-h-[1.25rem]" />
                </FormItem>
              )}
            />

            {selectedCategory === 'OTHER' && (
              <FormField
                control={form.control}
                name="category_description"
                render={({ field }) => (
                  <FormItem className="col-span-1 md:col-span-2">
                    <FormLabel>{t('fields.category_description', { defaultMessage: 'Description for OTHER Category' })}</FormLabel>
                    <FormControl>
                      <Textarea {...field} value={field.value || ''} aria-invalid={!!form.formState.errors.category_description} />
                    </FormControl>
                    <FormMessage className="min-h-[1.25rem]" />
                  </FormItem>
                )}
              />
            )}

            <FormField
              control={form.control}
              name="sc_st_obc"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>{t('fields.sc_st_obc', { defaultMessage: 'Social Category (SC/ST/OBC)' })}</FormLabel>
                  <Select onValueChange={field.onChange} value={field.value || ''}>
                    <FormControl>
                      <SelectTrigger aria-invalid={!!form.formState.errors.sc_st_obc}>
                        <SelectValue placeholder={t('placeholders.select', { defaultMessage: 'Select' })} />
                      </SelectTrigger>
                    </FormControl>
                    <SelectContent>
                      {PAF_SC_ST_OBC_CATEGORIES.map((cat) => (
                        <SelectItem key={cat} value={cat}>
                          {t(`sc_st_obc.${cat}`, { defaultMessage: cat })}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <FormMessage className="min-h-[1.25rem]" />
                </FormItem>
              )}
            />

            {['SC', 'ST', 'OBC'].includes(watchedScStObc || '') && (
              <FormField
                control={form.control}
                name="caste_cert_file_id"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>{t('fields.caste_cert_document', { defaultMessage: 'Attach Caste Certificate (SC/ST/OBC)' })}</FormLabel>
                    <FormControl>
                      <DocumentUploader
                        checklist_item_key="paf_caste_cert"
                        mode="single"
                        label={t('step1.upload_caste_cert', { defaultMessage: 'Attach Caste Certificate' })}
                        fileId={field.value || undefined}
                        entity_type={PAF_FILE_ENTITY_TYPES.FAMILY}
                        entity_id={pafId || 'draft-caste'}
                        module="paf"
                        tag={PAF_CENSUS_DOC_TYPES.CASTE_CERTIFICATE}
                        tags={[PAF_CENSUS_DOC_TYPES.CASTE_CERTIFICATE]}
                        onChange={(doc) => {
                          const d = Array.isArray(doc) ? doc[0] : doc
                          if (d?.id) {
                            form.setValue('caste_cert_file_id', d.id, { shouldValidate: true, shouldDirty: true })
                          }
                        }}
                        onRemove={() => {
                          form.setValue('caste_cert_file_id', '', { shouldValidate: true, shouldDirty: true })
                        }}
                      />
                    </FormControl>
                    <span className="text-[11px] text-muted-foreground block">
                      {t('step1.caste_document_hint', { defaultMessage: 'Required for statutory reservation and special R&R entitlement verification.' })}
                    </span>
                    <FormMessage className="min-h-[1.25rem]" />
                  </FormItem>
                )}
              />
            )}

            <FormField
              control={form.control}
              name="income_source"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>{t('fields.income_source', { defaultMessage: 'Primary Income Source' })}</FormLabel>
                  <FormControl>
                    <Input {...field} value={field.value || ''} aria-invalid={!!form.formState.errors.income_source} />
                  </FormControl>
                  <FormMessage className="min-h-[1.25rem]" />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="occupation"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>{t('fields.occupation', { defaultMessage: 'Primary Occupation' })}</FormLabel>
                  <FormControl>
                    <Input {...field} value={field.value || ''} aria-invalid={!!form.formState.errors.occupation} />
                  </FormControl>
                  <FormMessage className="min-h-[1.25rem]" />
                </FormItem>
              )}
            />
          </div>

          {/* Demographic & Vulnerability Flags */}
          <div className="space-y-4 rounded-xl border p-4 bg-muted/10">
            <h3 className="font-semibold text-sm tracking-tight">{t('step1.flags', { defaultMessage: 'Demographic & Vulnerability Flags' })}</h3>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="space-y-2">
                <FormField
                  control={form.control}
                  name="is_bpl"
                  render={({ field }) => (
                    <FormItem className="flex flex-row items-center justify-between rounded-lg border p-3 shadow-sm bg-card">
                      <div className="space-y-0.5">
                        <FormLabel>{t('fields.is_bpl', { defaultMessage: 'Below Poverty Line (BPL)' })}</FormLabel>
                      </div>
                      <FormControl>
                        <Switch checked={field.value} onCheckedChange={field.onChange} />
                      </FormControl>
                    </FormItem>
                  )}
                />
                {isBpl && (
                  <FormField
                    control={form.control}
                    name="bpl_cert_file_id"
                    render={({ field }) => (
                      <FormItem className="pt-1">
                        <DocumentUploader
                          checklist_item_key="paf_bpl_cert"
                          mode="single"
                          label={t('step1.upload_bpl_cert', { defaultMessage: 'Attach BPL Certificate' })}
                          fileId={field.value || undefined}
                          entity_type={PAF_FILE_ENTITY_TYPES.FAMILY}
                          entity_id={pafId || 'draft-bpl'}
                          module="paf"
                          tag={PAF_CENSUS_DOC_TYPES.BPL_CERTIFICATE}
                          tags={[PAF_CENSUS_DOC_TYPES.BPL_CERTIFICATE]}
                          onChange={(doc) => {
                            const d = Array.isArray(doc) ? doc[0] : doc
                            if (d?.id) {
                              form.setValue('bpl_cert_file_id', d.id, { shouldValidate: true, shouldDirty: true })
                            }
                          }}
                          onRemove={() => {
                            form.setValue('bpl_cert_file_id', '', { shouldValidate: true, shouldDirty: true })
                          }}
                        />
                      </FormItem>
                    )}
                  />
                )}
              </div>

              <div className="space-y-2">
                <FormField
                  control={form.control}
                  name="is_female_headed"
                  render={({ field }) => (
                    <FormItem className="flex flex-row items-center justify-between rounded-lg border p-3 shadow-sm bg-card">
                      <div className="space-y-0.5">
                        <FormLabel>{t('fields.is_female_headed', { defaultMessage: 'Female-Headed' })}</FormLabel>
                      </div>
                      <FormControl>
                        <Switch
                          checked={field.value}
                          disabled={watchedGender === 'F'}
                          onCheckedChange={field.onChange}
                        />
                      </FormControl>
                    </FormItem>
                  )}
                />
              </div>

              <div className="space-y-2">
                <FormField
                  control={form.control}
                  name="has_disabled_member"
                  render={({ field }) => (
                    <FormItem className="flex flex-row items-center justify-between rounded-lg border p-3 shadow-sm bg-card">
                      <div className="space-y-0.5">
                        <FormLabel>{t('fields.has_disabled_member', { defaultMessage: 'Disabled Member' })}</FormLabel>
                      </div>
                      <FormControl>
                        <Switch checked={field.value} onCheckedChange={field.onChange} />
                      </FormControl>
                    </FormItem>
                  )}
                />
                {hasDisabled && (
                  <FormField
                    control={form.control}
                    name="disability_cert_file_id"
                    render={({ field }) => (
                      <FormItem className="pt-1">
                        <DocumentUploader
                          checklist_item_key="paf_disability_cert"
                          mode="single"
                          label={t('step1.upload_disability_cert', { defaultMessage: 'Attach Disability Certificate' })}
                          fileId={field.value || undefined}
                          entity_type={PAF_FILE_ENTITY_TYPES.FAMILY}
                          entity_id={pafId || 'draft-disability'}
                          module="paf"
                          tag={PAF_CENSUS_DOC_TYPES.DISABILITY_CERTIFICATE}
                          tags={[PAF_CENSUS_DOC_TYPES.DISABILITY_CERTIFICATE]}
                          onChange={(doc) => {
                            const d = Array.isArray(doc) ? doc[0] : doc
                            if (d?.id) {
                              form.setValue('disability_cert_file_id', d.id, { shouldValidate: true, shouldDirty: true })
                            }
                          }}
                          onRemove={() => {
                            form.setValue('disability_cert_file_id', '', { shouldValidate: true, shouldDirty: true })
                          }}
                        />
                      </FormItem>
                    )}
                  />
                )}
              </div>
            </div>
          </div>

          {/* Bank Account Collection Subform */}
          <div className="space-y-4 rounded-xl border p-4 bg-muted/10">
            <div className="flex items-center gap-2">
              <Landmark className="w-4 h-4 text-primary" />
              <div>
                <h3 className="font-semibold text-sm tracking-tight">{t('step1.bank_details_title', { defaultMessage: 'Bank Account Collection' })}</h3>
                <p className="text-xs text-muted-foreground">{t('step1.bank_details_desc', { defaultMessage: 'Primary bank account for compensation & direct benefit transfers' })}</p>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <FormField
                control={form.control}
                name="bank_name"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>{t('fields.bank_name', { defaultMessage: 'Bank Name' })}</FormLabel>
                    <FormControl>
                      <Input {...field} value={field.value || ''} placeholder={t('placeholders.bank_name', { defaultMessage: 'e.g. State Bank of India' })} aria-invalid={!!form.formState.errors.bank_name} />
                    </FormControl>
                    <FormMessage className="min-h-[1.25rem]" />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="account_number"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>{t('fields.account_number', { defaultMessage: 'Account Number' })}</FormLabel>
                    <FormControl>
                      <Input {...field} value={field.value || ''} placeholder={t('placeholders.account_number', { defaultMessage: 'Account Number' })} aria-invalid={!!form.formState.errors.account_number} />
                    </FormControl>
                    <FormMessage className="min-h-[1.25rem]" />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="ifsc_code"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>{t('fields.ifsc_code', { defaultMessage: 'IFSC Code' })}</FormLabel>
                    <FormControl>
                      <Input {...field} value={field.value || ''} placeholder={t('placeholders.ifsc_code', { defaultMessage: 'e.g. SBIN0001234' })} maxLength={11} aria-invalid={!!form.formState.errors.ifsc_code} />
                    </FormControl>
                    <FormMessage className="min-h-[1.25rem]" />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="branch_name"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>{t('fields.branch_name', { defaultMessage: 'Branch Name' })}</FormLabel>
                    <FormControl>
                      <Input {...field} value={field.value || ''} placeholder={t('placeholders.branch_name', { defaultMessage: 'Branch Name / Location' })} aria-invalid={!!form.formState.errors.branch_name} />
                    </FormControl>
                    <FormMessage className="min-h-[1.25rem]" />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="account_type"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>{t('fields.account_type', { defaultMessage: 'Account Type' })}</FormLabel>
                    <Select onValueChange={field.onChange} value={field.value || 'SAVINGS'}>
                      <FormControl>
                        <SelectTrigger aria-invalid={!!form.formState.errors.account_type}>
                          <SelectValue placeholder={t('placeholders.select_type', { defaultMessage: 'Select type' })} />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        <SelectItem value="SAVINGS">{t('fields.account_type_savings', { defaultMessage: 'Savings Account' })}</SelectItem>
                        <SelectItem value="CURRENT">{t('fields.account_type_current', { defaultMessage: 'Current Account' })}</SelectItem>
                      </SelectContent>
                    </Select>
                    <FormMessage className="min-h-[1.25rem]" />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="passbook_file_id"
                render={({ field }) => (
                  <FormItem className="col-span-1 md:col-span-2">
                    <FormLabel>{t('fields.passbook_upload', { defaultMessage: 'Passbook / Cheque Scan' })}</FormLabel>
                    <FormControl>
                      <div className="pt-0.5">
                        <DocumentUploader
                          checklist_item_key="paf_passbook"
                          mode="single"
                          label={t('step1.upload_passbook', { defaultMessage: 'Attach Passbook / Cancelled Cheque' })}
                          fileId={field.value || undefined}
                          entity_type={PAF_FILE_ENTITY_TYPES.FAMILY}
                          entity_id={pafId || 'draft-passbook'}
                          module="paf"
                          tag={PAF_CENSUS_DOC_TYPES.BANK_PASSBOOK}
                          tags={[PAF_CENSUS_DOC_TYPES.BANK_PASSBOOK]}
                          onChange={(doc) => {
                            const d = Array.isArray(doc) ? doc[0] : doc
                            if (d?.id) {
                              form.setValue('passbook_file_id', d.id, { shouldValidate: true, shouldDirty: true })
                            }
                          }}
                          onRemove={() => {
                            form.setValue('passbook_file_id', '', { shouldValidate: true, shouldDirty: true })
                          }}
                        />
                      </div>
                    </FormControl>
                    <span className="text-[11px] text-muted-foreground">
                      {t('step1.passbook_document_hint', { defaultMessage: 'Copy of passbook front page or cancelled cheque for DBT account validation.' })}
                    </span>
                    <FormMessage className="min-h-[1.25rem]" />
                  </FormItem>
                )}
              />
            </div>
          </div>

          <div className="flex justify-end">
            <Button type="submit">{t('actions.next_members', { defaultMessage: 'Next: Members →' })}</Button>
          </div>
        </form>
      </Form>
    </div>
  )
}
