'use client'

import React, { useEffect, useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { useTranslations } from 'next-intl'
import { Step5Schema, type Step5Input } from '@/shared/schemas/paf.schema'
import { Button } from '@/shared/components/ui/button'
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/shared/components/ui/form'
import { Checkbox } from '@/shared/components/ui/checkbox'
import { Alert, AlertDescription, AlertTitle } from '@/shared/components/ui/alert'
import { Info, AlertTriangle, Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import { useRouter } from 'next/navigation'

export function Step5Review({ pafId }: { pafId: string }) {
  const t = useTranslations('paf_census')
  const router = useRouter()
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [summaryData, setSummaryData] = useState<any>(null)

  const form = useForm<Step5Input>({
    resolver: zodResolver(Step5Schema),
    mode: 'onTouched',
    reValidateMode: 'onChange',
  })

  // Fetch summary data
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
            setSummaryData(payload)
          }
        })
        .catch(() => {})
    }
  }, [pafId])

  const onSubmit = async (data: Step5Input) => {
    setIsSubmitting(true)
    try {
      const res = await fetch(`/api/paf/family/${encodeURIComponent(pafId)}/submit`, {
        method: 'POST',
      })
      
      const result = await res.json()
      
      if (!res.ok) {
        toast.error(result.error || 'Failed to submit census')
        return
      }
      
      toast.success('Census submitted successfully')
      router.push('/paf-census')
    } catch (error) {
      toast.error(t('errors.submit_failed', { defaultMessage: 'Failed to submit census' }))
    } finally {
      setIsSubmitting(false)
    }
  }

  if (!summaryData) {
    return (
      <div className="space-y-4 py-8">
        <div className="h-6 w-48 animate-pulse rounded bg-muted" />
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="h-36 animate-pulse rounded-lg border bg-muted/40" />
          <div className="h-36 animate-pulse rounded-lg border bg-muted/40" />
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-semibold">{t('step5.title', { defaultMessage: 'Review & Submit' })}</h2>
        <p className="text-sm text-muted-foreground">
          {t('step5.description', { defaultMessage: 'Review the collected information and submit the census.' })}
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="p-4 border rounded-lg bg-card">
          <h3 className="font-semibold mb-4 border-b pb-2">{t('step5.review.family_id', { defaultMessage: 'Family Identification' })}</h3>
          <dl className="space-y-2 text-sm">
            <div className="flex justify-between">
              <dt className="text-muted-foreground">{t('step5.review.head_name', { defaultMessage: 'Head Name' })}</dt>
              <dd className="font-medium">{summaryData.family_head_name}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-muted-foreground">{t('step5.review.pan', { defaultMessage: 'PAN' })}</dt>
              <dd className="font-medium">{summaryData.pan_last4 ? `••••••••${summaryData.pan_last4}` : 'N/A'}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-muted-foreground">{t('step5.review.category', { defaultMessage: 'Category' })}</dt>
              <dd className="font-medium">{t(`categories.${summaryData.category}`, { defaultMessage: summaryData.category })}</dd>
            </div>
          </dl>
        </div>

        <div className="p-4 border rounded-lg bg-card">
          <h3 className="font-semibold mb-4 border-b pb-2">{t('step5.review.census_det', { defaultMessage: 'Census Details' })}</h3>
          <dl className="space-y-2 text-sm">
            <div className="flex justify-between">
              <dt className="text-muted-foreground">{t('step5.review.total_members', { defaultMessage: 'Total Members' })}</dt>
              <dd className="font-medium">{summaryData.members?.length || 0}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-muted-foreground">{t('step5.review.total_assets', { defaultMessage: 'Total Assets' })}</dt>
              <dd className="font-medium">{summaryData.assets?.length || 0}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-muted-foreground">{t('step5.review.status', { defaultMessage: 'Status' })}</dt>
              <dd className="font-medium">{summaryData.census_state}</dd>
            </div>
          </dl>
        </div>
      </div>

      <Alert>
        <Info className="h-4 w-4" />
        <AlertTitle>{t('step5.alert.title', { defaultMessage: 'Almost Done' })}</AlertTitle>
        <AlertDescription>
          {t('step5.alert.desc', { defaultMessage: 'Once submitted, this census will be moved to FIELDSURVEY state and locked for surveyor edits pending verification.' })}
        </AlertDescription>
      </Alert>

      <Form {...form}>
        <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-6">
          <div className="p-4 border rounded-lg bg-muted/50">
            <FormField
              control={form.control}
              name="declaration_accepted"
              render={({ field }) => (
                <FormItem className="flex flex-row items-start space-x-3 space-y-0">
                  <FormControl>
                    <Checkbox
                      checked={field.value}
                      onCheckedChange={field.onChange}
                      aria-invalid={!!form.formState.errors.declaration_accepted}
                    />
                  </FormControl>
                  <div className="space-y-1 leading-none">
                    <FormLabel>
                      {t('step5.declaration', { defaultMessage: 'I declare that the information provided is true and correct to the best of my knowledge.' })}
                    </FormLabel>
                    <FormMessage className="text-xs" />
                  </div>
                </FormItem>
              )}
            />
          </div>

          {isSubmitting ? (
            <div className="flex items-center justify-center gap-2 rounded-lg bg-amber-50 px-3 py-6 text-amber-800 dark:bg-amber-950/30">
              <Loader2 className="h-5 w-5 animate-spin" />
              {t('submitting', { defaultMessage: 'Submitting — please do not close or refresh…' })}
            </div>
          ) : (
            <div className="flex justify-end">
              <Button type="submit" className="bg-emerald-600 hover:bg-emerald-700">
                {t('actions.submit_census', { defaultMessage: 'Submit Census' })}
              </Button>
            </div>
          )}
        </form>
      </Form>
    </div>
  )
}
