'use client'

import * as React from 'react'
import { useState, useMemo } from 'react'
import { useRouter } from 'next/navigation'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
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
  UserCheck,
  UserX,
  PlayCircle,
  Filter,
} from 'lucide-react'
import { Badge } from '@/shared/components/ui/badge'
import { Button } from '@/shared/components/ui/button'
import { Input } from '@/shared/components/ui/input'
import { routes } from '@/lib/url/UrlService'
import { timeAgo, formatDate } from '@/lib/utils/formatters'
import { useAuth } from '@/core/authorization/providers/AuthProvider'
import { usePermission } from '@/core/authorization/hooks/usePermission'
import { useRole } from '@/core/authorization/hooks/useRole'
import { isPrivileged } from '@/core/authorization/privilege'
import { useAppTranslation } from '@/localization/hooks/useAppTranslation'
import { toast } from 'sonner'
import { cn } from '@/lib/utils'
import { MODULE_CODES, CHECKABLE_ENTITY_TYPES } from '@/core/config/module-codes.config'
import { UnifiedRoutingActionDialog } from '@/shared/components/coalrr/workflow/UnifiedRoutingActionDialog'
import type { ProcessDTO as SpineProcessDTO } from '@/core/workflow/spine/types'

export interface ProcessDTO extends Omit<SpineProcessDTO, 'stateEnteredAt' | 'createdAt'> {
  stateEnteredAt: string | Date
  createdAt: string | Date
}

interface SpineInboxResponse {
  ok: boolean
  data: {
    items: ProcessDTO[]
    total: number
    page: number
    pageSize: number
    totalPages: number
  }
}

type TabScope = 'MY_TASKS' | 'DESK_TASKS' | 'COMPLETED' | 'ALL_TASKS'

const ALL_MODULES = [
  { code: MODULE_CODES.PROJECT_MASTER, label: 'Projects' },
  { code: MODULE_CODES.LAND_SCHEDULE, label: 'Land Acquisition' },
  { code: MODULE_CODES.FORM_I_CLAIM, label: 'Title Claims' },
  { code: MODULE_CODES.COMPENSATION_PAYROLL, label: 'Compensation' },
  { code: MODULE_CODES.POSSESSION, label: 'Possession' },
  { code: MODULE_CODES.EMPLOYMENT_APP, label: 'Employment' },
  { code: MODULE_CODES.PAF_CENSUS, label: 'PAF Census' },
  { code: MODULE_CODES.RNR_PAYROLL, label: 'R&R Payroll' },
  { code: MODULE_CODES.RNR_ALLOTMENT, label: 'R&R Allotment' },
  { code: MODULE_CODES.RNR_COLONY, label: 'R&R Colony' },
  { code: MODULE_CODES.DISBURSEMENT, label: 'Disbursement' },
] as const

