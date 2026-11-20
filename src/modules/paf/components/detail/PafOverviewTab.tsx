'use client'

import * as React from 'react'
import { useState } from 'react'
import {
  User,
  Landmark,
  Briefcase,
  AlertTriangle,
  MapPin,
  CheckCircle2,
  Clock,
  Shield,
  FileText,
  Edit,
  Eye,
  ShieldCheck,
} from 'lucide-react'
import { Button } from '@/shared/components/ui/button'
import { Badge } from '@/shared/components/ui/badge'
import { CollapsibleSectionCard, DocumentUploader } from '@/shared/components/coalrr'
import { PAF_FILE_ENTITY_TYPES } from '@/core/config/paf.config'
import { PAF_CENSUS_DOC_TYPES } from '@/core/config/paf-census-doc-types'
import { BankDetailsDialog } from '../dialogs/BankDetailsDialog'
import { toast } from 'sonner'

export interface PafOverviewTabProps {
  family: any
  t: any
  onRefresh?: () => void
}

export function PafOverviewTab({ family, t, onRefresh }: PafOverviewTabProps) {
  const [isBankDialogOpen, setIsBankDialogOpen] = useState(false)
  const [isVerifyingPan, setIsVerifyingPan] = useState(false)
  const isLocked = family.census_state === 'LOCKED'

  const handleVerifyPan = async () => {
    try {
      setIsVerifyingPan(true)
      const res = await fetch(`/api/paf/family/${family.paf_id}/verify`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          pan_verified: true,
          comments: t('comments.pan_verified_officer', { defaultMessage: 'Officer visually verified PAN and identity' }),
        }),
      })
      if (!res.ok) {
        const errData = await res.json()
        throw new Error(errData.error || 'PAN verification failed')
      }
      toast.success(t('messages.pan_verified_success', { defaultMessage: 'PAN and identity verified successfully.' }))
      onRefresh?.()
    } catch (err: any) {
      toast.error(err.message || 'PAN verification failed')
    } finally {
      setIsVerifyingPan(false)
    }
  }

  const bank = family.socioeconomic?.bank_details || {}
  const socioeconomic = family.socioeconomic || {}

  const passbookFileId =
    bank.passbook_file_id ||
    socioeconomic.passbook_file_id ||
    family.passbook_file_id ||
    null

  const currentBankDetails = {
    bank_name: bank.bank_name || family.bank_name || '',
    account_number: bank.account_number || family.account_number || '',
    ifsc_code: bank.ifsc_code || family.ifsc_code || '',
    branch_name: bank.branch_name || family.branch_name || '',
    account_type: bank.account_type || family.account_type || 'SAVINGS',
    passbook_file_id: passbookFileId || '',
  }

  return (
    <div className="space-y-6">
      {/* 1. Demographics & Vulnerability Card */}
      <CollapsibleSectionCard
        title={t('step1.demographics_title', { defaultMessage: 'Head of Family Demographics & Eligibility' })}
        subtitle={t('step1.demographics_subtitle', { defaultMessage: 'Primary claimant personal profile, social category, and statutory entitlement status' })}
        badge={
          family.is_displaced ? (
            <Badge className="bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-500/30 gap-1 text-xs">
              <MapPin className="w-3 h-3" /> {t('status.displaced', { defaultMessage: 'Displaced Family' })}
            </Badge>
          ) : (
            <Badge variant="outline" className="text-xs text-muted-foreground">
              {t('status.affected', { defaultMessage: 'Affected Family' })}
            </Badge>
          )
        }
        icon={User}
        defaultOpen={true}
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4 text-xs">
          <div className="p-3.5 rounded-lg border bg-card space-y-1">
            <span className="text-muted-foreground">{t('fields.head_name', { defaultMessage: 'Family Head' })}</span>
            <p className="font-semibold text-foreground text-sm">{family.family_head_name}</p>
          </div>

          <div className="p-3.5 rounded-lg border bg-card space-y-1">
            <span className="text-muted-foreground">{t('fields.gender', { defaultMessage: 'Gender / Age' })}</span>
            <p className="font-medium text-foreground text-sm">
              {family.gender === 'M'
                ? t('gender.male', { defaultMessage: 'Male' })
                : family.gender === 'F'
                ? t('gender.female', { defaultMessage: 'Female' })
                : family.gender || '—'}{' '}
              {family.age ? `· ${family.age} yrs` : ''}
            </p>
          </div>

          <div className="p-3.5 rounded-lg border bg-card space-y-1">
            <span className="text-muted-foreground">{t('fields.category', { defaultMessage: 'Social Category' })}</span>
            <div className="flex items-center gap-1.5 pt-0.5">
              <Badge variant="outline" className="font-mono text-xs">
                {family.category}
              </Badge>
              {family.sc_st_obc && (
                <Badge variant="secondary" className="text-xs">
                  {family.sc_st_obc}
                </Badge>
              )}
            </div>
          </div>

          <div className="p-3.5 rounded-lg border bg-card space-y-1">
            <span className="text-muted-foreground">{t('fields.pan_status', { defaultMessage: 'PAN Verification' })}</span>
            <div className="flex items-center gap-1.5 pt-0.5 justify-between">
              <div className="flex items-center gap-1.5">
                {family.pan_verified ? (
                  <Badge className="bg-success-soft text-success-soft-foreground dark:bg-success-soft dark:text-success-soft-foreground border-success gap-1 text-xs">
                    <CheckCircle2 className="w-3 h-3" /> {t('pan.verified', { defaultMessage: 'Verified' })}
                  </Badge>
                ) : (
                  <Badge variant="outline" className="bg-warning-soft text-warning-soft-foreground dark:bg-warning-soft dark:text-brand-soft-foreground border-warning gap-1 text-xs">
                    <Clock className="w-3 h-3" /> {t('pan.unverified', { defaultMessage: 'Pending' })}
                  </Badge>
                )}
                <span className="font-mono text-xs text-muted-foreground">••••{family.pan_last4}</span>
              </div>
              {!family.pan_verified && !isLocked && (
                <Button
                  size="sm"
                  variant="outline"
                  className="h-6 text-[10px] px-2 gap-1 text-primary border-primary/30 hover:bg-primary/5"
                  onClick={handleVerifyPan}
                  disabled={isVerifyingPan}
                >
                  <ShieldCheck className="w-3 h-3" />
                  {isVerifyingPan ? t('common.verifying', { defaultMessage: 'Verifying...' }) : t('actions.verify_pan', { defaultMessage: 'Attest PAN' })}
                </Button>
              )}
            </div>
          </div>
        </div>

        {/* Vulnerability Badges */}
        <div className="mt-4 pt-4 border-t flex items-center gap-2 flex-wrap text-xs">
          <span className="text-muted-foreground font-medium mr-1">{t('flags.vulnerability', { defaultMessage: 'Statutory Markers:' })}</span>
          {family.is_bpl ? (
            <Badge variant="secondary" className="bg-warning-soft text-warning-soft-foreground border-warning/30">
              {t('flags.bpl_family', { defaultMessage: 'BPL Certified' })}
            </Badge>
          ) : (
            <Badge variant="outline" className="text-muted-foreground">
              {t('flags.non_bpl', { defaultMessage: 'Non-BPL' })}
            </Badge>
          )}

          {family.is_female_headed && (
            <Badge variant="secondary" className="bg-info-soft text-info-soft-foreground border-info/30">
              {t('flags.female_headed', { defaultMessage: 'Female-Headed Household' })}
            </Badge>
          )}

          {family.has_disabled_member && (
            <Badge variant="secondary" className="bg-info-soft text-info border-info/30">
              {t('flags.disabled_member', { defaultMessage: 'Disabled Dependent Member' })}
            </Badge>
          )}

          {family.is_displaced && (
            <Badge variant="secondary" className="bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-500/30">
              {t('flags.resettlement_priority', { defaultMessage: 'R&R Colony Priority' })}
            </Badge>
          )}
        </div>
      </CollapsibleSectionCard>

      {/* 2. Socio-Economic Profile Card */}
      <CollapsibleSectionCard
        title={t('step1.socioeconomic_title', { defaultMessage: 'Socio-Economic Profile & Livelihood' })}
        subtitle={t('step1.socioeconomic_desc', { defaultMessage: 'Livelihood dependence, primary income, and occupation assessed for rehabilitation' })}
        badge={<Badge variant="outline" className="text-xs bg-muted">{t('flags.rnr_baseline', { defaultMessage: 'R&R BASELINE' })}</Badge>}
        icon={Briefcase}
        defaultOpen={true}
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4 text-xs">
          <div className="p-3.5 rounded-lg border bg-card space-y-1">
            <span className="text-muted-foreground">{t('fields.occupation', { defaultMessage: 'Primary Occupation' })}</span>
            <p className="font-semibold text-foreground text-sm">
              {socioeconomic.occupation || family.occupation || t('common.not_specified', { defaultMessage: 'Cultivator / Landowner' })}
            </p>
          </div>

          <div className="p-3.5 rounded-lg border bg-card space-y-1">
            <span className="text-muted-foreground">{t('fields.primary_income_source', { defaultMessage: 'Primary Income Source' })}</span>
            <p className="font-medium text-foreground text-sm">
              {socioeconomic.primary_income_source || family.primary_income_source || t('common.agriculture', { defaultMessage: 'Agriculture / Allied' })}
            </p>
          </div>

          <div className="p-3.5 rounded-lg border bg-card space-y-1">
            <span className="text-muted-foreground">{t('fields.annual_income', { defaultMessage: 'Reported Annual Income' })}</span>
            <p className="font-mono font-semibold text-foreground text-sm">
              {socioeconomic.annual_income != null || family.annual_income != null
                ? `₹${Number(socioeconomic.annual_income ?? family.annual_income).toLocaleString('en-IN')}`
                : '—'}
            </p>
          </div>

          <div className="p-3.5 rounded-lg border bg-card space-y-1">
            <span className="text-muted-foreground">{t('fields.dependency_years', { defaultMessage: 'Years of Land Dependency' })}</span>
            <p className="font-medium text-foreground text-sm">
              {socioeconomic.years_of_residence != null ? `${socioeconomic.years_of_residence} years` : '10+ years (Ancestral)'}
            </p>
          </div>
        </div>
      </CollapsibleSectionCard>

      {/* 3. Bank Account Display Card */}
      <CollapsibleSectionCard
        title={t('step1.bank_details_title', { defaultMessage: 'Bank Account Details' })}
        subtitle={t('step1.bank_details_desc', { defaultMessage: 'Primary bank account for compensation & direct benefit transfers' })}
        badge={
          <div className="flex items-center gap-2">
            <Badge variant="outline" className="text-xs bg-muted">
              {t('bank.dbt_badge', { defaultMessage: 'DIRECT BENEFIT TRANSFER' })}
            </Badge>
            {!isLocked && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="h-7 text-xs px-2.5 gap-1.5 border-primary/30 text-primary hover:bg-primary/10"
                onClick={(e) => {
                  e.stopPropagation()
                  setIsBankDialogOpen(true)
                }}
              >
                <Edit className="w-3.5 h-3.5" />
                {t('actions.edit_bank_details', { defaultMessage: 'Edit Bank Details' })}
              </Button>
            )}
          </div>
        }
        icon={Landmark}
        defaultOpen={true}
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4 text-xs">
          <div className="p-3.5 rounded-lg border bg-card space-y-1">
            <span className="text-muted-foreground">{t('fields.bank_name', { defaultMessage: 'Bank Name' })}</span>
            <p className="font-semibold text-foreground text-sm">{bank.bank_name || family.bank_name || t('common.not_provided', { defaultMessage: 'Not Provided' })}</p>
          </div>

          <div className="p-3.5 rounded-lg border bg-card space-y-1">
            <span className="text-muted-foreground">{t('fields.account_number', { defaultMessage: 'Account Number' })}</span>
            <p className="font-mono font-semibold text-foreground text-sm">
              {bank.account_number || family.account_number
                ? (String(bank.account_number || family.account_number).includes('•')
                  ? (bank.account_number || family.account_number)
                  : `••••••••${String(bank.account_number || family.account_number).slice(-4)}`)
                : '—'}
            </p>
          </div>

          <div className="p-3.5 rounded-lg border bg-card space-y-1">
            <span className="text-muted-foreground">{t('fields.ifsc_code', { defaultMessage: 'IFSC Code' })}</span>
            <p className="font-mono font-semibold text-foreground text-sm">{bank.ifsc_code || family.ifsc_code || '—'}</p>
          </div>

          <div className="p-3.5 rounded-lg border bg-card space-y-1">
            <span className="text-muted-foreground">{t('fields.account_type', { defaultMessage: 'Account Type' })}</span>
            <p className="font-medium text-foreground text-sm">{bank.account_type || family.account_type || 'SAVINGS'}</p>
          </div>
        </div>

        <div className="mt-4 pt-4 border-t space-y-3">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <div className="text-xs text-muted-foreground">
              {t('fields.branch_name', { defaultMessage: 'Branch:' })} <strong>{bank.branch_name || family.branch_name || '—'}</strong>
            </div>
            {passbookFileId ? (
              <Badge className="bg-success-soft text-success-soft-foreground border-success gap-1 text-[11px]">
                <CheckCircle2 className="w-3 h-3" />
                {t('status.attached', { defaultMessage: 'Document Attached' })}
              </Badge>
            ) : (
              <Badge variant="outline" className="text-[11px] text-muted-foreground">
                {t('status.optional', { defaultMessage: 'Passbook Attachment Pending' })}
              </Badge>
            )}
          </div>

          <div className="rounded-lg border bg-muted/10 p-3.5 space-y-2">
            <div className="flex items-center gap-2">
              <FileText className="w-4 h-4 text-primary shrink-0" />
              <span className="text-xs font-semibold text-foreground">
                {t('step1.upload_passbook', { defaultMessage: 'Bank Passbook / Cancelled Cheque Scan' })}
              </span>
            </div>
            <p className="text-[11px] text-muted-foreground">
              {t('step1.passbook_desc', { defaultMessage: 'Attach a certified copy of the bank passbook or cancelled cheque for DBT account validation.' })}
            </p>
            <DocumentUploader
              checklist_item_key="paf_passbook"
              label={t('step1.upload_passbook', { defaultMessage: 'Attach Passbook / Cancelled Cheque' })}
              mode="single"
              fileId={passbookFileId || undefined}
              entity_type={PAF_FILE_ENTITY_TYPES.FAMILY}
              entity_id={family.paf_id}
              module="paf"
              tag={PAF_CENSUS_DOC_TYPES.BANK_PASSBOOK}
              tags={[PAF_CENSUS_DOC_TYPES.BANK_PASSBOOK]}
              disabled={isLocked}
              onChange={async (doc) => {
                const d = Array.isArray(doc) ? doc[0] : doc
                if (d?.id && family.paf_id) {
                  try {
                    await fetch(`/api/paf/family/${family.paf_id}`, {
                      method: 'PATCH',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify({
                        step1: {
                          passbook_file_id: d.id,
                        },
                      }),
                    })
                    toast.success(
                      t('messages.file_attached', { defaultMessage: 'Passbook document uploaded and attached.' })
                    )
                  } catch (e) {
                    console.error('Failed to link passbook_file_id', e)
                  }
                  onRefresh?.()
                }
              }}
              onRemove={async () => {
                if (family.paf_id) {
                  try {
                    await fetch(`/api/paf/family/${family.paf_id}`, {
                      method: 'PATCH',
                      headers: { 'Content-Type': 'application/json' },
                      body: JSON.stringify({
                        step1: {
                          passbook_file_id: null,
                        },
                      }),
                    })
                  } catch (e) {
                    console.error('Failed to unlink passbook_file_id', e)
                  }
                  onRefresh?.()
                }
              }}
            />
          </div>
        </div>
      </CollapsibleSectionCard>

      {/* Edit Bank Details Modal */}
      <BankDetailsDialog
        open={isBankDialogOpen}
        onOpenChange={setIsBankDialogOpen}
        pafId={family.paf_id}
        currentBankDetails={currentBankDetails}
        onSuccess={() => {
          onRefresh?.()
        }}
      />
    </div>
  )
}
