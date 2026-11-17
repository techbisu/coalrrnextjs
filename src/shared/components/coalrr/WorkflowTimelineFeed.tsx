'use client'

import * as React from 'react'
import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import {
  Clock,
  CheckCircle2,
  AlertCircle,
  Paperclip,
  Download,
  MessageSquare,
  FileSignature,
  Award,
  ChevronRight,
  ShieldCheck,
  User,
  ArrowRight,
  Undo2,
  Sparkles,
  AlertTriangle,
  Lock,
  ChevronDown,
  ChevronUp,
  RefreshCw,
  HelpCircle,
  ExternalLink,
  History,
  FileText,
  Eye,
} from 'lucide-react'
import { Badge } from '@/shared/components/ui/badge'
import { Card, CardContent, CardHeader, CardTitle } from '@/shared/components/ui/card'
import { Button } from '@/shared/components/ui/button'
import { Skeleton } from '@/shared/components/ui/skeleton'
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/shared/components/ui/tooltip'
import { cn } from '@/lib/utils'
import { useWorkflowSnapshot } from '@/shared/hooks/useWorkflowSnapshot'
import { UserInfoBadge } from './UserInfoBadge'
import { RoutingHistoryDrawer } from './workflow/RoutingHistoryDrawer'
import { ReExecuteRouteDialog } from './workflow/ReExecuteRouteDialog'
import { useAppTranslation } from '@/localization/hooks/useAppTranslation'
import { timeAgo } from '@/lib/utils/formatters'
import type { WorkflowPendingAction } from '@/core/workflow/types/snapshot.types'

export interface WorkflowTimelineFeedProps {
  moduleCode: string
  entityType: string
  entityId: string
  userRole?: string
  maxHeight?: number | string
  className?: string
  onExecuteAction?: (action: WorkflowPendingAction) => void
  onRecordMilestone?: () => void
  onSignDocument?: () => void
  onExecuteTransition?: (transition: any) => void
}

