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
  DRAFT:                { label: 'Draft',                color: 'bg-muted text-foreground border-border dark:bg-muted dark:text-foreground', icon: 'FileEdit' },
  DRAFTING:             { label: 'Drafting',             color: 'bg-muted text-foreground border-border dark:bg-muted dark:text-foreground', icon: 'FileEdit' },
  APC_VETTING:          { label: 'APC Vetting',          color: 'bg-warning-100 text-warning-800 border-warning-300 dark:bg-warning-900/40 dark:text-warning-300 dark:border-warning-700', icon: 'ShieldCheck', description: 'Area Purchase Committee Vetting' },
  SANCTION_APPROVED:    { label: 'Sanction Approved',    color: 'bg-success-100 text-success-800 border-success-300 dark:bg-success-900/40 dark:text-success-300 dark:border-success-700', icon: 'Award', description: 'General Manager Sanction Approved' },
  PAYMENT_READY:        { label: 'Payment Ready',        color: 'bg-success-100 text-success-800 border-success-300 dark:bg-success-900/40 dark:text-success-300 dark:border-success-700', icon: 'CheckCircle2', description: 'Payment Ready / Disbursal Authorized' },
  REJECTED:             { label: 'Rejected',             color: 'bg-destructive-100 text-destructive-800 border-destructive-300 dark:bg-destructive-900/40 dark:text-destructive-300 dark:border-destructive-700', icon: 'AlertTriangle', description: 'Compensation Payroll Rejected' },
  UNIT_SUBMITTED:       { label: 'Unit Submitted',       color: 'bg-info-soft text-info-soft-foreground border-info dark:bg-info-soft dark:text-info-soft-foreground',         icon: 'Send' },
  CROSS_COLLIERY_VERIFICATION: { label: 'Cross-Colliery Verification', color: 'bg-info-soft text-info-soft-foreground border-info', icon: 'GitBranch' },
  AREA_VETTING:         { label: 'Area Vetting',         color: 'bg-warning-soft text-warning-soft-foreground border-warning dark:bg-warning-soft dark:text-warning-soft-foreground', icon: 'ShieldCheck' },
  HQ_VETTING:           { label: 'HQ Vetting',           color: 'bg-info-soft text-info-soft-foreground border-info', icon: 'GitBranch' },
  HQ_PARALLEL_VETTING:  { label: 'HQ Parallel Vetting',  color: 'bg-info-soft text-info-soft-foreground border-info', icon: 'GitBranch' },
  DIRECTOR_CONSENT:     { label: 'Director Consent',     color: 'bg-info-soft text-info-soft-foreground border-info', icon: 'UserCheck' },
  DIRECTOR_CONSENT_PENDING: { label: 'Director Consent Pending', color: 'bg-info-soft text-info-soft-foreground border-info', icon: 'UserCheck' },
  CMD_SANCTION:         { label: 'CMD Sanction',         color: 'bg-success-soft text-success-soft-foreground border-success',     icon: 'Award' },
  CMD_SANCTION_PENDING: { label: 'CMD Sanction Pending', color: 'bg-success-soft text-success-soft-foreground border-success',     icon: 'Award' },
  CMD_APPROVED:         { label: 'CMD Approved',         color: 'bg-success-soft text-success-soft-foreground border-success',     icon: 'Award' },
  AWARD_PUBLISHED:      { label: 'Award Published',      color: 'bg-brand-100 text-brand-800 border-brand-300 dark:bg-brand-900/40 dark:text-brand-300 dark:border-brand-700', icon: 'CheckCircle2' },
  RNR_AWARD_APPROVED:   { label: 'R&R Award Approved',   color: 'bg-brand-100 text-brand-800 border-brand-300 dark:bg-brand-900/40 dark:text-brand-300 dark:border-brand-700', icon: 'CheckCircle2' },
  PUBLISHED:            { label: 'Published',            color: 'bg-success-soft text-success-soft-foreground border-success dark:bg-success-soft dark:text-success-soft-foreground', icon: 'CheckCircle2' },
  BOARD_ESCALATION:     { label: 'Board Escalation',     color: 'bg-destructive-soft text-destructive-soft-foreground border-destructive dark:bg-destructive-soft dark:text-destructive-soft-foreground',     icon: 'AlertTriangle' },
  LIMIT_BREACHED:       { label: 'Limit Breached',       color: 'bg-destructive-soft text-destructive-soft-foreground border-destructive dark:bg-destructive-soft dark:text-destructive-soft-foreground',     icon: 'AlertTriangle' },
  // DP / RFCTLARR process phases
  DP_PREPARATION:         { label: 'DP Preparation',             icon: 'FileEdit' },
  DP_AREA_REVIEW:         { label: 'DP Area Review',             icon: 'ShieldCheck' },
  DP_HQ_REVIEW:           { label: 'DP HQ Review',               icon: 'GitBranch' },
  DP_CMD_APPROVAL:        { label: 'DP CMD Approval',            icon: 'Award' },
  RFCTLARR_PREPARATION:   { label: 'RFCTLARR Preparation',       icon: 'FileEdit' },
  ADMINISTRATIVE_APPROVAL:{ label: 'Administrative Approval',    icon: 'Award' },
  ADMINISTRATIVE_APPROVED:{ label: 'Administrative Approved',    icon: 'Award' },
  PENDING_FINAL_APPROVAL: { label: 'Pending Final Approval',     icon: 'UserCheck' },
  FINAL_APPROVED:         { label: 'Final Approved',             icon: 'CheckCircle2' },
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
  SECTION_4_UNIT:         { label: 'Section 4 - Unit',           icon: 'FileEdit' },
  SECTION_4_AREA:         { label: 'Section 4 - Area Vetting',   icon: 'ShieldCheck' },
  SECTION_4_HQ:           { label: 'Section 4 - HQ Review',      icon: 'GitBranch' },
  SECTION_7_UNIT:         { label: 'Section 7 - Unit',           icon: 'FileEdit' },
  SECTION_7_AREA:         { label: 'Section 7 - Area Vetting',   icon: 'ShieldCheck' },
  SECTION_7_HQ:           { label: 'Section 7 - HQ Review',      icon: 'GitBranch' },
  SECTION_9_UNIT:         { label: 'Section 9 - Unit',           icon: 'FileEdit' },
  SECTION_9_AREA:         { label: 'Section 9 - Area Vetting',   icon: 'ShieldCheck' },
  SECTION_9_HQ:           { label: 'Section 9 - HQ Review',      icon: 'GitBranch' },
  SECTION_11_UNIT:        { label: 'Section 11 - Unit',          icon: 'FileEdit' },
  SECTION_11_AREA:        { label: 'Section 11 - Area Vetting',  icon: 'ShieldCheck' },
  SECTION_11_HQ:          { label: 'Section 11 - HQ Review',     icon: 'GitBranch' },
  TITLE_SCRUTINY:         { label: 'Title Scrutiny',       color: 'bg-warning-soft text-warning-soft-foreground border-warning', icon: 'ShieldCheck' },
  TRANSPARENCY_WINDOW:    { label: 'Transparency Window',  color: 'bg-info-soft text-info-soft-foreground border-info', icon: 'Clock' },
  CL4_CHECKLIST:          { label: 'CL-4 Checklist',       color: 'bg-warning-soft text-warning-soft-foreground border-warning', icon: 'ListChecks' },
  PENDING:                { label: 'Pending',              color: 'bg-muted text-foreground border-border', icon: 'Circle' },
  APPROVED:               { label: 'Approved',             color: 'bg-success-soft text-success-soft-foreground border-success', icon: 'CheckCircle2' },
  // Physical Possession (M5) lifecycle — semantic colours for the live 7-state record.status machine
  AWAITING_DISPATCH:    { label: 'Awaiting Dispatch',      color: 'bg-info-100 text-info-800 border-info-300 dark:bg-info-900/40 dark:text-info-300 dark:border-info-700', icon: 'Send', description: 'Field team not yet dispatched' },
  DISPATCHED:           { label: 'Team Dispatched',        color: 'bg-info-100 text-info-800 border-info-300 dark:bg-info-900/40 dark:text-info-300 dark:border-info-700', icon: 'Send', description: 'Field team dispatched for boundary capture' },
  CAPTURED:             { label: 'Field Capture',          color: 'bg-info-100 text-info-800 border-info-300 dark:bg-info-900/40 dark:text-info-300 dark:border-info-700', icon: 'ClipboardCheck', description: 'GPS and structure evidence captured' },
  GEOTAG_VERIFIED:      { label: 'Geotag Verified',        color: 'bg-info-100 text-info-800 border-info-300 dark:bg-info-900/40 dark:text-info-300 dark:border-info-700', icon: 'CheckCircle2', description: 'Geodesic closure within tolerance' },
  SIGNED_LOCKED:        { label: 'Signed & Locked',        color: 'bg-success-100 text-success-800 border-success-300 dark:bg-success-900/40 dark:text-success-300 dark:border-success-700', icon: 'Lock', description: 'Possession sealed — Form-IV executed, plots TAKEN' },
  INCOMPLETE:           { label: 'Incomplete',             color: 'bg-warning-100 text-warning-800 border-warning-300 dark:bg-warning-900/40 dark:text-warning-300 dark:border-warning-700', icon: 'AlertTriangle', description: 'Standing structure or landowner not vacated' },
  TAKEN:                { label: 'Possession Taken',       color: 'bg-success-100 text-success-800 border-success-300 dark:bg-success-900/40 dark:text-success-300 dark:border-success-700', icon: 'CheckCircle2', description: 'Plot handed over (poss_status TAKEN)' },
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
