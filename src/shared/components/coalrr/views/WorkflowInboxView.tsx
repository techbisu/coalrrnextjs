'use client'

import * as React from 'react'
import { useRouter } from 'next/navigation'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  Inbox,
  Clock,
  CheckCircle2,
  AlertTriangle,
  FileCheck,
  ShieldCheck,
  PenTool,
  ListChecks,
  ExternalLink,
  Search,
  RefreshCw,
  SlidersHorizontal,
  ChevronLeft,
  ChevronRight,
  Radio,
  Lock,
  ArrowRight,
  Sparkles,
} from 'lucide-react'
import { Badge } from '@/shared/components/ui/badge'
import { Button } from '@/shared/components/ui/button'
import { Input } from '@/shared/components/ui/input'
import { routes } from '@/lib/url/UrlService'
import { timeAgo } from '@/lib/utils/formatters'
import { useAuth } from '@/authorization/providers/AuthProvider'
import { usePermission } from '@/core/authorization/hooks/usePermission'
import { useRole } from '@/core/authorization/hooks/useRole'
import { useUiState } from '@/providers/UiStateProvider'
import { useAppTranslation } from '@/localization/hooks/useAppTranslation'
import type {
  WorkflowTaskItemDto,
  InboxStatsDto,
} from '@/domain/repositories/IWorkflowTaskRepository'
import {
  ReviewDecisionDialog,
  ChecklistActionDrawer,
} from '@/shared/components/coalrr'
import { ReviewAdvisoryTaskCard } from '@/shared/components/coalrr/workflow/ReviewAdvisoryTaskCard'
import { CHECKABLE_ENTITY_TYPES, normalizeCheckableEntityType } from '@/core/config/module-codes.config'

interface WorkflowInboxResponse {
  ok: boolean
  data: {
    items: WorkflowTaskItemDto[]
    total: number
    page: number
    pageSize: number
    totalPages: number
    stats: InboxStatsDto
  }
}

type ScopeType = 'my' | 'all'
type StatusTab = 'PENDING' | 'COMPLETED' | 'ALL'
type TaskTypeFilter = 'ALL' | 'SIGNATURE' | 'CHECKLIST' | 'REVIEW' | 'APPROVAL' | 'DATA_ENTRY'

