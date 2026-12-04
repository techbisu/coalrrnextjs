'use client'

import * as React from 'react'
import { Badge } from '@/shared/components/ui/badge'
import { Card, CardHeader, CardTitle, CardContent } from '@/shared/components/ui/card'
import { Progress } from '@/shared/components/ui/progress'
import { ACQ_MODE_ID } from '@/core/config/module-codes.config'
import type { UnlockGateStatus } from '@/modules/possession/interfaces/IPossessionRepository'
import {
  CheckCircle2,
  XCircle,
  AlertTriangle,
  ShieldCheck,
  FileText,
  Scale,
  Gavel,
  Landmark,
  Fingerprint,
  Radar,
  IndianRupee,
} from 'lucide-react'

export interface GateConsoleCardProps {
  gateStatus: UnlockGateStatus | null
  /** Optional compact rendering for sidebar cards (hides descriptions). */
  compact?: boolean
}

interface GateCheck {
  key: string
  label: string
  description: string
  passed: boolean
  /** Modes this check applies to. undefined = all modes. */
  modes?: number[]
  icon: React.ReactNode
  /** Human-readable blocker code emitted by the repository when failed. */
  blockerCode?: string
}

const CheckRow = ({
  check,
  compact,
}: {
  check: GateCheck
  compact: boolean
}) => {
  const passed = check.passed
  return (
    <div
      className={`flex items-start gap-2.5 p-2 rounded-md border text-xs transition-colors ${
        passed
          ? 'border-success/30 bg-success-soft/40 dark:bg-success-950/20'
          : 'border-destructive/30 bg-destructive-soft/40 dark:bg-destructive-950/20'
      }`}
    >
      <span className="mt-0.5 shrink-0" aria-hidden>
        {passed ? (
          <CheckCircle2 className="h-4 w-4 text-success" />
        ) : (
          <XCircle className="h-4 w-4 text-destructive" />
        )}
      </span>
      <div className="min-w-0 flex-1">
        <span className={`font-semibold block ${passed ? 'text-success-700 dark:text-success-300' : 'text-destructive-700 dark:text-destructive-300'}`}>
          {check.label}
        </span>
        {!compact && (
          <span className="text-muted-foreground text-xs leading-snug block mt-0.5">
            {check.description}
          </span>
        )}
        {!passed && check.blockerCode && (
          <Badge variant="outline" className="mt-1 text-[10px] font-mono border-destructive/40 text-destructive">
            {check.blockerCode}
          </Badge>
        )}
      </div>
    </div>
  )
}

/**
 * 7-Point CBA Dispatch Gate Console (SOP §10.2 / Plan 14.08).
 *
 * Renders the mode-specific statutory preconditions evaluated by
 * `possession.check_unlock_gate` so officers see exactly which
 * pre-dispatch invariant is pending. Fails closed: any failed check
 * blocks dispatch and is surfaced with its canonical blocker code.
 */
