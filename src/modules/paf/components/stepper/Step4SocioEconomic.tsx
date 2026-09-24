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

export function Step4SocioEconomic({ pafId, onNext }: { pafId: string; onNext: () => void }) {
  const t = useTranslations('paf_census')
  const { saveDraft } = usePafDraft(pafId)
  const [isSaving, setIsSaving] = useState(false)

  const form = useForm<Step4Input>({
    resolver: zodResolver(Step4Schema) as any,
    mode: 'onTouched',
    reValidateMode: 'onChange',
    defaultValues: {
      dependency_years: null,
      land_elsewhere: false,
      monthly_income_band: null,
      house_type: null,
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
      fetch(`/api/paf/family/${encodeURIComponent(pafId)}`)
        .then((res) => {
          if (!res.ok) return null
          return res.json()
        })
        .then((data) => {
          if (!data) return
          const payload = data.data || data
          if (payload) {
            form.reset({
              dependency_years: payload.dependency_years || null,
              land_elsewhere: payload.land_elsewhere || false,
              monthly_income_band: payload.monthly_income_band || null,
              house_type: payload.house_type || null,
              socioeconomic: payload.socioeconomic || {},
            })
          }
        })
        .catch(() => {})
    }
  }, [pafId, form])

  const onSubmit = async (data: Step4Input) => {
    setIsSaving(true)
    try {
      const res = await fetch(`/api/paf/family/${encodeURIComponent(pafId)}`, {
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

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-semibold">{t('step4.title', { defaultMessage: 'Socio-Economic Data' })}</h2>
        <p className="text-sm text-muted-foreground">
          {t('step4.description', { defaultMessage: 'Enter additional socio-economic details for R&R planning.' })}
        </p>
      </div>

      <Form {...form}>
        <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <FormField
              control={form.control}
              name="dependency_years"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>{t('fields.dependency_years', { defaultMessage: 'Years of Dependency' })}</FormLabel>
                  <FormControl>
                    <Input
                      type="number"
                      {...field}
                      value={field.value || ''}
                      onChange={(e) => field.onChange(e.target.value ? parseInt(e.target.value, 10) : null)}
                      aria-invalid={!!form.formState.errors.dependency_years}
                    />
                  </FormControl>
                  <FormMessage className="min-h-[1.25rem] text-xs" />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="monthly_income_band"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>{t('fields.monthly_income_band', { defaultMessage: 'Monthly Income Band' })}</FormLabel>
                  <Select onValueChange={field.onChange} value={field.value || ''}>
                    <FormControl>
                      <SelectTrigger aria-invalid={!!form.formState.errors.monthly_income_band}>
                        <SelectValue placeholder="Select Income Band" />
                      </SelectTrigger>
                    </FormControl>
                    <SelectContent>
                      <SelectItem value="0_5000">0 - 5,000</SelectItem>
                      <SelectItem value="5000_10000">5,000 - 10,000</SelectItem>
                      <SelectItem value="10000_25000">10,000 - 25,000</SelectItem>
                      <SelectItem value="25000_50000">25,000 - 50,000</SelectItem>
                      <SelectItem value="50000_PLUS">50,000+</SelectItem>
                    </SelectContent>
                  </Select>
                  <FormMessage className="min-h-[1.25rem] text-xs" />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="house_type"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>{t('fields.house_type', { defaultMessage: 'House Type' })}</FormLabel>
                  <Select onValueChange={field.onChange} value={field.value || ''}>
                    <FormControl>
                      <SelectTrigger aria-invalid={!!form.formState.errors.house_type}>
                        <SelectValue placeholder="Select House Type" />
                      </SelectTrigger>
                    </FormControl>
                    <SelectContent>
                      <SelectItem value="OWNED_PACCA">Owned (Pacca)</SelectItem>
                      <SelectItem value="OWNED_KUTCHA">Owned (Kutcha)</SelectItem>
                      <SelectItem value="RENTED">Rented</SelectItem>
                      <SelectItem value="GOVT_QUARTERS">Govt Quarters</SelectItem>
                      <SelectItem value="HOMELESS">Homeless</SelectItem>
                    </SelectContent>
                  </Select>
                  <FormMessage className="min-h-[1.25rem] text-xs" />
                </FormItem>
              )}
            />

            <FormField
              control={form.control}
              name="land_elsewhere"
              render={({ field }) => (
                <FormItem className="flex flex-row items-center justify-between rounded-lg border p-3 shadow-sm h-[72px]">
                  <div className="space-y-0.5">
                    <FormLabel>{t('fields.land_elsewhere', { defaultMessage: 'Has Land Elsewhere?' })}</FormLabel>
                  </div>
                  <FormControl>
                    <Switch checked={field.value} onCheckedChange={field.onChange} />
                  </FormControl>
                </FormItem>
              )}
            />
          </div>

          <div className="flex justify-end">
            <Button type="submit" disabled={isSaving}>
              Next: Review →
            </Button>
          </div>
        </form>
      </Form>
    </div>
  )
}
