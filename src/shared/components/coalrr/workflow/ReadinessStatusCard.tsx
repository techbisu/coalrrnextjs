'use client'

import * as React from 'react'
import { useQuery } from '@tanstack/react-query'
import {
  CheckCircle2,
  XCircle,
  AlertTriangle,
  FileText,
  ListChecks,
  ShieldAlert,
  Loader2,
  ExternalLink,
  ChevronRight,
  ShieldCheck,
  Check,
} from 'lucide-react'
import { Badge } from '@/shared/components/ui/badge'
import { Button } from '@/shared/components/ui/button'
import { cn } from '@/lib/utils'
import { useAppTranslation } from '@/localization/hooks/useAppTranslation'

export interface GateEvaluationItem {
  gate: string
  name: string
  passed: boolean
  reason?: string
  metadata?: Record<string, any>
}

export interface ReadinessResponse {
  ok: boolean
  data: {
    processId: string
    flowCode: string
    state: string
    isReady: boolean
    forwardTargetState?: string
    gates: GateEvaluationItem[]
  }
}

export interface ReadinessStatusCardProps {
  processId?: string
  entityType?: string
  entityId?: string
  flowCode?: string
  className?: string
  onOpenChecklist?: () => void
  onOpenDocuments?: (docType?: string) => void
  onActionClick?: (actionUrl?: string) => void
}

