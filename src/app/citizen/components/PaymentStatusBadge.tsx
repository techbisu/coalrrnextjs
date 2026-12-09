'use client'

import React from 'react'
import { CheckCircle2, Clock, ArrowRight, Star } from 'lucide-react'
import { cn } from '@/lib/utils'

export type CitizenDisbursementStatus = 'PENDING' | 'APPROVED' | 'RELEASED' | 'SETTLED' | 'PAID'

export interface CitizenPaymentStatus {
  claim_id: string
  claim_code: string | null
  total_award: number
  disbursement_status: CitizenDisbursementStatus | null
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
  totalAward: _totalAward,
  onClick,
  className,
}: {
  status?: CitizenDisbursementStatus | string | null
  totalAward?: number | null
  onClick?: () => void
  className?: string
}) {
  if (!status) {
    return null
  }
  const normStatus = status.toUpperCase() as CitizenDisbursementStatus
  const meta = DISBURSEMENT_STATE_META[normStatus]
  if (!meta) {
    return null
  }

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
