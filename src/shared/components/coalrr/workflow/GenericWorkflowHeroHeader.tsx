'use client'

import * as React from 'react'
import { useState, useEffect } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import {
  ChevronRight,
  Users,
  AlertTriangle,
  Clock,
  MessageSquare,
  MoreHorizontal,
  Send,
  Undo2,
  Eye,
  FileArchive,
  Loader2,
  Lock,
  UserCheck,
  RefreshCw,
  type LucideIcon,
} from 'lucide-react'
import { BackButton } from '@/shared/components/ui/back-button'
import { Button } from '@/shared/components/ui/button'
import { Badge } from '@/shared/components/ui/badge'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/shared/components/ui/dropdown-menu'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/shared/components/ui/dialog'
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/shared/components/ui/tooltip'
import { StateBadge } from '../StateBadge'
import { EntityFileManagerTrigger } from '../file-manager/EntityFileManagerTrigger'
import { UnifiedRoutingActionDialog } from './UnifiedRoutingActionDialog'
import { ReExecuteRouteDialog } from './ReExecuteRouteDialog'
import { useAppTranslation } from '@/localization/hooks/useAppTranslation'
import { useAuth } from '@/core/authorization/providers/AuthProvider'
import { isPrivileged } from '@/core/authorization/privilege'
import { timeAgo } from '@/lib/utils/formatters'
import { realtimePool } from '@/shared/utils/realtime-client'
import { toast } from 'sonner'
import type { WorkflowHeaderSummary } from '@/core/workflow/services/WorkflowHeaderService'
import type { WorkflowActionType } from '@/shared/schemas/workflow-action.schema'
import { cn } from '@/lib/utils'

export interface BreadcrumbItem {
  label: string
  href?: string
}

export interface AdditionalWorkflowAction {
  label: string
  icon?: LucideIcon
  onClick: () => void
  disabled?: boolean
  separatorBefore?: boolean
}

export interface GenericWorkflowHeroHeaderProps {
  /** Target entity type (e.g. CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE, FORM_I_CLAIM, EMPLOYMENT_APPLICATION) */
  entityType: string
  /** Primary identifier (UUID or business key) */
  entityId: string
  /** Human-readable code or reference (e.g. PROP-2026-M2, CLM-001) */
  entityCode: string
  /** Title of the record/proposal/claim */
  title: string
  /** Optional subtitle or description */
  subtitle?: string
  /** Breadcrumb path items */
  breadcrumbs?: BreadcrumbItem[]
  /** Optional mode badge, status pills, or tags rendered next to the title */
  badges?: React.ReactNode
  /** Initial fallback state code if query is loading */
  initialState?: string
  /** Custom label override for the primary forward action button */
  primaryActionLabel?: string
  /** Optional module-specific secondary actions added to the dropdown menu */
  additionalDropdownActions?: AdditionalWorkflowAction[]
  /** Optional callback after successful workflow transition */
  onActionSuccess?: () => void
  /** Hide the file repository trigger button */
  hideFileManager?: boolean
  /** Hide the dossier docket download menu item */
  hideDossier?: boolean
  /** Additional container styling */
  className?: string
}

