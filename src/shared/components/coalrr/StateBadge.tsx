'use client'

import * as React from 'react'
import { Badge } from '@/shared/components/ui/badge'
import { cn } from '@/lib/utils'
import { FileEdit, Send, ShieldCheck, GitBranch, UserCheck, Award, CheckCircle2, AlertTriangle, Circle, Lock, ClipboardList, SearchCheck, ClipboardCheck } from 'lucide-react'

export interface StateMeta {
  label: string
  color?: string
  icon?: string
  description?: string
}

export const DEFAULT_STATE_META: Record<string, StateMeta> = {
  Drafting:             { label: 'Drafting',             color: 'bg-muted text-foreground border-border dark:bg-muted dark:text-foreground', icon: 'FileEdit' },
  ApcVetting:           { label: 'APC Vetting',          color: 'bg-amber-100 text-amber-800 border-amber-300 dark:bg-amber-900/40 dark:text-amber-300 dark:border-amber-700', icon: 'ShieldCheck', description: 'Area Purchase Committee Vetting' },
  SanctionApproved:     { label: 'Sanction Approved',    color: 'bg-emerald-100 text-emerald-800 border-emerald-300 dark:bg-emerald-900/40 dark:text-emerald-300 dark:border-emerald-700', icon: 'Award', description: 'General Manager Sanction Approved' },
  PaymentReady:         { label: 'Payment Ready',        color: 'bg-emerald-100 text-emerald-800 border-emerald-300 dark:bg-emerald-900/40 dark:text-emerald-300 dark:border-emerald-700', icon: 'CheckCircle2', description: 'Payment Ready / Disbursal Authorized' },
  Rejected:             { label: 'Rejected',             color: 'bg-rose-100 text-rose-800 border-rose-300 dark:bg-rose-900/40 dark:text-rose-300 dark:border-rose-700', icon: 'AlertTriangle', description: 'Compensation Payroll Rejected' },
  UnitSubmitted:        { label: 'Unit Submitted',       color: 'bg-info-soft text-info-soft-foreground border-info dark:bg-info-soft dark:text-info-soft-foreground',         icon: 'Send' },
  AreaVetting:          { label: 'Area Vetting',         color: 'bg-warning-soft text-warning-soft-foreground border-warning dark:bg-warning-soft dark:text-warning-soft-foreground', icon: 'ShieldCheck' },
  HqVetting:            { label: 'HQ Vetting',           color: 'bg-info-soft text-info-soft-foreground border-info', icon: 'GitBranch' },
  HqParallelVetting:    { label: 'HQ Parallel Vetting',  color: 'bg-info-soft text-info-soft-foreground border-info', icon: 'GitBranch' },
  DirectorConsent:      { label: 'Director Consent',     color: 'bg-info-soft text-info-soft-foreground border-info', icon: 'UserCheck' },
  CmdSanction:          { label: 'CMD Sanction',         color: 'bg-success-soft text-success-soft-foreground border-success',     icon: 'Award' },
  CmdApproved:          { label: 'CMD Approved',         color: 'bg-success-soft text-success-soft-foreground border-success',     icon: 'Award' },
  AwardPublished:       { label: 'Award Published',      color: 'bg-teal-100 text-teal-800 border-teal-300 dark:bg-teal-900/40 dark:text-teal-300 dark:border-teal-700', icon: 'CheckCircle2' },
  Published:            { label: 'Published',            color: 'bg-success-soft text-success-soft-foreground border-success dark:bg-success-soft dark:text-success-soft-foreground', icon: 'CheckCircle2' },
  BoardEscalation:      { label: 'Board Escalation',     color: 'bg-destructive-soft text-destructive-soft-foreground border-destructive dark:bg-destructive-soft dark:text-destructive-soft-foreground',     icon: 'AlertTriangle' },
  // DP / RFCTLARR process phases (workflow current_phase codes surfaced on the
  // proposal header via process_instance.current_phase overlay)
  DP_PREPARATION:         { label: 'DP Preparation',             icon: 'FileEdit' },
  DP_AREA_REVIEW:         { label: 'DP Area Review',             icon: 'ShieldCheck' },
  DP_HQ_REVIEW:           { label: 'DP HQ Review',               icon: 'GitBranch' },
  DP_CMD_APPROVAL:        { label: 'DP CMD Approval',            icon: 'Award' },
  RFCTLARR_PREPARATION:   { label: 'RFCTLARR Preparation',       icon: 'FileEdit' },
  AdministrativeApproved: { label: 'Administrative Approved',    icon: 'Award' },
  PendingFinalApproval:   { label: 'Pending Final Approval',     icon: 'UserCheck' },
  FinalApproved:          { label: 'Final Approved',             icon: 'CheckCircle2' },
  INITIATION:             { label: 'Initiation & Drafting',      icon: 'FileEdit' },
  AREA_REVIEW:            { label: 'Area Review',                icon: 'ShieldCheck' },
  HQ_REVIEW:              { label: 'HQ Review',                  icon: 'GitBranch' },
  CMD_APPROVAL:           { label: 'CMD Approval',               icon: 'Award' },
  CBA_PREPARATION:        { label: 'CBA Preparation',            icon: 'FileEdit' },
  CBA_UNIT_VERIFICATION:  { label: 'CBA Unit Verification',      icon: 'SearchCheck' },
  CBA_CROSS_COLLIERY:     { label: 'CBA Cross-Colliery Check',   icon: 'GitBranch' },
  CBA_AREA_VERIFICATION:  { label: 'CBA Area Verification',      icon: 'ShieldCheck' },
  CBA_HQ_VERIFICATION:    { label: 'CBA HQ Verification',        icon: 'GitBranch' },
  CBA_BOARD_ESCALATION:   { label: 'CBA Board Escalation',       icon: 'AlertTriangle' },
  CBA_FINAL_APPROVAL:     { label: 'CBA Final Approval',         icon: 'Award' },
  Section4Unit:           { label: 'Section 4 - Unit',           icon: 'FileEdit' },
  Section4Area:           { label: 'Section 4 - Area Vetting',   icon: 'ShieldCheck' },
  Section4Hq:             { label: 'Section 4 - HQ Review',      icon: 'GitBranch' },
  Section7Unit:           { label: 'Section 7 - Unit',           icon: 'FileEdit' },
  Section7Area:           { label: 'Section 7 - Area Vetting',   icon: 'ShieldCheck' },
  Section7Hq:             { label: 'Section 7 - HQ Review',      icon: 'GitBranch' },
  Section9Unit:           { label: 'Section 9 - Unit',           icon: 'FileEdit' },
  Section9Area:           { label: 'Section 9 - Area Vetting',   icon: 'ShieldCheck' },
  Section9Hq:             { label: 'Section 9 - HQ Review',      icon: 'GitBranch' },
  Section11Unit:          { label: 'Section 11 - Unit',          icon: 'FileEdit' },
  Section11Area:          { label: 'Section 11 - Area Vetting',  icon: 'ShieldCheck' },
  Section11Hq:            { label: 'Section 11 - HQ Review',     icon: 'GitBranch' },
  TitleScrutiny:        { label: 'Title Scrutiny',       color: 'bg-warning-soft text-warning-soft-foreground border-warning', icon: 'ShieldCheck' },
  TransparencyWindow:   { label: 'Transparency Window',  color: 'bg-info-soft text-info-soft-foreground border-info', icon: 'Clock' },
  Cl4Checklist:         { label: 'CL-4 Checklist',       color: 'bg-warning-soft text-warning-soft-foreground border-warning', icon: 'ListChecks' },
  pending:              { label: 'Pending',              color: 'bg-muted text-foreground border-border', icon: 'Circle' },
  approved:             { label: 'Approved',             color: 'bg-success-soft text-success-soft-foreground border-success', icon: 'CheckCircle2' },
  rejected:             { label: 'Rejected',             color: 'bg-destructive-soft text-destructive-soft-foreground border-destructive', icon: 'X' },
  // PAF Census states
  INTAKE:               { label: 'Intake (Draft)',       color: 'bg-muted text-foreground border-border dark:bg-muted dark:text-foreground',  icon: 'ClipboardList' },
  FIELDSURVEY:          { label: 'Field Survey',         color: 'bg-info-soft text-info-soft-foreground border-info dark:bg-info-soft dark:text-info-soft-foreground',           icon: 'ClipboardCheck' },
  VERIFICATION:         { label: 'Verification',         color: 'bg-warning-soft text-warning-soft-foreground border-warning dark:bg-warning-soft dark:text-warning-soft-foreground', icon: 'SearchCheck' },
  LOCKED:               { label: 'Locked',               color: 'bg-success-soft text-success-soft-foreground border-success dark:bg-success-soft dark:text-success-soft-foreground', icon: 'Lock' },
  PAF_INTAKE:           { label: 'PAF Intake',           color: 'bg-muted text-foreground border-border dark:bg-muted dark:text-foreground',  icon: 'ClipboardList' },
  PAF_FIELDSURVEY:      { label: 'PAF Field Survey',     color: 'bg-info-soft text-info-soft-foreground border-info dark:bg-info-soft dark:text-info-soft-foreground',           icon: 'ClipboardCheck' },
  PAF_VERIFICATION:     { label: 'PAF Verification',     color: 'bg-warning-soft text-warning-soft-foreground border-warning dark:bg-warning-soft dark:text-warning-soft-foreground', icon: 'SearchCheck' },
  PAF_LOCKED:           { label: 'PAF Locked',           color: 'bg-success-soft text-success-soft-foreground border-success dark:bg-success-soft dark:text-success-soft-foreground', icon: 'Lock' },
}