export function GateConsoleCard({ gateStatus, compact = false }: GateConsoleCardProps) {
  if (!gateStatus) {
    return (
      <Card className="border-border bg-card">
        <CardContent className="p-4 text-xs text-muted-foreground">
          Gate status unavailable — waiting for unlock gate evaluation.
        </CardContent>
      </Card>
    )
  }

  const isCba = gateStatus.acq_mode_id === ACQ_MODE_ID.CBA
  const isDp = gateStatus.acq_mode_id === ACQ_MODE_ID.DIRECT_PURCHASE
  const isRfctlarr = gateStatus.acq_mode_id === ACQ_MODE_ID.RFCTLARR

  const checks: GateCheck[] = [
    {
      key: 'award',
      label: 'M4 Award Published',
      description: 'Section 11/23 award must be published before physical dispatch.',
      passed: Boolean(gateStatus.award_published),
      modes: isRfctlarr ? undefined : [ACQ_MODE_ID.CBA, ACQ_MODE_ID.RFCTLARR],
      icon: <Gavel className="h-4 w-4" />,
      blockerCode: 'AWARD_NOT_PUBLISHED',
    },
    {
      key: 'window',
      label: '21-Day Grievance Window Cleared',
      description: 'Statutory objection window under RFCTLARR §21 must have expired.',
      passed: Boolean(gateStatus.window_cleared),
      modes: [ACQ_MODE_ID.CBA, ACQ_MODE_ID.RFCTLARR],
      icon: <Scale className="h-4 w-4" />,
      blockerCode: 'WINDOW_ACTIVE',
    },
    {
      key: 'grievances',
      label: 'Zero Active Grievances',
      description: 'All citizen objections must be adjudicated before dispatch.',
      passed: (gateStatus.active_grievance_count ?? 0) === 0,
      icon: <Landmark className="h-4 w-4" />,
      blockerCode: 'GRIEVANCES_OPEN',
    },
    {
      key: 's11',
      label: 'CBA §11 Gazette Notification',
      description: 'Section 11 CBA Act 1957 gazette directive is mandatory pre-lock.',
      passed: Boolean(gateStatus.s11_notified),
      modes: [ACQ_MODE_ID.CBA],
      icon: <FileText className="h-4 w-4" />,
      blockerCode: 'S11_GAZETTE_NOT_PUBLISHED',
    },
    {
      key: 'encroachment',
      label: 'No Active Encroachment',
      description: 'Open encroachments must be resolved or legally excluded.',
      passed: (gateStatus.active_encroachment_count ?? 0) === 0,
      icon: <Radar className="h-4 w-4" />,
      blockerCode: 'ACTIVE_ENCROACHMENT_PRESENT',
    },
    {
      key: 'freeze',
      label: 'Satellite Freeze Baseline Captured',
      description: 'Pre-acquisition satellite imagery freeze required for demarcation audit.',
      passed: Boolean(gateStatus.freeze_baseline_captured),
      modes: [ACQ_MODE_ID.CBA],
      icon: <Fingerprint className="h-4 w-4" />,
      blockerCode: 'FREEZE_BASELINE_MISSING',
    },
    {
      key: 'payment',
      label: isDp ? 'Sale Deed Executed & Payment Recorded' : 'Compensation & R&R Settlement (§38)',
      description: isDp
        ? 'BR-4: registered sale deed + recorded payment mandatory for DP possession.'
        : 'RFCTLARR §38(1): compensation/R&R must be paid or deposited before possession.',
      passed: isDp
        ? Boolean(gateStatus.deed_executed && gateStatus.payment_recorded)
        : Boolean(gateStatus.payment_recorded && gateStatus.rr_payment_cleared),
      modes: [ACQ_MODE_ID.DIRECT_PURCHASE, ACQ_MODE_ID.RFCTLARR],
      icon: <IndianRupee className="h-4 w-4" />,
      blockerCode: isDp ? 'DEED_OR_PAYMENT_PENDING' : 'SECTION_38_DEPOSIT_PENDING',
    },
  ]

  // Filter to mode-applicable checks (undefined modes = applies to all)
  const applicable = checks.filter((c) => !c.modes || c.modes.includes(gateStatus.acq_mode_id))
  const passedCount = applicable.filter((c) => c.passed).length
  const total = applicable.length
  const percent = total > 0 ? Math.round((passedCount / total) * 100) : 0

  return (
    <Card className="border-border bg-card shadow-sm">
      <CardHeader className="pb-2">
        <CardTitle className="text-xs font-semibold uppercase tracking-wider text-muted-foreground flex items-center justify-between">
          <span className="flex items-center gap-1.5">
            <ShieldCheck className="h-4 w-4 text-primary" /> 7-Point Dispatch Gate
          </span>
          {gateStatus.can_dispatch ? (
            <Badge variant="outline" className="border-success bg-success-soft text-success-700 dark:text-success-300 text-xs font-semibold">
              Unlocked
            </Badge>
          ) : (
            <Badge variant="outline" className="border-destructive bg-destructive-soft text-destructive-700 dark:text-destructive-300 text-xs font-semibold">
              Blocked
            </Badge>
          )}
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-2.5">
        {/* Progress header */}
        <div className="flex items-center justify-between text-xs">
          <span className="text-muted-foreground font-medium">
            {gateStatus.mode_name || 'Acquisition'} Mode
          </span>
          <span className="font-mono font-bold text-foreground">
            {passedCount}/{total} cleared
          </span>
        </div>
        <Progress
          value={percent}
          className={`h-1.5 ${percent === 100 ? '[&>div]:bg-success' : percent > 50 ? '[&>div]:bg-primary' : '[&>div]:bg-warning'}`}
        />

        {/* Check rows */}
        <div className="space-y-1.5 pt-1">
          {applicable.map((check) => (
            <CheckRow key={check.key} check={check} compact={compact} />
          ))}
        </div>

        {/* Blocker summary */}
        {!gateStatus.can_dispatch && gateStatus.blockers.length > 0 && (
          <div className="pt-2 border-t border-border/60">
            <div className="flex items-start gap-2 p-2 rounded-md bg-warning-soft/50 border border-warning/30 text-xs">
              <AlertTriangle className="h-4 w-4 text-warning shrink-0 mt-0.5" />
              <div>
                <span className="font-semibold text-warning-700 dark:text-warning-300 block">
                  Dispatch blocked by {gateStatus.blockers.length} statutory precondition{gateStatus.blockers.length > 1 ? 's' : ''}
                </span>
                <div className="flex flex-wrap gap-1 mt-1">
                  {gateStatus.blockers.map((b) => (
                    <Badge key={b} variant="outline" className="text-[10px] font-mono border-warning/40 text-warning-700 dark:text-warning-300">
                      {b}
                    </Badge>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  )
}