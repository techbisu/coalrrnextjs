'use client'

import * as React from 'react'
import { useState, useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import {
  Clock,
  CheckCircle2,
  Circle,
  ArrowRight,
  Paperclip,
  Download,
  MessageSquare,
  GitBranch,
  User,
  ChevronDown,
  ChevronUp,
  Sparkles,
  Route,
  Check,
  Undo2,
  Lock,
  AlertCircle,
  AlertTriangle,
  FileCheck,
  FileText,
  Eye,
  Shield,
  Loader2,
  ListChecks,
} from 'lucide-react'
import { Badge } from '@/shared/components/ui/badge'
import { Button } from '@/shared/components/ui/button'
import { Skeleton } from '@/shared/components/ui/skeleton'
import { Avatar, AvatarFallback } from '@/shared/components/ui/avatar'
import { timeAgo, formatDate } from '@/lib/utils/formatters'
import { cn } from '@/lib/utils'
import { useAppTranslation } from '@/localization/hooks/useAppTranslation'
import { useWorkflowSnapshot } from '@/shared/hooks/useWorkflowSnapshot'
import { CHECKABLE_ENTITY_TYPES, MODULE_CODES } from '@/core/config/module-codes.config'
import { WORKFLOW_STATES } from '@/core/workflow/config/workflow-states.config'
import { UserInfoBadge } from '../UserInfoBadge'

export interface StageStep {
  code: string
  label: string
  status: 'done' | 'current' | 'pending' | 'skipped'
  order?: number
  /** Optional stage-specific description rendered under the stage title. */
  description?: string
}

export interface WorkflowTaskCompletedItem {
  id: string
  taskType: 'CHECKLIST' | 'MILESTONE' | 'DOCUMENT' | 'GATE' | 'CUSTOM'
  title: string
  code?: string
  status?: string
  completedAt?: Date | string
  completedBy?: string | number
  authority?: string
  referenceNo?: string
  remarks?: string
  documentId?: string
  metadata?: Record<string, any>
}

export interface WorkflowActionHistoryItem {
  id: string
  processId?: string
  action: string
  fromState?: string
  toState?: string
  actorId?: number
  actorName?: string
  actorEmail?: string
  actorRole?: string
  justification?: string
  recommendation?: string | null
  inReplyTo?: string | null
  meta?: Record<string, any> | null
  tasksCompleted?: WorkflowTaskCompletedItem[]
  createdAt: string | Date
  attachment?: {
    id: string
    original_name: string
    status?: string
  } | null
  attachments?: Array<{
    id: string
    file_id?: string
    original_name: string
    fileSizeKb?: number
    status?: string
  }>
}

export type WorkflowHistoryItem = WorkflowActionHistoryItem

export interface ParallelReviewTask {
  review_task_id: string
  role: string
  status: string
  entry_ts: string
}

export interface UnifiedWorkflowTimelineProps {
  processId?: string
  entityType?: string
  entityId?: string
  flowCode?: string
  moduleCode?: string
  userRole?: string
  stages?: StageStep[] | any[]
  maxHeight?: number | string
  defaultOpen?: boolean
  className?: string
  /** Whether to render the internal horizontal stage stepper (defaults to false; prefer top StageProgressLine per DEC-40) */
  showStepper?: boolean
  /** Sort order of immutable audit trail actions: 'desc' (latest action first, default) | 'asc' */
  sortOrder?: 'desc' | 'asc'
  onDownloadFile?: (fileId: string) => void
  onExecuteTransition?: (transition: any) => void
  onSelectTab?: (tab: 'checklist' | 'plots' | 'milestones' | any) => void
}

function formatDateHeader(dateStr?: string | Date): string {
  if (!dateStr) return 'Current Active Stage'
  const d = new Date(dateStr)
  return d.toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })
}

function formatTimeLabel(dateStr?: string | Date): string {
  if (!dateStr) return ''
  const d = new Date(dateStr)
  return d.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', hour12: true })
}

function getInitials(name?: string): string {
  if (!name) return 'OFF'
  return name?.split(' ')?.[0]?.[0]?.toUpperCase() ?? 'OFF'
}

