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
import { Badge } from '@/shared/components/ui/badge'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/shared/components/ui/dialog'
import { Info, Loader2, CheckCircle2, Copy, Check, ArrowRight, FileCheck, FileX, CreditCard, Users, Layers, Eye } from 'lucide-react'
import { toast } from 'sonner'
import { useRouter } from 'next/navigation'
import { PafCardFormatter } from '@/modules/paf/services/PafCardFormatter'
import { PAF_CENSUS_DOC_TYPES } from '@/core/config/paf-census-doc-types'

export function Step5Review({ pafId, proposalId }: { pafId: string; proposalId?: string }) {
  const t = useTranslations('paf_census')
  const router = useRouter()
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [summaryData, setSummaryData] = useState<any>(null)
  const [successDialogOpen, setSuccessDialogOpen] = useState(false)
  const [copied, setCopied] = useState(false)

  const form = useForm<Step5Input>({
    resolver: zodResolver(Step5Schema),
    mode: 'onTouched',
    reValidateMode: 'onChange',
  })

  // Fetch summary data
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
            setSummaryData(payload)
          }
        })
        .catch(() => {})
    }
  }, [pafId])

  const onSubmit = async () => {
    setIsSubmitting(true)
    try {
      const res = await fetch(`/api/paf/family/${pafId}/submit`, {
        method: 'POST',
      })

      const result = await res.json()

      if (!res.ok) {
        toast.error(result.error || t('errors.submit_failed', { defaultMessage: 'Failed to submit census' }))
        return
      }

      setSuccessDialogOpen(true)
      toast.success(t('messages.submit_success', { defaultMessage: 'Census submitted successfully' }))
    } catch {
      toast.error(t('errors.submit_failed', { defaultMessage: 'Failed to submit census' }))
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleCopyId = () => {
    navigator.clipboard.writeText(pafId)
    setCopied(true)
    toast.success(t('messages.id_copied', { defaultMessage: 'PAF ID copied to clipboard' }))
    setTimeout(() => setCopied(false), 2000)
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
      {/* Prominent PAF ID Header Banner */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between p-4 bg-primary/5 border border-primary/20 rounded-lg gap-3">
        <div>
          <span className="text-xs uppercase font-semibold text-muted-foreground tracking-wider">
            {t('step5.paf_id_label', { defaultMessage: '16-Digit Verhoeff PAF ID (BR-36)' })}
          </span>
          <div className="text-2xl font-mono font-bold tracking-wider text-primary mt-0.5">
            {PafCardFormatter.formatDisplay(pafId)}
          </div>
        </div>
        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleCopyId}
            className="text-xs gap-1.5"
          >
            {copied ? <Check className="h-3.5 w-3.5 text-success" /> : <Copy className="h-3.5 w-3.5" />}
            {copied ? t('actions.copied', { defaultMessage: 'Copied' }) : t('actions.copy_id', { defaultMessage: 'Copy ID' })}
          </Button>
          <Badge variant="outline" className="font-medium bg-background">
            {summaryData.census_state || 'INTAKE'}
          </Badge>
        </div>
      </div>

      <div>
        <h2 className="text-xl font-semibold">{t('step5.title', { defaultMessage: 'Review & Submit' })}</h2>
        <p className="text-sm text-muted-foreground">
          {t('step5.description', { defaultMessage: 'Review the collected information and submit the census.' })}
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {/* Family Identification & PAN */}
        <div className="p-4 border rounded-lg bg-card space-y-3">
          <h3 className="font-semibold border-b pb-2">
            {t('step5.review.family_id', { defaultMessage: 'Family Identification' })}
          </h3>
          <dl className="space-y-2 text-sm">
            <div className="flex justify-between">
              <dt className="text-muted-foreground">{t('step5.review.head_name', { defaultMessage: 'Head Name' })}</dt>
              <dd className="font-medium">{summaryData.family_head_name}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-muted-foreground">{t('step5.review.pan', { defaultMessage: 'PAN' })}</dt>
              <dd className="font-medium font-mono">{summaryData.pan_last4 ? `••••••••${summaryData.pan_last4}` : 'N/A'}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-muted-foreground">{t('fields.pan_card_document', { defaultMessage: 'PAN Card Attached' })}</dt>
              <dd className="font-medium">
                {summaryData.socioeconomic?.pan_card_file_id || summaryData.verification_file_id ? (
                  <span className="text-success font-semibold inline-flex items-center gap-1">
                    <FileCheck className="w-3.5 h-3.5" /> {t('status.attached_tick', { defaultMessage: 'Attached' })}
                  </span>
                ) : (
                  <span className="text-muted-foreground">{t('status.not_attached', { defaultMessage: 'Not Attached' })}</span>
                )}
              </dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-muted-foreground">{t('step5.review.category', { defaultMessage: 'Category' })}</dt>
              <dd className="font-medium">{t(`categories.${summaryData.category}`, { defaultMessage: summaryData.category })}</dd>
            </div>
            {summaryData.cut_off_date && (
              <div className="flex justify-between">
                <dt className="text-muted-foreground">{t('fields.cut_off_date', { defaultMessage: 'Statutory Cut-off Date' })}</dt>
                <dd className="font-medium text-primary">{new Date(summaryData.cut_off_date).toLocaleDateString()}</dd>
              </div>
            )}
          </dl>
        </div>

        {/* Bank Account Details */}
        <div className="p-4 border rounded-lg bg-card space-y-3">
          {(() => {
            const bank = summaryData.socioeconomic?.bank_details || summaryData.bank_details || {}
            const bankName = bank.bank_name || summaryData.bank_name || 'N/A'
            const accountNumber = bank.account_number || summaryData.account_number || 'N/A'
            const ifscCode = bank.ifsc_code || summaryData.ifsc_code || 'N/A'
            const branchName = bank.branch_name || summaryData.branch_name || null
            const accountType = bank.account_type || summaryData.account_type || 'SAVINGS'
            const passbookFileId = bank.passbook_file_id || summaryData.socioeconomic?.passbook_file_id || summaryData.passbook_file_id

            return (
              <>
                <h3 className="font-semibold border-b pb-2 flex items-center justify-between">
                  <span className="flex items-center gap-1.5">
                    <CreditCard className="w-4 h-4 text-primary" />
                    <span>{t('step1.bank_title', { defaultMessage: 'Bank Account' })}</span>
                  </span>
                  <Badge variant="outline" className="text-[10px]">
                    {accountType}
                  </Badge>
                </h3>
                <dl className="space-y-2 text-sm">
                  <div className="flex justify-between">
                    <dt className="text-muted-foreground">{t('fields.bank_name', { defaultMessage: 'Bank Name' })}</dt>
                    <dd className="font-medium">{bankName}</dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-muted-foreground">{t('fields.account_number', { defaultMessage: 'Account No' })}</dt>
                    <dd className="font-mono font-medium">{accountNumber}</dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-muted-foreground">{t('fields.ifsc_code', { defaultMessage: 'IFSC Code' })}</dt>
                    <dd className="font-mono font-medium">{ifscCode}</dd>
                  </div>
                  {branchName && (
                    <div className="flex justify-between">
                      <dt className="text-muted-foreground">{t('fields.branch_name', { defaultMessage: 'Branch' })}</dt>
                      <dd className="font-medium">{branchName}</dd>
                    </div>
                  )}
                  <div className="flex justify-between">
                    <dt className="text-muted-foreground">{t('fields.bank_passbook', { defaultMessage: 'Passbook / Cheque' })}</dt>
                    <dd className="font-medium">
                      {passbookFileId ? (
                        <span className="text-success font-semibold inline-flex items-center gap-1">
                          <FileCheck className="w-3.5 h-3.5" /> {t('status.attached', { defaultMessage: 'Attached' })}
                        </span>
                      ) : (
                        <span className="text-muted-foreground">{t('status.not_attached', { defaultMessage: 'Not Attached' })}</span>
                      )}
                    </dd>
                  </div>
                </dl>
              </>
            )
          })()}
        </div>

        {/* Socio-Economic Data */}
        <div className="p-4 border rounded-lg bg-card space-y-3">
          <h3 className="font-semibold border-b pb-2">
            {t('step4.title', { defaultMessage: 'Socio-Economic Data' })}
          </h3>
          <dl className="space-y-2 text-sm">
            <div className="flex justify-between">
              <dt className="text-muted-foreground">{t('fields.income_source', { defaultMessage: 'Income Source' })}</dt>
              <dd className="font-medium">{summaryData.income_source || summaryData.socioeconomic?.income_source || 'N/A'}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-muted-foreground">{t('fields.monthly_income_band', { defaultMessage: 'Income Band' })}</dt>
              <dd className="font-medium">{summaryData.socioeconomic?.monthly_income_band || summaryData.monthly_income_band || 'N/A'}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-muted-foreground">{t('fields.house_type', { defaultMessage: 'House Type' })}</dt>
              <dd className="font-medium">{summaryData.socioeconomic?.house_type || summaryData.house_type || 'N/A'}</dd>
            </div>
            <div className="flex justify-between">
              <dt className="text-muted-foreground">{t('fields.land_elsewhere', { defaultMessage: 'Land Elsewhere' })}</dt>
              <dd className="font-medium">
                {summaryData.socioeconomic?.land_elsewhere || summaryData.land_elsewhere ? (
                  <span>{t('common.yes', { defaultMessage: 'Yes' })} {summaryData.socioeconomic?.land_elsewhere_details ? `(${summaryData.socioeconomic.land_elsewhere_details})` : ''}</span>
                ) : (
                  t('common.no', { defaultMessage: 'No' })
                )}
              </dd>
            </div>
          </dl>
        </div>

        {/* Step 2: Family Members Detailed Table */}
        <div className="p-4 border rounded-lg bg-card md:col-span-2 lg:col-span-3 space-y-3">
          <div className="flex items-center justify-between border-b pb-2">
            <h3 className="font-semibold flex items-center gap-2">
              <Users className="w-4 h-4 text-primary" />
              <span>{t('stepper.members', { defaultMessage: 'Registered Family Members' })}</span>
            </h3>
            <Badge variant="outline" className="text-xs font-mono">
              {summaryData.members?.length || 0} {t('common.members_count', { defaultMessage: 'members' })}
            </Badge>
          </div>
          {summaryData.members && summaryData.members.length > 0 ? (
            <div className="border rounded-md overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-muted/50 border-b text-muted-foreground font-medium">
                  <tr>
                    <th className="py-2 px-3">#</th>
                    <th className="py-2 px-3">{t('fields.member_name', { defaultMessage: 'Member Name' })}</th>
                    <th className="py-2 px-3">{t('fields.relation', { defaultMessage: 'Relation' })}</th>
                    <th className="py-2 px-3">{t('fields.age_gender', { defaultMessage: 'Age / Gender' })}</th>
                    <th className="py-2 px-3">{t('fields.dependency', { defaultMessage: 'Dependency' })}</th>
                    <th className="py-2 px-3">{t('fields.aadhaar_pan', { defaultMessage: 'Aadhaar / PAN' })}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/50">
                  {summaryData.members.map((m: any, idx: number) => (
                    <tr key={m.member_id || idx} className="hover:bg-muted/20">
                      <td className="py-2 px-3 text-muted-foreground font-mono">{idx + 1}</td>
                      <td className="py-2 px-3 font-medium text-foreground">{m.member_name}</td>
                      <td className="py-2 px-3">{m.relation}</td>
                      <td className="py-2 px-3">
                        {m.age ? `${m.age} yrs` : '—'} {m.gender ? `(${m.gender})` : ''}
                      </td>
                      <td className="py-2 px-3">
                        <Badge variant={m.is_dependent ? 'default' : 'outline'} className="text-[10px]">
                          {m.is_dependent ? t('status.dependent', { defaultMessage: 'Dependent' }) : t('status.independent', { defaultMessage: 'Independent' })}
                        </Badge>
                      </td>
                      <td className="py-2 px-3 font-mono text-muted-foreground">
                        {m.aadhaar_last4 ? `Aadhaar: •••• ${m.aadhaar_last4}` : '—'}
                        {m.pan_last4 ? ` · PAN: •••• ${m.pan_last4}` : ''}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="text-xs text-muted-foreground italic py-2">{t('step2.no_members', { defaultMessage: 'No additional family members added.' })}</p>
          )}
        </div>

        {/* Step 3: Assets & Property Detailed Table */}
        <div className="p-4 border rounded-lg bg-card md:col-span-2 lg:col-span-3 space-y-3">
          <div className="flex items-center justify-between border-b pb-2">
            <h3 className="font-semibold flex items-center gap-2">
              <Layers className="w-4 h-4 text-primary" />
              <span>{t('step3.title', { defaultMessage: 'Surveyed Assets & Property' })}</span>
            </h3>
            <Badge variant="outline" className="text-xs font-mono">
              {summaryData.assets?.length || 0} {t('common.assets_count', { defaultMessage: 'assets' })}
            </Badge>
          </div>
          {summaryData.assets && summaryData.assets.length > 0 ? (
            <div className="border rounded-md overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="bg-muted/50 border-b text-muted-foreground font-medium">
                  <tr>
                    <th className="py-2 px-3">#</th>
                    <th className="py-2 px-3">{t('fields.class_type', { defaultMessage: 'Asset Class / Type' })}</th>
                    <th className="py-2 px-3">{t('fields.plot', { defaultMessage: 'Plot No' })}</th>
                    <th className="py-2 px-3">{t('fields.quantity', { defaultMessage: 'Quantity / Dimensions' })}</th>
                    <th className="py-2 px-3">{t('fields.structure_photos', { defaultMessage: 'Photo Attachment' })}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/50">
                  {summaryData.assets.map((a: any, idx: number) => {
                    const dims = a.dimensions || {}
                    const photoId = dims.photo_file_id || a.photo_file_id
                    return (
                      <tr key={a.asset_id || idx} className="hover:bg-muted/20">
                        <td className="py-2 px-3 text-muted-foreground font-mono">{idx + 1}</td>
                        <td className="py-2 px-3">
                          <span className="font-medium text-foreground">{a.asset_type || a.asset_class}</span>
                          <span className="text-[10px] text-muted-foreground ml-1.5">({a.asset_class})</span>
                        </td>
                        <td className="py-2 px-3 font-mono">{a.plot_no ? `Plot ${a.plot_no}` : '—'}</td>
                        <td className="py-2 px-3">
                          <span className="font-semibold">{a.quantity}</span> {a.unit}
                          {dims.plinth_area_sqft && (
                            <span className="text-muted-foreground ml-1.5">
                              ({dims.plinth_area_sqft} sq.ft{dims.length_ft && dims.width_ft ? ` · ${dims.length_ft}' × ${dims.width_ft}'` : ''})
                            </span>
                          )}
                        </td>
                        <td className="py-2 px-3">
                          {photoId ? (
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              className="h-6 text-[10px] px-2 gap-1 text-primary border-primary/30 hover:bg-primary/5"
                              onClick={() => window.open(`/api/files/${photoId}/download`, '_blank')}
                            >
                              <Eye className="w-3 h-3" />
                              <span>{t('actions.view', { defaultMessage: 'View Photo' })}</span>
                            </Button>
                          ) : (
                            <span className="text-[11px] text-muted-foreground">{t('status.not_attached', { defaultMessage: 'None' })}</span>
                          )}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="text-xs text-muted-foreground italic py-2">{t('step3.no_assets', { defaultMessage: 'No assets surveyed.' })}</p>
          )}
        </div>

        {/* Census & Asset Counts */}
        <div className="p-4 border rounded-lg bg-card md:col-span-2 lg:col-span-3">
          <h3 className="font-semibold mb-4 border-b pb-2">
            {t('step5.review.census_det', { defaultMessage: 'Census Inventory Details' })}
          </h3>
          <dl className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-sm">
            <div className="flex justify-between sm:flex-col sm:gap-1">
              <dt className="text-muted-foreground">{t('step5.review.total_members', { defaultMessage: 'Total Members' })}</dt>
              <dd className="font-medium text-base">{summaryData.members?.length || 0}</dd>
            </div>
            <div className="flex justify-between sm:flex-col sm:gap-1">
              <dt className="text-muted-foreground">{t('step5.review.total_assets', { defaultMessage: 'Total Assets (Plots Assigned)' })}</dt>
              <dd className="font-medium text-base">{summaryData.assets?.length || 0}</dd>
            </div>
            <div className="flex justify-between sm:flex-col sm:gap-1">
              <dt className="text-muted-foreground">{t('step5.review.status', { defaultMessage: 'Status' })}</dt>
              <dd className="font-medium text-base">{summaryData.census_state}</dd>
            </div>
          </dl>
        </div>

        {/* Supporting Documents Checklist */}
        <div className="p-4 border rounded-lg bg-card md:col-span-2">
          <h3 className="font-semibold mb-4 border-b pb-2 flex items-center justify-between">
            <span>{t('step5.review.supporting_docs', { defaultMessage: 'Supporting Documents Verification' })}</span>
            <span className="text-xs text-muted-foreground font-normal">
              {t('step5.review.statutory_docs_notice', { defaultMessage: 'Documents categorized under PAF_CENSUS_DOC_TYPES' })}
            </span>
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
            {/* 1. PAN Card */}
            <div className="flex items-center justify-between p-2.5 rounded-md border bg-muted/20">
              <div className="flex items-center gap-2">
                {summaryData.socioeconomic?.pan_card_file_id || summaryData.verification_file_id ? (
                  <FileCheck className="h-4 w-4 text-success" />
                ) : (
                  <FileX className="h-4 w-4 text-warning" />
                )}
                <div>
                  <p className="text-xs font-medium">{t('fields.pan_card_document', { defaultMessage: 'PAN Card Scan' })}</p>
                  <p className="text-[10px] text-muted-foreground">{PAF_CENSUS_DOC_TYPES.PAN_CARD}</p>
                </div>
              </div>
              <Badge variant={summaryData.socioeconomic?.pan_card_file_id || summaryData.verification_file_id ? 'outline' : 'secondary'} className="text-[10px]">
                {summaryData.socioeconomic?.pan_card_file_id || summaryData.verification_file_id ? t('status.attached', { defaultMessage: 'Attached' }) : t('status.missing', { defaultMessage: 'Missing' })}
              </Badge>
            </div>

            {/* 2. Bank Passbook */}
            <div className="flex items-center justify-between p-2.5 rounded-md border bg-muted/20">
              <div className="flex items-center gap-2">
                {summaryData.socioeconomic?.passbook_file_id || summaryData.socioeconomic?.bank_details?.passbook_file_id || summaryData.socioeconomic?.bank_details?.verification_file_id ? (
                  <FileCheck className="h-4 w-4 text-success" />
                ) : (
                  <FileX className="h-4 w-4 text-muted-foreground" />
                )}
                <div>
                  <p className="text-xs font-medium">{t('fields.passbook_document', { defaultMessage: 'Bank Passbook' })}</p>
                  <p className="text-[10px] text-muted-foreground">{PAF_CENSUS_DOC_TYPES.BANK_PASSBOOK}</p>
                </div>
              </div>
              <Badge variant={summaryData.socioeconomic?.passbook_file_id || summaryData.socioeconomic?.bank_details?.passbook_file_id || summaryData.socioeconomic?.bank_details?.verification_file_id ? 'outline' : 'secondary'} className="text-[10px]">
                {summaryData.socioeconomic?.passbook_file_id || summaryData.socioeconomic?.bank_details?.passbook_file_id || summaryData.socioeconomic?.bank_details?.verification_file_id ? t('status.attached', { defaultMessage: 'Attached' }) : t('status.optional', { defaultMessage: 'Optional' })}
              </Badge>
            </div>

            {/* 3. Caste Certificate (if applicable) */}
            {['SC', 'ST', 'OBC'].includes(summaryData.sc_st_obc || '') && (
              <div className="flex items-center justify-between p-2.5 rounded-md border bg-muted/20">
                <div className="flex items-center gap-2">
                  {summaryData.socioeconomic?.caste_cert_file_id ? (
                    <FileCheck className="h-4 w-4 text-success" />
                  ) : (
                    <FileX className="h-4 w-4 text-warning" />
                  )}
                  <div>
                    <p className="text-xs font-medium">{t('fields.caste_cert_document', { defaultMessage: 'Caste Certificate' })}</p>
                    <p className="text-[10px] text-muted-foreground">{PAF_CENSUS_DOC_TYPES.CASTE_CERTIFICATE} ({summaryData.sc_st_obc})</p>
                  </div>
                </div>
                <Badge variant={summaryData.socioeconomic?.caste_cert_file_id ? 'outline' : 'destructive'} className="text-[10px]">
                  {summaryData.socioeconomic?.caste_cert_file_id ? t('status.attached', { defaultMessage: 'Attached' }) : t('status.required', { defaultMessage: 'Required' })}
                </Badge>
              </div>
            )}

            {/* 4. BPL Certificate (if applicable) */}
            {summaryData.is_bpl && (
              <div className="flex items-center justify-between p-2.5 rounded-md border bg-muted/20">
                <div className="flex items-center gap-2">
                  {summaryData.socioeconomic?.bpl_cert_file_id ? (
                    <FileCheck className="h-4 w-4 text-success" />
                  ) : (
                    <FileX className="h-4 w-4 text-warning" />
                  )}
                  <div>
                    <p className="text-xs font-medium">{t('fields.bpl_cert_document', { defaultMessage: 'BPL Certificate' })}</p>
                    <p className="text-[10px] text-muted-foreground">{PAF_CENSUS_DOC_TYPES.BPL_CERTIFICATE}</p>
                  </div>
                </div>
                <Badge variant={summaryData.socioeconomic?.bpl_cert_file_id ? 'outline' : 'destructive'} className="text-[10px]">
                  {summaryData.socioeconomic?.bpl_cert_file_id ? t('status.attached', { defaultMessage: 'Attached' }) : t('status.required', { defaultMessage: 'Required' })}
                </Badge>
              </div>
            )}

            {/* 5. Disability Certificate (if applicable) */}
            {summaryData.has_disabled_member && (
              <div className="flex items-center justify-between p-2.5 rounded-md border bg-muted/20">
                <div className="flex items-center gap-2">
                  {summaryData.socioeconomic?.disability_cert_file_id ? (
                    <FileCheck className="h-4 w-4 text-success" />
                  ) : (
                    <FileX className="h-4 w-4 text-warning" />
                  )}
                  <div>
                    <p className="text-xs font-medium">{t('fields.disability_cert_document', { defaultMessage: 'Disability Certificate' })}</p>
                    <p className="text-[10px] text-muted-foreground">{PAF_CENSUS_DOC_TYPES.DISABILITY_CERTIFICATE}</p>
                  </div>
                </div>
                <Badge variant={summaryData.socioeconomic?.disability_cert_file_id ? 'outline' : 'destructive'} className="text-[10px]">
                  {summaryData.socioeconomic?.disability_cert_file_id ? t('status.attached', { defaultMessage: 'Attached' }) : t('status.required', { defaultMessage: 'Required' })}
                </Badge>
              </div>
            )}

            {/* 6. Residence / Dependency Proof (if non-landowner) */}
            {Boolean(summaryData.dependency_years && summaryData.dependency_years > 0) && (
              <div className="flex items-center justify-between p-2.5 rounded-md border bg-muted/20">
                <div className="flex items-center gap-2">
                  {summaryData.socioeconomic?.residence_proof_file_id ? (
                    <FileCheck className="h-4 w-4 text-success" />
                  ) : (
                    <FileX className="h-4 w-4 text-warning" />
                  )}
                  <div>
                    <p className="text-xs font-medium">{t('fields.residence_proof_document', { defaultMessage: 'Residence Proof' })}</p>
                    <p className="text-[10px] text-muted-foreground">{PAF_CENSUS_DOC_TYPES.RESIDENCE_PROOF} ({summaryData.dependency_years} yrs)</p>
                  </div>
                </div>
                <Badge variant={summaryData.socioeconomic?.residence_proof_file_id ? 'outline' : 'secondary'} className="text-[10px]">
                  {summaryData.socioeconomic?.residence_proof_file_id ? t('status.attached', { defaultMessage: 'Attached' }) : t('status.pending', { defaultMessage: 'Pending' })}
                </Badge>
              </div>
            )}
          </div>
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
            <div className="flex items-center justify-center gap-2 rounded-lg bg-warning-soft px-3 py-6 text-warning dark:bg-warning-soft/30">
              <Loader2 className="h-5 w-5 animate-spin" />
              {t('submitting', { defaultMessage: 'Submitting — please do not close or refresh…' })}
            </div>
          ) : (
            <div className="flex justify-end">
              <Button type="submit" className="bg-brand hover:bg-brand/90">
                {t('actions.submit_census', { defaultMessage: 'Submit Census' })}
              </Button>
            </div>
          )}
        </form>
      </Form>

      {/* Confirmation Modal */}
      <Dialog open={successDialogOpen} onOpenChange={setSuccessDialogOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-success-soft text-success mb-2">
              <CheckCircle2 className="h-6 w-6" />
            </div>
            <DialogTitle className="text-center text-lg">
              {t('dialog.success_title', { defaultMessage: 'PAF Census Submitted Successfully' })}
            </DialogTitle>
            <DialogDescription className="text-center text-sm">
              {t('dialog.success_desc', { defaultMessage: 'The Project Affected Family census has been registered and assigned a unique 16-digit Verhoeff ID.' })}
            </DialogDescription>
          </DialogHeader>

          <div className="p-4 rounded-lg bg-muted border space-y-2 text-center my-2">
            <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
              {t('dialog.paf_id_label', { defaultMessage: 'Allocated PAF ID' })}
            </span>
            <div className="text-2xl font-mono font-bold tracking-wider text-primary">
              {PafCardFormatter.formatDisplay(pafId)}
            </div>
            <div className="flex items-center justify-center gap-2 pt-1">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={handleCopyId}
                className="text-xs gap-1.5"
              >
                {copied ? <Check className="h-3.5 w-3.5 text-success" /> : <Copy className="h-3.5 w-3.5" />}
                {copied ? t('actions.copied', { defaultMessage: 'Copied' }) : t('actions.copy_id', { defaultMessage: 'Copy ID' })}
              </Button>
              <Badge variant="outline" className="text-xs font-semibold">
                {t('states.submitted', { defaultMessage: 'SUBMITTED' })}
              </Badge>
            </div>
          </div>

          <DialogFooter className="flex flex-col sm:flex-row gap-2 mt-2">
            <Button
              variant="outline"
              onClick={() => router.push('/paf-census')}
              className="w-full sm:w-auto text-xs"
            >
              {t('actions.back_to_list', { defaultMessage: 'Return to Census List' })}
            </Button>
            {proposalId && (
              <Button
                onClick={() => router.push(`/paf-census/${proposalId}/families/${pafId}`)}
                className="w-full sm:w-auto text-xs gap-1 bg-brand hover:bg-brand/90"
              >
                {t('actions.view_detail', { defaultMessage: 'View Family Details' })}
                <ArrowRight className="h-3.5 w-3.5" />
              </Button>
            )}
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