export function WorkflowInboxView() {
  const t = useAppTranslation('workflow_inbox')
  const router = useRouter()
  const queryClient = useQueryClient()
  const { user } = useAuth()
  const { hasRole, hasAnyRole } = useRole()
  const { hasPermission } = usePermission()

  // State
  const [activeTab, setActiveTab] = useState<TabScope>('MY_TASKS')
  const [selectedModule, setSelectedModule] = useState<string>('ALL')
  const [searchInput, setSearchInput] = useState('')
  const [debouncedSearch, setDebouncedSearch] = useState('')
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(15)

  // Dialog State
  const [activeDialogProcess, setActiveDialogProcess] = useState<ProcessDTO | null>(null)
  const [isDialogOpen, setIsDialogOpen] = useState(false)

  // Debounce search
  React.useEffect(() => {
    const handler = setTimeout(() => {
      setDebouncedSearch(searchInput.trim().toLowerCase())
      setPage(1)
    }, 300)
    return () => clearTimeout(handler)
  }, [searchInput])

  const currentUserId = user?.id ? Number(user.id) : undefined
  const privileged = isPrivileged(user)

  // Compute query params for spine inbox
  const queryParams = new URLSearchParams()
  queryParams.set('page', String(page))
  queryParams.set('pageSize', String(pageSize))

  if (selectedModule !== 'ALL') {
    queryParams.set('moduleCode', selectedModule)
  }

  if (activeTab === 'MY_TASKS') {
    queryParams.set('claimedOnly', 'true')
  }

  const { data, isLoading, isFetching, refetch } = useQuery<SpineInboxResponse>({
    queryKey: ['workflow-spine-inbox', activeTab, selectedModule, page, pageSize, currentUserId],
    queryFn: async () => {
      const res = await fetch(`/api/workflow/spine/inbox?${queryParams.toString()}`)
      if (!res.ok) {
        const err = await res.json().catch(() => ({}))
        throw new Error(err.error || 'Failed to fetch workflow inbox')
      }
      return res.json()
    },
    staleTime: 15 * 1000,
    refetchOnWindowFocus: true,
  })

  // Claim/Unclaim Mutation
  const claimMutation = useMutation({
    mutationFn: async ({ processId, action }: { processId: string; action: 'CLAIM' | 'RELEASE' }) => {
      const res = await fetch('/api/workflow/spine/claim', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ processId, action }),
      })
      const json = await res.json()
      if (!res.ok) {
        throw new Error(json.error || 'Failed to update desk claim')
      }
      return json
    },
    onSuccess: (_, variables) => {
      toast.success(
        variables.action === 'CLAIM'
          ? t('claim_success', 'Process pinned to your working desk')
          : t('release_success', 'Process unpinned from desk')
      )
      queryClient.invalidateQueries({ queryKey: ['workflow-spine-inbox'] })
    },
    onError: (err: any) => {
      toast.error(err.message || 'Desk claim update failed')
    },
  })

  const rawItems = data?.data?.items || []
  const totalItems = data?.data?.total || 0
  const totalPages = data?.data?.totalPages || 1

  // Filter items in client based on activeTab and search
  const filteredItems = useMemo(() => {
    return rawItems.filter((item) => {
      // Tab filtering
      if (activeTab === 'MY_TASKS') {
        if (currentUserId && item.claimedBy !== currentUserId) return false
      } else if (activeTab === 'DESK_TASKS') {
        if (item.claimedBy !== null) return false
      } else if (activeTab === 'COMPLETED') {
        const isTerminal =
          item.isTerminal === true ||
          ['Approved', 'Executed', 'Disbursed', 'Archived', 'Sealed', 'Closed'].some((t) =>
            item.state.toLowerCase().includes(t.toLowerCase()),
          )
        if (!isTerminal) return false
      }

      // Search filtering
      if (debouncedSearch) {
        const searchLower = debouncedSearch.toLowerCase()
        const matchId = item.entityId.toLowerCase().includes(searchLower)
        const matchState = item.stateLabel?.toLowerCase().includes(searchLower)
        const matchFlow = item.flowLabel?.toLowerCase().includes(searchLower)
        const matchBusinessCode = item.businessCode?.toLowerCase().includes(searchLower)
        const matchClaimedBy = item.claimedByName?.toLowerCase().includes(searchLower)
        if (
          !matchId &&
          !matchState &&
          !matchFlow &&
          !matchBusinessCode &&
          !matchClaimedBy
        )
          return false
      }

      return true
    })
  }, [rawItems, activeTab, currentUserId, debouncedSearch])

  // Navigation resolver
  const getEntityDetailUrl = (entityType: string, entityId: string, businessCode?: string | null) => {
    const et = entityType.toLowerCase()
    const code = businessCode ?? entityId
    // R&R Colony + Allotment: route to resettlement-colony with deep-link preselect
    if (et.includes('colony') && et.includes('allotment')) {
      return `/resettlement-colony/dockets/${code}`
    }
    if (et.includes('colony')) {
      return `/resettlement-colony?colony=${code}`
    }
    // Land / proposal: use ?schedule_id= query param (proposals detail works via query param)
    if (et.includes('land') || et.includes('schedule') || et.includes('proposal') || et.includes('acq_proposal')) {
      return routes.proposal.details(entityId) + '?schedule_id=' + code
    }
    // Claims: detail routes accept ?id=
    if (et.includes('claim')) {
      return routes.claim.details(entityId) + '?id=' + code
    }
    // Payroll / disbursement: detail routes
    if (et.includes('pay') || et.includes('disbursement')) {
      return routes.payroll.details(entityId) + '?id=' + code
    }
    // Possession: routes to possession/${proposalId}
    if (et.includes('poss')) {
      return routes.possession.details(entityId)
    }
    // Employment: detail routes accept ?id=
    if (et.includes('emp') || et.includes('nominee')) {
      return routes.employment.details(entityId) + '?id=' + code
    }
    // PAF: actual routes are /paf/[proposalId] and /paf-census/[proposalId];
    // entityId is paf_family id, so we need proposal_id via business code join
    if (et.includes('paf')) {
      // For PAF, try to use the business code (card_no) as a identifier
      // In practice, this would need a proposal_id lookup, but we'll use the entityId for now
      return `/paf-census/${code}`
    }
    // Project: route to projects
    if (et.includes('project')) {
      return `/projects/${code}`
    }
    // Safe fallback: go to inbox/workflows instead of dead /proposals/{uuid}
    return `/workflows`
  }

  const getUrgencyBadge = (item: ProcessDTO) => {
    if (item.pendingReview) {
      return (
        <Badge variant="outline" className="text-xs bg-brand-soft/10 text-brand-foreground-strong dark:text-brand-soft border-brand-soft-ring/30 font-semibold gap-1">
          <Clock className="h-2.5 w-2.5" />
          <span>PENDING REVIEW</span>
        </Badge>
      )
    }
    const stateLower = item.state.toLowerCase()
    if (stateLower.includes('blocked') || stateLower.includes('dispute') || stateLower.includes('failed')) {
      return (
        <Badge variant="destructive" className="text-xs font-semibold gap-1">
          <AlertTriangle className="h-2.5 w-2.5" />
          <span>BLOCKED</span>
        </Badge>
      )
    }
    return (
      <Badge variant="outline" className="text-xs bg-success-500/10 text-success-700 dark:text-success-300 border-success-500/30 font-semibold gap-1">
        <CheckCircle2 className="h-2.5 w-2.5" />
        <span>ACTIVE</span>
      </Badge>
    )
  }

  const handleTakeAction = (item: ProcessDTO) => {
    setActiveDialogProcess(item)
    setIsDialogOpen(true)
  }

  return (
    <div className="space-y-6">
      {/* Header Bar */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-2xl font-bold tracking-tight text-foreground">
              {t('title', 'Workflow Dynamic Inbox')}
            </h1>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-success-500/10 px-2.5 py-0.5 text-xs font-medium text-success-600 dark:text-success-400 border border-success-500/20">
              <span className="h-1.5 w-1.5 rounded-full bg-success-500 animate-pulse" />
              <span>{t('spine_connected', 'Workflow Connected')}</span>
            </span>
          </div>
          <p className="text-xs text-muted-foreground mt-0.5">
            {t('subtitle', 'Unified workflow desk queue, task claiming, and transition routing')}
          </p>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-auto">
          <Button
            variant="outline"
            size="sm"
            onClick={() => refetch()}
            disabled={isFetching}
            className="h-8 gap-1.5 text-xs"
          >
            <RefreshCw className={cn('h-3.5 w-3.5', isFetching && 'animate-spin')} />
            <span>{t('refresh', 'Refresh')}</span>
          </Button>
        </div>
      </div>

      {/* Primary Scope Tabs */}
      <div className="flex flex-col gap-3 rounded-xl border bg-card p-4 shadow-sm">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="inline-flex rounded-lg border bg-muted/40 p-1 text-xs">
            <button
              type="button"
              onClick={() => { setActiveTab('MY_TASKS'); setPage(1); }}
              className={cn(
                'rounded-md px-3 py-1.5 font-medium transition-all',
                activeTab === 'MY_TASKS'
                  ? 'bg-background text-foreground shadow-sm font-bold'
                  : 'text-muted-foreground hover:text-foreground'
              )}
            >
              {t('tab_my_tasks', 'My Tasks')}
            </button>

            <button
              type="button"
              onClick={() => { setActiveTab('DESK_TASKS'); setPage(1); }}
              className={cn(
                'rounded-md px-3 py-1.5 font-medium transition-all',
                activeTab === 'DESK_TASKS'
                  ? 'bg-background text-foreground shadow-sm font-bold'
                  : 'text-muted-foreground hover:text-foreground'
              )}
            >
              {t('tab_desk_tasks', 'Desk Role Tasks (Unclaimed)')}
            </button>

            <button
              type="button"
              onClick={() => { setActiveTab('COMPLETED'); setPage(1); }}
              className={cn(
                'rounded-md px-3 py-1.5 font-medium transition-all',
                activeTab === 'COMPLETED'
                  ? 'bg-background text-foreground shadow-sm font-bold'
                  : 'text-muted-foreground hover:text-foreground'
              )}
            >
              {t('tab_completed', 'Completed Tasks')}
            </button>

            <button
              type="button"
              onClick={() => { setActiveTab('ALL_TASKS'); setPage(1); }}
              className={cn(
                'rounded-md px-3 py-1.5 font-medium transition-all',
                activeTab === 'ALL_TASKS'
                  ? 'bg-background text-foreground shadow-sm font-bold'
                  : 'text-muted-foreground hover:text-foreground'
              )}
            >
              {t('tab_all', 'All Scoped Tasks')}
            </button>
          </div>

          {/* Search bar */}
          <div className="relative w-full sm:w-72">
            <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
            <Input
              type="text"
              placeholder={t('search_placeholder', 'Search entity code, claimed-by name, or state...')}
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              className="h-8 pl-8 text-xs"
            />
            {searchInput && (
              <button
                type="button"
                onClick={() => setSearchInput('')}
                className="absolute right-2.5 top-2 text-xs text-muted-foreground hover:text-foreground"
              >
                ✕
              </button>
            )}
          </div>
        </div>

        {/* 10 Module Chips */}
        <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-border/50">
          <span className="text-xs font-semibold text-muted-foreground mr-1 flex items-center gap-1">
            <Filter className="h-3 w-3" />
            {t('module_filter', 'Module:')}
          </span>

          <button
            type="button"
            onClick={() => { setSelectedModule('ALL'); setPage(1); }}
            className={cn(
              'rounded-full px-2.5 py-1 text-xs font-medium transition-all',
              selectedModule === 'ALL'
                ? 'bg-primary text-primary-foreground shadow-xs'
                : 'bg-muted/60 text-muted-foreground hover:bg-muted hover:text-foreground'
            )}
          >
            {t('all_modules', 'All Modules')}
          </button>

          {ALL_MODULES.map((m) => {
            const isSelected = selectedModule === m.code
            return (
              <button
                key={m.code}
                type="button"
                onClick={() => { setSelectedModule(m.code); setPage(1); }}
                className={cn(
                  'rounded-full px-2.5 py-1 text-xs font-medium transition-all',
                  isSelected
                    ? 'bg-primary text-primary-foreground shadow-xs font-bold'
                    : 'bg-muted/60 text-muted-foreground hover:bg-muted hover:text-foreground'
                )}
              >
                {m.label}
              </button>
            )
          })}
        </div>
      </div>

      {/* Main Task List */}
      <div className="rounded-xl border bg-card shadow-sm overflow-hidden">
        {isLoading ? (
          <div className="py-16 text-center space-y-3">
            <RefreshCw className="mx-auto h-7 w-7 text-primary animate-spin" />
            <p className="text-xs text-muted-foreground">{t('loading_inbox', 'Querying workflow spine tasks...')}</p>
          </div>
        ) : filteredItems.length === 0 ? (
          <div className="py-16 text-center space-y-3">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-muted/60">
              <CheckCircle2 className="h-6 w-6 text-muted-foreground/60" />
            </div>
            <h3 className="text-sm font-semibold text-foreground">
              {t('empty_queue_title', 'No tasks in this queue')}
            </h3>
            <p className="text-xs text-muted-foreground max-w-sm mx-auto">
              {debouncedSearch || selectedModule !== 'ALL'
                ? t('empty_filter_desc', 'No tasks match your current filter parameters.')
                : t('empty_all_desc', 'All caught up! There are currently no pending tasks in this desk scope.')}
            </p>
          </div>
        ) : (
          <>
            {/* Desktop Table View (hidden on small screens) */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-muted/40 text-xs font-bold uppercase tracking-wider text-muted-foreground border-b">
                  <tr>
                    <th className="py-3 px-4">{t('col_entity', 'Entity Identifier')}</th>
                    <th className="py-3 px-4">{t('col_module', 'Module Flow')}</th>
                    <th className="py-3 px-4">{t('col_state', 'Workflow State')}</th>
                    <th className="py-3 px-4">{t('col_urgency', 'Status')}</th>
                    <th className="py-3 px-4">{t('col_claimed', 'Working Desk')}</th>
                    <th className="py-3 px-4">{t('col_entered', 'Entered')}</th>
                    <th className="py-3 px-4 text-right">{t('col_actions', 'Actions')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/60">
                  {filteredItems.map((item) => {
                    const isClaimedByMe = currentUserId !== undefined && item.claimedBy === currentUserId
                    const isClaimedByOther = item.claimedBy !== null && item.claimedBy !== currentUserId
                    const detailUrl = getEntityDetailUrl(item.entityType, item.entityId, item.businessCode)

                    return (
                      <tr key={item.id} className="hover:bg-muted/20 transition-colors">
                        <td className="py-3 px-4 font-mono font-medium text-foreground">
                          <button
                            type="button"
                            onClick={() => router.push(detailUrl)}
                            className="hover:underline hover:text-primary flex items-center gap-1"
                          >
                            <span>
                              {item.businessCode ?? item.entityId}
                              {item.entityTypeLabel && <span className="text-xs text-muted-foreground"> ({item.entityTypeLabel})</span>}
                            </span>
                            <ExternalLink className="h-3 w-3 opacity-60" />
                          </button>
                        </td>

                        <td className="py-3 px-4 font-medium text-muted-foreground">
                          <Badge variant="outline" className="font-mono text-xs">
                            {item.flowLabel}
                          </Badge>
                        </td>

                        <td className="py-3 px-4">
                          <span className="font-semibold text-foreground">{item.stateLabel}</span>
                        </td>

                        <td className="py-3 px-4">
                          {getUrgencyBadge(item)}
                        </td>

                        <td className="py-3 px-4">
                          {isClaimedByMe ? (
                            <Badge className="bg-success-600 text-white text-xs font-semibold gap-1">
                              <UserCheck className="h-2.5 w-2.5" />
                              <span>{t('claimed_by_you', 'Claimed by You')}</span>
                            </Badge>
                          ) : isClaimedByOther ? (
                            <Badge variant="secondary" className="text-xs text-muted-foreground">
                              {item.claimedByName || `User #${item.claimedBy}`}
                            </Badge>
                          ) : (
                            <Badge variant="outline" className="text-xs text-muted-foreground">
                              {t('unassigned_pool', 'Unassigned Pool')}
                            </Badge>
                          )}
                        </td>

                        <td className="py-3 px-4 text-muted-foreground text-xs font-mono">
                          {timeAgo(item.stateEnteredAt)}
                        </td>

                        <td className="py-3 px-4 text-right">
                          <div className="flex items-center justify-end gap-1.5">
                            {isClaimedByMe ? (
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => claimMutation.mutate({ processId: item.id, action: 'RELEASE' })}
                                disabled={claimMutation.isPending}
                                className="h-7 text-xs gap-1 hover:bg-destructive/10 hover:text-destructive"
                              >
                                <UserX className="h-3 w-3" />
                                <span>Unclaim</span>
                              </Button>
                            ) : !item.claimedBy ? (
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => claimMutation.mutate({ processId: item.id, action: 'CLAIM' })}
                                disabled={claimMutation.isPending}
                                className="h-7 text-xs gap-1 hover:bg-success-500/10 hover:text-success-700"
                              >
                                <UserCheck className="h-3 w-3" />
                                <span>Claim Desk</span>
                              </Button>
                            ) : null}

                            <Button
                              size="sm"
                              onClick={() => handleTakeAction(item)}
                              disabled={isClaimedByOther && !privileged}
                              title={isClaimedByOther && !privileged ? `Claimed by User #${item.claimedBy} — Locked` : undefined}
                              className="h-7 text-xs gap-1 bg-primary hover:bg-primary/90 text-primary-foreground shadow-xs font-semibold disabled:opacity-50"
                            >
                              {isClaimedByOther && !privileged ? (
                                <>
                                  <Lock className="h-3 w-3" />
                                  <span>Locked</span>
                                </>
                              ) : (
                                <>
                                  <PlayCircle className="h-3 w-3" />
                                  <span>Take Action</span>
                                </>
                              )}
                            </Button>
                          </div>
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile Stacked Card View (visible on small screens) */}
            <div className="md:hidden divide-y divide-border/60">
              {filteredItems.map((item) => {
                const isClaimedByMe = currentUserId !== undefined && item.claimedBy === currentUserId
                const isClaimedByOther = item.claimedBy !== null && !isClaimedByMe
                const detailUrl = getEntityDetailUrl(item.entityType, item.entityId, item.businessCode)

                return (
                  <div key={item.id} className="p-4 space-y-3">
                    <div className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => router.push(detailUrl)}
                        className="font-mono font-bold text-xs text-primary hover:underline flex items-center gap-1"
                      >
                        <span>{item.entityId}</span>
                        <ExternalLink className="h-3 w-3" />
                      </button>
                      {getUrgencyBadge(item)}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 text-xs">
                      <Badge variant="outline" className="font-mono text-xs">
                        {item.flowLabel || item.flowCode}
                      </Badge>
                      <span className="font-semibold text-foreground">{item.stateLabel || item.state}</span>
                      <span className="text-muted-foreground font-mono text-xs">
                        &bull; {timeAgo(item.stateEnteredAt)}
                      </span>
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-1 border-t border-border/40">
                      <div>
                        {isClaimedByMe ? (
                          <Badge className="bg-success-600 text-white text-xs">
                            {t('claimed_by_you', 'Claimed by You')}
                          </Badge>
                        ) : !item.claimedBy ? (
                          <Badge variant="outline" className="text-xs">
                            {t('unassigned_pool', 'Unassigned Pool')}
                          </Badge>
                        ) : (
                          <Badge variant="secondary" className="text-xs">
                            {item.claimedByName || `User #${item.claimedBy}`}
                          </Badge>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5">
                        {isClaimedByMe ? (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => claimMutation.mutate({ processId: item.id, action: 'RELEASE' })}
                            className="h-7 text-xs"
                          >
                            Unclaim
                          </Button>
                        ) : !item.claimedBy ? (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => claimMutation.mutate({ processId: item.id, action: 'CLAIM' })}
                            className="h-7 text-xs"
                          >
                            Claim
                          </Button>
                        ) : null}

                        <Button
                          size="sm"
                          onClick={() => handleTakeAction(item)}
                          disabled={isClaimedByOther && !privileged}
                          className="h-7 text-xs font-semibold bg-primary text-primary-foreground disabled:opacity-50"
                        >
                          {isClaimedByOther && !privileged ? 'Locked' : 'Take Action'}
                        </Button>
                      </div>
                    </div>
                  </div>
                )
              })}
            </div>

            {/* Pagination Controls */}
            {totalPages > 1 && (
              <div className="flex items-center justify-between border-t bg-muted/10 px-4 py-3 text-xs text-muted-foreground">
                <span>
                  Showing {filteredItems.length} of {totalItems} tasks
                </span>

                <div className="flex items-center gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    disabled={page <= 1}
                    className="h-7 w-7 p-0"
                  >
                    <ChevronLeft className="h-3.5 w-3.5" />
                  </Button>
                  <span className="font-mono">
                    {page} / {totalPages}
                  </span>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                    disabled={page >= totalPages}
                    className="h-7 w-7 p-0"
                  >
                    <ChevronRight className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>
            )}
          </>
        )}
      </div>

      {/* Dynamic Action Dialog Trigger */}
      {activeDialogProcess && (
        <UnifiedRoutingActionDialog
          open={isDialogOpen}
          onOpenChange={setIsDialogOpen}
          processId={activeDialogProcess.id}
          entityType={activeDialogProcess.entityType}
          entityId={activeDialogProcess.entityId}
          onSuccess={() => {
            queryClient.invalidateQueries({ queryKey: ['workflow-spine-inbox'] })
          }}
        />
      )}
    </div>
  )
}

export default WorkflowInboxView