export function GenericWorkflowHeroHeader({
  entityType,
  entityId,
  entityCode,
  title,
  subtitle,
  breadcrumbs = [],
  badges,
  initialState = 'DRAFTING',
  primaryActionLabel,
  additionalDropdownActions = [],
  onActionSuccess,
  hideFileManager = false,
  hideDossier = false,
  className,
}: GenericWorkflowHeroHeaderProps) {
  const t = useAppTranslation('workflow')
  const router = useRouter()
  const queryClient = useQueryClient()

  const [isRoutingDialogOpen, setIsRoutingDialogOpen] = useState(false)
  const [routingAction, setRoutingAction] = useState<WorkflowActionType>('FORWARD')
  const [isReviewDialogOpen, setIsReviewDialogOpen] = useState(false)
  const [isDownloadingDossier, setIsDownloadingDossier] = useState(false)
  const [isReExecuteDialogOpen, setIsReExecuteDialogOpen] = useState(false)

  const { user } = useAuth()
  const currentUserId = user?.id ? Number(user.id) : null
  const actorRoles = user?.roles || []
  const actorPerms = user?.permissions || []
  const privileged = isPrivileged({ permissions: actorPerms, roles: actorRoles })

  // 1. Fetch Workflow Header Summary from Single Spine
  const { data: headerResponse } = useQuery<{ data: WorkflowHeaderSummary }>({
    queryKey: ['workflow-header', entityType, entityId],
    queryFn: async () => {
      const res = await fetch(
        `/api/workflow/header-summary?entityType=${encodeURIComponent(entityType)}&entityId=${encodeURIComponent(entityId)}`
      )
      if (!res.ok) throw new Error('Failed to fetch workflow header')
      return res.json()
    },
    staleTime: 15 * 1000,
    refetchInterval: 30 * 1000,
  })

  // 2. Realtime SSE listener (multiplexed via shared connection pool)
  useEffect(() => {
    if (!entityId || typeof window === 'undefined') return
    const sseUrl = `/api/workflow/realtime/stream?entityType=${encodeURIComponent(
      entityType
    )}&entityId=${encodeURIComponent(entityId)}`

    const handleUpdate = () => {
      queryClient.invalidateQueries({ queryKey: ['workflow-header', entityType, entityId] })
      queryClient.invalidateQueries({ queryKey: ['proposal-workflow-header', entityId] })
      queryClient.invalidateQueries({ queryKey: ['proposal-section-status', entityId] })
      queryClient.invalidateQueries({ queryKey: [entityType, entityId] })
    }

    const unsub1 = realtimePool.subscribe(sseUrl, 'WORKFLOW_UPDATED', handleUpdate)
    const unsub2 = realtimePool.subscribe(sseUrl, 'WORKFLOW_ROUTE_CHANGED', handleUpdate)
    const unsub3 = realtimePool.subscribe(sseUrl, 'SECTION_COMPLETED', handleUpdate)

    return () => {
      unsub1()
      unsub2()
      unsub3()
    }
  }, [entityType, entityId, queryClient])

  const summary = headerResponse?.data

  // Derived state from resolveCurrentState query (or fallback to initialState)
  const currentState = summary?.currentState?.stateCode || initialState

  // Desk holder details
  const desks = summary?.holder?.desks || ['Unit Office']
  const holderUsers = summary?.holder?.users || []
  const userNames = holderUsers.map((u) => u.name)
  const vacantCount = summary?.holder?.vacantCount ?? 0
  const sinceTs = summary?.holder?.sinceTs ?? Date.now()

  // Claim State Resolution
  const isClaimed = Boolean(summary?.claim?.isClaimed || holderUsers.length > 0 || !summary)
  const claimantId = summary?.claim?.claimedBy ?? (holderUsers[0]?.id ? Number(holderUsers[0].id) : null)
  const claimantName = summary?.claim?.claimantName ?? holderUsers[0]?.name ?? (claimantId ? `User #${claimantId}` : undefined)

  const isClaimedByMe = Boolean(isClaimed && currentUserId !== null && (claimantId === currentUserId || privileged))
  const isClaimedByOther = Boolean(isClaimed && currentUserId !== null && claimantId !== currentUserId && !privileged && summary)

  // Previous Actor Recall Eligibility
  const previousAction = summary?.previousAction
  const isPreviousForwarder = Boolean(
    previousAction &&
    currentUserId !== null &&
    previousAction.actorId === currentUserId &&
    previousAction.canRecallOrReforward &&
    !isClaimed
  )

  const claimMutation = useMutation({
    mutationFn: async ({ action }: { action: 'CLAIM' | 'RELEASE' }) => {
      const procId = summary?.processId
      if (!procId) throw new Error('Process ID not resolved')
      const res = await fetch('/api/workflow/spine/claim', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ processId: procId, action }),
      })
      const json = await res.json()
      if (!res.ok) throw new Error(json.error || 'Failed to update desk claim')
      return json
    },
    onSuccess: (_, vars) => {
      toast.success(
        vars.action === 'CLAIM'
          ? t('claim_success', 'Workflow proposal pinned to your desk')
          : t('release_success', 'Proposal unpinned from desk')
      )
      queryClient.invalidateQueries({ queryKey: ['workflow-header', entityType, entityId] })
      queryClient.invalidateQueries({ queryKey: ['workflow-spine-route'] })
      queryClient.invalidateQueries({ queryKey: ['workflow-spine-inbox'] })
    },
    onError: (err: any) => {
      toast.error(err.message || 'Claim action failed')
    },
  })

  // Review-Out details
  const reviewOut = summary?.reviewOut
  const isReviewOutOpen = Boolean(reviewOut?.isOpen)

  // SLA details
  const sla = summary?.sla
  const isOverdue = Boolean(sla?.isOverdue)

  const handleOpenRouting = (action: WorkflowActionType) => {
    setRoutingAction(action)
    setIsRoutingDialogOpen(true)
  }

  const handleRoutingSuccess = () => {
    queryClient.invalidateQueries({ queryKey: ['workflow-header', entityType, entityId] })
    queryClient.invalidateQueries({ queryKey: ['proposal-workflow-header', entityId] })
    queryClient.invalidateQueries({ queryKey: ['proposal-section-status', entityId] })
    queryClient.invalidateQueries({ queryKey: ['workflow-spine-route'] })
    queryClient.invalidateQueries({ queryKey: ['workflow-spine-readiness'] })
    onActionSuccess?.()
    router.refresh()
  }

  const handleDownloadDossier = async () => {
    try {
      setIsDownloadingDossier(true)
      const res = await fetch(
        `/api/dossier/${encodeURIComponent(entityType)}/${encodeURIComponent(entityId)}/download`
      )
      if (!res.ok) {
        const err = await res.json().catch(() => ({ error: 'Failed to download dossier' }))
        throw new Error(err.error || err.message || 'Failed to download dossier')
      }
      const blob = await res.blob()
      const url = window.URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      const disposition = res.headers.get('content-disposition')
      let fileName = `dossier-${entityCode || entityId}.zip`
      if (disposition && disposition.includes('filename=')) {
        const match = disposition.match(/filename="?([^"]+)"?/)
        if (match && match[1]) fileName = match[1]
      }
      a.download = fileName
      document.body.appendChild(a)
      a.click()
      window.URL.revokeObjectURL(url)
      document.body.removeChild(a)
      toast.success(t('dossier_download_started', 'Dossier docket download started'))
    } catch (e: any) {
      toast.error(t('dossier_download_fail', 'Failed to download dossier docket'), {
        description: e.message,
      })
    } finally {
      setIsDownloadingDossier(false)
    }
  }

  return (
    <div className={cn('space-y-3', className)}>
      {/* Breadcrumb Navigation */}
      {breadcrumbs.length > 0 && (
        <nav aria-label={t('breadcrumb', 'Breadcrumb')} className="flex items-center gap-1.5 text-xs text-muted-foreground">
          {breadcrumbs.map((crumb, idx) => (
            <React.Fragment key={idx}>
              {idx > 0 && <ChevronRight className="h-3 w-3 shrink-0" aria-hidden="true" />}
              {crumb.href ? (
                <Link
                  href={crumb.href}
                  className="transition-colors hover:text-brand focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-ring rounded-md"
                >
                  {crumb.label}
                </Link>
              ) : (
                <span className="truncate">{crumb.label}</span>
              )}
            </React.Fragment>
          ))}
          {entityCode && !breadcrumbs.some((c) => c.label === entityCode) && (
            <>
              <ChevronRight className="h-3 w-3 shrink-0" aria-hidden="true" />
              <span aria-current="page" className="truncate font-mono font-medium text-foreground">
                {entityCode}
              </span>
            </>
          )}
        </nav>
      )}

      {/* Unified Hero Header Card */}
      <div className="flex flex-wrap items-center justify-between gap-4 p-4 rounded-xl border border-border/70 bg-card shadow-xs">
        {/* Left: Identity, Canonical State, Badges & Single Desk Holder Chip */}
        <div className="flex items-center gap-3 min-w-0 flex-1">
          <BackButton variant="outline" className="shrink-0" />
          <div className="min-w-0 space-y-1.5">
            <div className="flex items-center gap-2.5 flex-wrap">
              <h1 className="text-xl font-bold tracking-tight text-foreground truncate">{title}</h1>
              {entityCode && entityCode.trim() !== title?.trim() && (
                <span className="font-mono text-xs text-muted-foreground shrink-0">({entityCode})</span>
              )}
              <StateBadge state={currentState} size="md" />
              {badges}
            </div>

            {subtitle && (
              <p className="text-xs text-muted-foreground line-clamp-1 max-w-4xl">{subtitle}</p>
            )}

            {/* Sub-strip: Single Desk Holder chip, Overdue SLA chip, Review-out badge */}
            <div className="flex items-center gap-2 flex-wrap pt-0.5">
              <div className="inline-flex items-center gap-1.5 text-xs text-muted-foreground bg-muted/40 px-2.5 py-1 rounded-lg border border-border/50">
                <Users className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                <span>
                  <strong className="text-foreground">{t('holder_with', 'With')}: </strong>
                  {desks.join(', ')}
                  {userNames.length > 0 ? (
                    <span>
                      {' '}&middot; <span className="text-foreground font-medium">{userNames.join(', ')}</span>
                    </span>
                  ) : vacantCount > 0 ? (
                    <span className="text-warning-600 dark:text-warning-400 font-semibold">
                      {' '}&middot; {t('vacant', 'VACANT')}
                    </span>
                  ) : null}
                  <span className="opacity-70"> &middot; {timeAgo(sinceTs)}</span>
                </span>
              </div>

              {isOverdue && (
                <TooltipProvider>
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <Badge
                        variant="destructive"
                        className="gap-1 text-xs font-semibold bg-destructive-600 hover:bg-destructive-700 text-white shadow-xs cursor-help animate-pulse"
                      >
                        <AlertTriangle className="h-3 w-3" />
                        {sla?.overdueDays && sla.overdueDays > 0
                          ? `Overdue by ${sla.overdueDays}d`
                          : `Overdue by ${Math.max(1, sla?.overdueHours ?? 1)}h`}
                      </Badge>
                    </TooltipTrigger>
                    <TooltipContent>
                      <p className="text-xs">
                        {t('sla_deadline_passed', 'Statutory SLA deadline passed')}:{' '}
                        {sla?.dueAt ? new Date(sla.dueAt).toLocaleDateString() : 'Immediate'}
                      </p>
                    </TooltipContent>
                  </Tooltip>
                </TooltipProvider>
              )}

              {isReviewOutOpen && (
                <Badge
                  variant="outline"
                  className="gap-1.5 px-2 py-0.5 text-xs font-semibold bg-warning-500/15 text-warning-800 dark:text-warning-300 border-warning-500/30"
                >
                  <Clock className="h-3 w-3 text-warning-600 dark:text-warning-400 animate-spin" />
                  <span>
                    {t('review_out', 'Out for review')}: {reviewOut?.reviewerName || 'Reviewer'} &middot;{' '}
                    {reviewOut?.requestedAtTs ? timeAgo(reviewOut.requestedAtTs) : 'Pending'}
                  </span>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => setIsReviewDialogOpen(true)}
                    className="h-5 px-1.5 text-xs text-warning-700 dark:text-warning-300 underline font-semibold hover:bg-warning-500/20"
                  >
                    {t('view_comment', 'View Comment')}
                  </Button>
                </Badge>
              )}
            </div>
          </div>
        </div>

        {/* Right: Consolidated Action Toolbar */}
        <div className="flex items-center gap-2 shrink-0">
          {/* SCENARIO 1: Claimed by another officer — locked */}
          {isClaimedByOther ? (
            <Badge
              variant="outline"
              className="border-warning-500/40 bg-warning-500/10 text-warning-800 dark:text-warning-300 text-xs gap-1.5 h-8 px-2.5 font-medium"
            >
              <Lock className="h-3.5 w-3.5 text-warning-600" />
              <span>{t('claimed_by', 'Claimed by')} {claimantName}</span>
            </Badge>
          ) : !isClaimed ? (
            /* SCENARIO 2: Unclaimed */
            isPreviousForwarder ? (
              <Button
                size="sm"
                variant="outline"
                onClick={() => setIsReExecuteDialogOpen(true)}
                className="gap-1.5 border-info-500/40 text-info-800 dark:text-info-300 hover:bg-info-500/10 text-xs font-semibold h-8"
              >
                <Undo2 className="h-3.5 w-3.5" />
                <span>{t('recall_reforward_btn', 'Recall / Re-Forward')}</span>
              </Button>
            ) : (
              <Button
                size="sm"
                variant="brand"
                onClick={() => claimMutation.mutate({ action: 'CLAIM' })}
                disabled={claimMutation.isPending || !summary?.processId}
                className="gap-1.5 shadow-xs text-xs font-semibold h-8"
              >
                {claimMutation.isPending ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <UserCheck className="h-3.5 w-3.5" />
                )}
                <span>{t('claim_desk', 'Claim Desk')}</span>
              </Button>
            )
          ) : (
            /* SCENARIO 3: Claimed by Me — Show Forward, Return, Review options */
            <>
              {isReviewOutOpen ? (
                <Button
                  size="sm"
                  variant="brand"
                  onClick={() => handleOpenRouting('REQUEST_REVIEW')}
                  className="gap-1.5 shadow-xs text-xs font-semibold h-8"
                >
                  <Eye className="h-3.5 w-3.5" />
                  <span>{t('action_review', 'Review')}</span>
                </Button>
              ) : (
                <Button
                  size="sm"
                  variant="brand"
                  onClick={() => handleOpenRouting('FORWARD')}
                  className="gap-1.5 shadow-xs text-xs font-semibold h-8"
                >
                  <Send className="h-3.5 w-3.5" />
                  <span>{primaryActionLabel ?? t('action_forward', 'Forward')}</span>
                </Button>
              )}

              {/* Action Dropdown (...) for Secondary Actions */}
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    variant="outline"
                    size="sm"
                    className="h-8 w-8 p-0"
                    aria-label={t('more_actions', 'More Actions')}
                  >
                    <MoreHorizontal className="h-4 w-4" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-56">
                  <DropdownMenuItem onClick={() => handleOpenRouting('RETURN')}>
                    <Undo2 className="mr-2 h-4 w-4 text-warning-600" />
                    <span>{t('action_return', 'Return')}</span>
                  </DropdownMenuItem>
                  <DropdownMenuItem onClick={() => handleOpenRouting('REQUEST_REVIEW')}>
                    <Eye className="mr-2 h-4 w-4 text-info-600" />
                    <span>{t('action_advisory_review', 'Request Advisory Review')}</span>
                  </DropdownMenuItem>

                  {!hideDossier && (
                    <>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem onClick={handleDownloadDossier} disabled={isDownloadingDossier}>
                        {isDownloadingDossier ? (
                          <Loader2 className="mr-2 h-4 w-4 animate-spin text-muted-foreground" />
                        ) : (
                          <FileArchive className="mr-2 h-4 w-4 text-muted-foreground" />
                        )}
                        <span>{t('download_dossier', 'Download Dossier')}</span>
                      </DropdownMenuItem>
                    </>
                  )}

                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    onClick={() => claimMutation.mutate({ action: 'RELEASE' })}
                    disabled={claimMutation.isPending}
                    className="text-destructive focus:text-destructive text-xs"
                  >
                    <UserCheck className="mr-2 h-3.5 w-3.5" />
                    <span>{t('release_claim', 'Release / Unclaim Desk')}</span>
                  </DropdownMenuItem>

                  {additionalDropdownActions.map((action, idx) => {
                    const ActionIcon = action.icon
                    return (
                      <React.Fragment key={idx}>
                        {action.separatorBefore && <DropdownMenuSeparator />}
                        <DropdownMenuItem onClick={action.onClick} disabled={action.disabled}>
                          {ActionIcon && <ActionIcon className="mr-2 h-4 w-4" />}
                          <span>{action.label}</span>
                        </DropdownMenuItem>
                      </React.Fragment>
                    )
                  })}
                </DropdownMenuContent>
              </DropdownMenu>
            </>
          )}

          {/* Dossier dropdown for non-claimants if dossier not hidden */}
          {!isClaimedByMe && !hideDossier && summary && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="outline"
                  size="sm"
                  className="h-8 w-8 p-0"
                  aria-label={t('more_actions', 'More Actions')}
                >
                  <MoreHorizontal className="h-4 w-4" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-56">
                <DropdownMenuItem onClick={handleDownloadDossier} disabled={isDownloadingDossier}>
                  {isDownloadingDossier ? (
                    <Loader2 className="mr-2 h-4 w-4 animate-spin text-muted-foreground" />
                  ) : (
                    <FileArchive className="mr-2 h-4 w-4 text-muted-foreground" />
                  )}
                  <span>{t('download_dossier', 'Download Dossier')}</span>
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          )}

          {/* Single File Repository Trigger */}
          {!hideFileManager && (
            <EntityFileManagerTrigger
              entityType={entityType}
              entityId={entityId}
              label={t('file_repository', 'File Repository')}
              size="sm"
            />
          )}
        </div>
      </div>

      {/* Unified Routing Action Dialog for Forward / Return / Review */}
      <UnifiedRoutingActionDialog
        open={isRoutingDialogOpen}
        onOpenChange={setIsRoutingDialogOpen}
        entityType={entityType}
        entityId={entityId}
        defaultAction={routingAction}
        onSuccess={handleRoutingSuccess}
      />

      {/* Advisory Review Details Dialog */}
      {isReviewOutOpen && (
        <Dialog open={isReviewDialogOpen} onOpenChange={setIsReviewDialogOpen}>
          <DialogContent className="sm:max-w-md">
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2 text-warning-800 dark:text-warning-400">
                <MessageSquare className="h-4 w-4" />
                {t('advisory_review_details', 'Advisory Review Details')}
              </DialogTitle>
              <DialogDescription className="text-xs">
                {t('review_requested_by', 'Review requested for')} {reviewOut?.reviewerName || 'Designated Reviewer'}
              </DialogDescription>
            </DialogHeader>

            <div className="space-y-3 pt-2 text-sm">
              <div className="rounded-lg bg-muted/40 p-3 border text-xs space-y-1">
                <span className="font-semibold text-muted-foreground uppercase tracking-wider block">
                  {t('justification', 'Justification / Purpose')}:
                </span>
                <p className="text-foreground whitespace-pre-wrap">{reviewOut?.comment}</p>
              </div>

              {reviewOut?.recommendation && (
                <div className="rounded-lg bg-warning-500/10 border border-warning-500/30 p-3 text-xs space-y-1">
                  <span className="font-semibold text-warning-800 dark:text-warning-300 uppercase tracking-wider block">
                    {t('recommendation', 'Recommendation')}:
                  </span>
                  <p className="text-foreground whitespace-pre-wrap">{reviewOut.recommendation}</p>
                </div>
              )}
            </div>
          </DialogContent>
        </Dialog>
      )}
      {/* Re-Execute / Recall Dialog for Previous Forwarder */}
      {previousAction && (
        <ReExecuteRouteDialog
          open={isReExecuteDialogOpen}
          onOpenChange={setIsReExecuteDialogOpen}
          action={{
            routing_action_id: previousAction.id,
            action_type: previousAction.action,
            from_state: previousAction.fromState,
            to_state: previousAction.toState,
            canReExecute: previousAction.canRecallOrReforward,
          }}
          onSuccess={handleRoutingSuccess}
        />
      )}
    </div>
  )
}
