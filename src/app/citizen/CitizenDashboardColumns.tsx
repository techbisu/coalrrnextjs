'use client'

import React, { useState } from 'react'
import type { Column } from '@/shared/components/coalrr/DataTable'
import {
  ChevronRight, Star, Clock, Eye, Pencil, UploadCloud,
  Landmark, FileText, ExternalLink, Info, BookOpen,
} from 'lucide-react'
import { Badge } from '@/shared/components/ui/badge'
import { Button } from '@/shared/components/ui/button'
import { ClaimStatusBadge } from '@/shared/components/coalrr/claims/ClaimStatusBadge'
import { PaymentStatusBadge } from '@/app/citizen/components/PaymentStatusBadge'
import type { Claim } from '@/shared/components/coalrr/claims/ClaimTypes'
import { isClaimPublicNoticePublished } from '@/shared/utils/claim.utils'

function formatNumber(value: string | number | undefined | null, decimals = 2): string {
  const num = typeof value === 'number' ? value : parseFloat(String(value || 0))
  return isNaN(num) ? '0.00' : num.toFixed(decimals)
}

function LandLoserAvatar({ photoDocId, name }: { photoDocId?: string | null; name: string }) {
  const [hasError, setHasError] = useState(false)
  const initial = (name?.[0] || 'U').toUpperCase()

  if (!photoDocId || hasError) {
    return (
      <div className="w-9 h-9 rounded-full bg-success-50 dark:bg-success-950/60 border border-success-300 dark:border-success-800 flex items-center justify-center text-xs font-bold text-success-800 dark:text-success-200 shrink-0">
        {initial}
      </div>
    )
  }

  return (
    <img
      src={`/api/files/${photoDocId}/download`}
      alt={name || 'Applicant'}
      className="w-9 h-9 rounded-full object-cover border-2 border-success-500/40 shadow-xs shrink-0 bg-muted-100 dark:bg-muted-800"
      onError={() => setHasError(true)}
    />
  )
}

export interface PaymentStatus {
  disbursement_status?: string | null
  total_award?: number
}

type TranslationFn = (key: string, fallback: string) => string

export function createCitizenDashboardColumns(
  t: TranslationFn,
  fullName: string,
  panLast4: string | undefined,
  paymentStatusByClaimId: Map<string, PaymentStatus>,
  callbacks: CitizenDashboardCallbacks
): Column<Claim>[] {
  return [
    {
      key: 'claim_code',
      header: t('table.code', 'Code'),
      sortable: true,
      render: renderClaimCode,
    },
    {
      key: 'claimant_name',
      header: t('table.land_loser', 'Land Loser'),
      sortable: true,
      render: (r: Claim) => renderClaimantName(r, t, fullName, panLast4),
    },
    {
      key: 'plot_count',
      header: t('table.plots', 'Plots'),
      align: 'center',
      sortable: true,
      render: renderPlotCount,
    },
    {
      key: 'own_share_acres',
      header: t('table.share', 'Share (ac)'),
      align: 'right',
      sortable: true,
      render: renderOwnShare,
    },
    {
      key: 'state',
      header: t('table.status', 'Status'),
      sortable: true,
      render: (r: Claim) => renderClaimStatus(r, paymentStatusByClaimId),
    },
    {
      key: 'payment_status',
      header: t('table.payment_progress', 'Payment Progress'),
      sortable: true,
      render: (r: Claim) => renderPaymentStatus(r, t, paymentStatusByClaimId, callbacks),
    },
    {
      key: 'sla',
      header: t('table.sla', '21-day SLA'),
      align: 'right',
      render: renderSla,
    },
    {
      key: 'actions',
      header: t('table.actions', 'Action'),
      align: 'center',
      render: (r: Claim) => renderActions(r, t, callbacks, paymentStatusByClaimId),
    },
  ] as Column<Claim>[]
}

export interface CitizenDashboardCallbacks {
  onEditClaim: (claim: Claim) => void
  onUploadSigned: (claim: Claim) => void
  onViewClaim: (claim: Claim) => void
  onTrackPayment: (claim: Claim) => void
}

function renderClaimCode(r: Claim) {
  return (
    <span className="font-mono text-xs font-bold text-foreground">
      {r.claim_code}
    </span>
  )
}

