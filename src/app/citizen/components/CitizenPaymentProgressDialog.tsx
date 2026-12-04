'use client'

import React, { useState } from 'react'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from '@/shared/components/ui/dialog'
import { Badge } from '@/shared/components/ui/badge'
import { Label } from '@/shared/components/ui/label'
import { Button } from '@/shared/components/ui/button'
import {
  CheckCircle2,
  Clock,
  ArrowRight,
  Star,
  RefreshCw,
  Landmark,
  CreditCard,
  Building,
  Calendar,
  Hash,
  ShieldCheck,
  AlertCircle,
  FileText,
  Loader2,
} from 'lucide-react'
import { cn } from '@/lib/utils'
import { useQuery } from '@tanstack/react-query'
import { useAppTranslation } from '@/localization/hooks/useAppTranslation'
import type { Claim } from '@/shared/components/coalrr/claims/ClaimTypes'

export type CitizenDisbursementStatus = 'PENDING' | 'APPROVED' | 'RELEASED' | 'SETTLED' | 'PAID'

export interface CitizenPaymentStatus {
  claim_id: string
  claim_code: string | null
  total_award: number
  disbursement_status: CitizenDisbursementStatus
  release_date: string | null
  settlement_date: string | null
  bank_name: string | null
  account_number_mask: string | null
  ifsc: string | null
  reference_number: string | null
}

export const DISBURSEMENT_STATE_META: Record<
  CitizenDisbursementStatus,
  { label: string; badgeColor: string; icon: React.ReactNode; description: string; step: number }
> = {
  PENDING: {
    label: 'Payment In Process',
    badgeColor: 'bg-warning-50 text-warning-800 border-warning-300 dark:bg-warning-950/40 dark:text-warning-300 dark:border-warning-800',
    icon: <Clock className="h-3.5 w-3.5" />,
    description: 'Payment order under review or awaiting authorization from Finance Department',
    step: 1,
  },
  APPROVED: {
    label: 'Payment Approved',
    badgeColor: 'bg-info-50 text-info-800 border-info-300 dark:bg-info-950/40 dark:text-info-300 dark:border-info-800',
    icon: <CheckCircle2 className="h-3.5 w-3.5" />,
    description: 'Disbursement sanctioned by Area & Corporate Finance',
    step: 2,
  },
  RELEASED: {
    label: 'Payment Released',
    badgeColor: 'bg-info-50 text-info-800 border-info-300 dark:bg-info-950/40 dark:text-info-300 dark:border-info-800',
    icon: <ArrowRight className="h-3.5 w-3.5" />,
    description: 'Payment order transmitted to bank gateway for RTGS/NEFT clearance',
    step: 3,
  },
  SETTLED: {
    label: 'Payment Settled',
    badgeColor: 'bg-brand-soft text-brand-foreground-strong border-brand-soft-ring dark:bg-brand-foreground-strong/40 dark:text-brand-soft dark:border-brand-foreground-strong',
    icon: <CheckCircle2 className="h-3.5 w-3.5" />,
    description: 'Bank reconciliation completed & bank ledger updated',
    step: 4,
  },
  PAID: {
    label: 'Compensation Disbursed',
    badgeColor: 'bg-success-50 text-success-800 border-success-300 dark:bg-success-950/40 dark:text-success-300 dark:border-success-800',
    icon: <Star className="h-3.5 w-3.5 text-success-600 dark:text-success-400" />,
    description: 'Compensation successfully credited to land loser bank account',
    step: 4,
  },
}

export function PaymentStatusBadge({
  status,
  totalAward,
  onClick,
  className,
}: {
  status?: CitizenDisbursementStatus | string | null
  totalAward?: number | null
  onClick?: () => void
  className?: string
}) {
  const normStatus = (status ? status.toUpperCase() : 'PENDING') as CitizenDisbursementStatus
  const meta = DISBURSEMENT_STATE_META[normStatus] || DISBURSEMENT_STATE_META.PENDING

  return (
    <button
      type="button"
      onClick={onClick}
      disabled={!onClick}
      className={cn(
        'inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold border transition-all text-left',
        meta.badgeColor,
        onClick ? 'cursor-pointer hover:shadow-xs hover:opacity-90' : 'cursor-default',
        className
      )}
    >
      {meta.icon}
      <span>{meta.label}</span>
    </button>
  )
}

function formatDate(iso: string | null | undefined): string {
  if (!iso) return '—'
  try {
    const d = new Date(iso)
    if (isNaN(d.getTime())) return '—'
    return d.toLocaleDateString('en-IN', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    })
  } catch {
    return '—'
  }
}

export interface CitizenPaymentProgressDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  claims: Claim[]
  initialClaimId?: string | null
  paymentStatuses: CitizenPaymentStatus[]
  onRefreshOverall?: () => void
  isOverallLoading?: boolean
}

