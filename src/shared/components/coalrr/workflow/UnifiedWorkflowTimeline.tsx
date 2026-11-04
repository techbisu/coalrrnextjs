'use client'

import * as React from 'react'
import { useQuery } from '@tanstack/react-query'
import {
  CheckCircle2,
  Undo2,
  ShieldCheck,
  Lock,
  Clock,
  Paperclip,
  Download,
  AlertCircle,
  FileCheck,
  User,
  ArrowRight,
  Shield,
  Loader2,
} from 'lucide-react'
import { Badge } from '@/shared/components/ui/badge'
import { Button } from '@/shared/components/ui/button'
import { timeAgo, formatDate } from '@/lib/utils/formatters'
import { cn } from '@/lib/utils'
import { useAppTranslation } from '@/localization/hooks/useAppTranslation'

export interface WorkflowActionHistoryItem {
  id: string
  processId: string
  action: string
  fromState: string
  toState: string
  actorId: number
  actorName?: string
  actorEmail?: string
  justification: string
  recommendation?: string | null
  inReplyTo?: string | null
  meta?: Record<string, any> | null
  createdAt: string | Date
}

export interface UnifiedWorkflowTimelineProps {
  processId?: string
  entityType?: string
  entityId?: string
  flowCode?: string
  moduleCode?: string
  userRole?: string
  stages?: any[]
  maxHeight?: number | string
  defaultOpen?: boolean
  className?: string
  onDownloadFile?: (fileId: string) => void
  onExecuteTransition?: (transition: any) => void
  onSelectTab?: (tab: any) => void
}