export function ReadinessStatusCard({
  processId,
  entityType,
  entityId,
  flowCode,
  className,
  onOpenChecklist,
  onOpenDocuments,
  onActionClick,
}: ReadinessStatusCardProps) {
  const t = useAppTranslation('workflow')

  const queryParams = new URLSearchParams()
  if (processId) queryParams.set('processId', processId)
  if (entityType) queryParams.set('entityType', entityType)
  if (entityId) queryParams.set('entityId', entityId)
  if (flowCode) queryParams.set('flowCode', flowCode)

  const { data, isLoading, isError, error, refetch } = useQuery<ReadinessResponse>({
    queryKey: ['workflow-readiness', processId, entityType, entityId, flowCode],
    queryFn: async () => {
      const res = await fetch(`/api/workflow/spine/readiness?${queryParams.toString()}`)
      if (!res.ok) {
        const err = await res.json().catch(() => ({}))
        throw new Error(err.error || 'Failed to check statutory readiness')
      }
      return res.json()
    },
    enabled: Boolean(processId || (entityType && entityId)),
    staleTime: 10 * 1000,
  })

  if (isLoading) {
    return (
      <div className={cn('rounded-xl border bg-card p-5 space-y-3 shadow-sm', className)}>
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin text-primary" />
          <span>{t('evaluating_readiness', 'Evaluating statutory readiness gates...')}</span>
        </div>
      </div>
    )
  }

  if (isError) {
    return (
      <div className={cn('rounded-xl border border-destructive/20 bg-destructive/5 p-4 text-xs text-destructive flex items-center justify-between', className)}>
        <div className="flex items-center gap-2">
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>{(error as Error)?.message || t('readiness_error', 'Failed to evaluate readiness')}</span>
        </div>
        <Button size="sm" variant="outline" onClick={() => refetch()} className="h-7 text-xs">
          {t('retry', 'Retry')}
        </Button>
      </div>
    )
  }

  const readiness = data?.data
  if (!readiness) return null

  const { isReady, state, forwardTargetState, gates = [] } = readiness

  // Group gates into categories: Checklist items, Document instances, and Statutory Gates
  const checklistGates = gates.filter(
    (g) => g.gate.toLowerCase().includes('checklist') || g.name.toLowerCase().includes('checklist')
  )
  const documentGates = gates.filter(
    (g) =>
      g.gate.toLowerCase().includes('doc') ||
      g.gate.toLowerCase().includes('sign') ||
      g.name.toLowerCase().includes('document')
  )
  const statutoryGates = gates.filter(
    (g) => !checklistGates.includes(g) && !documentGates.includes(g)
  )

  const passedCount = gates.filter((g) => g.passed).length
  const totalCount = gates.length

  return (
    <div className={cn('rounded-xl border bg-card p-4 sm:p-5 shadow-sm space-y-4', className)}>
      {/* Top Banner: Overall Readiness Status */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b pb-3">
        <div className="space-y-0.5">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-4 w-4 text-primary" />
            <h3 className="text-xs font-bold uppercase tracking-wider text-foreground">
              {t('readiness_title', 'Statutory Readiness & Stage Gates')}
            </h3>
          </div>
          <p className="text-[11px] text-muted-foreground">
            {t('current_state', 'Current state:')}{' '}
            <span className="font-semibold text-foreground font-mono">{state}</span>
            {forwardTargetState && (
              <>
                {' '}&rarr; {t('target_state', 'Target:')}{' '}
                <span className="font-semibold text-foreground font-mono">{forwardTargetState}</span>
              </>
            )}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Badge
            variant="outline"
            className={cn(
              'px-2.5 py-1 text-xs font-bold gap-1.5 border shadow-xs',
              isReady
                ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border-emerald-500/30'
                : 'bg-amber-500/15 text-amber-700 dark:text-amber-400 border-amber-500/30'
            )}
          >
            {isReady ? (
              <>
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                <span>{t('ready_for_forward', 'Ready for Forward')}</span>
              </>
            ) : (
              <>
                <AlertTriangle className="h-3.5 w-3.5 text-amber-600" />
                <span>{t('requirements_pending', 'Requirements Pending')}</span>
              </>
            )}
          </Badge>

          <span className="text-[11px] font-mono text-muted-foreground">
            {passedCount}/{totalCount}
          </span>
        </div>
      </div>

      {/* Grid of Evaluation Gates */}
      <div className="space-y-3">
        {/* 1. Mandatory Checklist Requirements */}
        {checklistGates.length > 0 && (
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                <ListChecks className="h-3.5 w-3.5 text-primary" />
                {t('checklist_rules', 'Statutory Checklist Invariants')}
              </span>
              {onOpenChecklist && (
                <Button
                  size="sm"
                  variant="ghost"
                  className="h-6 text-[11px] text-primary gap-1 p-1 hover:bg-primary/5"
                  onClick={onOpenChecklist}
                >
                  <span>{t('open_checklist', 'Verify Checklist')}</span>
                  <ExternalLink className="h-3 w-3" />
                </Button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {checklistGates.map((g) => (
                <GateRow key={g.gate} gate={g} onActionClick={onActionClick} />
              ))}
            </div>
          </div>
        )}

        {/* 2. Statutory Documents & Digital Signatures */}
        {documentGates.length > 0 && (
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                <FileText className="h-3.5 w-3.5 text-primary" />
                {t('required_documents', 'Statutory Documents & Digital Signatures')}
              </span>
              {onOpenDocuments && (
                <Button
                  size="sm"
                  variant="ghost"
                  className="h-6 text-[11px] text-primary gap-1 p-1 hover:bg-primary/5"
                  onClick={() => onOpenDocuments()}
                >
                  <span>{t('open_documents', 'Document Engine')}</span>
                  <ExternalLink className="h-3 w-3" />
                </Button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {documentGates.map((g) => (
                <GateRow key={g.gate} gate={g} onActionClick={onActionClick} />
              ))}
            </div>
          </div>
        )}

        {/* 3. Domain & Module-Specific Gates (Boundary Closure, Anti-duplication, etc.) */}
        {statutoryGates.length > 0 && (
          <div className="space-y-2">
            <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
              <ShieldAlert className="h-3.5 w-3.5 text-primary" />
              {t('statutory_gates', 'Domain Specific Invariant Gates')}
            </span>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              {statutoryGates.map((g) => (
                <GateRow key={g.gate} gate={g} onActionClick={onActionClick} />
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Footer advice when blocked */}
      {!isReady && (
        <div className="p-3 rounded-lg bg-amber-500/10 border border-amber-500/20 text-xs text-amber-900 dark:text-amber-200 flex items-start gap-2">
          <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400 mt-0.5" />
          <div className="space-y-0.5">
            <p className="font-semibold">{t('action_blocked_title', 'Stage Advancement Blocked')}</p>
            <p className="text-[11px] opacity-90">
              {t(
                'action_blocked_desc',
                'All prerequisite gates above must evaluate to satisfied before this process can transition forward.'
              )}
            </p>
          </div>
        </div>
      )}
    </div>
  )
}

function GateRow({
  gate,
  onActionClick,
}: {
  gate: GateEvaluationItem
  onActionClick?: (url?: string) => void
}) {
  return (
    <div
      className={cn(
        'p-2.5 rounded-lg border flex items-center justify-between gap-2 text-xs transition-colors',
        gate.passed
          ? 'bg-emerald-500/5 border-emerald-500/20 text-foreground'
          : 'bg-destructive/5 border-destructive/20 text-foreground'
      )}
    >
      <div className="space-y-0.5 min-w-0">
        <span className="font-semibold block truncate">{gate.name || gate.gate}</span>
        {gate.reason && !gate.passed && (
          <span className="text-[10px] text-destructive block line-clamp-1">
            {gate.reason}
          </span>
        )}
      </div>

      <div className="flex items-center gap-1.5 shrink-0">
        <Badge
          variant="outline"
          className={cn(
            'text-[10px] gap-1 px-1.5 py-0 font-bold',
            gate.passed
              ? 'text-emerald-700 dark:text-emerald-300 border-emerald-500/30 bg-emerald-500/10'
              : 'text-destructive border-destructive/30 bg-destructive/10'
          )}
        >
          {gate.passed ? (
            <>
              <Check className="h-3 w-3 text-emerald-600 dark:text-emerald-400" />
              <span>Satisfied</span>
            </>
          ) : (
            <>
              <XCircle className="h-3 w-3 text-destructive" />
              <span>Blocked</span>
            </>
          )}
        </Badge>
      </div>
    </div>
  )
}