export function CitizenPaymentProgressDialog({
  open,
  onOpenChange,
  claims,
  initialClaimId,
  paymentStatuses,
  onRefreshOverall,
  isOverallLoading = false,
}: CitizenPaymentProgressDialogProps) {
  const t = useAppTranslation('citizen')

  const fallbackClaimId = initialClaimId || claims[0]?.id || paymentStatuses[0]?.claim_id || ''
  const [selectedClaimId, setSelectedClaimId] = useState<string>(fallbackClaimId)

  // Sync state only if initialClaimId prop changes
  React.useEffect(() => {
    if (initialClaimId) {
      setSelectedClaimId(initialClaimId)
    }
  }, [initialClaimId])

  // Single-claim real-time payment fetch
  const {
    data: singleClaimPayment,
    isLoading: isSingleLoading,
    refetch: refetchSingle,
    isRefetching: isSingleRefetching,
  } = useQuery<CitizenPaymentStatus | null>({
    queryKey: ['citizen-single-payment-status', selectedClaimId],
    queryFn: async () => {
      if (!selectedClaimId) return null
      const res = await fetch(`/api/citizen/claims/${encodeURIComponent(selectedClaimId)}/payment-status`)
      if (!res.ok) {
        return null
      }
      return res.json()
    },
    enabled: open && !!selectedClaimId,
    staleTime: 15000,
  })

  // Match claim and status
  const currentClaim = claims.find((c) => c.id === selectedClaimId)
  const cachedStatus = paymentStatuses.find((p) => p.claim_id === selectedClaimId)
  const activeStatus: CitizenPaymentStatus | null = singleClaimPayment || cachedStatus || null

  const normStatus: CitizenDisbursementStatus = (
    activeStatus?.disbursement_status
      ? activeStatus.disbursement_status.toUpperCase()
      : 'PENDING'
  ) as CitizenDisbursementStatus

  const meta = DISBURSEMENT_STATE_META[normStatus] || DISBURSEMENT_STATE_META.PENDING
  const currentStep = meta.step
  const isRefreshing = isSingleRefetching || isOverallLoading

  const awardAmount = Number(activeStatus?.total_award || 0)
  const formattedAmount = awardAmount > 0
    ? `₹ ${awardAmount.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
    : 'Calculation in Process'

  const handleRefresh = async () => {
    await Promise.allSettled([
      refetchSingle(),
      onRefreshOverall ? onRefreshOverall() : Promise.resolve(),
    ])
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="md" className="max-w-2xl max-h-[90vh] overflow-y-auto p-6 bg-card text-foreground">
        <DialogHeader className="space-y-1">
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <div className="flex items-center gap-2">
              <div className="p-2 rounded-lg bg-info-500/10 text-info-600 dark:bg-info-950/40 dark:text-info-400">
                <Landmark className="h-5 w-5" />
              </div>
              <div>
                <DialogTitle className="text-base font-bold text-foreground">
                  {t('payment.modal_title', 'Compensation Payment Progress')}
                </DialogTitle>
                <DialogDescription className="text-xs text-muted-foreground">
                  {t('payment.modal_subtitle', 'Live statutory disbursement tracking under Coal Bearing Areas Act, 1957')}
                </DialogDescription>
              </div>
            </div>

            <Button
              variant="outline"
              size="sm"
              onClick={handleRefresh}
              disabled={isRefreshing}
              className="h-8 px-2.5 text-xs gap-1.5 cursor-pointer"
            >
              <RefreshCw className={cn('h-3.5 w-3.5', isRefreshing && 'animate-spin')} />
              <span>{isRefreshing ? t('payment.refreshing', 'Refreshing...') : t('payment.refresh', 'Refresh')}</span>
            </Button>
          </div>
        </DialogHeader>

        {/* Claim Selector if citizen holds multiple claims */}
        {claims.length > 1 && (
          <div className="space-y-1.5 pt-2">
            <Label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
              {t('payment.select_claim', 'Select Claim')}
            </Label>
            <div className="flex items-center gap-2 overflow-x-auto pb-1">
              {claims.map((claim) => {
                const isSelected = claim.id === selectedClaimId
                const st = paymentStatuses.find((p) => p.claim_id === claim.id)?.disbursement_status || 'PENDING'
                return (
                  <button
                    key={claim.id}
                    type="button"
                    onClick={() => setSelectedClaimId(claim.id)}
                    className={cn(
                      'px-3 py-1.5 rounded-lg border text-xs font-medium whitespace-nowrap transition-all cursor-pointer flex items-center gap-1.5',
                      isSelected
                        ? 'border-success-600 bg-success-50 text-success-900 dark:bg-success-950/60 dark:text-success-200 dark:border-success-700 shadow-2xs font-semibold'
                        : 'border-border bg-card text-muted-foreground hover:border-border/80 hover:text-foreground'
                    )}
                  >
                    <span>{claim.claim_code || 'Claim'}</span>
                    <Badge variant="outline" className="text-xs py-0 px-1 font-mono">
                      {st}
                    </Badge>
                  </button>
                )
              })}
            </div>
          </div>
        )}

        {/* Hero Card: Net Award & Real-time Status */}
        <div className="rounded-xl border border-border/80 bg-gradient-to-br from-card to-muted/30 p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                {t('payment.net_award', 'Net Compensation Award')}
              </p>
              <p className="text-2xl font-bold font-mono text-foreground mt-0.5">
                {formattedAmount}
              </p>
              {currentClaim && (
                <p className="text-xs text-muted-foreground mt-0.5">
                  {t('payment.beneficiary', 'Beneficiary')}: <span className="font-semibold text-foreground">{currentClaim.claimant_name}</span> • {currentClaim.claim_code}
                </p>
              )}
            </div>

            <div className="sm:text-right">
              <p className="text-xs text-muted-foreground mb-1 font-medium">
                {t('payment.current_status', 'Disbursement Status')}
              </p>
              <Badge className={cn('text-xs px-3 py-1 font-bold gap-1.5 shadow-2xs uppercase', meta.badgeColor)}>
                {meta.icon}
                <span>{meta.label}</span>
              </Badge>
            </div>
          </div>

          <p className="text-xs text-muted-foreground/90 bg-muted/40 p-2.5 rounded-lg border border-border/40 leading-relaxed">
            {meta.description}
          </p>
        </div>

        {/* 4-Step Payment Lifecycle Visual Stepper */}
        <div className="space-y-2 pt-1">
          <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
            {t('payment.lifecycle_timeline', 'Disbursement Lifecycle')}
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-2 text-center">
            {/* Step 1: Claim Sanction */}
            <div className="space-y-1.5 flex flex-col items-center">
              <div
                className={cn(
                  'w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold transition-all',
                  currentStep >= 1
                    ? 'bg-success-600 text-white shadow-2xs'
                    : 'bg-muted text-muted-foreground'
                )}
              >
                <CheckCircle2 className="h-4 w-4" />
              </div>
              <span className="text-xs font-semibold leading-tight text-foreground">
                1. Verified &amp; Sanctioned
              </span>
            </div>

            {/* Step 2: Payment Order */}
            <div className="space-y-1.5 flex flex-col items-center">
              <div
                className={cn(
                  'w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold transition-all',
                  currentStep >= 2
                    ? 'bg-success-600 text-white shadow-2xs'
                    : currentStep === 1
                    ? 'bg-warning-100 text-warning-800 border-2 border-warning-500 animate-pulse'
                    : 'bg-muted text-muted-foreground'
                )}
              >
                {currentStep >= 2 ? <CheckCircle2 className="h-4 w-4" /> : '2'}
              </div>
              <span className="text-xs font-semibold leading-tight text-foreground">
                2. Order Approved
              </span>
            </div>

            {/* Step 3: RTGS Released */}
            <div className="space-y-1.5 flex flex-col items-center">
              <div
                className={cn(
                  'w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold transition-all',
                  currentStep >= 3
                    ? 'bg-success-600 text-white shadow-2xs'
                    : currentStep === 2
                    ? 'bg-info-100 text-info-800 border-2 border-info-500 animate-pulse'
                    : 'bg-muted text-muted-foreground'
                )}
              >
                {currentStep >= 3 ? <CheckCircle2 className="h-4 w-4" /> : '3'}
              </div>
              <span className="text-xs font-semibold leading-tight text-foreground">
                3. RTGS Released
              </span>
            </div>

            {/* Step 4: Bank Settled */}
            <div className="space-y-1.5 flex flex-col items-center">
              <div
                className={cn(
                  'w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold transition-all',
                  currentStep >= 4
                    ? 'bg-success-600 text-white shadow-2xs'
                    : currentStep === 3
                    ? 'bg-info-100 text-info-800 border-2 border-info-500 animate-pulse'
                    : 'bg-muted text-muted-foreground'
                )}
              >
                {currentStep >= 4 ? <CheckCircle2 className="h-4 w-4" /> : '4'}
              </div>
              <span className="text-xs font-semibold leading-tight text-foreground">
                4. Bank Credited
              </span>
            </div>
          </div>
        </div>

        {/* Transaction & Bank Details Card */}
        <div className="rounded-xl border border-border/80 bg-card p-4 space-y-3">
          <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
            <CreditCard className="h-3.5 w-3.5" />
            {t('payment.transaction_details', 'Transaction & Bank Details')}
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            {/* Payment Order Ref */}
            <div className="p-3 rounded-lg bg-muted/30 border border-border/60">
              <span className="text-xs text-muted-foreground font-medium flex items-center gap-1">
                <Hash className="h-3 w-3" />
                {t('payment.order_ref', 'Payment Order Ref / Bill ID')}
              </span>
              <p className="font-mono font-semibold text-foreground mt-1">
                {activeStatus?.reference_number || t('payment.pending_gen', 'Pending Generation')}
              </p>
            </div>

            {/* RTGS / UTR */}
            <div className="p-3 rounded-lg bg-muted/30 border border-border/60">
              <span className="text-xs text-muted-foreground font-medium flex items-center gap-1">
                <ShieldCheck className="h-3 w-3" />
                {t('payment.rtgs_urn', 'RTGS / UTR Reference')}
              </span>
              <p className="font-mono font-semibold text-foreground mt-1">
                {activeStatus?.reference_number || (normStatus === 'PENDING' ? 'Awaiting transmission' : '—')}
              </p>
            </div>

            {/* Release Date */}
            <div className="p-3 rounded-lg bg-muted/30 border border-border/60">
              <span className="text-xs text-muted-foreground font-medium flex items-center gap-1">
                <Calendar className="h-3 w-3" />
                {t('payment.release_date', 'Transmission / Release Date')}
              </span>
              <p className="font-semibold text-foreground mt-1">
                {formatDate(activeStatus?.release_date)}
              </p>
            </div>

            {/* Settlement Date */}
            <div className="p-3 rounded-lg bg-muted/30 border border-border/60">
              <span className="text-xs text-muted-foreground font-medium flex items-center gap-1">
                <Calendar className="h-3 w-3" />
                {t('payment.settlement_date', 'Bank Settlement Date')}
              </span>
              <p className="font-semibold text-foreground mt-1">
                {formatDate(activeStatus?.settlement_date)}
              </p>
            </div>

            {/* Bank Name */}
            <div className="p-3 rounded-lg bg-muted/30 border border-border/60">
              <span className="text-xs text-muted-foreground font-medium flex items-center gap-1">
                <Building className="h-3 w-3" />
                {t('payment.bank_name', 'Beneficiary Bank')}
              </span>
              <p className="font-semibold text-foreground mt-1">
                {activeStatus?.bank_name || currentClaim?.bank_name || '—'}
              </p>
            </div>

            {/* Masked Account & IFSC */}
            <div className="p-3 rounded-lg bg-muted/30 border border-border/60">
              <span className="text-xs text-muted-foreground font-medium flex items-center gap-1">
                <Landmark className="h-3 w-3" />
                {t('payment.account_and_ifsc', 'Account & IFSC')}
              </span>
              <div className="flex items-center gap-2 mt-1">
                <span className="font-mono font-semibold text-foreground">
                  {activeStatus?.account_number_mask || (currentClaim?.bank_account_number ? `•••• ${currentClaim.bank_account_number.slice(-4)}` : '•••• —')}
                </span>
                {(activeStatus?.ifsc || currentClaim?.bank_ifsc) && (
                  <Badge variant="outline" className="font-mono text-xs py-0 px-1 border-muted-foreground/30">
                    {activeStatus?.ifsc || currentClaim?.bank_ifsc}
                  </Badge>
                )}
              </div>
            </div>
          </div>
        </div>

        {/* Statutory Invariant & Security Notice */}
        <div className="p-3 rounded-lg bg-info-50/60 dark:bg-info-950/20 border border-info-200/60 dark:border-info-900/40 text-xs text-info-800 dark:text-info-300 flex items-start gap-2">
          <ShieldCheck className="h-4 w-4 shrink-0 mt-0.5 text-info-600 dark:text-info-400" />
          <p className="leading-relaxed">
            {t(
              'payment.statutory_notice',
              'Compensation funds are disbursed directly to your verified bank account via RBI RTGS/PFMS electronic clearance as mandated by the Coal Bearing Areas (Acquisition and Development) Act, 1957. Zero cash transactions are permitted.'
            )}
          </p>
        </div>

        {/* Modal Actions */}
        <div className="flex items-center justify-between pt-2">
          {currentClaim?.id ? (
            <a
              href={`/api/claims/${encodeURIComponent(currentClaim.id)}/acknowledgment`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 h-8 px-3 text-xs border border-border hover:bg-muted font-medium rounded-md text-foreground transition-colors cursor-pointer"
            >
              <FileText className="h-3.5 w-3.5" />
              <span>{t('actions.ack_slip', 'Acknowledgment Slip')}</span>
            </a>
          ) : (
            <div />
          )}

          <Button
            size="sm"
            onClick={() => onOpenChange(false)}
            className="h-8 px-4 text-xs bg-muted-900 hover:bg-muted-800 dark:bg-muted-100 dark:hover:bg-muted-200 dark:text-muted-900 text-white cursor-pointer"
          >
            {t('common.close', 'Close')}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
