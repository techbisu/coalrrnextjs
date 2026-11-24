'use client'

import * as React from 'react'
import { useState, useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import {
  History,
  ArrowRight,
  Undo2,
  AlertTriangle,
  HelpCircle,
  CheckCircle2,
  RefreshCw,
  Search,
  Filter,
  Download,
  Printer,
  X,
  ChevronDown,
  ChevronUp,
  Paperclip,
  FileText,
  User,
  Eye,
  ExternalLink,
  ShieldAlert,
  ListChecks,
} from 'lucide-react'
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetDescription,
} from '@/shared/components/ui/sheet'
import { Button } from '@/shared/components/ui/button'
import { Input } from '@/shared/components/ui/input'
import { Badge } from '@/shared/components/ui/badge'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/shared/components/ui/select'
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/shared/components/ui/tooltip'
import { useAppTranslation } from '@/localization/hooks/useAppTranslation'
import { timeAgo } from '@/lib/utils/formatters'
import { ReExecuteRouteDialog } from './ReExecuteRouteDialog'
import { CHECKABLE_ENTITY_TYPES } from '@/core/config/module-codes.config'

export interface RoutingHistoryDrawerProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  entityType?: string
  entityId: string
  proposalNo?: string
}

export function RoutingHistoryDrawer({
  open,
  onOpenChange,
  entityType = CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
  entityId,
  proposalNo,
}: RoutingHistoryDrawerProps) {
  const t = useAppTranslation('workflow')

  // Search & filter state
  const [searchTerm, setSearchTerm] = useState('')
  const [selectedActionType, setSelectedActionType] = useState<string>('ALL')
  const [expandedJustifications, setExpandedJustifications] = useState<Record<string, boolean>>({})
  const [highlightedActionId, setHighlightedActionId] = useState<string | null>(null)

  // Re-Execute Dialog State
  const [reExecuteAction, setReExecuteAction] = useState<any | null>(null)
  const [isReExecuteOpen, setIsReExecuteOpen] = useState(false)

  // Fetch full routing history
  const { data: historyResponse, isLoading, refetch } = useQuery<{ data: any[] }>({
    queryKey: ['workflow-routing-history', entityType, entityId],
    queryFn: async () => {
      const res = await fetch(
        `/api/workflow/routing-history?entityType=${encodeURIComponent(entityType)}&entityId=${encodeURIComponent(
          entityId
        )}`
      )
      if (!res.ok) throw new Error('Failed to load routing history')
      return res.json()
    },
    enabled: open,
    staleTime: 10 * 1000,
  })

  const history = historyResponse?.data || []

  // Filtered entries (sorted in reverse-chronological order: latest action first, then previous below)
  const filteredHistory = useMemo(() => {
    const filtered = history.filter((item) => {
      if (selectedActionType !== 'ALL' && item.action_type !== selectedActionType) {
        return false
      }
      if (searchTerm.trim()) {
        const query = searchTerm.toLowerCase()
        const actorName = item.actor?.name?.toLowerCase() || ''
        const actorRole = item.actioned_role?.toLowerCase() || ''
        const justification = item.justification?.toLowerCase() || ''
        const fromState = item.from_state?.toLowerCase() || ''
        const toState = item.to_state?.toLowerCase() || ''
        return (
          actorName.includes(query) ||
          actorRole.includes(query) ||
          justification.includes(query) ||
          fromState.includes(query) ||
          toState.includes(query)
        )
      }
      return true
    })

    return [...filtered].sort((a, b) => {
      const timeA = new Date(a.created_at || a.createdAt || 0).getTime()
      const timeB = new Date(b.created_at || b.createdAt || 0).getTime()
      return timeB - timeA
    })
  }, [history, selectedActionType, searchTerm])

  const toggleJustification = (id: string) => {
    setExpandedJustifications((prev) => ({ ...prev, [id]: !prev[id] }))
  }

  const navigateToAction = (targetId: string) => {
    setHighlightedActionId(targetId)
    const element = document.getElementById(`routing-action-${targetId}`)
    if (element) {
      element.scrollIntoView({ behavior: 'smooth', block: 'center' })
    }
    setTimeout(() => setHighlightedActionId(null), 3000)
  }

  const handlePrintNarrative = () => {
    window.print()
  }

  const getActionBadge = (actionType: string) => {
    switch (actionType) {
      case 'FORWARD':
        return (
          <Badge className="bg-emerald-600 hover:bg-emerald-700 text-white gap-1 text-[11px] font-semibold">
            <ArrowRight className="h-3 w-3" />
            {t('action_forward', 'FORWARD')}
          </Badge>
        )
      case 'RETURN':
        return (
          <Badge className="bg-amber-600 hover:bg-amber-700 text-white gap-1 text-[11px] font-semibold">
            <Undo2 className="h-3 w-3" />
            {t('action_return', 'RETURN')}
          </Badge>
        )
      case 'ESCALATE':
        return (
          <Badge className="bg-purple-600 hover:bg-purple-700 text-white gap-1 text-[11px] font-semibold">
            <AlertTriangle className="h-3 w-3" />
            {t('action_escalate', 'ESCALATE')}
          </Badge>
        )
      case 'REVIEW_REQUEST':
        return (
          <Badge className="bg-blue-600 hover:bg-blue-700 text-white gap-1 text-[11px] font-semibold">
            <HelpCircle className="h-3 w-3" />
            {t('action_review_request', 'REVIEW REQUEST')}
          </Badge>
        )
      case 'REVIEW_RESPONSE':
        return (
          <Badge className="bg-indigo-600 hover:bg-indigo-700 text-white gap-1 text-[11px] font-semibold">
            <CheckCircle2 className="h-3 w-3" />
            {t('action_review_response', 'REVIEW RESPONSE')}
          </Badge>
        )
      case 'RE_EXECUTE':
        return (
          <Badge className="bg-cyan-600 hover:bg-cyan-700 text-white gap-1 text-[11px] font-semibold">
            <RefreshCw className="h-3 w-3" />
            {t('action_re_execute', 'RE-EXECUTE')}
          </Badge>
        )
      default:
        return <Badge variant="outline">{actionType}</Badge>
    }
  }

  return (
    <>
      <Sheet open={open} onOpenChange={onOpenChange}>
        <SheetContent side="right" className="w-full sm:max-w-2xl p-0 flex flex-col h-full bg-background">
          <SheetHeader className="p-4 border-b space-y-1">
            <div className="flex items-center justify-between gap-3 pr-6">
              <SheetTitle className="flex items-center gap-2 text-base font-bold text-foreground">
                <History className="h-5 w-5 text-primary" />
                <span>{t('routing_history_title', 'Statutory Routing Audit Record')}</span>
              </SheetTitle>
              <div className="flex items-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={handlePrintNarrative}
                  className="h-8 gap-1.5 text-xs print:hidden"
                >
                  <Printer className="h-3.5 w-3.5" />
                  <span>{t('print_narrative', 'Print Record')}</span>
                </Button>
              </div>
            </div>
            <SheetDescription className="text-xs">
              {t('routing_history_desc', 'Immutable chronological audit chain of all workflow routing actions for')} {proposalNo || entityId}
            </SheetDescription>

            {/* Filter Bar */}
            <div className="flex items-center gap-2 pt-2 print:hidden">
              <div className="relative flex-1">
                <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
                <Input
                  placeholder={t('filter_actions', 'Filter by actor, role, or text...')}
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="pl-8 h-8 text-xs"
                />
              </div>

              <Select value={selectedActionType} onValueChange={setSelectedActionType}>
                <SelectTrigger className="w-[160px] h-8 text-xs">
                  <SelectValue placeholder={t('filter_type', 'Action Type')} />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ALL">{t('all_actions', 'All Action Types')}</SelectItem>
                  <SelectItem value="FORWARD">FORWARD</SelectItem>
                  <SelectItem value="RETURN">RETURN</SelectItem>
                  <SelectItem value="ESCALATE">ESCALATE</SelectItem>
                  <SelectItem value="REVIEW_REQUEST">REVIEW REQUEST</SelectItem>
                  <SelectItem value="REVIEW_RESPONSE">REVIEW RESPONSE</SelectItem>
                  <SelectItem value="RE_EXECUTE">RE-EXECUTE</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </SheetHeader>

          {/* Chronological Chain List */}
          <div className="flex-1 overflow-y-auto p-4 space-y-4">
            {isLoading ? (
              <div className="flex flex-col items-center justify-center py-12 text-muted-foreground text-xs gap-2">
                <RefreshCw className="h-5 w-5 animate-spin" />
                <span>{t('loading_history', 'Loading statutory routing history...')}</span>
              </div>
            ) : filteredHistory.length === 0 ? (
              <div className="text-center py-12 text-muted-foreground text-xs space-y-1">
                <History className="h-8 w-8 mx-auto opacity-40 mb-2" />
                <p className="font-semibold">{t('no_routing_actions', 'No routing actions recorded yet')}</p>
                <p>{t('actions_logged_on_forward', 'Actions are permanently logged upon stage forwards and returns.')}</p>
              </div>
            ) : (
              <div className="relative border-l-2 border-border/80 ml-3.5 pl-5 space-y-6">
                {filteredHistory.map((item, index) => {
                  const actionId = item.routing_action_id || item.id || `action-${index}`
                  const actionType = item.action_type || item.action || 'FORWARD'
                  const isSuperseded = item.status === 'SUPERSEDED'
                  const isHighlighted = highlightedActionId === actionId
                  const isExpanded = expandedJustifications[actionId] ?? false
                  const actorName = item.actor?.name || item.actorName || (item.actioned_by || item.actorId ? `User #${item.actioned_by || item.actorId}` : 'Authorized Officer')
                  const actorRole = item.actioned_role || item.actorRole || item.meta?.targetRole || 'Officer'
                  const fromState = item.from_state || item.fromState || item.from_group || 'Initial'
                  const toState = item.to_state || item.toState || item.to_group || 'Next Stage'
                  const routeSnapshot = (item.route_snapshot as any) || {}
                  const targetDesks = Array.isArray(routeSnapshot.desks) ? routeSnapshot.desks : []
                  const rawAttachments = item.attachments || item.meta?.attachments || []
                  const supportingFileId = item.meta?.supportingFileId
                  const attachments = [
                    ...(Array.isArray(rawAttachments) ? rawAttachments : []),
                    ...(supportingFileId && !rawAttachments.some((a: any) => (a.fileId || a.file_id || a.id) === supportingFileId)
                      ? [{ file_id: supportingFileId, fileId: supportingFileId, fileName: item.meta?.fileName || 'Supporting Document' }]
                      : []),
                  ]
                  const createdAtTs = item.created_at || item.createdAt || new Date()

                  return (
                    <div
                      key={actionId}
                      id={`routing-action-${actionId}`}
                      className={`relative rounded-xl border p-4 transition-all ${
                        isHighlighted
                          ? 'ring-2 ring-primary border-primary bg-primary/5'
                          : isSuperseded
                          ? 'opacity-60 bg-muted/20 border-dashed border-border'
                          : 'bg-card border-border shadow-2xs hover:shadow-xs'
                      }`}
                    >
                      {/* Timeline dot */}
                      <span
                        className={`absolute -left-[27px] top-4.5 h-3.5 w-3.5 rounded-full border-2 bg-background ${
                          actionType === 'FORWARD'
                            ? 'border-emerald-600'
                            : actionType === 'RETURN'
                            ? 'border-amber-600'
                            : actionType === 'ESCALATE'
                            ? 'border-purple-600'
                            : actionType === 'RE_EXECUTE'
                            ? 'border-cyan-600'
                            : 'border-blue-600'
                        }`}
                      />

                      {/* Header line: Badge + From/To + Timestamp */}
                      <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-border/50">
                        <div className="flex flex-wrap items-center gap-2">
                          {getActionBadge(actionType)}

                          {item.mode && (
                            <Badge variant="outline" className="text-[10px] font-mono uppercase">
                              {item.mode}
                            </Badge>
                          )}

                          {/* Superseded indicator */}
                          {isSuperseded && (
                            <Badge variant="destructive" className="text-[10px] font-semibold">
                              {t('superseded', 'SUPERSEDED')}
                            </Badge>
                          )}
                        </div>

                        <span className="text-xs text-muted-foreground font-mono">
                          {new Date(createdAtTs).toLocaleString('en-IN', {
                            dateStyle: 'medium',
                            timeStyle: 'short',
                          })}
                        </span>
                      </div>

                      {/* From -> To Stage Badges */}
                      <div className="flex flex-wrap items-center gap-2 pt-2.5 text-xs">
                        <span className="text-muted-foreground">{t('from', 'From')}:</span>
                        <Badge variant="secondary" className="font-mono text-[11px]">
                          {fromState}
                        </Badge>
                        <ArrowRight className="h-3 w-3 text-muted-foreground" />
                        <span className="text-muted-foreground">{t('to', 'To')}:</span>
                        <Badge
                          variant="secondary"
                          className={`font-mono text-[11px] font-bold ${
                            isSuperseded ? 'line-through text-muted-foreground' : 'text-foreground'
                          }`}
                        >
                          {toState}
                        </Badge>
                      </div>

                      {/* Actor + Desks Info */}
                      <div className="text-xs text-muted-foreground pt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1">
                        <span className="flex items-center gap-1">
                          <User className="h-3 w-3" />
                          <strong className="text-foreground">{actorName}</strong> ({actorRole})
                        </span>

                        {targetDesks.length > 0 && (
                          <span>
                            {t('target_desks', 'Desks')}:{' '}
                            {targetDesks.map((d: any) => d.role + (d.vacant ? ' [VACANT]' : '')).join(', ')}
                          </span>
                        )}
                      </div>

                      {/* Tasks Completed during this stage */}
                      {(() => {
                        const itemTasks: any[] = item.tasksCompleted || item.tasks_completed || item.meta?.tasks_completed || []
                        if (itemTasks.length === 0) return null
                        return (
                          <div className="mt-2 text-xs bg-emerald-500/5 border border-emerald-500/20 p-2.5 rounded-lg space-y-1.5">
                            <div className="flex items-center gap-1.5 font-bold text-foreground">
                              <ListChecks className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                              <span>{t('tasks_completed_heading', 'Tasks Completed')} ({itemTasks.length}):</span>
                            </div>
                            <div className="space-y-1">
                              {itemTasks.slice(0, 3).map((task: any, tIdx: number) => (
                                <div key={task.id || tIdx} className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                                  <CheckCircle2 className="h-3 w-3 text-emerald-600 dark:text-emerald-400 shrink-0" />
                                  <span className="font-medium text-foreground truncate">{task.title}</span>
                                  {task.referenceNo && <span className="opacity-75">({task.referenceNo})</span>}
                                </div>
                              ))}
                              {itemTasks.length > 3 && (
                                <span className="text-[10px] text-muted-foreground block pl-4 italic">
                                  + {itemTasks.length - 3} {t('more_tasks', 'more tasks completed')}
                                </span>
                              )}
                            </div>
                          </div>
                        )
                      })()}

                      {/* Return Entry Link: "reverses FORWARD of {date}" */}
                      {item.action_type === 'RETURN' && item.parent_return_id && (
                        <div className="mt-2 text-xs bg-amber-500/10 border border-amber-500/20 p-2 rounded-lg text-amber-800 dark:text-amber-300 flex items-center justify-between">
                          <span>
                            {t('reverses_action', 'Reverses prior forward')} · {timeAgo(new Date(item.created_at).getTime())}
                          </span>
                          <button
                            type="button"
                            onClick={() => navigateToAction(item.parent_return_id)}
                            className="underline font-semibold hover:opacity-80 flex items-center gap-1"
                          >
                            <span>{t('view_parent_forward', 'Jump to Forward')}</span>
                            <ExternalLink className="h-3 w-3" />
                          </button>
                        </div>
                      )}

                      {/* Superseded Entry Link */}
                      {item.supersedes_id && (
                        <div className="mt-2 text-xs bg-cyan-500/10 border border-cyan-500/20 p-2 rounded-lg text-cyan-800 dark:text-cyan-300 flex items-center justify-between">
                          <span>{t('corrects_action', 'Corrects and supersedes prior dispatch')}</span>
                          <button
                            type="button"
                            onClick={() => navigateToAction(item.supersedes_id)}
                            className="underline font-semibold hover:opacity-80 flex items-center gap-1"
                          >
                            <span>{t('view_superseded', 'View Superseded')}</span>
                            <ExternalLink className="h-3 w-3" />
                          </button>
                        </div>
                      )}

                      {/* Justification Text (Collapsible) */}
                      <div className="mt-2.5 text-xs bg-muted/30 p-2.5 rounded-lg border border-border/50 space-y-1">
                        <div className="flex items-center justify-between">
                          <span className="font-semibold text-muted-foreground uppercase text-[10px] tracking-wider">
                            {t('justification', 'Justification')}
                          </span>
                          {item.justification && item.justification.length > 120 && (
                            <button
                              type="button"
                              onClick={() => toggleJustification(item.routing_action_id)}
                              className="text-[10px] text-primary hover:underline flex items-center gap-0.5"
                            >
                              <span>{isExpanded ? t('show_less', 'Less') : t('show_more', 'More')}</span>
                              {isExpanded ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
                            </button>
                          )}
                        </div>
                        <p
                          className={`text-foreground whitespace-pre-wrap ${
                            !isExpanded && item.justification && item.justification.length > 120 ? 'line-clamp-2' : ''
                          }`}
                        >
                          {item.justification}
                        </p>
                      </div>

                      {/* Recommendation (accent border) */}
                      {item.recommendation && (
                        <div className="mt-2 text-xs p-2.5 rounded-lg border-l-4 border-l-primary bg-primary/5 border border-primary/20 text-foreground">
                          <span className="font-bold text-primary block text-[10px] uppercase tracking-wider mb-0.5">
                            {t('recommendation', 'Recommendation')}:
                          </span>
                          <p className="whitespace-pre-wrap">{item.recommendation}</p>
                        </div>
                      )}

                      {/* Attachments Section with Preview & Download Capability */}
                      {attachments.length > 0 && (
                        <div className="mt-2.5 pt-2 border-t border-border/50 space-y-1.5">
                          <span className="text-[11px] text-muted-foreground font-semibold flex items-center gap-1 uppercase tracking-wider">
                            <Paperclip className="h-3 w-3 text-primary" />
                            <span>{t('attachments', 'Supporting Documents')} ({attachments.length}):</span>
                          </span>
                          <div className="flex flex-wrap items-center gap-2">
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

                      {/* Re-Execute Trigger Button for Eligible Actions */}
                      {item.canReExecute && !isSuperseded && (
                        <div className="mt-3 pt-2 border-t flex justify-end">
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => {
                              setReExecuteAction(item)
                              setIsReExecuteOpen(true)
                            }}
                            className="h-7 text-xs gap-1.5 text-cyan-700 dark:text-cyan-300 border-cyan-500/30 hover:bg-cyan-500/10"
                          >
                            <RefreshCw className="h-3 w-3" />
                            <span>{t('re_execute_route', 'Re-Execute Route')}</span>
                          </Button>
                        </div>
                      )}
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        </SheetContent>
      </Sheet>

      {/* Re-Execute Dialog */}
      {reExecuteAction && (
        <ReExecuteRouteDialog
          open={isReExecuteOpen}
          onOpenChange={setIsReExecuteOpen}
          action={reExecuteAction}
          onSuccess={() => refetch()}
        />
      )}
    </>
  )
}