function renderClaimantName(
  r: Claim,
  t: TranslationFn,
  fullName: string,
  panLast4: string | undefined
) {
  return (
    <div className="flex items-center gap-2.5">
      <LandLoserAvatar photoDocId={r.photo_doc_id} name={r.claimant_name || fullName} />
      <div className="space-y-0.5 min-w-0">
        <div className="font-bold text-xs text-foreground flex items-center gap-1.5 flex-wrap">
          <span>{r.claimant_name || fullName}</span>
          {r.gender && (
            <span className="text-xs text-muted-foreground font-normal">
              ({r.gender === 'M' ? 'Male' : r.gender === 'F' ? 'Female' : r.gender})
            </span>
          )}
        </div>
        {r.father_husband_name && (
          <div className="text-xs text-muted-foreground truncate max-w-[200px]">
            <span className="font-medium">S/o, D/o, W/o:</span> {r.father_husband_name}
          </div>
        )}
        <div className="flex items-center gap-1.5 flex-wrap">
          {r.pan_number ? (
            <span className="text-xs font-mono font-semibold text-success-700 dark:text-success-300 bg-success-50 dark:bg-success-950/40 px-1 py-0.2 rounded border border-success-200 dark:border-success-900">
              PAN: {r.pan_number}
            </span>
          ) : r.pan_number_masked ? (
            <span className="text-xs font-mono text-muted-foreground">
              PAN: {r.pan_number_masked}
            </span>
          ) : panLast4 ? (
            <span className="text-xs font-mono text-muted-foreground">
              PAN: •••• {panLast4}
            </span>
          ) : null}
          {r.date_of_birth && (
            <span className="text-xs text-muted-foreground">
              DOB: {r.date_of_birth}
            </span>
          )}
        </div>
        {r.epic_no && (
          <div className="text-xs text-muted-foreground font-mono">
            EPIC: {r.epic_no}
          </div>
        )}
      </div>
    </div>
  )
}

function renderPlotCount(r: Claim) {
  const count =
    r.plot_count ||
    (Array.isArray(r.plots) && r.plots.length > 0
      ? r.plots.length
      : Array.isArray(r.form_i_claim_plot) && r.form_i_claim_plot.length > 0
        ? r.form_i_claim_plot.length
        : 1)
  return (
    <Badge
      variant="outline"
      className="font-mono font-bold text-xs bg-muted-100 dark:bg-muted-800 text-muted-800 dark:text-muted-200 border-muted-300 py-0 h-5"
    >
      {count} plot(s)
    </Badge>
  )
}

function renderOwnShare(r: Claim) {
  return (
    <span className="tabular-nums font-semibold text-xs">
      {formatNumber(r.own_share_acres, 4)} ac
    </span>
  )
}

function renderClaimStatus(r: Claim, paymentStatusByClaimId: Map<string, PaymentStatus>) {
  return (
    <ClaimStatusBadge
      claim={r}
      paymentStatus={paymentStatusByClaimId.get(r.id)}
    />
  )
}

function renderPaymentStatus(
  r: Claim,
  t: TranslationFn,
  paymentStatusByClaimId: Map<string, PaymentStatus>,
  callbacks: CitizenDashboardCallbacks
) {
  const payStatus = paymentStatusByClaimId.get(r.id)
  if (!payStatus?.disbursement_status) {
    return <span className="text-xs text-muted-foreground">—</span>
  }
  return (
    <div className="flex flex-col gap-1 items-start">
      <PaymentStatusBadge
        status={payStatus.disbursement_status}
        totalAward={payStatus.total_award}
        onClick={() => callbacks.onTrackPayment(r)}
      />
      {payStatus.total_award ? (
        <span className="text-xs font-mono font-medium text-muted-foreground">
          ₹{Number(payStatus.total_award).toLocaleString('en-IN', { maximumFractionDigits: 2 })}
        </span>
      ) : null}
    </div>
  )
}

function renderSla(r: Claim) {
  // Statutory 21-day objection window begins only when Form-III / Award is published (BR-8)
  if (!isClaimPublicNoticePublished(r.state) || !r.transparency_window_ends_at) {
    return <span className="text-xs text-muted-foreground">—</span>
  }
  const twEnds = new Date(r.transparency_window_ends_at).getTime()
  if (isNaN(twEnds)) return <span className="text-xs text-muted-foreground">—</span>
  const days = r.daysRemaining !== null && r.daysRemaining !== undefined
    ? r.daysRemaining
    : Math.ceil((twEnds - Date.now()) / 86400000)
  return (
    <Badge
      variant="outline"
      className={
        days < 0
          ? 'border-destructive-300 bg-destructive-100 text-destructive-700 text-xs py-0 h-5'
          : days < 5
            ? 'border-warning-300 bg-warning-100 text-warning-700 text-xs py-0 h-5'
            : 'border-success-300 bg-success-50 text-success-700 text-xs py-0 h-5'
      }
    >
      <Clock className="mr-1 h-2.5 w-2.5" />
      {days < 0 ? `expired ${-days}d ago` : `${days}d left`}
    </Badge>
  )
}