function ActionCompletedTasksList({
  tasks,
  t,
  onDownloadFile,
}: {
  tasks: WorkflowTaskCompletedItem[]
  t: (key: string, defaultValue?: string) => string
  onDownloadFile?: (fileId: string) => void
}) {
  if (!tasks || tasks.length === 0) return null

  // Always show all tasks; compact summary badge shows count
  const displayTasks = tasks
  const hasMore = tasks.length > 3

  const getTaskBadge = (taskType: string) => {
    switch (taskType) {
      case 'CHECKLIST':
        return {
          label: t('task_type_checklist', 'Checklist Rule'),
          badgeClass: 'bg-info-50 text-info-700 border-info-300 dark:bg-info-950/40 dark:text-info-300',
        }
      case 'MILESTONE':
        return {
          label: t('task_type_milestone', 'Statutory Milestone'),
          badgeClass: 'bg-brand-soft text-brand-soft-foreground border-brand-soft-ring dark:bg-brand-foreground-strong/40 dark:text-brand-soft'
        }
      case 'DOCUMENT':
        return {
          label: t('task_type_document', 'Document Attached'),
          badgeClass: 'bg-warning-50 text-warning-700 border-warning-300 dark:bg-warning-950/40 dark:text-warning-300',
        }
      case 'GATE':
        return {
          label: t('task_type_gate', 'Prerequisite Gate'),
          badgeClass: 'bg-success-50 text-success-700 border-success-300 dark:bg-success-950/40 dark:text-success-300',
        }
      default:
        return {
          label: t('task_type_custom', 'Action Item'),
          badgeClass: 'bg-info-50 text-info-700 border-info-300 dark:bg-info-950/40 dark:text-info-300',
        }
    }
  }

  return (
    <div className="p-3 rounded-lg border border-border/70 bg-card/60 dark:bg-card/40 space-y-2 text-xs">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-1.5 font-bold text-foreground">
          <ListChecks className="h-3.5 w-3.5 text-primary" />
          <span>{t('tasks_completed_heading', 'Tasks Completed during this Stage')}</span>
          <Badge variant="secondary" className="text-xs py-0 px-1.5 font-mono ml-1">
            {tasks.length}
          </Badge>
        </div>
        {hasMore && (
          <span className="text-xs text-muted-foreground">
            ({tasks.length} total)
          </span>
        )}
      </div>

      <div className="space-y-1.5 pt-0.5">
        {displayTasks.map((task, taskIdx) => {
          const typeConfig = getTaskBadge(task.taskType)
          return (
            <div
              key={task.id || taskIdx}
              className="flex items-start justify-between gap-2 p-2 rounded-md bg-muted/40 hover:bg-muted/60 transition-colors border border-border/40"
            >
              <div className="flex items-start gap-2 min-w-0">
                <CheckCircle2 className="h-3.5 w-3.5 text-success-600 dark:text-success-400 shrink-0 mt-0.5" />
                <div className="min-w-0 space-y-0.5">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="font-semibold text-foreground leading-tight">
                      {task.title}
                    </span>
                    <Badge variant="outline" className={cn('text-xs py-0 px-1 border font-medium', typeConfig.badgeClass)}>
                      {typeConfig.label}
                    </Badge>
                  </div>
                  {(task.authority || task.referenceNo) && (
                    <p className="text-xs text-muted-foreground">
                      {task.authority && <span>Authority: {task.authority}</span>}
                      {task.authority && task.referenceNo && <span> &bull; </span>}
                      {task.referenceNo && <span>Ref: {task.referenceNo}</span>}
                    </p>
                  )}
                  {task.remarks && (
                    <p className="text-xs text-muted-foreground italic">
                      &ldquo;{task.remarks}&rdquo;
                    </p>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0 ml-2">
                {task.documentId && (
                  <Button
                    size="sm"
                    variant="outline"
                    className="h-6 px-1.5 text-xs gap-1 border-border/70"
                    onClick={() => {
                      if (onDownloadFile) {
                        onDownloadFile(String(task.documentId))
                      } else {
                        window.open(`/api/files/${task.documentId}/download`, '_blank')
                      }
                    }}
                    title={t('view_task_doc', 'View Document')}
                  >
                    <Paperclip className="h-3 w-3 text-primary" />
                    <span>Doc</span>
                  </Button>
                )}
                <Badge variant="outline" className="text-xs py-0 px-1 font-semibold text-success-700 dark:text-success-400 bg-success-50 dark:bg-success-950/40 border-success-500/30">
                  {task.status || 'COMPLETED'}
                </Badge>
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}

export function UnifiedWorkflowTimeline({
  processId,
  entityType,
  entityId,
  flowCode,
  moduleCode,
  userRole = 'unit_office',
  stages = [],
  maxHeight = 650,
  defaultOpen = true,
  className = '',
  showStepper = false,
  sortOrder = 'desc',
  onDownloadFile,
  onExecuteTransition,
  onSelectTab,
}: UnifiedWorkflowTimelineProps) {
  const t = useAppTranslation('workflow')
  const [isOpen, setIsOpen] = useState(defaultOpen)
  const [expandedEvents, setExpandedEvents] = useState<Set<string>>(new Set())

  const effectiveModule = moduleCode || flowCode || ''
  const effectiveEntityType = entityType || (moduleCode ? moduleCode.toLowerCase() : CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE)
  const effectiveEntityId = entityId || ''

  // Query Workflow Header Summary for process / flowCode if stages not passed
  const { data: headerResponse } = useQuery<{ data: any }>({
    queryKey: ['workflow-header', effectiveEntityType, effectiveEntityId],
    queryFn: async () => {
      const res = await fetch(
        `/api/workflow/header-summary?entityType=${encodeURIComponent(effectiveEntityType)}&entityId=${encodeURIComponent(effectiveEntityId)}`
      )
      if (!res.ok) return null
      return res.json()
    },
    enabled: Boolean(effectiveEntityType && effectiveEntityId && stages.length === 0),
    staleTime: 15 * 1000,
  })

  // Realtime workflow state machine snapshot
  const { data: snapshot } = useWorkflowSnapshot(
    effectiveModule,
    effectiveEntityType,
    effectiveEntityId,
    userRole
  )

  const resolvedFlowCode = flowCode || headerResponse?.data?.flowCode || effectiveModule || ''
  const resolvedCurrentState = headerResponse?.data?.currentState?.stateCode || snapshot?.currentState?.stateCode || ''

  // Query workflow states if stages were not explicitly passed
  const { data: statesResponse } = useQuery<{
    states: Array<{
      state_code: string
      label: string
      step_order: number
      is_terminal: boolean
      phase_category?: string
    }>
  }>({
    queryKey: ['workflow-states', resolvedFlowCode],
    queryFn: async () => {
      const res = await fetch(`/api/workflow/states?workflowCode=${encodeURIComponent(resolvedFlowCode)}`)
      if (!res.ok) return { states: [] }
      return res.json()
    },
    enabled: Boolean(resolvedFlowCode && stages.length === 0),
    staleTime: 60 * 1000,
  })

  const { effectiveStages, possessionBranchState } = useMemo(() => {
    if (stages && stages.length > 0) {
      return { effectiveStages: stages, possessionBranchState: null as null | { code: string; label: string } }
    }
    const rawStates = statesResponse?.states || []
    if (rawStates.length === 0) {
      return { effectiveStages: [], possessionBranchState: null as null | { code: string; label: string } }
    }

    const P = WORKFLOW_STATES.POSSESSION
    const isNonLinear = (s: { state_code: string }) => {
      const code = s.state_code
      const lower = code.toLowerCase()
      if (code === P.INCOMPLETE || code === P.REJECTED || code === 'RETURNED' || code === 'SUPERSEDED') return true
      if (lower.includes('reject') || lower.includes('limitbreach') || lower.includes('superseded')) return true
      return false
    }

    const currentRaw = rawStates.find((s) => s.state_code === resolvedCurrentState)
    const isPossessionBranch =
      resolvedCurrentState === P.INCOMPLETE ||
      (resolvedCurrentState === P.REJECTED && !currentRaw?.is_terminal)

    if (isPossessionBranch) {
      const linearOnly = rawStates.filter((s) => !isNonLinear(s))
      const spine = linearOnly.length > 0 ? linearOnly : rawStates
      const capturedIdx = spine.findIndex((s) => s.state_code === P.CAPTURED)
      const anchorIdx = capturedIdx >= 0 ? capturedIdx : Math.floor((spine.length - 1) / 2)

      return {
        effectiveStages: spine.map((s, idx) => ({
          code: s.state_code,
          label: s.label || s.state_code,
          status: (idx < anchorIdx ? 'done' : idx === anchorIdx ? 'current' : 'pending') as 'done' | 'current' | 'pending',
        })),
        possessionBranchState: {
          code: resolvedCurrentState,
          label: currentRaw?.label || resolvedCurrentState,
        },
      }
    }

    // Progressive staircase: exclude branch / terminal failure states unless current state matches
    const filtered = rawStates.filter((s) => {
      if (s.state_code === resolvedCurrentState) return true
      return !isNonLinear(s)
    })

    const currIdx = filtered.findIndex((s) => s.state_code === resolvedCurrentState)
    const effectiveCurrIdx = currIdx >= 0 ? currIdx : 0

    return {
      effectiveStages: filtered.map((s, idx) => {
        let status: 'done' | 'current' | 'pending' = 'pending'
        if (idx < effectiveCurrIdx) status = 'done'
        else if (idx === effectiveCurrIdx) status = 'current'
        return {
          code: s.state_code,
          label: s.label || s.state_code,
          status,
        }
      }),
      possessionBranchState: null as null | { code: string; label: string },
    }
  }, [stages, statesResponse?.states, resolvedCurrentState])

  const effectiveProcessId = processId || headerResponse?.data?.processId
  const candidateFlowCode = flowCode || headerResponse?.data?.flowCode || ''
  const effectiveFlowCode =
    candidateFlowCode &&
    candidateFlowCode !== MODULE_CODES.LAND_SCHEDULE &&
    !(
      candidateFlowCode === moduleCode &&
      (candidateFlowCode === MODULE_CODES.LAND_SCHEDULE ||
        candidateFlowCode === MODULE_CODES.COMPENSATION_PAYROLL)
    )
      ? candidateFlowCode
      : ''

  const queryParams = new URLSearchParams()
  if (effectiveProcessId) queryParams.set('processId', effectiveProcessId)
  if (effectiveEntityType) queryParams.set('entityType', effectiveEntityType)
  if (effectiveEntityId) queryParams.set('entityId', effectiveEntityId)
  if (effectiveFlowCode) queryParams.set('flowCode', effectiveFlowCode)

  // Query audit history supporting both spine and module endpoints
  const { data, isLoading, isError, error } = useQuery<{
    history: any[]
    parallelTasks?: ParallelReviewTask[]
  }>({
    queryKey: ['workflow-history', effectiveProcessId, effectiveEntityType, effectiveEntityId, effectiveFlowCode],
    queryFn: async () => {
      // 1. Try spine endpoint first if processId or (entityType and entityId) is set
      if (effectiveProcessId || (effectiveEntityType && effectiveEntityId)) {
        try {
          const res = await fetch(`/api/workflow/spine/history?${queryParams.toString()}`)
          if (res.ok) {
            const json = await res.json()
            const items = json.data || json.history || []
            return {
              history: items,
              parallelTasks: json.parallelTasks || [],
            }
          }
        } catch {
          // Fall through to module endpoint
        }
      }

      // 2. Fall back to module history endpoint
      if (effectiveModule && effectiveEntityId) {
        const res = await fetch(`/api/workflow/${effectiveModule}/${effectiveEntityId}/history`)
        if (res.ok) {
          const json = await res.json()
          return {
            history: json.history || json.data || [],
            parallelTasks: json.parallelTasks || [],
          }
        }
      }

      return { history: [], parallelTasks: [] }
    },
    enabled: Boolean(effectiveProcessId || (effectiveEntityType && effectiveEntityId) || (effectiveModule && effectiveEntityId)),
    staleTime: 10 * 1000,
  })

  const rawItems = data?.history || []
  const parallelTasks = data?.parallelTasks || []

  // Normalize items to unified schema
  const normalizedItems: WorkflowActionHistoryItem[] = useMemo(() => {
    return rawItems.map((item: any, idx: number) => {
      const meta = item.meta ? (typeof item.meta === 'string' ? JSON.parse(item.meta) : item.meta) : null
      const fromState = item.fromState || item.from_state || ''
      const toState = item.toState || item.to_state || ''
      const action = item.action || 'STAGE_TRANSITION'
      const actorName = item.actorName || item.user?.name || item.user_name_label || (item.actorId ? `User #${item.actorId}` : 'Authorized Officer')
      const actorEmail = item.actorEmail || item.user?.email
      const actorRole = meta?.targetRole || meta?.actorRole || item.user?.designation || item.user_role_label || 'Officer'
      const justification = item.justification || item.comments || ''
      const recommendation = item.recommendation || (typeof item.recommendations_json === 'string' ? item.recommendations_json : null)
      const createdAt = item.createdAt || item.entry_ts || new Date()
      const rawAtts = item.attachments || meta?.attachments || []
      const supportingFileId = meta?.supportingFileId
      const itemAttachments: Array<{ id: string; file_id?: string; original_name: string; fileSizeKb?: number; status?: string }> = [
        ...(Array.isArray(rawAtts)
          ? rawAtts.map((a: any) => ({
              id: String(a.fileId || a.file_id || a.id),
              file_id: String(a.file_id || a.fileId || a.id),
              original_name: a.fileName || a.file_name || a.original_name || a.file_record?.original_name || 'Supporting Document',
              fileSizeKb: a.fileSizeKb || a.file_size_kb,
              status: 'ACTIVE',
            }))
          : []),
        ...(supportingFileId && !rawAtts.some((a: any) => (a.fileId || a.file_id || a.id) === supportingFileId)
          ? [{
              id: String(supportingFileId),
              file_id: String(supportingFileId),
              original_name: meta?.fileName || 'Supporting Document',
              status: 'ACTIVE',
            }]
          : []),
        ...(item.attachment && !rawAtts.some((a: any) => a.id === item.attachment.id) ? [item.attachment] : []),
      ]
      const primaryAttachment = itemAttachments[0] || null

      const tasksCompleted: WorkflowTaskCompletedItem[] = [
        ...(Array.isArray(item.tasksCompleted)
          ? item.tasksCompleted
          : Array.isArray(item.tasks_completed)
          ? item.tasks_completed
          : Array.isArray(meta?.tasks_completed)
          ? meta.tasks_completed
          : Array.isArray(meta?.tasksCompleted)
          ? meta.tasksCompleted
          : []),
      ]

      return {
        id: String(item.id || item.wah_id || idx),
        processId: item.processId || item.process_id,
        action,
        fromState,
        toState,
        actorId: item.actorId || item.actor_id || item.user_id,
        actorName,
        actorEmail,
        actorRole,
        justification,
        recommendation,
        inReplyTo: item.inReplyTo || item.in_reply_to,
        meta,
        tasksCompleted,
        createdAt,
        attachment: primaryAttachment,
        attachments: itemAttachments,
      }
    })
  }, [rawItems])

  // Sort history items: default 'desc' ensures latest action by user timeline shows first, then previous below
  const sortedItems = useMemo(() => {
    const items = [...normalizedItems]
    return items.sort((a, b) => {
      const timeA = new Date(a.createdAt).getTime()
      const timeB = new Date(b.createdAt).getTime()
      return sortOrder === 'asc' ? timeA - timeB : timeB - timeA
    })
  }, [normalizedItems, sortOrder])

  // Auto-expand the latest 2 audit events for quick reading (run once when data arrives)
  const autoExpandedRef = React.useRef(false)
  React.useEffect(() => {
    if (autoExpandedRef.current) return
    if (sortedItems.length === 0) return
    autoExpandedRef.current = true
    const ids = sortedItems.slice(0, 2).map((i) => String(i.id))
    setExpandedEvents(new Set(ids))
  }, [sortedItems])

  // Group history items by date in sorted order
  const groupedHistory = useMemo(() => {
    return sortedItems.reduce((acc, item) => {
      const header = formatDateHeader(item.createdAt)
      if (!acc[header]) acc[header] = []
      acc[header].push(item)
      return acc
    }, {} as Record<string, WorkflowActionHistoryItem[]>)
  }, [sortedItems])

  // All hooks must be called unconditionally above before any early returns (Rules of Hooks)
  if (isLoading) {
    return (
      <div className={cn('rounded-xl border border-border/80 bg-card p-6 space-y-4 shadow-sm', className)}>
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin text-primary" />
          <span>{t('loading_timeline', 'Loading immutable workflow audit history...')}</span>
        </div>
        <Skeleton className="h-6 w-1/3" />
        <Skeleton className="h-12 w-full" />
        <Skeleton className="h-20 w-full" />
      </div>
    )
  }

  if (isError) {
    return (
      <div className={cn('rounded-xl border border-destructive/30 bg-destructive-soft p-4 text-xs text-destructive-soft-foreground flex items-center gap-2', className)}>
        <AlertCircle className="h-4 w-4 shrink-0 text-destructive" />
        <span>{(error as Error)?.message || t('history_error', 'Failed to load workflow history')}</span>
      </div>
    )
  }

  const currentIndex = Math.max(effectiveStages.findIndex((s: any) => s.status === 'current'), 0)
  const currentStageObj = effectiveStages[currentIndex]
  const pendingActions = snapshot?.currentAssignment?.pendingActions || []
  const availableTransitions = snapshot?.availableTransitions || []

    const getActionConfig = (action: string) => {
    const act = (action || '').toUpperCase()
    if (act === 'DOSSIER_SEALED') {
      return {
        icon: Lock,
        iconClass: 'text-info-600 dark:text-info-400 bg-info-soft dark:bg-info-strong/40 border-info-soft/30',
                badgeClass: 'bg-info-soft/15 text-info-soft-foreground dark:text-info-soft border-info-soft/30',
        label: t('action_dossier_sealed', 'Dossier Sealed'),
      }
    }
    if (act.includes('INCOMPLETE') && !act.includes('RE_CAPTURE')) {
      return {
        icon: AlertTriangle,
        iconClass: 'text-warning-600 dark:text-warning-400 bg-warning-50 dark:bg-warning-950/40 border-warning-500/30',
        badgeClass: 'bg-warning-500/15 text-warning-700 dark:text-warning-300 border-warning-500/30',
        label: t('action_flagged_incomplete', 'Flagged Incomplete'),
      }
    }
    if (act.includes('REJECT') && !act.includes('RE_CAPTURE')) {
      return {
        icon: AlertTriangle,
        iconClass: 'text-destructive-600 dark:text-destructive-400 bg-destructive-50 dark:bg-destructive-950/40 border-destructive-500/30',
        badgeClass: 'bg-destructive-500/15 text-destructive-700 dark:text-destructive-300 border-destructive-500/30',
        label: t('action_rejected', 'Stage Rejected'),
      }
    }
    if (act === 'RETURN') {
      return {
        icon: Undo2,
        iconClass: 'text-warning-600 dark:text-warning-400 bg-warning-50 dark:bg-warning-950/40 border-warning-500/30',
        badgeClass: 'bg-warning-500/15 text-warning-700 dark:text-warning-300 border-warning-500/30',
        label: t('action_returned', 'Stage Returned'),
      }
    }
    if (act.includes('REVIEW') || act === 'ADVISORY_RESPONSE') {
      return {
        icon: Shield,
        iconClass: 'text-brand dark:text-brand-foreground-strong bg-brand-soft dark:bg-brand-foreground-strong/40 border-brand-soft-ring/30',
                badgeClass: 'bg-brand-soft/15 text-brand-soft-foreground dark:text-brand-soft border-brand-soft-ring/30',
        label: act === 'REQUEST_REVIEW' ? t('action_advisory_request', 'Advisory Review') : t('action_advisory_response', 'Advisory Response'),
      }
    }
    return {
      icon: CheckCircle2,
      iconClass: 'text-success-600 dark:text-success-400 bg-success-50 dark:bg-success-950/40 border-success-500/30',
      badgeClass: 'bg-success-500/15 text-success-700 dark:text-success-300 border-success-500/30',
      label: act.replace(/_/g, ' '),
    }
  }

  return (
    <div className={cn('rounded-xl border border-border/80 bg-card shadow-sm transition-all duration-200 overflow-hidden', className)}>
      {/* Header Bar */}
      <div
        onClick={() => setIsOpen(!isOpen)}
        className="flex items-center justify-between p-3.5 bg-muted/70 hover:bg-muted/80 dark:bg-muted/60 dark:hover:bg-muted cursor-pointer transition-colors select-none border-b border-border/60"
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault()
            setIsOpen(!isOpen)
          }
        }}
        aria-expanded={isOpen}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-info-soft text-info-soft-foreground dark:bg-info-soft dark:text-info-soft-foreground">
            <Clock className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-sm font-bold text-foreground truncate">
                {t('timeline_title', 'Workflow Progression & Audit Trail')}
              </span>
              {effectiveModule && (
                <Badge variant="outline" className="text-xs font-mono bg-background">
                  {effectiveModule}
                </Badge>
              )}
            </div>
            <p className="text-xs text-muted-foreground truncate">
              {normalizedItems.length} {normalizedItems.length === 1 ? t('event_singular', 'Action Event') : t('event_plural', 'Action Events')} &bull; {pendingActions.length} Pending
            </p>
          </div>
        </div>

        <span
          className="flex h-7 w-7 shrink-0 items-center justify-center text-muted-foreground"
          aria-hidden="true"
        >
          {isOpen ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
        </span>
      </div>

      {isOpen && (
        <div className="p-4 space-y-6 animate-in fade-in-50 duration-200" style={{ maxHeight, overflowY: 'auto' }}>
          {/* Executive Workflow Stage Progression Stepper Track (optional; canonical layout uses StageProgressLine per DEC-40) */}
          {showStepper && effectiveStages.length > 0 && (
            <div className="p-4 rounded-xl border border-border/80 bg-card shadow-xs space-y-4">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <div className="flex items-center gap-2">
                  <Route className="h-4 w-4 text-primary" aria-hidden="true" />
                  <span className="text-xs font-bold uppercase tracking-wider text-foreground">
                    {t('stage_progression', 'Workflow Stage Progression')}
                  </span>
                </div>
                {possessionBranchState ? (
                  <Badge
                    variant="outline"
                    className={cn(
                      'font-mono text-xs font-semibold border',
                      possessionBranchState.code === WORKFLOW_STATES.POSSESSION.REJECTED
                        ? 'border-destructive-500/40 bg-destructive-50 text-destructive-700 dark:bg-destructive-950/40 dark:text-destructive-300'
                        : 'border-warning-500/40 bg-warning-50 text-warning-700 dark:bg-warning-950/40 dark:text-warning-300'
                    )}
                  >
                    {possessionBranchState.label}
                  </Badge>
                ) : (
                  <Badge
                    variant="secondary"
                    className="font-mono text-xs font-semibold border border-primary/20 bg-primary/5 text-primary"
                  >
                    {t('stage_counter', {
                      current: currentIndex + 1,
                      total: effectiveStages.length,
                      label: currentStageObj?.label || 'Drafting',
                      defaultValue: `Stage ${currentIndex + 1} of ${effectiveStages.length}: ${currentStageObj?.label || 'Drafting'}`,
                    })}
                  </Badge>
                )}
              </div>

              {/* Numbered Stepper Track */}
              <div className="relative flex items-center justify-between px-2 pt-1 pb-2 overflow-x-auto min-w-0">
                <div className="absolute left-6 right-6 top-4 h-1 bg-muted rounded-full -z-0" />
                <div
                  className="absolute left-6 top-4 h-1 bg-primary rounded-full transition-all duration-500 -z-0"
                  style={{
                    width: `${(currentIndex / Math.max(effectiveStages.length - 1, 1)) * 100}%`,
                  }}
                />

                {effectiveStages.map((step: any, idx: number) => {
                  const isDone = step.status === 'done'
                  const isCurrent = step.status === 'current'
                  const stepNum = idx + 1

                  return (
                    <div key={`${step.code || idx}-${idx}`} className="flex flex-col items-center relative z-10 group shrink-0 min-w-[50px]">
                      <div
                        className={cn(
                          'flex h-7 w-7 items-center justify-center rounded-full text-xs font-bold transition-all duration-300 shadow-xs cursor-pointer',
                          isDone && 'bg-primary text-primary-foreground ring-2 ring-primary/40',
                          isCurrent && 'bg-primary text-primary-foreground ring-4 ring-primary/20 scale-110 shadow-md font-extrabold',
                          !isDone && !isCurrent && 'bg-card text-muted-foreground border border-border/80'
                        )}
                      >
                        {isDone ? <Check className="h-3.5 w-3.5 stroke-[3]" /> : stepNum}
                      </div>

                      <span
                        className={cn(
                          'mt-2 text-xs text-center truncate max-w-[65px] sm:max-w-[85px] transition-colors',
                          isCurrent && 'text-primary font-bold',
                          isDone && 'text-foreground font-medium',
                          !isDone && !isCurrent && 'text-muted-foreground'
                        )}
                        title={step.label}
                      >
                        {step.label}
                      </span>
                    </div>
                  )
                })}
              </div>
            </div>
          )}

          {/* HQ Parallel Review Clearance Status */}
          {parallelTasks.length > 0 && (
            <div className="p-3 rounded-lg bg-info-soft/70 border border-info dark:bg-info-soft/30 dark:border-info text-xs space-y-2">
              <div className="flex items-center gap-2 font-semibold text-info-soft-foreground dark:text-info-soft-foreground">
                <GitBranch className="w-3.5 h-3.5 text-info-soft-foreground" />
                HQ Parallel Vetting Clearance Status:
              </div>
              <div className="flex flex-wrap gap-2">
                {parallelTasks.map((task) => (
                  <span
                    key={task.review_task_id}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-xs font-medium ${
                      task.status === 'approved'
                        ? 'bg-success-soft text-success-soft-foreground border-success dark:bg-success-soft dark:text-success-soft-foreground'
                        : task.status === 'rejected'
                        ? 'bg-destructive-soft text-destructive-soft-foreground border-destructive/30 dark:bg-destructive-soft/40 dark:text-destructive-soft-foreground'
                        : 'bg-warning-soft text-warning-soft-foreground border-warning dark:bg-warning-soft dark:text-warning-soft-foreground'
                    }`}
                  >
                    <span className="font-semibold">{task.role.replace(/_/g, ' ')}:</span>
                    <span className="capitalize">{task.status === 'approved' ? 'Cleared' : task.status}</span>
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* Executive Vertical Timeline */}
          <div className="space-y-8">
            {/* CURRENT ACTIVE STAGE NODE */}
            <div className="space-y-3">
              <div className="flex items-center gap-2 text-xs font-bold text-info-soft-foreground dark:text-info">
                <Clock className="w-3.5 h-3.5 text-info" />
                <span>{t('active_stage', 'Active Stage')}</span>
                <span className="text-muted-foreground text-xs">&bull; {t('current', 'Current')}</span>
              </div>

              <div className="relative pl-6 space-y-3 before:absolute before:left-2 before:top-2 before:bottom-0 before:w-0.5 before:bg-info dark:before:bg-info">
                <div className="absolute -left-[3px] top-1.5 w-3 h-3 rounded-full bg-info ring-4 ring-info/20 dark:ring-info/20" />

                {/* Stage Title & Description */}
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-sm font-extrabold text-foreground">
                      {possessionBranchState
                        ? possessionBranchState.label
                        : `Stage ${currentIndex + 1}: ${currentStageObj?.label || 'Active Stage'}`}
                    </span>
                    {possessionBranchState ? (
                      <Badge
                        variant="outline"
                        className={cn(
                          'text-xs uppercase font-bold px-2 py-0.5 border',
                          possessionBranchState.code === WORKFLOW_STATES.POSSESSION.REJECTED
                            ? 'border-destructive-500/40 bg-destructive-50 text-destructive-700 dark:bg-destructive-950/40 dark:text-destructive-300'
                            : 'border-warning-500/40 bg-warning-50 text-warning-700 dark:bg-warning-950/40 dark:text-warning-300'
                        )}
                      >
                        {possessionBranchState.code === WORKFLOW_STATES.POSSESSION.REJECTED
                          ? t('action_rejected', 'Stage Rejected')
                          : t('action_flagged_incomplete', 'Flagged Incomplete')}
                      </Badge>
                    ) : (
                      <Badge variant="default" className="bg-info-solid text-info-foreground text-xs uppercase font-bold px-2 py-0.5">
                        {t('current_stage', 'Current Stage')}
                      </Badge>
                    )}
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {currentStageObj?.description || 'Tasks, signatures and clearances for this stage are tracked below.'}
                  </p>
                </div>

                {/* Assigned Official Profile */}
                <div className="p-2.5 rounded-lg bg-muted border border-border dark:bg-muted/80 dark:border-border text-xs flex items-center gap-2.5">
                  <span className="text-muted-foreground font-medium">{t('assigned_official_role', 'Assigned Official / Role:')}</span>
                  <UserInfoBadge
                    user={snapshot?.assignments?.[currentIndex]?.assignedUser || snapshot?.assignments?.[0]?.assignedUser}
                    role={snapshot?.assignments?.[currentIndex]?.assignedRole || userRole}
                  />
                </div>

                {/* Pending / Completed Work List */}
                <div className="space-y-2 pt-1">
                  <div className="text-xs font-bold text-foreground flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-brand" />
                    <span>{t('pending_work_items', 'Pending Work & Action Items')} ({pendingActions.length})</span>
                  </div>

                  {pendingActions.length === 0 ? (
                    <div className="p-3 rounded-lg bg-success-soft text-success-soft-foreground border border-success text-xs flex items-center gap-2">
                      <CheckCircle2 className="w-4 h-4 text-success shrink-0" />
                      <span>{t('all_prereqs_complete', 'All active stage prerequisites complete! You may execute available workflow transitions.')}</span>
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {pendingActions.map((pending: any) => {
                        const isPlot = pending.code === 'ADD_PLOT_SCHEDULE'
                        const isChecklist = pending.code === 'INITIAL_CHECKLIST'
                        const targetTab = pending.metadata?.targetTab || (isPlot ? 'plots' : 'checklist')
                        const isDone = pending.status === 'COMPLETED'

                        return (
                          <div
                            key={pending.id}
                            className={cn(
                              'p-3 rounded-lg border flex items-center justify-between gap-3 text-xs transition-colors',
                              isDone
                                ? 'bg-success-soft/60 border-success text-success-soft-foreground'
                                : 'bg-card border-border hover:border-muted-foreground/40'
                            )}
                          >
                            <div className="space-y-0.5 min-w-0">
                              <div className="font-semibold text-foreground flex items-center gap-2">
                                {isDone ? (
                                  <Badge className="bg-brand text-white text-xs font-bold px-1.5 py-0.2">
                                    ✓ COMPLETED
                                  </Badge>
                                ) : (
                                  <Badge variant="outline" className="bg-warning-soft text-warning-soft-foreground border-warning text-xs font-bold px-1.5 py-0.2">
                                    PENDING
                                  </Badge>
                                )}
                                <span className="truncate">{pending.label}</span>
                              </div>
                              {pending.description && (
                                <p className="text-xs text-muted-foreground line-clamp-1">{pending.description}</p>
                              )}
                            </div>

                            {!isDone && onSelectTab && (
                              <Button
                                size="sm"
                                variant="outline"
                                className="h-7 text-xs px-2.5 shrink-0 bg-primary/5 hover:bg-primary/10 text-primary border-primary/20"
                                onClick={() => onSelectTab(targetTab)}
                              >
                                {isPlot ? 'Add Plots' : isChecklist ? 'View Rules' : 'Open Workspace'}
                              </Button>
                            )}
                          </div>
                        )
                      })}
                    </div>
                  )}
                </div>

                {/* Available Transition Action Buttons */}
                {availableTransitions.length > 0 && (
                  <div className="pt-2">
                    <div className="text-xs font-bold text-foreground mb-2 flex items-center gap-1.5">
                      <ArrowRight className="w-3.5 h-3.5 text-success" />
                      {t('available_transition_actions', 'Available Workflow Transition Actions')}
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {availableTransitions.map((t: any) => (
                        <Button
                          key={t.transitionId || t.name}
                          size="sm"
                          className="bg-brand hover:bg-brand/90 text-white font-semibold text-xs h-9 px-3 shadow-xs gap-1.5"
                          onClick={() => onExecuteTransition && onExecuteTransition(t)}
                        >
                          <ArrowRight className="w-3.5 h-3.5" />
                          {t.name}
                        </Button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* COMPLETED HISTORY NODES BY DATE */}
                        {Object.keys(groupedHistory).length > 0 && (
                          <div className="space-y-6 pt-4 border-t border-border/60">
                            <div className="flex items-center justify-between flex-wrap gap-2">
                              <h4 className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-2">
                                <FileCheck className="h-3.5 w-3.5 text-primary" />
                                <span>{t('audit_trail_heading', 'Immutable Action Audit Trail')}</span>
                              </h4>
                              <Badge variant="outline" className="text-xs font-mono shrink-0">
                                {normalizedItems.length} {normalizedItems.length === 1 ? t('event_singular', 'event') : t('event_plural', 'events')}
                              </Badge>
                            </div>

                            {Object.entries(groupedHistory).map(([dateGroup, items]) => (
                              <div key={dateGroup} className="space-y-3">
                                {/* Date Header */}
                                <div className="flex items-center gap-2 text-xs font-bold text-foreground dark:text-muted-foreground uppercase tracking-wider font-mono flex-wrap">
                                  <Clock className="w-3.5 h-3.5 text-muted-foreground shrink-0" />
                                  <span>{dateGroup}</span>
                                </div>

                                <div className="space-y-5">
                                  {items.map((item) => {
                                    const config = getActionConfig(item.action)
                                    const Icon = config.icon
                                    const formattedTime = formatTimeLabel(item.createdAt)
                                    const isDossierSealed = item.action.toUpperCase() === 'DOSSIER_SEALED'
                                    const manifestHash = item.meta?.manifestSha256 || item.meta?.sha256 || item.meta?.fingerprint
                                    const supportingFileId = item.attachment?.id || item.meta?.supportingFileId || item.meta?.fileId
                                    const dossierFileId = item.meta?.dossierFileId || supportingFileId
                                    const initials = getInitials(item.actorName)

                                    return (
                                      <div key={item.id} className="relative space-y-2.5 group">
                                        {/* Stepper node circle - responsive positioning */}
                                        <div
                                          className={cn(
                                            'absolute left-0 top-0.5 flex h-6 w-6 items-center justify-center rounded-full border shadow-xs transition-transform group-hover:scale-110 sm:left-[-30px] sm:w-8 sm:h-8',
                                            config.iconClass
                                          )}
                                        >
                                          <Icon className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
                                        </div>

                                        {/* Event Content - responsive layout */}
                                        <div className="sm:pl-10 space-y-2">
                                          {/* Event Header: Action badge, transitions, timestamps */}
                                          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                                            <div className="flex flex-wrap items-center gap-2">
                                              <Badge variant="outline" className={cn('text-xs font-semibold border', config.badgeClass)}>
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

                                            <div className="flex items-center gap-2 text-xs font-mono text-muted-foreground flex-wrap">
                                              <span title={new Date(item.createdAt).toLocaleString()}>
                                                {formattedTime || formatDate(item.createdAt)}
                                              </span>
                                              <span>&bull;</span>
                                              <span>{timeAgo(item.createdAt)}</span>
                                            </div>
                                          </div>

                                          {/* Officer Profile Badge */}
                                          <div className="p-2 rounded-lg bg-muted/30 border border-border/50 text-xs flex items-center justify-between flex-wrap gap-2">
                                            <div className="flex items-center gap-2 flex-wrap">
                                              <Avatar className="h-6 w-6 shrink-0">
                                                <AvatarFallback className="text-xs font-bold bg-info-soft text-info-soft-foreground">
                                                  {initials}
                                                </AvatarFallback>
                                              </Avatar>
                                              <span className="font-semibold text-foreground truncate">{item.actorName}</span>
                                              {item.actorRole && (
                                                <Badge variant="secondary" className="text-xs py-0 px-1.5 font-normal shrink-0">
                                                  {item.actorRole}
                                                </Badge>
                                              )}
                                              {item.actorEmail && (
                                                <span className="text-xs text-muted-foreground opacity-75 truncate">
                                                  ({item.actorEmail})
                                                </span>
                                              )}
                                            </div>
                                            {(() => {
                                              const act = (item.action || '').toUpperCase()
                                              const isRejected = act.includes('REJECT') && !act.includes('RE_CAPTURE')
                                              const isReturned = act === 'RETURN'
                                              const isIncomplete = act.includes('INCOMPLETE') && !act.includes('RE_CAPTURE')
                                              if (isRejected) {
                                                return (
                                                  <Badge variant="outline" className="text-xs font-semibold text-destructive-soft-foreground bg-destructive-soft border-destructive shrink-0">
                                                    {t('action_rejected', 'Rejected')}
                                                  </Badge>
                                                )
                                              }
                                              if (isReturned) {
                                                return (
                                                  <Badge variant="outline" className="text-xs font-semibold text-warning-soft-foreground bg-warning-soft border-warning shrink-0">
                                                    {t('action_returned', 'Returned')}
                                                  </Badge>
                                                )
                                              }
                                              if (isIncomplete) {
                                                return (
                                                  <Badge variant="outline" className="text-xs font-semibold text-warning-soft-foreground bg-warning-soft border-warning shrink-0">
                                                    {t('action_flagged_incomplete', 'Flagged Incomplete')}
                                                  </Badge>
                                                )
                                              }
                                              return (
                                                <Badge variant="outline" className="text-xs font-semibold text-success-soft-foreground bg-success-soft border-success shrink-0">
                                                  {t('completed', 'Completed')}
                                                </Badge>
                                              )
                                            })()}
                                          </div>

                                          {/* Expand/collapse toggle for detail */}
                                          <button
                                            type="button"
                                            onClick={() => {
                                              const id = String(item.id)
                                              setExpandedEvents((prev) => {
                                                const next = new Set(prev)
                                                if (next.has(id)) next.delete(id)
                                                else next.add(id)
                                                return next
                                              })
                                            }}
                                            className="text-xs text-primary hover:underline flex items-center gap-1"
                                          >
                                            {expandedEvents.has(String(item.id))
                                              ? t('show_less', 'Show less')
                                              : t('show_details', 'Show details')}
                                          </button>

                                          {/* Meta chips row */}
                                          <div className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                                            {item.tasksCompleted && item.tasksCompleted.length > 0 && (
                                              <Badge variant="outline" className="text-xs py-0 px-1.5 font-mono">
                                                {item.tasksCompleted.length} {t('tasks', 'tasks')}
                                              </Badge>
                                            )}
                                            {item.attachments && item.attachments.length > 0 && (
                                              <Badge variant="outline" className="text-xs py-0 px-1.5 font-mono">
                                                {item.attachments.length} {t('attachments', 'attachments')}
                                              </Badge>
                                            )}
                                            {item.justification && (
                                              <Badge variant="outline" className="text-xs py-0 px-1.5 font-mono">
                                                {t('has_justification', 'remarks')}
                                              </Badge>
                                            )}
                                          </div>

                                          {expandedEvents.has(String(item.id)) && (
                                            <>
                                              {/* Specific Tasks & Clearances Completed during this Review Stage */}
                                              {item.tasksCompleted && item.tasksCompleted.length > 0 && (
                                                <ActionCompletedTasksList
                                              tasks={item.tasksCompleted}
                                              t={t}
                                              onDownloadFile={onDownloadFile}
                                            />
                                          )}

                                          {/* Mandatory Justification / Review Remarks (BR-29) */}
                                          {item.justification && (
                                            <div className="p-3 rounded-lg border bg-muted/20 text-xs space-y-1">
                                              <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-muted-foreground">
                                                <MessageSquare className="h-3 w-3 text-primary" />
                                                <span>{t('justification_heading', 'Statutory Justification / Remarks')}</span>
                                              </div>
                                              <p className="text-foreground whitespace-pre-wrap leading-relaxed font-sans pl-4">
                                                &ldquo;{item.justification}&rdquo;
                                              </p>
                                            </div>
                                          )}

                                          {/* Optional Recommendation */}
                                          {item.recommendation && (
                                            <div className="p-2.5 rounded-lg border border-primary/20 bg-primary/5 text-xs text-muted-foreground space-y-0.5">
                                              <span className="text-xs font-bold uppercase tracking-wider text-primary block">
                                                {t('recommendation_heading', 'Advisory Recommendation')}
                                              </span>
                                              <p className="text-foreground">{item.recommendation}</p>
                                            </div>
                                          )}

                                          {/* Cryptographic Dossier Sealed Card */}
                                          {isDossierSealed && (
                                            <div className="p-3.5 rounded-xl border border-info-soft/30 bg-info-soft/5 text-xs space-y-2.5">
                                              <div className="flex items-center justify-between gap-2 flex-wrap">
                                                <div className="flex items-center gap-2">
                                                  <Lock className="h-4 w-4 text-info-600 dark:text-info-400" />
                                                  <span className="font-bold text-info-strong dark:text-info-soft">
                                                    {t('dossier_seal_certified', 'Case Dossier Sealed')}
                                                  </span>
                                                </div>
                                                {manifestHash && (
                                                  <Badge variant="outline" className="font-mono text-xs bg-background border-info-soft/30 text-info-strong dark:text-info-soft shrink-0">
                                                    SHA-256: {String(manifestHash).slice(0, 16)}...
                                                  </Badge>
                                                )}
                                              </div>

                                              <p className="text-xs text-muted-foreground">
                                                {t(
                                                  'dossier_seal_info',
                                                  'Case docket, statutory schedules, signed instruments, and inspection logs permanently locked and cryptographically attested.'
                                                )}
                                              </p>

                                              {dossierFileId && (
                                                <Button
                                                  size="sm"
                                                  variant="outline"
                                                  className="h-7 text-xs gap-1.5 text-info-soft-foreground dark:text-info-soft border-info-soft/30 hover:bg-info-soft/10"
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

                                          {/* Supporting Document Attachments */}
                                          {!isDossierSealed && (Boolean(item.attachments?.length) || Boolean(supportingFileId)) && (
                                            <div className="pt-1 border-t border-border/40 space-y-1.5">
                                              <span className="text-xs text-muted-foreground font-semibold flex items-center gap-1 uppercase tracking-wider">
                                                <Paperclip className="h-3 w-3 text-primary" />
                                                <span>{t('supporting_attachments', 'Supporting Documents')}:</span>
                                              </span>
                                              <div className="flex flex-wrap items-center gap-1.5">
                                                {(item.attachments && item.attachments.length > 0
                                                  ? item.attachments
                                                  : supportingFileId
                                                  ? [{ id: String(supportingFileId), original_name: item.attachment?.original_name || 'Document' }]
                                                  : []
                                                ).map((att, attIdx) => (
                                                  <div
                                                    key={attIdx}
                                                    className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-muted/50 hover:bg-muted text-xs font-medium text-foreground border border-border/70 transition-all shadow-2xs group"
                                                  >
                                                    <FileText className="h-3.5 w-3.5 text-primary shrink-0" />
                                                    <span className="truncate max-w-[160px] sm:max-w-[240px] font-mono text-xs" title={att.original_name}>
                                                      {att.original_name}
                                                    </span>
                                                    {att.fileSizeKb && (
                                                      <span className="text-xs text-muted-foreground shrink-0">
                                                        ({att.fileSizeKb} KB)
                                                      </span>
                                                    )}
                                                    <div className="flex items-center gap-1 ml-1.5 pl-1.5 border-l border-border/60 shrink-0">
                                                      <a
                                                        href={`/api/files/${att.id}/download?preview=true`}
                                                        target="_blank"
                                                        rel="noreferrer"
                                                        className="p-0.5 text-muted-foreground hover:text-primary transition-colors"
                                                        title={t('preview_document', 'Preview in new tab')}
                                                        aria-label={t('preview_document', 'Preview in new tab')}
                                                      >
                                                        <Eye className="h-3.5 w-3.5" />
                                                      </a>
                                                      <button
                                                        type="button"
                                                        onClick={() => {
                                                          if (onDownloadFile) {
                                                            onDownloadFile(String(att.id))
                                                          } else {
                                                            window.open(`/api/files/${att.id}/download`, '_blank')
                                                          }
                                                        }}
                                                        className="p-0.5 text-muted-foreground hover:text-primary transition-colors"
                                                        title={t('download_document', 'Download')}
                                                        aria-label={t('download_document', 'Download')}
                                                      >
                                                        <Download className="h-3.5 w-3.5" />
                                                      </button>
                                                    </div>
                                                  </div>
                                                ))}
                                              </div>
                                            </div>
                                          )}
                                            </>
                                          )}
                                        </div>
                                      </div>
                                    )
                                  })}
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
          </div>
        </div>
      )}
    </div>
  )
}

export default UnifiedWorkflowTimeline
