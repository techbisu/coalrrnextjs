'use client'

import React, { useEffect, useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { useTranslations } from 'next-intl'
import { Step4Schema, type Step4Input } from '@/shared/schemas/paf.schema'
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
import { toast } from 'sonner'
import { usePafDraft } from '../../hooks/usePafDraft'
import { FileUploader } from '@/modules/file-management/components/FileUploader'
import { PAF_CENSUS_DOC_TYPES } from '@/core/config/paf-census-doc-types'
import { PAF_FILE_ENTITY_TYPES } from '@/core/config/paf.config'

export function Step4SocioEconomic({
  pafId,
  proposalId,
  onNext,
}: {
  pafId: string
  proposalId?: string
  onNext: () => void
}) {
  const t = useTranslations('paf_census')
  const { saveDraft } = usePafDraft(pafId)
  const [isSaving, setIsSaving] = useState(false)
  const [cutOffDate, setCutOffDate] = useState<string | null>(null)

  const form = useForm<Step4Input>({
    resolver: zodResolver(Step4Schema) as any,
    mode: 'onTouched',
    reValidateMode: 'onChange',
    defaultValues: {
      income_source: '',
      monthly_income_band: undefined,
      house_type: undefined,
      land_elsewhere: false,
      land_elsewhere_details: '',
      dependency_years: null,
      residence_proof_file_id: '',
      socioeconomic: {},
    },
  })

  // Autosave
  useEffect(() => {
    if (!pafId) return
    const subscription = form.watch((value) => {
      const parsed = Step4Schema.safeParse(value)
      if (parsed.success) {
        saveDraft({ step4: parsed.data })
      }
    })
    return () => subscription.unsubscribe()
  }, [form, pafId, saveDraft])

  // Fetch initial data
  useEffect(() => {
    if (pafId) {
      fetch(`/api/paf/family/${pafId}`)
        .then((res) => {
          if (!res.ok) return null
          return res.json()
        })
        .then((data) => {
          if (!data) return
          const payload = data.data || data
          if (payload) {
            if (payload.cut_off_date) {
              setCutOffDate(payload.cut_off_date)
            }
            const socio = (payload.socioeconomic as Record<string, any>) || {}
            form.reset({
              income_source: payload.income_source || socio.income_source || '',
              monthly_income_band: payload.monthly_income_band || socio.monthly_income_band || null,
              house_type: payload.house_type || socio.house_type || null,
              land_elsewhere: Boolean(payload.land_elsewhere || socio.land_elsewhere),
              land_elsewhere_details: socio.land_elsewhere_details || '',
              dependency_years: payload.dependency_years || null,
              residence_proof_file_id: socio.residence_proof_file_id || '',
              socioeconomic: socio,
            })
          }
        })
        .catch(() => {})
    } else if (proposalId) {
      fetch(`/api/proposals/${encodeURIComponent(proposalId)}`)
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => {
          const prop = d?.data || d
          if (prop?.notification_date) setCutOffDate(prop.notification_date)
        })
        .catch(() => {})
    }
  }, [pafId, proposalId, form])

  const onSubmit = async (data: Step4Input) => {
    setIsSaving(true)
    try {
      const res = await fetch(`/api/paf/family/${pafId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ step4: data }),
      })
      if (!res.ok) throw new Error('Failed to save data')
      onNext()
    } catch (error) {
      toast.error('Failed to save socio-economic data')
    } finally {
      setIsSaving(false)
    }
  }

  const hasLandElsewhere = form.watch('land_elsewhere')

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-semibold">{t('step4.title', { defaultMessage: 'Socio-Economic Data' })}</h2>
        <p className="text-sm text-muted-foreground">
          {t('step4.description', { defaultMessage: 'Enter additional socio-economic details for R&R planning.' })}
        </p>
        {cutOffDate && (
          <p className="text-xs text-primary font-medium mt-1">
            {t('step4.cut_off_baseline_note', { defaultMessage: 'Statutory Cut-off Date Baseline: ' })} {new Date(cutOffDate).toLocaleDateString()}
          </p>
        )}
      </div>

      <Form {...form}>
        <form onSubmit={form.handleSubmit(onSubmit as any)} className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {/* 1. Source of Income */}
            <FormField
              control={form.control as any}
              name="income_source"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>{t('fields.income_source', { defaultMessage: '1. Primary Source of Income *' })}</FormLabel>
                  <FormControl>
                    <Input
                      {...field}
                      value={field.value || ''}
                      placeholder={t('placeholders.income_source', { defaultMessage: 'e.g. Agriculture / Daily Wage / Business' })}
                      aria-invalid={!!form.formState.errors.income_source}
                    />
                  </FormControl>
                  <FormMessage className="min-h-[1.25rem] text-xs" />
                </FormItem>
              )}
            />

            {/* 2. Monthly Income Band */}
            <FormField
              control={form.control as any}
              name="monthly_income_band"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>{t('fields.monthly_income_band', { defaultMessage: '2. Monthly Income Band *' })}</FormLabel>
                  <Select onValueChange={field.onChange} value={field.value || ''}>
                    <FormControl>
                      <SelectTrigger aria-invalid={!!form.formState.errors.monthly_income_band}>
                        <SelectValue placeholder={t('placeholders.select_income_band', { defaultMessage: 'Select Income Band' })} />
                      </SelectTrigger>
                    </FormControl>
                    <SelectContent>
                      <SelectItem value="0_5000">{t('income_bands.0_5000', { defaultMessage: 'Less than ₹5,000' })}</SelectItem>
                      <SelectItem value="5000_10000">{t('income_bands.5000_10000', { defaultMessage: '₹5,000 – ₹10,000' })}</SelectItem>
                      <SelectItem value="10000_25000">{t('income_bands.10000_25000', { defaultMessage: '₹10,000 – ₹25,000' })}</SelectItem>
                      <SelectItem value="25000_50000">{t('income_bands.25000_50000', { defaultMessage: '₹25,000 – ₹50,000' })}</SelectItem>
                      <SelectItem value="50000_PLUS">{t('income_bands.50000_PLUS', { defaultMessage: 'More than ₹50,000' })}</SelectItem>
                    </SelectContent>
                  </Select>
                  <FormMessage className="min-h-[1.25rem] text-xs" />
                </FormItem>
              )}
            />

            {/* 3. House Type */}
            <FormField
              control={form.control as any}
              name="house_type"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>{t('fields.house_type', { defaultMessage: '3. House Type *' })}</FormLabel>
                  <Select onValueChange={field.onChange} value={field.value || ''}>
                    <FormControl>
                      <SelectTrigger aria-invalid={!!form.formState.errors.house_type}>
                        <SelectValue placeholder={t('placeholders.select_house_type', { defaultMessage: 'Select House Type' })} />
                      </SelectTrigger>
                    </FormControl>
                    <SelectContent>
                      <SelectItem value="OWNED_PACCA">{t('house_types.OWNED_PACCA', { defaultMessage: 'Owned (Pucca / Pacca)' })}</SelectItem>
                      <SelectItem value="OWNED_KUTCHA">{t('house_types.OWNED_KUTCHA', { defaultMessage: 'Owned (Kutcha / Kaccha)' })}</SelectItem>
                      <SelectItem value="SEMI_PUCCA">{t('house_types.SEMI_PUCCA', { defaultMessage: 'Semi-Pucca' })}</SelectItem>
                      <SelectItem value="RENTED">{t('house_types.RENTED', { defaultMessage: 'Rented' })}</SelectItem>
                      <SelectItem value="GOVT_QUARTERS">{t('house_types.GOVT_QUARTERS', { defaultMessage: 'Govt Quarters' })}</SelectItem>
                      <SelectItem value="HOMELESS">{t('house_types.HOMELESS', { defaultMessage: 'Homeless / No Structure' })}</SelectItem>
                    </SelectContent>
                  </Select>
                  <FormMessage className="min-h-[1.25rem] text-xs" />
                </FormItem>
              )}
            />

            {/* 4. Has Land Elsewhere */}
            <div className="space-y-3">
              <FormField
                control={form.control as any}
                name="land_elsewhere"
                render={({ field }) => (
                  <FormItem className="flex flex-row items-center justify-between rounded-lg border p-3 shadow-sm h-[72px]">
                    <div className="space-y-0.5">
                      <FormLabel>{t('fields.land_elsewhere', { defaultMessage: '4. Has Land Elsewhere?' })}</FormLabel>
                    </div>
                    <FormControl>
                      <Switch checked={field.value} onCheckedChange={field.onChange} />
                    </FormControl>
                  </FormItem>
                )}
              />
              {hasLandElsewhere && (
                <FormField
                  control={form.control as any}
                  name="land_elsewhere_details"
                  render={({ field }) => (
                    <FormItem>
                      <FormControl>
                        <Input
                          {...field}
                          value={field.value || ''}
                          placeholder={t('fields.land_elsewhere_details_placeholder', { defaultMessage: 'Specify location and land area (e.g., 1.5 Ac in Village X)' })}
                          className="text-xs"
                        />
                      </FormControl>
                      <FormMessage className="min-h-[1.25rem] text-xs" />
                    </FormItem>
                  )}
                />
              )}
            </div>

            {/* 5. Dependency Years prior to Cut-off Date */}
            <FormField
              control={form.control as any}
              name="dependency_years"
              render={({ field }) => (
                <FormItem className="col-span-1 md:col-span-2">
                  <FormLabel>
                    {t('fields.dependency_years', { defaultMessage: 'Years of Continuous Dependency / Residence prior to Cut-off Date' })}
                    {cutOffDate ? ` (${new Date(cutOffDate).toLocaleDateString()})` : ''}
                  </FormLabel>
                  <FormControl>
                    <Input
                      type="number"
                      {...field}
                      value={field.value || ''}
                      onChange={(e) => field.onChange(e.target.value ? parseInt(e.target.value, 10) : null)}
                      aria-invalid={!!form.formState.errors.dependency_years}
                      placeholder={t('placeholders.dependency_years', { defaultMessage: 'e.g. 5 (Non-landowners require minimum 3 years)' })}
                    />
                  </FormControl>
                  <p className="text-[11px] text-muted-foreground mt-1">
                    {t('step4.dependency_hint', { defaultMessage: 'Statutory requirement: Non-landowner categories require minimum 3 continuous years prior to cut-off date to qualify as PAF.' })}
                  </p>
                  <FormMessage className="min-h-[1.25rem] text-xs" />
                </FormItem>
              )}
            />

            {/* Residence / Dependency Proof Document Attachment */}
            {Number(form.watch('dependency_years')) > 0 && (
              <FormField
                control={form.control as any}
                name="residence_proof_file_id"
                render={({ field }) => (
                  <FormItem className="col-span-1 md:col-span-2">
                    <FormLabel>{t('fields.residence_proof_document', { defaultMessage: 'Attach Residence / Dependency Proof (Affidavit / Certificate)' })}</FormLabel>
                    <FormControl>
                      <FileUploader
                        module="paf"
                        entity_type={PAF_FILE_ENTITY_TYPES.FAMILY}
                        entity_id={pafId || 'draft-residence'}
                        tag={PAF_CENSUS_DOC_TYPES.RESIDENCE_PROOF}
                        tags={[PAF_CENSUS_DOC_TYPES.RESIDENCE_PROOF]}
                        fileId={field.value || undefined}
                        accept=".pdf,.jpg,.jpeg,.png,image/*,application/pdf"
                        multiple={false}
                        maxFiles={1}
                        maxSizeMb={10}
                        compact
                        label={t('step4.upload_residence_proof', { defaultMessage: 'Attach Residence Proof / Affidavit' })}
                        onUploadComplete={(fileIds) => {
                          if (fileIds && fileIds.length > 0) {
                            field.onChange(fileIds[0])
                            const currSocio = form.getValues('socioeconomic') || {}
                            form.setValue('socioeconomic', { ...currSocio, residence_proof_file_id: fileIds[0] })
                          }
                        }}
                        onRemove={() => {
                          field.onChange('')
                          const currSocio = form.getValues('socioeconomic') || {}
                          form.setValue('socioeconomic', { ...currSocio, residence_proof_file_id: '' })
                        }}
                      />
                    </FormControl>
                    <span className="text-[11px] text-muted-foreground block">
                      {t('step4.residence_document_hint', { defaultMessage: 'Upload proof of continuous residence/dependency prior to cut-off date (e.g., voter slip, local authority cert, affidavit).' })}
                    </span>
                    <FormMessage className="min-h-[1.25rem] text-xs" />
                  </FormItem>
                )}
              />
            )}
          </div>

          <div className="flex justify-end">
            <Button type="submit" disabled={isSaving}>
              {t('actions.next_review', { defaultMessage: 'Next: Review →' })}
            </Button>
          </div>
        </form>
      </Form>
    </div>
  )
}