export function WorkflowTimelineFeed({
  moduleCode,
  entityType,
  entityId,
  userRole,
  maxHeight = 650,
  className = '',
  onExecuteAction,
  onRecordMilestone,
  onSignDocument,
  onExecuteTransition,
}: WorkflowTimelineFeedProps) {
  const t = useAppTranslation('workflow')

  // Drawer & Re-Execute modal state
  const [isDrawerOpen, setIsDrawerOpen] = useState(false)
  const [reExecuteAction, setReExecuteAction] = useState<any | null>(null)
  const [isReExecuteOpen, setIsReExecuteOpen] = useState(false)
  const [expandedJustifications, setExpandedJustifications] = useState<Record<string, boolean>>({})

  // 1. Snapshot query for pending tasks & current state
  const { data: snapshot, isLoading: isSnapshotLoading, isError, refetch: refetchSnapshot } = useWorkflowSnapshot(
    moduleCode,
    entityType,
    entityId,
    userRole
  )

  // 2. Canonical routing history query
  const {
    data: historyResponse,
    isLoading: isHistoryLoading,
    refetch: refetchHistory,
  } = useQuery<{ data: any[] }>({
    queryKey: ['workflow-routing-history', entityType, entityId],
    queryFn: async () => {
      const res = await fetch(
        `/api/workflow/routing-history?entityType=${encodeURIComponent(entityType)}&entityId=${encodeURIComponent(
          entityId
        )}`
      )
      if (!res.ok) throw new Error('Failed to fetch routing history')
      return res.json()
    },
    staleTime: 10 * 1000,
  })

  if (isSnapshotLoading && isHistoryLoading) {
    return (
      <Card className="p-4 space-y-4">
        <Skeleton className="h-6 w-1/3" />
        <Skeleton className="h-24 w-full" />
      </Card>
    )
  }

  const currentState = snapshot?.currentState || { label: 'Active', color: 'blue' }
  const currentAssignment = snapshot?.currentAssignment
  const allPending: WorkflowPendingAction[] = [...(currentAssignment?.pendingActions || [])]
  const routingActions = historyResponse?.data || []

  const toggleJustification = (id: string) => {
    setExpandedJustifications((prev) => ({ ...prev, [id]: !prev[id] }))
  }

  const getActionIcon = (actionType: string) => {
    switch (actionType) {
      case 'FORWARD':
        return <ArrowRight className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
      case 'RETURN':
        return <Undo2 className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" />
      case 'ESCALATE':
        return <AlertTriangle className="h-3.5 w-3.5 text-purple-600 dark:text-purple-400" />
      case 'REVIEW_REQUEST':
        return <HelpCircle className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
      case 'REVIEW_RESPONSE':
        return <CheckCircle2 className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400" />
      case 'RE_EXECUTE':
        return <RefreshCw className="h-3.5 w-3.5 text-cyan-600 dark:text-cyan-400" />
      default:
        return <CheckCircle2 className="h-3.5 w-3.5 text-primary" />
    }
  }

  const getActionBadgeColor = (actionType: string) => {
    switch (actionType) {
      case 'FORWARD':
        return 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 border-emerald-500/30'
      case 'RETURN':
        return 'bg-amber-50 text-amber-700 dark:bg-amber-950/40 border-amber-500/30'
      case 'ESCALATE':
        return 'bg-purple-50 text-purple-700 dark:bg-purple-950/40 border-purple-500/30'
      case 'REVIEW_REQUEST':
        return 'bg-blue-50 text-blue-700 dark:bg-blue-950/40 border-blue-500/30'
      case 'REVIEW_RESPONSE':
        return 'bg-indigo-50 text-indigo-700 dark:bg-indigo-950/40 border-indigo-500/30'
      case 'RE_EXECUTE':
        return 'bg-cyan-50 text-cyan-700 dark:bg-cyan-950/40 border-cyan-500/30'
      default:
        return 'bg-muted text-foreground'
    }
  }

  return (
    <>
      <Card className={cn('border shadow-xs bg-card overflow-hidden', className)}>
        <CardHeader className="p-3.5 bg-muted/30 border-b flex flex-row items-center justify-between">
          <div className="flex items-center gap-2">
            <Clock className="w-4 h-4 text-primary" />
            <CardTitle className="text-sm font-bold text-foreground">
              {t('timeline_feed_title', 'Workflow Timeline & Routing Projection')}
            </CardTitle>
          </div>

          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setIsDrawerOpen(true)}
              className="h-7 text-xs gap-1.5 font-semibold text-primary border-primary/30 hover:bg-primary/5"
            >
              <History className="h-3.5 w-3.5" />
              <span>{t('open_full_record', 'Full Record ->')}</span>
            </Button>
          </div>
        </CardHeader>

        <CardContent className="p-4 space-y-4 overflow-y-auto" style={{ maxHeight }}>
          {/* Active Pending Stage Tasks (Current Holder Summary) */}
          {allPending.length > 0 && (() => {
            const remaining = allPending.filter((p) => p.status !== 'COMPLETED').length
            const hasActionable = allPending.some((p) => p.classification === 'ACTIONABLE_BY_ME')
            const allDone = remaining === 0

            return (
              <div
                className={cn(
                  'p-3 rounded-xl border space-y-2',
                  allDone
                    ? 'bg-emerald-50/20 border-emerald-500/30 text-emerald-800 dark:text-emerald-300'
                    : hasActionable
                    ? 'bg-amber-50/25 border-amber-500/30 text-amber-800 dark:text-amber-300'
                    : 'bg-muted/30 border-border text-foreground'
                )}
              >
                <div className="text-xs font-bold flex items-center justify-between">
                  <div className="flex items-center gap-1.5 uppercase tracking-wide">
                    {allDone ? (
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                    ) : hasActionable ? (
                      <Clock className="w-3.5 h-3.5 text-amber-600 animate-pulse" />
                    ) : (
                      <User className="w-3.5 h-3.5 text-muted-foreground" />
                    )}
                    <span>
                      {allDone
                        ? t('stage_tasks_completed', 'All Current Stage Tasks Completed')
                        : hasActionable
                        ? `${t('pending_stage_tasks', 'Pending Stage Tasks')} (${remaining} Remaining)`
                        : t('awaiting_assignee_tasks', 'Stage Tasks (Awaiting Assignee)')}
                    </span>
                  </div>

                  <Badge variant="outline" className="text-[10px] font-mono">
                    {snapshot?.currentState?.stateCode || 'Drafting'}
                  </Badge>
                </div>

                <div className="space-y-1.5 pl-1">
                  {allPending.map((p) => {
                    const isDone = p.classification === 'COMPLETED' || p.status === 'COMPLETED'
                    const isActionable = p.classification === 'ACTIONABLE_BY_ME'

                    return (
                      <div
                        key={p.id}
                        className={cn(
                          'flex items-center justify-between text-xs py-1 px-2 rounded-md transition-colors',
                          isDone
                            ? 'bg-emerald-500/5 text-emerald-700 dark:text-emerald-400'
                            : isActionable
                            ? 'bg-background text-foreground font-semibold border border-amber-500/30 shadow-2xs'
                            : 'text-muted-foreground'
                        )}
                      >
                        <div className="flex items-center gap-2 truncate">
                          {isDone ? (
                            <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                          ) : isActionable ? (
                            <Clock className="w-3.5 h-3.5 text-amber-600 shrink-0 animate-pulse" />
                          ) : (
                            <User className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                          )}
                          <span className="truncate">{p.label}</span>
                        </div>

                        {isActionable && (
                          <Badge className="bg-amber-600 hover:bg-amber-700 text-white text-[10px] px-1.5 py-0 font-semibold shrink-0">
                            {t('action_required', 'Action Required')}
                          </Badge>
                        )}
                      </div>
                    )
                  })}
                </div>
              </div>
            )
          })()}

          {/* Canonical Routing Actions Projection */}
          {routingActions.length > 0 ? (
            <div className="space-y-3">
              <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground block">
                {t('recent_routing_actions', 'Routing Action History')} ({routingActions.length})
              </span>

              <div className="space-y-3 relative border-l-2 border-border/80 ml-3 pl-4">
                {routingActions.slice(0, 5).map((action) => {
                  const actionId = action.routing_action_id || action.id
                  const actionType = action.action_type || action.action || 'FORWARD'
                  const isSuperseded = action.status === 'SUPERSEDED'
                  const isExpanded = expandedJustifications[actionId] ?? false
                  const actorName = action.actor?.name || action.actorName || (action.actioned_by || action.actorId ? `User #${action.actioned_by || action.actorId}` : 'Authorized Officer')
                  const actorRole = action.actioned_role || action.actorRole || action.meta?.targetRole || 'Officer'
                  const fromState = action.from_state || action.fromState || action.from_group || 'Initial'
                  const toState = action.to_state || action.toState || action.to_group || 'Next Stage'
                  const routeSnapshot = (action.route_snapshot as any) || {}
                  const targetDesks = Array.isArray(routeSnapshot.desks) ? routeSnapshot.desks : []
                  
                  const rawAttachments = action.attachments || action.meta?.attachments || []
                  const supportingFileId = action.meta?.supportingFileId
                  const attachmentFileIds: string[] = Array.isArray(action.meta?.attachmentFileIds)
                    ? action.meta.attachmentFileIds
                    : []
                  const supportingFileIds: string[] = Array.isArray(action.meta?.supportingFileIds)
                    ? action.meta.supportingFileIds
                    : []
                  const allExtraFileIds = [
                    ...(supportingFileId ? [supportingFileId] : []),
                    ...supportingFileIds,
                    ...attachmentFileIds,
                  ]

                  const attachments = [
                    ...(Array.isArray(rawAttachments) ? rawAttachments : []),
                    ...allExtraFileIds
                      .filter(
                        (fid): fid is string =>
                          Boolean(fid) && !rawAttachments.some((a: any) => (a.fileId || a.file_id || a.id) === fid)
                      )
                      .map((fid) => ({
                        file_id: fid,
                        fileId: fid,
                        fileName: action.meta?.fileName || 'Supporting Document',
                      })),
                  ]
                  const createdAtTs = action.created_at || action.createdAt || new Date()

                  return (
                    <div
                      key={actionId}
                      className={`relative rounded-xl border p-3.5 text-xs transition-all ${
                        isSuperseded
                          ? 'opacity-60 bg-muted/20 border-dashed border-border'
                          : 'bg-card border-border shadow-2xs hover:shadow-xs'
                      }`}
                    >
                      {/* Timeline dot */}
                      <span className="absolute -left-[23px] top-4 h-3 w-3 rounded-full border-2 border-primary bg-background" />

                      {/* Header line */}
                      <div className="flex flex-wrap items-center justify-between gap-2 pb-1.5 border-b border-border/40">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <Badge
                            variant="outline"
                            className={`gap-1 text-[10px] font-bold ${getActionBadgeColor(actionType)}`}
                          >
                            {getActionIcon(actionType)}
                            <span>{actionType}</span>
                          </Badge>

                          {action.mode && (
                            <Badge variant="outline" className="text-[10px] font-mono uppercase">
                              {action.mode}
                            </Badge>
                          )}

                          {isSuperseded && (
                            <Badge variant="destructive" className="text-[10px] font-semibold">
                              {t('superseded', 'SUPERSEDED')}
                            </Badge>
                          )}
                        </div>

                        <span className="text-[11px] text-muted-foreground font-mono">
                          {timeAgo(new Date(createdAtTs).getTime())}
                        </span>
                      </div>

                      {/* From -> To */}
                      <div className="flex flex-wrap items-center gap-1.5 pt-2">
                        <span className="text-muted-foreground">{t('from', 'From')}:</span>
                        <Badge variant="secondary" className="font-mono text-[10px]">
                          {fromState}
                        </Badge>
                        <ArrowRight className="h-3 w-3 text-muted-foreground" />
                        <span className="text-muted-foreground">{t('to', 'To')}:</span>
                        <Badge
                          variant="secondary"
                          className={`font-mono text-[10px] font-bold ${
                            isSuperseded ? 'line-through text-muted-foreground' : 'text-foreground'
                          }`}
                        >
                          {toState}
                        </Badge>
                      </div>

                      {/* Actor + Target Desks (Vacant Flagged) */}
                      <div className="text-[11px] text-muted-foreground pt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                        <span>
                          <strong className="text-foreground">{actorName}</strong> ({actorRole})
                        </span>
                        {targetDesks.length > 0 && (
                          <span>
                            · {t('desks', 'Desks')}: {targetDesks.map((d: any) => d.role + (d.vacant ? ' [VACANT]' : '')).join(', ')}
                          </span>
                        )}
                      </div>

                      {/* Return Entry Link: "reverses FORWARD of {date}" */}
                      {actionType === 'RETURN' && action.parent_return_id && (
                        <div className="mt-2 text-[11px] bg-amber-500/10 border border-amber-500/20 p-1.5 rounded-lg text-amber-800 dark:text-amber-300 flex items-center justify-between">
                          <span>{t('reverses_forward', 'Reverses prior forward')}</span>
                          <button
                            type="button"
                            onClick={() => setIsDrawerOpen(true)}
                            className="underline font-semibold hover:opacity-80"
                          >
                            {t('view_in_drawer', 'View in Drawer')}
                          </button>
                        </div>
                      )}

                      {/* Superseded Entry Link */}
                      {action.supersedes_id && (
                        <div className="mt-2 text-[11px] bg-cyan-500/10 border border-cyan-500/20 p-1.5 rounded-lg text-cyan-800 dark:text-cyan-300 flex items-center justify-between">
                          <span>{t('corrects_dispatch', 'Corrects and supersedes prior dispatch')}</span>
                          <button
                            type="button"
                            onClick={() => setIsDrawerOpen(true)}
                            className="underline font-semibold hover:opacity-80"
                          >
                            {t('view_in_drawer', 'View in Drawer')}
                          </button>
                        </div>
                      )}

                      {/* Justification Text (Collapsible) */}
                      <div className="mt-2 bg-muted/40 p-2 rounded-lg border border-border/50 text-[11px] space-y-1">
                        <div className="flex items-center justify-between">
                          <span className="font-semibold text-muted-foreground uppercase text-[9px] tracking-wider">
                            {t('justification', 'Justification')}
                          </span>
                          {action.justification && action.justification.length > 100 && (
                            <button
                              type="button"
                              onClick={() => toggleJustification(actionId)}
                              className="text-[10px] text-primary hover:underline flex items-center gap-0.5"
                            >
                              <span>{isExpanded ? t('less', 'Less') : t('more', 'More')}</span>
                              {isExpanded ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
                            </button>
                          )}
                        </div>
                        <p
                          className={`text-foreground whitespace-pre-wrap ${
                            !isExpanded && action.justification && action.justification.length > 100 ? 'line-clamp-2' : ''
                          }`}
                        >
                          {action.justification}
                        </p>
                      </div>

                      {/* Collapsible Recommendation (accent border) */}
                      {action.recommendation && (
                        <div className="mt-1.5 p-2 rounded-lg border-l-4 border-l-primary bg-primary/5 border border-primary/20 text-[11px] text-foreground">
                          <span className="font-bold text-primary block text-[9px] uppercase tracking-wider mb-0.5">
                            {t('recommendation', 'Recommendation')}:
                          </span>
                          <p className="whitespace-pre-wrap">{action.recommendation}</p>
                        </div>
                      )}

                      {/* Attachments Section with Preview & Download Capability */}
                      {attachments.length > 0 && (
                        <div className="mt-2 pt-2 border-t border-border/50 space-y-1.5">
                          <span className="text-[10px] text-muted-foreground font-semibold flex items-center gap-1 uppercase tracking-wider">
                            <Paperclip className="h-3 w-3 text-primary" />
                            <span>{t('attached_documents', 'Supporting Documents')} ({attachments.length}):</span>
                          </span>
                          <div className="flex flex-wrap items-center gap-1.5">
                            {attachments.map((att: any, attIdx: number) => {
                              const fileRec = att.file_record
                              const fileName =
                                fileRec?.original_name ||
                                fileRec?.file_name ||
                                att.fileName ||
                                att.file_name ||
                                att.original_name ||
                                'Supporting Document'
                              const fileId = att.file_id || att.fileId || att.id
                              const sizeKb = att.fileSizeKb || att.file_size_kb

                              return (
                                <div
                                  key={attIdx}
                                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-muted/50 hover:bg-muted text-xs font-medium text-foreground border border-border/70 transition-all shadow-2xs group"
                                >
                                  <FileText className="h-3.5 w-3.5 text-primary shrink-0" />
                                  <span className="truncate max-w-[160px] font-mono text-[11px]" title={fileName}>
                                    {fileName}
                                  </span>
                                  {sizeKb && (
                                    <span className="text-[10px] text-muted-foreground shrink-0">
                                      ({sizeKb} KB)
                                    </span>
                                  )}
                                  <div className="flex items-center gap-1 ml-1.5 pl-1.5 border-l border-border/60 shrink-0">
                                    <a
                                      href={`/api/files/${fileId}/download?preview=true`}
                                      target="_blank"
                                      rel="noreferrer"
                                      className="p-0.5 text-muted-foreground hover:text-primary transition-colors"
                                      title={t('preview_document', 'Preview in new tab')}
                                      aria-label={t('preview_document', 'Preview in new tab')}
                                    >
                                      <Eye className="h-3.5 w-3.5" />
                                    </a>
                                    <a
                                      href={`/api/files/${fileId}/download`}
                                      download
                                      target="_blank"
                                      rel="noreferrer"
                                      className="p-0.5 text-muted-foreground hover:text-primary transition-colors"
                                      title={t('download_document', 'Download')}
                                      aria-label={t('download_document', 'Download')}
                                    >
                                      <Download className="h-3.5 w-3.5" />
                                    </a>
                                  </div>
                                </div>
                              )
                            })}
                          </div>
                        </div>
                      )}

                      {/* Re-Execute Trigger Button */}
                      {action.canReExecute && !isSuperseded && (
                        <div className="mt-2 pt-1.5 border-t flex justify-end">
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => {
                              setReExecuteAction(action)
                              setIsReExecuteOpen(true)
                            }}
                            className="h-6 text-[11px] gap-1 text-cyan-700 dark:text-cyan-300 hover:bg-cyan-500/10"
                          >
                            <RefreshCw className="h-3 w-3" />
                            <span>{t('re_execute', 'Re-Execute')}</span>
                          </Button>
                        </div>
                      )}
                    </div>
                  )
                })}
              </div>

              {routingActions.length > 5 && (
                <div className="text-center pt-1">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setIsDrawerOpen(true)}
                    className="w-full text-xs font-semibold"
                  >
                    {t('view_all_actions', `View all ${routingActions.length} routing actions`)}
                  </Button>
                </div>
              )}
            </div>
          ) : (
            <div className="text-center py-6 text-muted-foreground text-xs space-y-1">
              <History className="h-6 w-6 mx-auto opacity-40 mb-1" />
              <p>{t('no_history_yet', 'No formal routing actions executed yet.')}</p>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Routing History Full Drawer */}
      <RoutingHistoryDrawer
        open={isDrawerOpen}
        onOpenChange={setIsDrawerOpen}
        entityType={entityType}
        entityId={entityId}
      />

      {/* Re-Execute Dialog */}
      {reExecuteAction && (
        <ReExecuteRouteDialog
          open={isReExecuteOpen}
          onOpenChange={setIsReExecuteOpen}
          action={reExecuteAction}
          onSuccess={() => {
            refetchHistory()
            refetchSnapshot()
          }}
        />
      )}
    </>
  )
}