export function WorkflowInboxView() {
  const t = useAppTranslation('workflow_inbox')
  const router = useRouter()
  const queryClient = useQueryClient()
  const { user } = useAuth()
  const { hasPermission } = usePermission()
  const { hasAnyRole } = useRole()
  const { selectPayroll, selectSchedule, setView } = useUiState()

  // Filter state
  const [scope, setScope] = React.useState<ScopeType>('my')
  const [statusTab, setStatusTab] = React.useState<StatusTab>('PENDING')
  const [taskTypeFilter, setTaskTypeFilter] = React.useState<TaskTypeFilter>('ALL')
  const [searchInput, setSearchInput] = React.useState('')
  const [debouncedSearch, setDebouncedSearch] = React.useState('')
  const [page, setPage] = React.useState(1)
  const [pageSize, setPageSize] = React.useState(10)
  const [sortBy, setSortBy] = React.useState<'entry_ts' | 'due_at' | 'task_label'>('entry_ts')
  const [sortOrder, setSortOrder] = React.useState<'asc' | 'desc'>('desc')

  // Real-time SSE State
  const [isSseConnected, setIsSseConnected] = React.useState(false)

  // Modals state
  const [selectedReviewTask, setSelectedReviewTask] = React.useState<WorkflowTaskItemDto | null>(null)
  const [isReviewOpen, setIsReviewOpen] = React.useState(false)

  const [selectedChecklistTask, setSelectedChecklistTask] = React.useState<WorkflowTaskItemDto | null>(null)
  const [isChecklistOpen, setIsChecklistOpen] = React.useState(false)

  // Debounce search input
  React.useEffect(() => {
    const handler = setTimeout(() => {
      setDebouncedSearch(searchInput.trim())
      setPage(1)
    }, 300)
    return () => clearTimeout(handler)
  }, [searchInput])

  // Fetch inbox API
  const queryKey = [
    'workflow-inbox',
    scope,
    statusTab,
    taskTypeFilter,
    debouncedSearch,
    page,
    pageSize,
    sortBy,
    sortOrder,
  ]

  const fetchInbox = async (): Promise<WorkflowInboxResponse['data']> => {
    const params = new URLSearchParams()
    params.set('scope', scope)
    params.set('status', statusTab)
    if (taskTypeFilter !== 'ALL') params.set('taskType', taskTypeFilter)
    if (debouncedSearch) params.set('search', debouncedSearch)
    params.set('page', String(page))
    params.set('pageSize', String(pageSize))
    params.set('sortBy', sortBy)
    params.set('sortOrder', sortOrder)

    const res = await fetch(`/api/workflow/inbox?${params.toString()}`)
    if (!res.ok) {
      throw new Error(t('fetch_error', 'Failed to fetch workflow inbox'))
    }
    const json: WorkflowInboxResponse = await res.json()
    if (!json.ok) {
      throw new Error(t('fetch_error', 'Failed to load inbox data'))
    }
    return json.data
  }

  const { data, isLoading, isFetching, refetch } = useQuery({
    queryKey,
    queryFn: fetchInbox,
    staleTime: 1000 * 30, // 30s
  })

  // Real-time SSE listener
  React.useEffect(() => {
    let isMounted = true
    const sseUrl = '/api/workflow/realtime/stream'
    let eventSource: EventSource | null = null

    try {
      eventSource = new EventSource(sseUrl)

      eventSource.addEventListener('connected', () => {
        if (isMounted) setIsSseConnected(true)
      })

      eventSource.addEventListener('WORKFLOW_UPDATED', () => {
        if (isMounted) {
          queryClient.invalidateQueries({ queryKey: ['workflow-inbox'] })
        }
      })

      eventSource.onerror = () => {
        if (isMounted) setIsSseConnected(false)
      }
    } catch (e) {
      console.warn('[WorkflowInbox] Realtime stream initialization failed:', e)
    }

    return () => {
      isMounted = false
      if (eventSource) {
        eventSource.close()
      }
    }
  }, [queryClient])

  const stats = data?.stats
  const tasks = data?.items ?? []
  const totalItems = data?.total ?? 0
  const totalPages = data?.totalPages ?? 1

  const canViewAllScope =
    hasPermission('workflow.manage') ||
    hasPermission('workflow.view_all') ||
    hasAnyRole(['admin', 'Super Admin', 'Nodal Officer', 'General Manager'])

  // Unified Task Navigation — opens the specific entity page to complete the task in context
  const handleTaskNavigation = (task: WorkflowTaskItemDto) => {
    const proposalId = task.proposal?.proposal_id
    const entityType = task.process_instance?.entity_type
    const entityId = task.process_instance?.entity_id

    let canonicalType: string | null = null
    if (entityType) {
      try {
        canonicalType = normalizeCheckableEntityType(entityType)
      } catch {
        canonicalType = entityType
      }
    }

    // 1. Compensation & R&R Payrolls
    if (
      (canonicalType === CHECKABLE_ENTITY_TYPES.COMPENSATION_PAYROLL ||
        canonicalType === CHECKABLE_ENTITY_TYPES.RNR_PAYROLL) &&
      entityId
    ) {
      selectPayroll(entityId)
      setView('payroll-builder')
      router.push(routes.payroll.details(entityId))
      return
    }

    // 2. Claims (Form-I / Form-A)
    if (canonicalType === CHECKABLE_ENTITY_TYPES.FORM_I_CLAIM && entityId) {
      router.push(routes.claim.details(entityId))
      return
    }

    // 3. Possession
    if (canonicalType === CHECKABLE_ENTITY_TYPES.POSSESSION_RECORD) {
      if (proposalId) {
        router.push(routes.possession.details(proposalId))
        return
      }
      if (entityId) {
        router.push(routes.possession.details(entityId))
        return
      }
      router.push(routes.possession.list())
      return
    }

    // 4. Employment & Nominations
    if (
      (canonicalType === CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION ||
        canonicalType === CHECKABLE_ENTITY_TYPES.NOMINEE_POOL) &&
      entityId
    ) {
      router.push(routes.employment.details(entityId))
      return
    }

    // 5. Land Schedule
    if (canonicalType === CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE && entityId) {
      selectSchedule(entityId)
      if (proposalId) {
        router.push(routes.proposal.details(proposalId))
      } else {
        router.push(routes.proposal.list())
      }
      return
    }

    // 6. Proposal
    if (proposalId) {
      router.push(routes.proposal.details(proposalId))
      return
    }

    if (entityId) {
      router.push(routes.proposal.details(entityId))
      return
    }

    router.push(routes.proposal.list())
  }

  const handleOpenTaskAction = (task: WorkflowTaskItemDto) => {
    handleTaskNavigation(task)
  }

  // SLA Urgency calculation
  const getSlaBadge = (dueAt: string | null) => {
    if (!dueAt) {
      return (
        <Badge variant="outline" className="text-[11px] font-normal text-muted-foreground border-border/60">
          <Clock className="mr-1 h-3 w-3 opacity-60" />
          {t('sla_standard', 'Standard SLA')}
        </Badge>
      )
    }

    const dueTime = new Date(dueAt).getTime()
    const now = Date.now()
    const diffMs = dueTime - now
    const diffHours = Math.ceil(diffMs / (1000 * 60 * 60))
    const diffDays = Math.ceil(diffMs / (1000 * 60 * 60 * 24))

    if (diffMs < 0) {
      const overdueDays = Math.abs(diffDays)
      return (
        <Badge variant="destructive" className="gap-1 text-[11px] font-medium animate-pulse">
          <AlertTriangle className="h-3 w-3" />
          {overdueDays > 0 ? t('sla_overdue_days', { days: overdueDays }) : t('sla_overdue', 'Overdue')}
        </Badge>
      )
    }

    if (diffDays <= 3) {
      return (
        <Badge className="gap-1 text-[11px] font-medium bg-amber-500/15 text-amber-700 dark:text-amber-400 border border-amber-500/30">
          <Clock className="h-3 w-3" />
          {diffHours <= 24 ? t('sla_due_hours', { hours: Math.max(1, diffHours) }) : t('sla_due_days', { days: diffDays })}
        </Badge>
      )
    }

    return (
      <Badge className="gap-1 text-[11px] font-medium bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border border-emerald-500/30">
        <CheckCircle2 className="h-3 w-3" />
        {t('sla_on_track', { days: diffDays })}
      </Badge>
    )
  }

  const getTaskTypeIcon = (taskType: string) => {
    switch (taskType) {
      case 'SIGNATURE':
        return <PenTool className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
      case 'CHECKLIST':
        return <ListChecks className="h-3.5 w-3.5 text-violet-600 dark:text-violet-400" />
      case 'APPROVAL':
        return <ShieldCheck className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
      case 'REVIEW':
        return <FileCheck className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" />
      case 'DATA_ENTRY':
        return <ExternalLink className="h-3.5 w-3.5 text-cyan-600 dark:text-cyan-400" />
      default:
        return <Inbox className="h-3.5 w-3.5 text-muted-foreground" />
    }
  }

  return (
    <div className="space-y-6">
      {/* Top Header & Scope Controls */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-2xl font-bold tracking-tight text-foreground">
              {t('title', 'Workflow Inbox')}
            </h1>
            {isSseConnected ? (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-medium text-emerald-600 dark:text-emerald-400 border border-emerald-500/20">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-500 animate-ping" />
                {t('live_sync', 'Live Stream')}
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-[11px] text-muted-foreground">
                <Radio className="h-3 w-3 opacity-50" />
                {t('polling', 'Syncing')}
              </span>
            )}
          </div>
          <p className="text-sm text-muted-foreground mt-0.5">
            {t('subtitle', 'Statutory workflow tasks, digital signing, and stage gate reviews')}
          </p>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-auto">
          {/* Scope Toggle */}
          <div className="inline-flex rounded-lg border bg-muted/30 p-0.5 text-xs">
            <button
              type="button"
              onClick={() => { setScope('my'); setPage(1); }}
              className={`rounded-md px-3 py-1.5 font-medium transition-all ${
                scope === 'my'
                  ? 'bg-background text-foreground shadow-sm'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              {t('scope_my', 'Assigned to Me')}
            </button>
            <button
              type="button"
              disabled={!canViewAllScope}
              onClick={() => { setScope('all'); setPage(1); }}
              className={`rounded-md px-3 py-1.5 font-medium transition-all ${
                scope === 'all'
                  ? 'bg-background text-foreground shadow-sm'
                  : canViewAllScope
                  ? 'text-muted-foreground hover:text-foreground'
                  : 'text-muted-foreground/40 cursor-not-allowed'
              }`}
              title={!canViewAllScope ? t('scope_all_unauthorized', 'Requires supervisory permission') : undefined}
            >
              {t('scope_all', 'All Team Tasks')}
            </button>
          </div>

          <Button
            variant="outline"
            size="sm"
            onClick={() => refetch()}
            disabled={isFetching}
            className="h-8 gap-1.5 text-xs"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${isFetching ? 'animate-spin' : ''}`} />
            <span className="hidden sm:inline">{t('refresh', 'Refresh')}</span>
          </Button>
        </div>
      </div>

      {/* Top Stat Cards */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <StatCard
          label={t('stat_pending', 'Pending Tasks')}
          value={stats?.totalPending ?? 0}
          icon={Clock}
          color="amber"
          active={statusTab === 'PENDING'}
          onClick={() => { setStatusTab('PENDING'); setPage(1); }}
        />
        <StatCard
          label={t('stat_completed', 'Completed Tasks')}
          value={stats?.totalCompleted ?? 0}
          icon={CheckCircle2}
          color="emerald"
          active={statusTab === 'COMPLETED'}
          onClick={() => { setStatusTab('COMPLETED'); setPage(1); }}
        />
        <StatCard
          label={t('stat_signature', 'Signatures Required')}
          value={stats?.byType?.SIGNATURE ?? 0}
          icon={PenTool}
          color="blue"
          active={taskTypeFilter === 'SIGNATURE'}
          onClick={() => { setTaskTypeFilter(taskTypeFilter === 'SIGNATURE' ? 'ALL' : 'SIGNATURE'); setPage(1); }}
        />
        <StatCard
          label={t('stat_checklists', 'Checklists & Reviews')}
          value={(stats?.byType?.CHECKLIST ?? 0) + (stats?.byType?.REVIEW ?? 0)}
          icon={ListChecks}
          color="violet"
          active={taskTypeFilter === 'CHECKLIST' || taskTypeFilter === 'REVIEW'}
          onClick={() => { setTaskTypeFilter(taskTypeFilter === 'CHECKLIST' ? 'ALL' : 'CHECKLIST'); setPage(1); }}
        />
      </div>

      {/* Controls & Filter Bar */}
      <div className="rounded-xl border bg-card p-4 shadow-sm space-y-4">
        {/* Status Tabs and Search */}
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          {/* Status Tabs */}
          <div className="inline-flex rounded-lg border bg-muted/40 p-1 text-xs">
            <button
              type="button"
              onClick={() => { setStatusTab('PENDING'); setPage(1); }}
              className={`flex items-center gap-2 rounded-md px-3 py-1.5 font-medium transition-all ${
                statusTab === 'PENDING'
                  ? 'bg-background text-foreground shadow-sm'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              <span>{t('tab_pending', 'Pending')}</span>
              {stats?.totalPending !== undefined && (
                <span className="rounded-full bg-amber-500/20 px-1.5 py-0.2 text-[10px] font-semibold text-amber-700 dark:text-amber-300">
                  {stats.totalPending}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => { setStatusTab('COMPLETED'); setPage(1); }}
              className={`flex items-center gap-2 rounded-md px-3 py-1.5 font-medium transition-all ${
                statusTab === 'COMPLETED'
                  ? 'bg-background text-foreground shadow-sm'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              <span>{t('tab_completed', 'Completed')}</span>
              {stats?.totalCompleted !== undefined && (
                <span className="rounded-full bg-emerald-500/20 px-1.5 py-0.2 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
                  {stats.totalCompleted}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => { setStatusTab('ALL'); setPage(1); }}
              className={`flex items-center gap-2 rounded-md px-3 py-1.5 font-medium transition-all ${
                statusTab === 'ALL'
                  ? 'bg-background text-foreground shadow-sm'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              <span>{t('tab_all', 'All')}</span>
              {stats && (
                <span className="rounded-full bg-muted px-1.5 py-0.2 text-[10px] font-semibold text-muted-foreground">
                  {stats.totalPending + stats.totalCompleted}
                </span>
              )}
            </button>
          </div>

          {/* Search Input & Sort */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
            <div className="relative flex-1 sm:w-64">
              <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
              <Input
                type="text"
                placeholder={t('search_placeholder', 'Search tasks, proposals, phases...')}
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                className="h-8 pl-8 text-xs"
              />
              {searchInput && (
                <button
                  type="button"
                  onClick={() => setSearchInput('')}
                  className="absolute right-2.5 top-2.5 text-xs text-muted-foreground hover:text-foreground"
                >
                  ✕
                </button>
              )}
            </div>

            <div className="flex items-center gap-1.5 text-xs">
              <SlidersHorizontal className="h-3.5 w-3.5 text-muted-foreground" />
              <select
                value={`${sortBy}:${sortOrder}`}
                onChange={(e) => {
                  const [sb, so] = e.target.value.split(':') as [any, any]
                  setSortBy(sb)
                  setSortOrder(so)
                  setPage(1)
                }}
                className="h-8 rounded-md border border-input bg-background px-2.5 text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-ring"
              >
                <option value="entry_ts:desc">{t('sort_newest', 'Newest First')}</option>
                <option value="entry_ts:asc">{t('sort_oldest', 'Oldest First')}</option>
                <option value="due_at:asc">{t('sort_urgent', 'Due Soonest')}</option>
                <option value="task_label:asc">{t('sort_label', 'Task Name')}</option>
              </select>
            </div>
          </div>
        </div>

        {/* Task Type Filter Pills */}
        <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-border/50">
          <span className="text-[11px] font-medium text-muted-foreground mr-1">
            {t('type_filter_label', 'Type:')}
          </span>
          {(['ALL', 'SIGNATURE', 'CHECKLIST', 'REVIEW', 'APPROVAL', 'DATA_ENTRY'] as TaskTypeFilter[]).map((type) => {
            const count = type === 'ALL' ? undefined : stats?.byType?.[type]
            const active = taskTypeFilter === type
            return (
              <button
                key={type}
                type="button"
                onClick={() => { setTaskTypeFilter(type); setPage(1); }}
                className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-medium transition-all ${
                  active
                    ? 'bg-primary text-primary-foreground shadow-sm'
                    : 'bg-muted/60 text-muted-foreground hover:bg-muted hover:text-foreground'
                }`}
              >
                {type !== 'ALL' && getTaskTypeIcon(type)}
                <span>{t(`type_${type.toLowerCase()}`, type.replace('_', ' '))}</span>
                {count !== undefined && count > 0 && (
                  <span className={`rounded-full px-1.5 text-[9px] font-bold ${active ? 'bg-primary-foreground/20 text-primary-foreground' : 'bg-background text-muted-foreground'}`}>
                    {count}
                  </span>
                )}
              </button>
            )
          })}
        </div>
      </div>

      {/* Task List / Table */}
      <div className="rounded-xl border bg-card shadow-sm overflow-hidden">
        {isLoading ? (
          <div className="py-16 text-center space-y-3">
            <RefreshCw className="mx-auto h-7 w-7 text-primary animate-spin" />
            <p className="text-xs text-muted-foreground">{t('loading_tasks', 'Loading workflow tasks...')}</p>
          </div>
        ) : tasks.length === 0 ? (
          <div className="py-16 text-center space-y-3">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-muted/60">
              <CheckCircle2 className="h-6 w-6 text-muted-foreground/60" />
            </div>
            <h3 className="text-sm font-semibold text-foreground">
              {t('empty_inbox_title', 'No tasks found')}
            </h3>
            <p className="text-xs text-muted-foreground max-w-sm mx-auto">
              {debouncedSearch || taskTypeFilter !== 'ALL' || statusTab !== 'PENDING'
                ? t('empty_filter_desc', 'No tasks match your current filter criteria. Try resetting filters.')
                : t('empty_inbox_desc', 'All caught up! There are no pending statutory tasks in your queue.')}
            </p>
          </div>
        ) : (
          <div className="divide-y divide-border/60">
            {tasks.map((task) => {
              if (task.task_type === 'REVIEW' || task.task_type === 'REVIEW-ADVISORY') {
                return (
                  <div key={task.workflow_task_id} className="p-3 border-b last:border-b-0">
                    <ReviewAdvisoryTaskCard
                      task={task}
                      onTaskResponded={() => refetch()}
                      onNavigateProposal={(id) => router.push(`/proposals/${id}`)}
                    />
                  </div>
                )
              }

              const isBlocking = task.is_blocking
              const proposalNo = task.proposal?.proposal_no || task.process_instance?.entity_id
              const projectName = task.proposal?.project_name
              const isPending = task.status === 'PENDING'

              return (
                <div
                  key={task.workflow_task_id}
                  onClick={() => handleTaskNavigation(task)}
                  className="flex flex-col gap-3 p-4 transition-colors hover:bg-muted/30 sm:flex-row sm:items-center sm:justify-between cursor-pointer group"
                >
                  {/* Left Column: Task & Context */}
                  <div className="space-y-1.5 flex-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="flex items-center gap-1.5 text-xs font-semibold text-foreground group-hover:text-primary transition-colors">
                        {getTaskTypeIcon(task.task_type)}
                        {task.task_label || t('unnamed_task', 'Workflow Task')}
                      </span>

                      <Badge variant="outline" className="font-mono text-[10px] uppercase">
                        {task.phase_code}
                      </Badge>

                      {isBlocking && (
                        <Badge variant="secondary" className="gap-1 text-[10px] text-amber-700 dark:text-amber-300 bg-amber-500/10 border-amber-500/20">
                          <Lock className="h-2.5 w-2.5" />
                          {t('blocking_stage', 'Stage Gate')}
                        </Badge>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                      {proposalNo && (
                        <span className="flex items-center gap-1">
                          <span className="font-medium text-foreground">{proposalNo}</span>
                          {projectName && <span className="opacity-70">({projectName})</span>}
                        </span>
                      )}

                      {task.assigned_role && (
                        <span className="inline-flex items-center gap-1 rounded bg-muted/50 px-1.5 py-0.5 text-[10px] font-medium text-foreground">
                          {task.assigned_role}
                        </span>
                      )}

                      <span className="text-[11px]">
                        {t('assigned_time', { time: timeAgo(task.entry_ts) })}
                      </span>
                    </div>
                  </div>

                  {/* Middle Column: SLA Urgency */}
                  <div className="flex items-center gap-3 sm:flex-col sm:items-end sm:gap-1 shrink-0">
                    {getSlaBadge(task.due_at)}
                    {task.completed_at && (
                      <span className="text-[10px] text-muted-foreground">
                        {t('completed_ago', { time: timeAgo(task.completed_at) })}
                      </span>
                    )}
                  </div>

                  {/* Right Column: Actions */}
                  <div className="flex items-center gap-2 shrink-0">
                    {isPending ? (
                      <>
                        {task.task_type === 'SIGNATURE' && (
                          <Button
                            size="sm"
                            onClick={(e) => {
                              e.stopPropagation()
                              handleTaskNavigation(task)
                            }}
                            className="h-8 gap-1.5 text-xs bg-emerald-600 hover:bg-emerald-700 text-white shadow-sm"
                          >
                            <ExternalLink className="h-3.5 w-3.5" />
                            {t('action_open_sign', 'Open & Sign')}
                          </Button>
                        )}

                        {task.task_type === 'CHECKLIST' && (
                          <Button
                            size="sm"
                            onClick={(e) => {
                              e.stopPropagation()
                              handleTaskNavigation(task)
                            }}
                            className="h-8 gap-1.5 text-xs bg-violet-600 hover:bg-violet-700 text-white shadow-sm"
                          >
                            <ExternalLink className="h-3.5 w-3.5" />
                            {t('action_verify_checklist', 'Verify on Page')}
                          </Button>
                        )}

                        {(task.task_type === 'REVIEW' || task.task_type === 'APPROVAL') && (
                          <Button
                            size="sm"
                            onClick={(e) => {
                              e.stopPropagation()
                              handleTaskNavigation(task)
                            }}
                            className="h-8 gap-1.5 text-xs bg-primary hover:bg-primary/90 text-primary-foreground shadow-sm"
                          >
                            <ExternalLink className="h-3.5 w-3.5" />
                            {t('action_review_decide', 'Open & Review')}
                          </Button>
                        )}

                        {task.task_type === 'DATA_ENTRY' && (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={(e) => {
                              e.stopPropagation()
                              handleTaskNavigation(task)
                            }}
                            className="h-8 gap-1.5 text-xs hover:bg-muted"
                          >
                            <ExternalLink className="h-3.5 w-3.5 text-cyan-600" />
                            {t('action_open_editor', 'Open Editor')}
                          </Button>
                        )}

                        {!['SIGNATURE', 'CHECKLIST', 'REVIEW', 'APPROVAL', 'DATA_ENTRY'].includes(task.task_type) && (
                          <Button
                            size="sm"
                            onClick={(e) => {
                              e.stopPropagation()
                              handleTaskNavigation(task)
                            }}
                            className="h-8 gap-1.5 text-xs"
                          >
                            <ExternalLink className="h-3.5 w-3.5" />
                            {t('action_complete', 'Open Task')}
                          </Button>
                        )}
                      </>
                    ) : (
                      <div className="flex items-center gap-1.5">
                        <Badge variant="outline" className="gap-1 text-emerald-700 bg-emerald-50 dark:bg-emerald-950/40 border-emerald-500/30 text-xs">
                          <CheckCircle2 className="h-3 w-3" />
                          {t('status_completed', 'Completed')}
                        </Badge>
                        {proposalNo && (
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={(e) => {
                              e.stopPropagation()
                              handleTaskNavigation(task)
                            }}
                            className="h-8 w-8 p-0 text-muted-foreground hover:text-foreground"
                            title={t('view_proposal', 'View Record')}
                          >
                            <ArrowRight className="h-3.5 w-3.5" />
                          </Button>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        )}

        {/* Pagination Footer */}
        {totalItems > 0 && (
          <div className="flex flex-col sm:flex-row items-center justify-between border-t bg-muted/10 px-4 py-3 gap-3">
            <div className="text-xs text-muted-foreground">
              {t('showing_tasks', {
                start: (page - 1) * pageSize + 1,
                end: Math.min(page * pageSize, totalItems),
                total: totalItems,
              })}
            </div>

            <div className="flex items-center gap-2">
              <div className="flex items-center gap-1 text-xs text-muted-foreground mr-2">
                <span>{t('per_page', 'Rows:')}</span>
                <select
                  value={pageSize}
                  onChange={(e) => { setPageSize(Number(e.target.value)); setPage(1); }}
                  className="rounded border border-input bg-background px-1.5 py-0.5 text-xs"
                >
                  <option value={10}>10</option>
                  <option value={25}>25</option>
                  <option value={50}>50</option>
                </select>
              </div>

              <Button
                variant="outline"
                size="sm"
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                disabled={page <= 1 || isLoading}
                className="h-7 w-7 p-0"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
              </Button>

              <span className="text-xs font-medium px-1">
                {page} / {totalPages}
              </span>

              <Button
                variant="outline"
                size="sm"
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                disabled={page >= totalPages || isLoading}
                className="h-7 w-7 p-0"
              >
                <ChevronRight className="h-3.5 w-3.5" />
              </Button>
            </div>
          </div>
        )}
      </div>

      {/* Action Dialogs */}
      <ReviewDecisionDialog
        open={isReviewOpen}
        onOpenChange={setIsReviewOpen}
        task={selectedReviewTask}
        onSuccess={() => {
          queryClient.invalidateQueries({ queryKey: ['workflow-inbox'] })
        }}
      />

      <ChecklistActionDrawer
        open={isChecklistOpen}
        onOpenChange={setIsChecklistOpen}
        task={selectedChecklistTask}
        onSuccess={() => {
          queryClient.invalidateQueries({ queryKey: ['workflow-inbox'] })
        }}
      />
    </div>
  )
}

function StatCard({
  label,
  value,
  icon: Icon,
  color,
  active,
  onClick,
}: {
  label: string
  value: number
  icon: React.ComponentType<{ className?: string }>
  color: 'amber' | 'emerald' | 'blue' | 'violet'
  active?: boolean
  onClick?: () => void
}) {
  const colors = {
    amber: 'bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-500/20',
    emerald: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-500/20',
    blue: 'bg-blue-500/10 text-blue-700 dark:text-blue-400 border-blue-500/20',
    violet: 'bg-violet-500/10 text-violet-700 dark:text-violet-400 border-violet-500/20',
  }

  return (
    <div
      onClick={onClick}
      className={`rounded-xl border p-4 transition-all cursor-pointer select-none ${
        active
          ? 'ring-2 ring-primary border-primary bg-accent/40 shadow-sm'
          : 'bg-card border-border/70 hover:bg-muted/30 hover:border-border'
      }`}
    >
      <div className="flex items-center justify-between">
        <span className="text-xs font-medium text-muted-foreground">{label}</span>
        <div className={`flex h-7 w-7 items-center justify-center rounded-lg border ${colors[color]}`}>
          <Icon className="h-3.5 w-3.5" />
        </div>
      </div>
      <p className="mt-2 text-2xl font-bold tabular-nums text-foreground">{value}</p>
    </div>
  )
}

export default WorkflowInboxView
