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
  UnitSubmitted:        { label: 'Unit Submitted',       color: 'bg-info-soft text-info-soft-foreground border-info dark:bg-info-soft dark:text-info-soft-foreground',         icon: 'Send' },
  AreaVetting:          { label: 'Area Vetting',         color: 'bg-warning-soft text-warning-soft-foreground border-warning dark:bg-warning-soft dark:text-warning-soft-foreground', icon: 'ShieldCheck' },
  HqParallelVetting:    { label: 'HQ Parallel Vetting',  color: 'bg-info-soft text-info-soft-foreground border-info', icon: 'GitBranch' },
  DirectorConsent:      { label: 'Director Consent',     color: 'bg-info-soft text-info-soft-foreground border-info', icon: 'UserCheck' },
  CmdApproved:          { label: 'CMD Approved',         color: 'bg-success-soft text-success-soft-foreground border-success',     icon: 'Award' },
  Published:            { label: 'Published',            color: 'bg-success-soft text-success-soft-foreground border-success dark:bg-success-soft dark:text-success-soft-foreground', icon: 'CheckCircle2' },
  BoardEscalation:      { label: 'Board Escalation',     color: 'bg-destructive-soft text-destructive-soft-foreground border-destructive dark:bg-destructive-soft dark:text-destructive-soft-foreground',     icon: 'AlertTriangle' },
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
