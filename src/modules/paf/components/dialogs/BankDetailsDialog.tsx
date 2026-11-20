'use client'

import * as React from 'react'
import { useEffect, useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { useTranslations } from 'next-intl'
import { Landmark, Loader2, FileCheck, CheckCircle2, Eye, FileText } from 'lucide-react'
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/shared/components/ui/select'
import { Badge } from '@/shared/components/ui/badge'
import { PafBankDetailsSchema, type PafBankDetailsInput } from '@/shared/schemas/paf.schema'
import { FileUploader } from '@/modules/file-management/components/FileUploader'
import { PAF_FILE_ENTITY_TYPES } from '@/core/config/paf.config'
import { PAF_CENSUS_DOC_TYPES } from '@/core/config/paf-census-doc-types'

export interface BankDetailsDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  pafId: string
  currentBankDetails?: {
    bank_name?: string | null
    account_number?: string | null
    ifsc_code?: string | null
    branch_name?: string | null
    account_type?: 'SAVINGS' | 'CURRENT' | string | null
    passbook_file_id?: string | null
  } | null
  onSuccess?: () => void
}

export function BankDetailsDialog({
  open,
  onOpenChange,
  pafId,
  currentBankDetails,
  onSuccess,
}: BankDetailsDialogProps) {
  const t = useTranslations('paf_census')
  const [submitting, setSubmitting] = useState(false)

  const form = useForm<PafBankDetailsInput>({
    resolver: zodResolver(PafBankDetailsSchema) as any,
    mode: 'onTouched',
    reValidateMode: 'onChange',
    defaultValues: {
      bank_name: '',
      account_number: '',
      ifsc_code: '',
      branch_name: '',
      account_type: 'SAVINGS',
      passbook_file_id: '',
    },
  })

  useEffect(() => {
    if (open) {
      form.reset({
        bank_name: currentBankDetails?.bank_name || '',
        account_number: currentBankDetails?.account_number || '',
        ifsc_code: currentBankDetails?.ifsc_code || '',
        branch_name: currentBankDetails?.branch_name || '',
        account_type: (currentBankDetails?.account_type === 'CURRENT' ? 'CURRENT' : 'SAVINGS'),
        passbook_file_id: currentBankDetails?.passbook_file_id || '',
      })
    }
  }, [open, currentBankDetails, form])

  const onSubmit = async (values: PafBankDetailsInput) => {
    if (!pafId) return

    try {
      setSubmitting(true)
      const res = await fetch(`/api/paf/family/${pafId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          step1: {
            bank_name: values.bank_name.trim(),
            account_number: values.account_number.trim(),
            ifsc_code: values.ifsc_code.trim().toUpperCase(),
            branch_name: values.branch_name?.trim() || null,
            account_type: values.account_type,
            passbook_file_id: values.passbook_file_id?.trim() || null,
          },
        }),
      })

      if (!res.ok) {
        const err = await res.json().catch(() => ({}))
        throw new Error(err.error || 'Failed to update bank details')
      }

      toast.success(
        t('messages.bank_details_updated', {
          defaultMessage: 'Bank account details updated successfully.',
        })
      )
      onOpenChange(false)
      onSuccess?.()
    } catch (err: any) {
      toast.error(err.message || 'Error updating bank details')
    } finally {
      setSubmitting(false)
    }
  }

  const passbookFileId = form.watch('passbook_file_id')

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base">
            <Landmark className="w-5 h-5 text-primary" />
            {t('dialogs.bank_details_title', { defaultMessage: 'Edit Bank Account Details' })}
          </DialogTitle>
          <DialogDescription>
            {t('dialogs.bank_details_desc', {
              defaultMessage:
                'Update direct benefit transfer (DBT) bank credentials and attach passbook/cancelled cheque.',
            })}
          </DialogDescription>
        </DialogHeader>

        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4 py-2">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {/* Bank Name */}
              <FormField
                control={form.control}
                name="bank_name"
                render={({ field }) => (
                  <FormItem className="sm:col-span-2">
                    <FormLabel>{t('fields.bank_name', { defaultMessage: 'Bank Name' })} *</FormLabel>
                    <FormControl>
                      <Input
                        {...field}
                        placeholder={t('placeholders.bank_name', { defaultMessage: 'e.g. State Bank of India' })}
                        aria-invalid={!!form.formState.errors.bank_name}
                      />
                    </FormControl>
                    <FormMessage className="min-h-[1.25rem] text-xs" />
                  </FormItem>
                )}
              />

              {/* Account Number */}
              <FormField
                control={form.control}
                name="account_number"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>{t('fields.account_number', { defaultMessage: 'Account Number' })} *</FormLabel>
                    <FormControl>
                      <Input
                        {...field}
                        placeholder={t('placeholders.account_number', { defaultMessage: 'Account Number' })}
                        aria-invalid={!!form.formState.errors.account_number}
                      />
                    </FormControl>
                    <FormMessage className="min-h-[1.25rem] text-xs" />
                  </FormItem>
                )}
              />

              {/* IFSC Code */}
              <FormField
                control={form.control}
                name="ifsc_code"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>{t('fields.ifsc_code', { defaultMessage: 'IFSC Code' })} *</FormLabel>
                    <FormControl>
                      <Input
                        {...field}
                        value={field.value || ''}
                        onChange={(e) => field.onChange(e.target.value.toUpperCase())}
                        placeholder="e.g. SBIN0001234"
                        maxLength={11}
                        className="font-mono uppercase"
                        aria-invalid={!!form.formState.errors.ifsc_code}
                      />
                    </FormControl>
                    <FormMessage className="min-h-[1.25rem] text-xs" />
                  </FormItem>
                )}
              />

              {/* Branch Name */}
              <FormField
                control={form.control}
                name="branch_name"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>{t('fields.branch_name', { defaultMessage: 'Branch Name' })}</FormLabel>
                    <FormControl>
                      <Input
                        {...field}
                        value={field.value || ''}
                        placeholder={t('placeholders.branch_name', { defaultMessage: 'Branch Name / Location' })}
                        aria-invalid={!!form.formState.errors.branch_name}
                      />
                    </FormControl>
                    <FormMessage className="min-h-[1.25rem] text-xs" />
                  </FormItem>
                )}
              />

              {/* Account Type */}
              <FormField
                control={form.control}
                name="account_type"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>{t('fields.account_type', { defaultMessage: 'Account Type' })} *</FormLabel>
                    <Select onValueChange={field.onChange} value={field.value || 'SAVINGS'}>
                      <FormControl>
                        <SelectTrigger aria-invalid={!!form.formState.errors.account_type}>
                          <SelectValue placeholder={t('placeholders.select_type', { defaultMessage: 'Select type' })} />
                        </SelectTrigger>
                      </FormControl>
                      <SelectContent>
                        <SelectItem value="SAVINGS">
                          {t('fields.account_type_savings', { defaultMessage: 'Savings Account' })}
                        </SelectItem>
                        <SelectItem value="CURRENT">
                          {t('fields.account_type_current', { defaultMessage: 'Current Account' })}
                        </SelectItem>
                      </SelectContent>
                    </Select>
                    <FormMessage className="min-h-[1.25rem] text-xs" />
                  </FormItem>
                )}
              />
            </div>

            {/* Passbook / Cheque Scan Upload */}
            <div className="rounded-lg border bg-muted/20 p-3.5 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <FileCheck className="w-4 h-4 text-primary shrink-0" />
                  <span className="text-xs font-semibold text-foreground">
                    {t('fields.passbook_upload', { defaultMessage: 'Passbook / Cancelled Cheque Scan' })}
                  </span>
                </div>
                {passbookFileId ? (
                  <Badge className="bg-success-soft text-success-soft-foreground border-success gap-1 text-[10px]">
                    <CheckCircle2 className="w-3 h-3" />
                    {t('status.attached', { defaultMessage: 'Attached' })}
                  </Badge>
                ) : (
                  <Badge variant="outline" className="text-[10px] text-muted-foreground">
                    {t('status.optional', { defaultMessage: 'Optional' })}
                  </Badge>
                )}
              </div>

              <p className="text-[11px] text-muted-foreground">
                {t('step1.passbook_desc', {
                  defaultMessage:
                    'Upload scanned passbook front page or cancelled cheque showing IFSC and account number (.pdf, .jpg, .png).',
                })}
              </p>

              <FileUploader
                module="paf"
                entity_type={PAF_FILE_ENTITY_TYPES.FAMILY}
                entity_id={pafId || 'draft-passbook'}
                tag={PAF_CENSUS_DOC_TYPES.BANK_PASSBOOK}
                tags={[PAF_CENSUS_DOC_TYPES.BANK_PASSBOOK]}
                fileId={passbookFileId || undefined}
                accept=".pdf,.jpg,.jpeg,.png,image/*,application/pdf"
                multiple={false}
                maxFiles={1}
                maxSizeMb={10}
                compact
                label={t('step1.upload_passbook', { defaultMessage: 'Attach Passbook / Cancelled Cheque' })}
                onUploadComplete={(fileIds) => {
                  if (fileIds && fileIds.length > 0) {
                    form.setValue('passbook_file_id', fileIds[0], {
                      shouldValidate: true,
                      shouldDirty: true,
                    })
                    toast.success(
                      t('messages.file_attached', { defaultMessage: 'Passbook document uploaded and attached.' })
                    )
                  }
                }}
                onRemove={() => {
                  form.setValue('passbook_file_id', '', { shouldValidate: true, shouldDirty: true })
                }}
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
                {t('actions.save_bank_details', { defaultMessage: 'Save Bank Details' })}
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  )
}