export function UnifiedWorkflowTimeline({
  processId,
  entityType,
  entityId,
  flowCode,
  moduleCode,
  userRole,
  stages = [],
  maxHeight,
  defaultOpen,
  className,
  onDownloadFile,
  onExecuteTransition,
  onSelectTab,
}: UnifiedWorkflowTimelineProps) {
  const t = useAppTranslation('workflow')

  const effectiveFlowCode = flowCode || moduleCode
  const queryParams = new URLSearchParams()
  if (processId) queryParams.set('processId', processId)
  if (entityType) queryParams.set('entityType', entityType)
  if (entityId) queryParams.set('entityId', entityId)
  if (effectiveFlowCode) queryParams.set('flowCode', effectiveFlowCode)

  const { data, isLoading, isError, error } = useQuery<{
    ok: boolean
    data: WorkflowActionHistoryItem[]
  }>({
    queryKey: ['workflow-history', processId, entityType, entityId, effectiveFlowCode],
    queryFn: async () => {
      const res = await fetch(`/api/workflow/spine/history?${queryParams.toString()}`)
      if (!res.ok) {
        const err = await res.json().catch(() => ({}))
        throw new Error(err.error || 'Failed to fetch workflow history')
      }
      return res.json()
    },
    enabled: Boolean(processId || (entityType && entityId)),
    staleTime: 10 * 1000,
  })

  if (isLoading) {
    return (
      <div className={cn('rounded-xl border bg-card p-6 space-y-4 shadow-sm', className)}>
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin text-primary" />
          <span>{t('loading_timeline', 'Loading immutable workflow audit history...')}</span>
        </div>
      </div>
    )
  }

  if (isError) {
    return (
      <div className={cn('rounded-xl border border-destructive/20 bg-destructive/5 p-4 text-xs text-destructive flex items-center gap-2', className)}>
        <AlertCircle className="h-4 w-4 shrink-0" />
        <span>{(error as Error)?.message || t('history_error', 'Failed to load workflow history')}</span>
      </div>
    )
  }

  const items = data?.data || []

  if (items.length === 0) {
    return (
      <div className={cn('rounded-xl border bg-card p-6 text-center space-y-2 shadow-sm', className)}>
        <Clock className="h-6 w-6 text-muted-foreground/50 mx-auto" />
        <h4 className="text-xs font-semibold text-foreground">{t('no_history_title', 'No workflow events recorded')}</h4>
        <p className="text-[11px] text-muted-foreground">
          {t('no_history_desc', 'Actions taken on this process will appear here as an append-only audit trail.')}
        </p>
      </div>
    )
  }

  const getActionConfig = (action: string) => {
    const act = action.toUpperCase()
    if (act === 'DOSSIER_SEALED') {
      return {
        icon: Lock,
        iconClass: 'text-cyan-600 dark:text-cyan-400 bg-cyan-50 dark:bg-cyan-950/40 border-cyan-500/30',
        badgeClass: 'bg-cyan-500/15 text-cyan-700 dark:text-cyan-300 border-cyan-500/30',
        label: t('action_dossier_sealed', 'Dossier Sealed'),
      }
    }
    if (act === 'RETURN' || act.includes('REJECT')) {
      return {
        icon: Undo2,
        iconClass: 'text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/40 border-amber-500/30',
        badgeClass: 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30',
        label: t('action_returned', 'Stage Returned'),
      }
    }
    if (act.includes('REVIEW') || act === 'ADVISORY_RESPONSE') {
      return {
        icon: Shield,
        iconClass: 'text-purple-600 dark:text-purple-400 bg-purple-50 dark:bg-purple-950/40 border-purple-500/30',
        badgeClass: 'bg-purple-500/15 text-purple-700 dark:text-purple-300 border-purple-500/30',
        label: act === 'REQUEST_REVIEW' ? t('action_advisory_request', 'Advisory Review') : t('action_advisory_response', 'Advisory Response'),
      }
    }
    return {
      icon: CheckCircle2,
      iconClass: 'text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/40 border-emerald-500/30',
      badgeClass: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30',
      label: act.replace(/_/g, ' '),
    }
  }

  return (
    <div className={cn('rounded-xl border bg-card p-4 sm:p-5 shadow-sm space-y-4', className)}>
      <div className="flex items-center justify-between border-b pb-3">
        <div className="flex items-center gap-2">
          <Clock className="h-4 w-4 text-primary" />
          <h3 className="text-xs font-bold uppercase tracking-wider text-foreground">
            {t('timeline_title', 'Statutory Workflow Audit Timeline')}
          </h3>
        </div>
        <Badge variant="outline" className="text-[10px] font-mono">
          {items.length} {items.length === 1 ? t('event_singular', 'action') : t('event_plural', 'actions')}
        </Badge>
      </div>

      <div className="relative pl-6 space-y-6 before:absolute before:left-2.5 before:top-2 before:bottom-2 before:w-0.5 before:bg-border/60">
        {items.map((item, index) => {
          const config = getActionConfig(item.action)
          const Icon = config.icon
          const actorRole = item.meta?.targetRole || item.meta?.actorRole || 'Officer'
          const supportingFileId = item.meta?.supportingFileId || item.meta?.fileId
          const isDossierSealed = item.action.toUpperCase() === 'DOSSIER_SEALED'
          const manifestHash = item.meta?.manifestSha256 || item.meta?.sha256 || item.meta?.fingerprint
          const dossierFileId = item.meta?.dossierFileId || supportingFileId

          return (
            <div key={item.id || index} className="relative space-y-2 group">
              {/* Stepper node circle */}
              <div
                className={cn(
                  'absolute -left-[23px] top-0.5 flex h-6 w-6 items-center justify-center rounded-full border shadow-xs transition-transform group-hover:scale-110',
                  config.iconClass
                )}
              >
                <Icon className="h-3.5 w-3.5" />
              </div>

              {/* Event Header: Action badge, transitions, timestamps */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="outline" className={cn('text-[11px] font-semibold border', config.badgeClass)}>
                    {config.label}
                  </Badge>

                  {item.fromState && item.toState && (
                    <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
                      <span className="font-medium text-foreground">{item.fromState}</span>
                      <ArrowRight className="h-3 w-3 opacity-60" />
                      <span className="font-bold text-foreground">{item.toState}</span>
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-2 text-[11px] font-mono text-muted-foreground">
                  <span title={new Date(item.createdAt).toLocaleString()}>
                    {formatDate(item.createdAt)}
                  </span>
                  <span>&bull;</span>
                  <span>{timeAgo(item.createdAt)}</span>
                </div>
              </div>

              {/* Actor Identification Badge */}
              <div className="flex items-center gap-2 text-xs bg-muted/30 px-2.5 py-1 rounded-md border border-border/40 w-fit">
                <User className="h-3.5 w-3.5 text-primary opacity-80" />
                <span className="font-semibold text-foreground">
                  {item.actorName || `User #${item.actorId}`}
                </span>
                {actorRole && (
                  <Badge variant="secondary" className="text-[10px] py-0 px-1.5 font-normal">
                    {actorRole}
                  </Badge>
                )}
                {item.actorEmail && (
                  <span className="text-[11px] text-muted-foreground opacity-75">
                    ({item.actorEmail})
                  </span>
                )}
              </div>

              {/* Mandatory Justification Block (BR-29) */}
              {item.justification && (
                <div className="p-3 rounded-lg border bg-muted/20 text-xs space-y-1">
                  <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                    <FileCheck className="h-3 w-3 text-primary" />
                    <span>{t('justification_heading', 'Statutory Justification')}</span>
                  </div>
                  <p className="text-foreground whitespace-pre-wrap leading-relaxed font-sans">
                    {item.justification}
                  </p>
                </div>
              )}

              {/* Optional Recommendation */}
              {item.recommendation && (
                <div className="p-2.5 rounded-lg border border-primary/20 bg-primary/5 text-xs text-muted-foreground space-y-0.5">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-primary block">
                    {t('recommendation_heading', 'Advisory Recommendation')}
                  </span>
                  <p className="text-foreground">{item.recommendation}</p>
                </div>
              )}

              {/* Special Dossier Seal Card */}
              {isDossierSealed && (
                <div className="p-3.5 rounded-xl border border-cyan-500/30 bg-cyan-500/5 text-xs space-y-2.5">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="flex items-center gap-2">
                      <Lock className="h-4 w-4 text-cyan-600 dark:text-cyan-400" />
                      <span className="font-bold text-cyan-900 dark:text-cyan-100">
                        {t('dossier_seal_certified', 'Cryptographic Apex Dossier Sealed')}
                      </span>
                    </div>
                    {manifestHash && (
                      <Badge variant="outline" className="font-mono text-[10px] bg-background border-cyan-500/30 text-cyan-800 dark:text-cyan-200">
                        SHA-256: {String(manifestHash).slice(0, 16)}...
                      </Badge>
                    )}
                  </div>

                  <p className="text-[11px] text-muted-foreground">
                    {t(
                      'dossier_seal_info',
                      'Case docket, statutory schedules, signed instruments, and inspection logs permanently locked and cryptographically attested.'
                    )}
                  </p>

                  {dossierFileId && (
                    <Button
                      size="sm"
                      variant="outline"
                      className="h-7 text-xs gap-1.5 border-cyan-500/40 text-cyan-800 dark:text-cyan-200 hover:bg-cyan-500/10"
                      onClick={() => {
                        if (onDownloadFile) {
                          onDownloadFile(String(dossierFileId))
                        } else {
                          window.open(`/api/files/${dossierFileId}/download`, '_blank')
                        }
                      }}
                    >
                      <Download className="h-3 w-3" />
                      <span>{t('download_sealed_dossier', 'Download Sealed Dossier ZIP')}</span>
                    </Button>
                  )}
                </div>
              )}

              {/* Standard Supporting Document Attachment Badge */}
              {!isDossierSealed && supportingFileId && (
                <div className="pt-0.5">
                  <Button
                    size="sm"
                    variant="ghost"
                    className="h-7 text-xs gap-1.5 text-primary border border-primary/20 bg-primary/5 hover:bg-primary/10"
                    onClick={() => {
                      if (onDownloadFile) {
                        onDownloadFile(String(supportingFileId))
                      } else {
                        window.open(`/api/files/${supportingFileId}/download`, '_blank')
                      }
                    }}
                  >
                    <Paperclip className="h-3 w-3" />
                    <span>{t('view_attachment', 'View Supporting Attachment')}</span>
                    <Download className="h-3 w-3 ml-1 opacity-70" />
                  </Button>
                </div>
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}
