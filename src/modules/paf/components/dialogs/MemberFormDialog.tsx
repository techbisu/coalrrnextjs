'use client'

import * as React from 'react'
import { useEffect, useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { useTranslations } from 'next-intl'
import { UserPlus, UserCheck, Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/shared/components/ui/dialog'
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/shared/components/ui/form'
import { Input } from '@/shared/components/ui/input'
import { Button } from '@/shared/components/ui/button'
import { Switch } from '@/shared/components/ui/switch'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/shared/components/ui/select'
import { PAF_MEMBER_RELATIONS } from '@/core/config/paf.config'
import { FamilyMemberSchema, type FamilyMemberInput } from '@/shared/schemas/paf.schema'

export interface MemberFormDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  pafId: string
  member?: any | null
  onSuccess: () => void
}

export function MemberFormDialog({
  open,
  onOpenChange,
  pafId,
  member,
  onSuccess,
}: MemberFormDialogProps) {
  const t = useTranslations('paf_census')
  const [submitting, setSubmitting] = useState(false)
  const isEdit = Boolean(member && member.member_id)

  const form = useForm<FamilyMemberInput>({
    resolver: zodResolver(FamilyMemberSchema) as any,
    mode: 'onTouched',
    reValidateMode: 'onChange',
    defaultValues: {
      member_name: '',
      relation: 'SPOUSE',
      age: null,
      gender: 'F',
      is_dependent: true,
      pan: '',
      aadhaar: '',
    },
  })

  useEffect(() => {
    if (open) {
      if (member) {
        form.reset({
          member_id: member.member_id,
          member_name: member.member_name || '',
          relation: member.relation || 'SPOUSE',
          age: member.age != null ? Number(member.age) : null,
          gender: member.gender || 'F',
          is_dependent: member.is_dependent ?? true,
          pan: member.pan_last4 ? `••••••••${member.pan_last4}` : '',
          aadhaar: member.aadhaar_last4 ? `••••••••${member.aadhaar_last4}` : '',
        })
      } else {
        form.reset({
          member_name: '',
          relation: 'SPOUSE',
          age: null,
          gender: 'F',
          is_dependent: true,
          pan: '',
          aadhaar: '',
        })
      }
    }
  }, [open, member, form])

  const onSubmit = async (values: FamilyMemberInput) => {
    if (!pafId) return
    setSubmitting(true)
    try {
      const url = isEdit
        ? `/api/paf/family/${pafId}/members/${member.member_id}`
        : `/api/paf/family/${pafId}/members`
      const method = isEdit ? 'PATCH' : 'POST'

      const payload: Record<string, any> = {
        member_name: values.member_name.trim(),
        relation: values.relation,
        age: values.age != null && !isNaN(Number(values.age)) ? Number(values.age) : null,
        gender: values.gender || null,
        is_dependent: values.is_dependent ?? true,
      }

      // Only pass unmasked PAN/Aadhaar when modified
      if (values.pan && !values.pan.includes('•') && !values.pan.includes('*')) {
        payload.pan = values.pan.toUpperCase().trim()
      }
      if (values.aadhaar && !values.aadhaar.includes('•') && !values.aadhaar.includes('*')) {
        payload.aadhaar = values.aadhaar.trim()
      }

      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })

      if (!res.ok) {
        const err = await res.json().catch(() => ({}))
        throw new Error(err.error || t('errors.save_member_failed', { defaultMessage: 'Failed to save family member' }))
      }

      toast.success(
        isEdit
          ? t('messages.member_updated', { defaultMessage: 'Family member updated successfully.' })
          : t('messages.member_added', { defaultMessage: 'Family member added successfully.' })
      )

      onOpenChange(false)
      onSuccess()
    } catch (e: any) {
      toast.error(e.message || t('errors.save_member_failed', { defaultMessage: 'Failed to save family member' }))
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            {isEdit ? <UserCheck className="w-5 h-5 text-primary" /> : <UserPlus className="w-5 h-5 text-primary" />}
            {isEdit
              ? t('modals.edit_member_title', { defaultMessage: 'Edit Family Member' })
              : t('modals.add_member_title', { defaultMessage: 'Add Family Member' })}
          </DialogTitle>
          <DialogDescription>
            {isEdit
              ? t('modals.edit_member_desc', { defaultMessage: 'Update member identity and relationship details for statutory PAF census register.' })
              : t('modals.add_member_desc', { defaultMessage: 'Add a household member dependent on this affected family for R&R assessment.' })}
          </DialogDescription>
        </DialogHeader>

        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4 py-2">
            <FormField
              control={form.control}
              name="member_name"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>{t('fields.member_name', { defaultMessage: 'Member Name *' })}</FormLabel>
                  <FormControl>
                    <Input {...field} placeholder={t('placeholders.member_name', { defaultMessage: 'Full legal name as per ID' })} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <FormField
                control={form.control}
                name="relation"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>{t('fields.relation', { defaultMessage: 'Relationship to Head *' })}</FormLabel>
                    <Select onValueChange={field.onChange} value={field.value}>
                      <FormControl>
                        <SelectTrigger>
                          <SelectValue placeholder={t('placeholders.select_relation', { defaultMessage: 'Select relation' })} />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        {PAF_MEMBER_RELATIONS.map((rel) => (
                          <SelectItem key={rel} value={rel}>
                            {t(`relations.${rel}`, { defaultMessage: rel })}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="gender"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>{t('fields.gender', { defaultMessage: 'Gender' })}</FormLabel>
                    <Select onValueChange={field.onChange} value={field.value || 'F'}>
                      <FormControl>
                        <SelectTrigger>
                          <SelectValue placeholder="Gender" />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        <SelectItem value="M">{t('gender.male', { defaultMessage: 'Male (M)' })}</SelectItem>
                        <SelectItem value="F">{t('gender.female', { defaultMessage: 'Female (F)' })}</SelectItem>
                        <SelectItem value="O">{t('gender.other', { defaultMessage: 'Other (O)' })}</SelectItem>
                      </SelectContent>
                    </Select>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <FormField
                control={form.control}
                name="age"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>{t('fields.age', { defaultMessage: 'Age (Years)' })}</FormLabel>
                    <FormControl>
                      <Input
                        type="number"
                        min={0}
                        max={120}
                        value={field.value ?? ''}
                        onChange={(e) => field.onChange(e.target.value === '' ? null : Number(e.target.value))}
                        placeholder="e.g. 28"
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="is_dependent"
                render={({ field }) => (
                  <FormItem className="flex flex-row items-center justify-between rounded-lg border p-3 shadow-xs">
                    <div className="space-y-0.5">
                      <FormLabel className="text-xs font-medium">
                        {t('fields.is_dependent', { defaultMessage: 'Dependent Member' })}
                      </FormLabel>
                      <p className="text-[11px] text-muted-foreground">
                        {t('fields.dependent_help', { defaultMessage: 'Eligible for R&R allowance' })}
                      </p>
                    </div>
                    <FormControl>
                      <Switch
                        checked={field.value}
                        onCheckedChange={field.onChange}
                      />
                    </FormControl>
                  </FormItem>
                )}
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <FormField
                control={form.control}
                name="pan"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>{t('fields.pan', { defaultMessage: 'PAN (Optional for Adults)' })}</FormLabel>
                    <FormControl>
                      <Input
                        {...field}
                        value={field.value || ''}
                        placeholder="ABCDE1234F"
                        className="font-mono uppercase text-xs"
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <FormField
                control={form.control}
                name="aadhaar"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>{t('fields.aadhaar_optional', { defaultMessage: 'Aadhaar (Optional)' })}</FormLabel>
                    <FormControl>
                      <Input
                        {...field}
                        value={field.value || ''}
                        placeholder="12 digit number"
                        className="font-mono text-xs"
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>

            <DialogFooter className="pt-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => onOpenChange(false)}
                disabled={submitting}
              >
                {t('actions.cancel', { defaultMessage: 'Cancel' })}
              </Button>
              <Button type="submit" size="sm" disabled={submitting}>
                {submitting && <Loader2 className="w-4 h-4 mr-1.5 animate-spin" />}
                {isEdit
                  ? t('actions.save_changes', { defaultMessage: 'Save Changes' })
                  : t('actions.add_member', { defaultMessage: 'Add Member' })}
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  )
}
