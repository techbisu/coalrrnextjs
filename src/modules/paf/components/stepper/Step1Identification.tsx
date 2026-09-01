'use client'

import React, { useEffect } from 'react'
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
import { PAF_CATEGORIES, PAF_SC_ST_OBC_CATEGORIES } from '@/core/config/paf.config'
import { usePafDraft } from '@/modules/paf/hooks/usePafDraft'
import { toast } from 'sonner'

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

  const form = useForm<Step1Input>({
    resolver: zodResolver(Step1Schema) as any,
    mode: 'onTouched',
    reValidateMode: 'onChange',
    defaultValues: {
      family_head_name: '',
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
    },
  })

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

  // Fetch initial data if pafId exists
  useEffect(() => {
    if (pafId) {
      fetch(`/api/paf/family/${pafId}`)
        .then((res) => res.json())
        .then((data) => {
          if (data.data) {
            form.reset({
              family_head_name: data.data.family_head_name || '',
              pan: data.data.pan_last4 ? `••••••••${data.data.pan_last4}` : '', // Masked
              aadhaar: data.data.aadhaar_last4 ? `••••••••${data.data.aadhaar_last4}` : '', // Masked
              category: data.data.category || 'LANDOWNER',
              category_description: data.data.category_description || '',
              sc_st_obc: data.data.sc_st_obc_category || null,
              is_bpl: data.data.is_bpl || false,
              is_female_headed: data.data.is_female_headed || false,
              has_disabled_member: data.data.has_disabled_member || false,
              income_source: data.data.income_source || '',
              occupation: data.data.occupation || '',
            })
          }
        })
    }
  }, [pafId, form])

  const onSubmit = async (data: Step1Input) => {
    if (pafId) {
      // Already exists, sanitize masked fields before PATCH
      const step1Payload = { ...data }
      if (step1Payload.pan?.includes('•')) delete (step1Payload as any).pan
      if (step1Payload.aadhaar?.includes('•')) delete (step1Payload as any).aadhaar
      await fetch(`/api/paf/family/${pafId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ step1: step1Payload }),
      })
      onNext(pafId)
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
          toast.error(errKey.startsWith('validation.') || errKey.startsWith('paf.') || errKey.startsWith('errors.') ? t(errKey) : errKey)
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

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-semibold">{t('step1.title', { defaultMessage: 'Family Identification' })}</h2>
        <p className="text-sm text-muted-foreground">
          {t('step1.description', { defaultMessage: 'Enter basic demographics and PAN information.' })}
        </p>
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
              name="pan"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>{t('fields.pan', { defaultMessage: 'PAN Number' })}</FormLabel>
                  <FormControl>
                    <Input 
                      {...field} 
                      disabled={!!pafId} // Cannot edit PAN after initial creation
                      aria-invalid={!!form.formState.errors.pan} 
                      placeholder="ABCDE1234F"
                    />
                  </FormControl>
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
                        <SelectValue placeholder="Select a category" />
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
                        <SelectValue placeholder="Select" />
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

          <div className="space-y-4 rounded-md border p-4">
            <h3 className="font-medium">{t('step1.flags', { defaultMessage: 'Demographic Flags' })}</h3>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <FormField
                control={form.control}
                name="is_bpl"
                render={({ field }) => (
                  <FormItem className="flex flex-row items-center justify-between rounded-lg border p-3 shadow-sm">
                    <div className="space-y-0.5">
                      <FormLabel>{t('fields.is_bpl', { defaultMessage: 'Below Poverty Line (BPL)' })}</FormLabel>
                    </div>
                    <FormControl>
                      <Switch checked={field.value} onCheckedChange={field.onChange} />
                    </FormControl>
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="is_female_headed"
                render={({ field }) => (
                  <FormItem className="flex flex-row items-center justify-between rounded-lg border p-3 shadow-sm">
                    <div className="space-y-0.5">
                      <FormLabel>{t('fields.is_female_headed', { defaultMessage: 'Female-Headed' })}</FormLabel>
                    </div>
                    <FormControl>
                      <Switch checked={field.value} onCheckedChange={field.onChange} />
                    </FormControl>
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="has_disabled_member"
                render={({ field }) => (
                  <FormItem className="flex flex-row items-center justify-between rounded-lg border p-3 shadow-sm">
                    <div className="space-y-0.5">
                      <FormLabel>{t('fields.has_disabled_member', { defaultMessage: 'Disabled Member' })}</FormLabel>
                    </div>
                    <FormControl>
                      <Switch checked={field.value} onCheckedChange={field.onChange} />
                    </FormControl>
                  </FormItem>
                )}
              />
            </div>
          </div>

          <div className="flex justify-end">
            <Button type="submit">Next: Members →</Button>
          </div>
        </form>
      </Form>
    </div>
  )
}