function renderActions(
  r: Claim,
  t: TranslationFn,
  callbacks: CitizenDashboardCallbacks,
  paymentStatusByClaimId: Map<string, PaymentStatus>
) {
  const isSignedSubmitted = !!r.signed_form_i_doc_id
  const hasPaymentProgress = Boolean(paymentStatusByClaimId.get(r.id)?.disbursement_status)
  return (
    <div className="flex items-center justify-center gap-1 flex-wrap">
      {isSignedSubmitted && (
        <a
          href={`/api/files/${r.signed_form_i_doc_id}/download`}
          target="_blank"
          rel="noopener noreferrer"
          className="flex items-center gap-1.5 h-9 px-2 text-xs border border-success-600 text-success-700 hover:bg-success-50 dark:text-success-300 dark:border-success-700 dark:hover:bg-success-950/40 shadow-2xs font-semibold rounded-md cursor-pointer"
          title={t('actions.view_signed', 'View Signed Form 1')}
        >
          <Eye className="h-3 w-3" /> {t('actions.view_signed_copy', 'View Signed Form-I Copy')}
        </a>
      )}
      {!isSignedSubmitted && (
        <>
          <Button
            variant="outline"
            size="sm"
            onClick={() => callbacks.onEditClaim(r)}
            className="h-9 px-2 gap-1 text-xs border-warning-600 text-warning-700 hover:bg-warning-50 dark:text-warning-300 dark:border-warning-700 dark:hover:bg-warning-950/40 shadow-2xs font-semibold cursor-pointer"
            title={t('actions.edit_claim', 'Edit Claim')}
          >
            <Pencil className="h-3 w-3" /> {t('actions.edit', 'Edit')}
          </Button>

          <Button
            variant="outline"
            size="sm"
            onClick={() => callbacks.onUploadSigned(r)}
            className="h-9 px-2 gap-1 text-xs border-success-600 text-success-700 hover:bg-success-50 dark:text-success-300 dark:border-success-700 dark:hover:bg-success-950/40 shadow-2xs font-semibold cursor-pointer"
            title={t('actions.upload_signed', 'Upload Signed Form 1')}
          >
            <UploadCloud className="h-3 w-3" /> {t('actions.upload', 'Upload')}
          </Button>
        </>
      )}

      <Button
        variant="outline"
        size="sm"
        onClick={() => callbacks.onViewClaim(r)}
        className="h-9 px-2 gap-1 text-xs border-info-600 text-info-700 hover:bg-info-50 dark:text-info-300 dark:border-info-700 dark:hover:bg-info-950/40 shadow-2xs font-medium cursor-pointer"
        title={t('actions.normal_view', 'Normal View (Review & Certify Summary)')}
      >
        <Eye className="h-3 w-3" /> {t('actions.view', 'View')}
      </Button>

      {hasPaymentProgress && (
        <Button
          variant="outline"
          size="sm"
          onClick={() => callbacks.onTrackPayment(r)}
          className="h-9 px-2 gap-1 text-xs border-info-600 text-info-700 hover:bg-info-50 dark:text-info-300 dark:border-info-700 dark:hover:bg-info-950/40 shadow-2xs font-semibold cursor-pointer"
          title={t('actions.track_payment', 'Track Payment Progress')}
        >
          <Landmark className="h-3 w-3" /> {t('actions.payment_progress', 'Payment Progress')}
        </Button>
      )}

      <a
        href={`/api/claims/${encodeURIComponent(r.id)}/acknowledgment`}
        target="_blank"
        rel="noopener noreferrer"
        className="flex items-center gap-1 h-9 px-2 text-xs border border-success-600 text-success-700 hover:bg-success-50 dark:text-success-300 dark:border-success-700 dark:hover:bg-success-950/40 shadow-2xs font-semibold rounded-md cursor-pointer"
        title={t('actions.download_ack', 'Download Claim Acknowledgment Receipt')}
      >
        <FileText className="h-3 w-3" /> {t('actions.ack_slip', 'Acknowledgment Slip')}
      </a>
    </div>
  )
}