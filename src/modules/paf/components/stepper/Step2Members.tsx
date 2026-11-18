'use client'

import React, { useEffect, useState } from 'react'
import { useForm, useFieldArray } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { useTranslations } from 'next-intl'
import { Step2Schema, type Step2Input } from '@/shared/schemas/paf.schema'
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
import { PAF_MEMBER_RELATIONS } from '@/core/config/paf.config'
import { Plus, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/shared/components/ui/table'

export function Step2Members({ pafId, proposalId, onNext }: { pafId: string; proposalId?: string; onNext: () => void }) {
  const t = useTranslations('paf_census')
  const [isSaving, setIsSaving] = useState(false)
  const [cutOffDate, setCutOffDate] = useState<string | null>(null)

  const form = useForm<Step2Input>({
    resolver: zodResolver(Step2Schema) as any,
    mode: 'onTouched',
    reValidateMode: 'onChange',
    defaultValues: {
      members: [],
    },
  })

  const { fields, append, remove } = useFieldArray({
    name: 'members',
    control: form.control,
  })

  // Fetch existing members on mount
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
          if (payload) {
            if (payload.cut_off_date) {
              setCutOffDate(payload.cut_off_date)
            }
            if (payload.members) {
              form.reset({
                members: payload.members.map((m: any) => ({
                  member_id: m.member_id,
                  member_name: m.member_name,
                  relation: m.relation,
                  age: m.age || null,
                  gender: m.gender || null,
                  is_dependent: m.is_dependent ?? true,
                  aadhaar: m.aadhaar_last4 ? `••••••••${m.aadhaar_last4}` : '',
                  pan: m.pan_last4 ? `••••••••${m.pan_last4}` : '',
                })),
              })
            }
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

  const onSubmit = async (data: Step2Input) => {
    setIsSaving(true)
    try {
      const res = await fetch(`/api/paf/family/${pafId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ step2: data }),
      })
      if (!res.ok) {
        throw new Error('Failed to save members')
      }
      onNext()
    } catch (error) {
      toast.error('Failed to save members')
    } finally {
      setIsSaving(false)
    }
  }

  const addMember = () => {
    append({
      member_name: '',
      relation: 'SPOUSE', // Default
      is_dependent: true,
      age: null,
      gender: null,
      aadhaar: '',
      pan: '',
    })
  }

  const relationsWithoutSelf = PAF_MEMBER_RELATIONS

  return (
    <div className="space-y-6">
      <div className="flex justify-between items-center">
        <div>
          <h2 className="text-xl font-semibold">{t('step2.title', { defaultMessage: 'Family Members' })}</h2>
          <p className="text-sm text-muted-foreground">
            {t('step2.description', { defaultMessage: 'Add dependent or co-resident family members.' })}
          </p>
          {cutOffDate && (
            <p className="text-xs text-primary font-medium mt-1">
              {t('step2.cut_off_notice', { defaultMessage: 'Baseline Cut-off Date: ' })} {new Date(cutOffDate).toLocaleDateString()} — {t('step2.cut_off_major_hint', { defaultMessage: 'Members age 18 or above at Cut-off Date count as separate Major entitlement units.' })}
            </p>
          )}
        </div>
        <Button onClick={addMember} variant="outline" type="button" className="gap-2">
          <Plus className="w-4 h-4" /> {t('actions.add_member', { defaultMessage: 'Add Member' })}
        </Button>
      </div>

      <Form {...form}>
        <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-6">
          <div className="rounded-md border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t('fields.member_name', { defaultMessage: 'Name' })}</TableHead>
                  <TableHead>{t('fields.relation', { defaultMessage: 'Relation' })}</TableHead>
                  <TableHead>{t('fields.age', { defaultMessage: 'Age' })}</TableHead>
                  <TableHead>{t('fields.gender', { defaultMessage: 'Gender' })}</TableHead>
                  <TableHead>{t('fields.pan', { defaultMessage: 'PAN' })}</TableHead>
                  <TableHead>{t('fields.is_dependent', { defaultMessage: 'Dependent?' })}</TableHead>
                  <TableHead className="text-right">{t('actions.remove', { defaultMessage: 'Remove' })}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {fields.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={7} className="text-center text-muted-foreground h-24">
                      {t('step2.no_members', { defaultMessage: 'No members added yet.' })}
                    </TableCell>
                  </TableRow>
                ) : (
                  fields.map((field, index) => (
                    <TableRow key={field.id}>
                      <TableCell className="align-top p-2">
                        <FormField
                          control={form.control}
                          name={`members.${index}.member_name`}
                          render={({ field }) => (
                            <FormItem>
                              <FormControl>
                                <Input {...field} aria-invalid={!!form.formState.errors.members?.[index]?.member_name} placeholder={t('placeholders.member_name', { defaultMessage: 'Name' })} />
                              </FormControl>
                              <FormMessage className="min-h-[1.25rem] text-xs" />
                            </FormItem>
                          )}
                        />
                      </TableCell>
                      <TableCell className="align-top p-2">
                        <FormField
                          control={form.control}
                          name={`members.${index}.relation`}
                          render={({ field }) => (
                            <FormItem>
                              <Select onValueChange={field.onChange} value={field.value}>
                                <FormControl>
                                   <SelectTrigger aria-invalid={!!form.formState.errors.members?.[index]?.relation}>
                                    <SelectValue placeholder={t('placeholders.relation', { defaultMessage: 'Relation' })} />
                                  </SelectTrigger>
                                </FormControl>
                                <SelectContent>
                                  {relationsWithoutSelf.map((rel) => (
                                    <SelectItem key={rel} value={rel}>
                                      {t(`relations.${rel}`, { defaultMessage: rel })}
                                    </SelectItem>
                                  ))}
                                </SelectContent>
                              </Select>
                              <FormMessage className="min-h-[1.25rem] text-xs" />
                            </FormItem>
                          )}
                        />
                      </TableCell>
                      <TableCell className="align-top p-2 w-28">
                        <FormField
                          control={form.control}
                          name={`members.${index}.age`}
                          render={({ field }) => (
                            <FormItem>
                              <FormControl>
                                <Input
                                  type="number"
                                  {...field}
                                  value={field.value || ''}
                                  onChange={(e) => field.onChange(e.target.value ? parseInt(e.target.value, 10) : null)}
                                  aria-invalid={!!form.formState.errors.members?.[index]?.age}
                                />
                              </FormControl>
                              {typeof field.value === 'number' && !isNaN(field.value) && (
                                <span className={`text-[10px] font-medium block leading-tight mt-0.5 ${Number(field.value) >= 18 ? 'text-primary font-semibold' : 'text-muted-foreground'}`}>
                                  {Number(field.value) >= 18 ? t('step2.major_unit', { defaultMessage: 'Major (Age ≥ 18)' }) : t('step2.minor_dependent', { defaultMessage: 'Minor (< 18)' })}
                                </span>
                              )}
                              <FormMessage className="min-h-[1.25rem] text-xs" />
                            </FormItem>
                          )}
                        />
                      </TableCell>
                      <TableCell className="align-top p-2 w-28">
                        <FormField
                          control={form.control}
                          name={`members.${index}.gender`}
                          render={({ field }) => (
                            <FormItem>
                              <Select onValueChange={field.onChange} value={field.value || ''}>
                                <FormControl>
                                  <SelectTrigger aria-invalid={!!form.formState.errors.members?.[index]?.gender}>
                                    <SelectValue placeholder="-" />
                                  </SelectTrigger>
                                </FormControl>
                                <SelectContent>
                                  <SelectItem value="M">{t('gender.m', { defaultMessage: 'Male' })}</SelectItem>
                                  <SelectItem value="F">{t('gender.f', { defaultMessage: 'Female' })}</SelectItem>
                                  <SelectItem value="O">{t('gender.o', { defaultMessage: 'Other' })}</SelectItem>
                                </SelectContent>
                              </Select>
                              <FormMessage className="min-h-[1.25rem] text-xs" />
                            </FormItem>
                          )}
                        />
                      </TableCell>
                      <TableCell className="align-top p-2 w-36">
                        <FormField
                          control={form.control}
                          name={`members.${index}.pan`}
                          render={({ field }) => {
                            const ageVal = form.watch(`members.${index}.age`)
                            const isChild = ageVal !== null && ageVal !== undefined && ageVal < 18
                            return (
                              <FormItem>
                                <FormControl>
                                  <Input
                                    {...field}
                                    value={field.value || ''}
                                    placeholder={isChild ? t('fields.pan_exempt_child', { defaultMessage: 'Exempt' }) : '••••••••1234'}
                                    aria-invalid={!!form.formState.errors.members?.[index]?.pan}
                                    className="font-mono text-xs uppercase"
                                  />
                                </FormControl>
                                {isChild && (
                                  <p className="text-xs text-muted-foreground">{t('fields.child_exempt', { defaultMessage: 'Child exempt' })}</p>
                                )}
                                <FormMessage className="min-h-[1.25rem] text-xs" />
                              </FormItem>
                            )
                          }}
                        />
                      </TableCell>
                      <TableCell className="align-top p-2 text-center">
                        <FormField
                          control={form.control}
                          name={`members.${index}.is_dependent`}
                          render={({ field }) => (
                            <FormItem className="flex justify-center mt-2">
                              <FormControl>
                                <Switch checked={field.value} onCheckedChange={field.onChange} />
                              </FormControl>
                            </FormItem>
                          )}
                        />
                      </TableCell>
                      <TableCell className="align-top p-2 text-right">
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="text-destructive mt-1"
                          onClick={() => remove(index)}
                        >
                          <Trash2 className="w-4 h-4" />
                        </Button>
                      </TableCell>
                    </TableRow>
                  ))
                )}
              </TableBody>
            </Table>
          </div>

          <div className="flex justify-end">
            <Button type="submit" disabled={isSaving}>
              {t('actions.next_assets', { defaultMessage: 'Next: Assets →' })}
            </Button>
          </div>
        </form>
      </Form>
    </div>
  )
}