const ICONS: Record<string, React.ComponentType<{ className?: string }>> = {
  FileEdit, Send, ShieldCheck, GitBranch, UserCheck, Award, CheckCircle2, AlertTriangle, Circle,
  Lock, ClipboardList, ClipboardCheck, SearchCheck,
  Clock: ShieldCheck, ListChecks: ShieldCheck, X: AlertTriangle,
}

export interface StateBadgeProps {
  state: string
  meta?: StateMeta
  size?: 'sm' | 'md'
  className?: string
}

function formatStateLabel(str: string): string {
  if (!str) return 'Unknown'
  // Handle camelCase or snake_case or CONSTANT_CASE
  return str
    .replace(/_/g, ' ')
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/\b\w/g, (l) => l.toUpperCase())
}

export function StateBadge({ state, meta, size = 'sm', className }: StateBadgeProps) {
  const fallbackLabel = formatStateLabel(state)
  const m = meta ?? DEFAULT_STATE_META[state] ?? { label: fallbackLabel, color: 'bg-muted text-foreground border-border dark:bg-muted dark:text-foreground' }
  const Icon = ICONS[m.icon ?? ''] ?? Circle
  return (
    <Badge
      variant="outline"
      className={cn(
        'inline-flex items-center gap-1.5 font-medium border',
        m.color,
        size === 'sm' ? 'px-2 py-0.5 text-xs' : 'px-2.5 py-1 text-sm',
        className,
      )}
    >
      <Icon className={size === 'sm' ? 'h-3 w-3' : 'h-3.5 w-3.5'} />
      {m.label || fallbackLabel}
    </Badge>
  )
}
