'use client'

import * as React from 'react'
import { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import {
  Send,
  Undo2,
  Eye,
  CheckCircle2,
  AlertCircle,
  Clock,
  Users,
  ShieldCheck,
  ChevronRight,
  ListChecks,
  AlertTriangle,
  Lock,
  UserCheck,
  UserX,
  Loader2,
  RefreshCw,
} from 'lucide-react'
import { Card, CardHeader, CardTitle, CardContent, CardDescription } from '@/shared/components/ui/card'
import { Badge } from '@/shared/components/ui/badge'
import { Button } from '@/shared/components/ui/button'
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/shared/components/ui/tooltip'
import { UnifiedRoutingActionDialog } from './UnifiedRoutingActionDialog'
import { ReExecuteRouteDialog } from './ReExecuteRouteDialog'
import { useAppTranslation } from '@/localization/hooks/useAppTranslation'
import { useAuth } from '@/core/authorization/providers/AuthProvider'
import { useRole } from '@/core/authorization/hooks/useRole'
import { isPrivileged } from '@/core/authorization/privilege'
import { timeAgo } from '@/lib/utils/formatters'
import { toast } from 'sonner'
import type { WorkflowHeaderSummary } from '@/core/workflow/services/WorkflowHeaderService'
import type { WorkflowActionType } from '@/shared/schemas/workflow-action.schema'
import { cn } from '@/lib/utils'

export interface GenericWorkflowActionCenterProps {
  entityType: string
  entityId: string
  onNavigateTab?: (tabId: string) => void
  onActionSuccess?: () => void
  metadataSlot?: React.ReactNode
  className?: string
}

export function GenericWorkflowActionCenter({
  entityType,
  entityId,
  onNavigateTab,
  onActionSuccess,
  metadataSlot,
  className,
}: GenericWorkflowActionCenterProps) {
  const t = useAppTranslation('workflow')
  const queryClient = useQueryClient()
  const { user } = useAuth()
  const { hasRole } = useRole()

  const [isRoutingDialogOpen, setIsRoutingDialogOpen] = useState(false)
  const [routingAction, setRoutingAction] = useState<WorkflowActionType>('FORWARD')
  const [isReExecuteDialogOpen, setIsReExecuteDialogOpen] = useState(false)

  // 1. Fetch Workflow Header Summary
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
  })

  // 2. Fetch Spine Readiness
  const { data: readinessResponse } = useQuery<{ data: any }>({
    queryKey: ['workflow-spine-readiness', entityType, entityId],
    queryFn: async () => {
      const res = await fetch(
        `/api/workflow/spine/readiness?entityType=${encodeURIComponent(entityType)}&entityId=${encodeURIComponent(entityId)}`
      )
      if (!res.ok) return null
      return res.json()
    },
    staleTime: 10 * 1000,
  })

  // 3. Fetch Available Spine Routes (hide unsupported actions such as REQUEST_REVIEW)
  const { data: routeResponse } = useQuery<{
    data?: { routes?: Array<{ action?: string | null }> }
  } | null>({
    queryKey: ['workflow-spine-route', entityType, entityId],
    queryFn: async () => {
      const res = await fetch(
        `/api/workflow/spine/route?entityType=${encodeURIComponent(entityType)}&entityId=${encodeURIComponent(entityId)}`
      )
      if (!res.ok) return null
      return res.json()
    },
    enabled: Boolean(entityType && entityId),
    staleTime: 15 * 1000,
  })

  const summary = headerResponse?.data
  const readiness = readinessResponse?.data
  const freezeStatus = summary?.freezeStatus ?? null
  const isFrozen = Boolean(freezeStatus?.isFrozen)
  const supportsReview = Boolean(
    (routeResponse?.data?.routes ?? []).some(
      (r) => String(r?.action || '').toUpperCase() === 'REQUEST_REVIEW'
    )
  )

  const currentUserId = user?.id ? Number(user.id) : null
  const actorRoles = user?.roles || []
  const actorPerms = user?.permissions || []
  const privileged = isPrivileged({ permissions: actorPerms, roles: actorRoles })

  const desks = summary?.holder?.desks || ['Unit Office']
  const holderUsers = summary?.holder?.users || []
  const claimantUser = holderUsers[0]

  // Claim State Resolution
  const isClaimed = Boolean(summary?.claim?.isClaimed || claimantUser)
  const claimantId = summary?.claim?.claimedBy ?? (claimantUser?.id ? Number(claimantUser.id) : null)
  const claimantName = summary?.claim?.claimantName ?? claimantUser?.name ?? (claimantId ? `User #${claimantId}` : undefined)

  const isClaimedByMe = Boolean(isClaimed && currentUserId !== null && (claimantId === currentUserId || privileged))
  const isClaimedByOther = Boolean(isClaimed && currentUserId !== null && claimantId !== currentUserId && !privileged)

  // Previous Actor Recall Eligibility
  const previousAction = summary?.previousAction
  const isPreviousForwarder = Boolean(
    previousAction &&
    currentUserId !== null &&
    previousAction.actorId === currentUserId &&
    previousAction.canRecallOrReforward &&
    !isClaimed
  )

  // Claim / Unclaim Mutation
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

  // Gate evaluation
  const isReady = readiness?.isReady ?? false
  const gates = readiness?.gates || []
  const failingGates = gates.filter((g: any) => !g.passed)

  const handleOpenAction = (action: WorkflowActionType) => {
    setRoutingAction(action)
    setIsRoutingDialogOpen(true)
  }

  const handleSuccess = () => {
    queryClient.invalidateQueries({ queryKey: ['workflow-header', entityType, entityId] })
    queryClient.invalidateQueries({ queryKey: ['workflow-spine-readiness', entityType, entityId] })
    queryClient.invalidateQueries({ queryKey: ['workflow-readiness'] })
    queryClient.invalidateQueries({ queryKey: ['workflow-history'] })
    queryClient.invalidateQueries({ queryKey: ['milestones'] })
    queryClient.invalidateQueries({ queryKey: ['payrolls'] })
    queryClient.invalidateQueries({ queryKey: ['payroll', entityId] })
    queryClient.invalidateQueries({ queryKey: ['workflow-spine-route'] })
    queryClient.invalidateQueries({ queryKey: ['workflow-spine-inbox'] })
    onActionSuccess?.()
  }

  return (
    <div className={cn('space-y-4', className)}>
      {/* Primary Action Card */}
      <Card className="border-border/70 shadow-xs">
        <CardHeader className="p-4 pb-2">
          <div className="flex items-center justify-between gap-2">
            <CardTitle className="text-sm font-semibold flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-brand" />
              <span>{t('workflow_action_center', 'Workflow Action Center')}</span>
            </CardTitle>
            {isReady ? (
              <Badge variant="outline" className="border-success/40 bg-success-soft text-success-soft-foreground text-xs gap-1">
                <CheckCircle2 className="h-3 w-3 text-success-soft-foreground" />
                <span>{t('ready', 'Ready')}</span>
              </Badge>
            ) : (
              <Badge variant="outline" className="border-warning/40 bg-warning-soft text-warning-soft-foreground text-xs gap-1">
                <Clock className="h-3 w-3 text-warning-soft-foreground" />
                <span>{t('pending', 'Prerequisites Pending')}</span>
              </Badge>
            )}
          </div>
          <CardDescription className="text-xs text-muted-foreground pt-1">
            {t('desk_prefix', 'Assigned Desk')}: <strong className="text-foreground">{desks.join(', ')}</strong>
            {isClaimed && (
              <span> &middot; {t('claimant', 'Claimed by')} <strong className="text-primary">{claimantName}</strong></span>
            )}
          </CardDescription>
        </CardHeader>

        <CardContent className="p-4 pt-2 space-y-3">
          {/* Active Freeze Lock Notice */}
          {isFrozen && (
            <div
              role="status"
              data-testid="workflow-freeze-lock-alert"
              className="rounded-lg border border-warning/40 bg-warning-soft text-warning-soft-foreground p-3 space-y-1 text-xs"
            >
              <div className="flex items-center gap-1.5 font-bold">
                <Lock className="h-4 w-4 shrink-0" />
                <span>{t('workflow_frozen_locked', 'Application Frozen — 21-Day Notice Active')}</span>
              </div>
              <p className="opacity-90 leading-relaxed">
                {freezeStatus?.reason ||
                  t(
                    'workflow_frozen_desc',
                    'Workflow routing, claiming, and edits are locked until the statutory freeze clears.'
                  )}
              </p>
              {freezeStatus?.expiresAtTs !== null && freezeStatus?.expiresAtTs !== undefined && (
                <p className="font-mono text-xs opacity-90">
                  {freezeStatus.windowElapsed
                    ? t('workflow_frozen_window_elapsed', 'Statutory window elapsed — pending clearance.')
                    : `${Math.ceil((freezeStatus.remainingSeconds ?? 0) / 86400)} day(s) remaining`}
                </p>
              )}
            </div>
          )}

          {/* Readiness Gate Summary */}
          {failingGates.length > 0 && (
 <div className="rounded-lg border border-warning/40 bg-warning-soft p-2.5 space-y-1 text-xs">
 <span className="font-semibold text-warning-soft-foreground block">
                {t('pending_prerequisites', 'Pending Gate Requirements')}:
              </span>
              <ul className="list-disc pl-4 space-y-0.5 text-muted-foreground">
                {failingGates.map((gate: any, i: number) => (
                  <li key={i}>{gate.reason || gate.name || gate.gate}</li>
                ))}
              </ul>
            </div>
          )}

          {/* SCENARIO 1: Claimed by another officer — Action buttons locked */}
          {isClaimedByOther && (
 <div className="rounded-lg border border-warning/40 bg-warning-soft p-3 space-y-1.5 text-xs">
 <div className="flex items-center gap-1.5 font-bold text-warning-soft-foreground ">
                <Lock className="h-4 w-4 shrink-0 text-warning-soft-foreground" />
                <span>{t('desk_claimed_locked', 'Desk Claimed — Actions Locked')}</span>
              </div>
              <p className="text-muted-foreground">
                {t(
                  'claimed_by_other_desc',
                  { name: claimantName },
                  `This proposal is claimed by Officer ${claimantName}. Only the claimant can take forward, return, or review actions.`
                )}
              </p>
            </div>
          )}

          {/* SCENARIO 2: Unclaimed Desk Pool */}
          {!isClaimed && (
            <div className="space-y-2.5">
              {/* Subcase 2A: Current user was the previous forwarder — Recall / Re-Forward available! */}
              {isPreviousForwarder && (
 <div className="rounded-lg border border-info/40 bg-info-soft p-3 space-y-2 text-xs">
 <div className="flex items-center gap-1.5 font-bold text-info-soft-foreground ">
                    <RefreshCw className="h-3.5 w-3.5 shrink-0 text-info-soft-foreground" />
                    <span>{t('awaiting_claim_recallable', 'Awaiting Receiving Desk Claim')}</span>
                  </div>
                  <p className="text-muted-foreground">
                    {t(
                      'unclaimed_recall_desc',
                      { desk: desks.join(', ') },
                      `You previously dispatched this proposal to ${desks.join(', ')}. Because no officer has claimed it yet, you can recall it to your desk or re-forward it.`
                    )}
                  </p>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => setIsReExecuteDialogOpen(true)}
                    disabled={isFrozen}
                    className="w-full gap-1.5 border-info/40 text-info-soft-foreground hover:bg-info-soft text-xs font-semibold h-8"
                  >
                    <Undo2 className="h-3.5 w-3.5" />
                    <span>{t('recall_reforward_btn', 'Recall / Re-Forward Proposal')}</span>
                  </Button>
                </div>
              )}

              {/* Subcase 2B: Officer in assigned desk must claim first */}
              <div className="rounded-lg border border-border/80 bg-muted/30 p-3 space-y-2 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-foreground flex items-center gap-1.5">
                    <UserCheck className="h-3.5 w-3.5 text-primary" />
                    <span>{t('unassigned_desk_pool', 'Unclaimed Desk Pool')}</span>
                  </span>
                  <Badge variant="outline" className="text-xs">
                    {t('unassigned', 'Unassigned')}
                  </Badge>
                </div>
                {summary?.claim?.canClaim === false ? (
                  <p className="text-muted-foreground">
                    {t(
                      'claim_desk_restricted',
                      { desk: desks.join(', ') },
                      `Claiming is restricted to the assigned desk (${desks.join(', ')}) within its organizational scope.`
                    )}
                  </p>
                ) : (
                  <>
                    <p className="text-muted-foreground">
                      {t(
                        'claim_desk_prompt',
                        'Claim this proposal to your working desk to unlock forward, return, and review options.'
                      )}
                    </p>
                    <Button
                      size="sm"
                      variant="brand"
                      onClick={() => claimMutation.mutate({ action: 'CLAIM' })}
                      disabled={isFrozen || claimMutation.isPending || !summary?.processId}
                      className="w-full gap-1.5 text-xs font-semibold h-8.5 shadow-xs"
                    >
                      {claimMutation.isPending ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <UserCheck className="h-3.5 w-3.5" />
                      )}
                      <span>{t('claim_desk_action', 'Claim Desk to Take Action')}</span>
                    </Button>
                  </>
                )}
              </div>
            </div>
          )}

          {/* SCENARIO 3: Claimed by current user — Reveal Forward, Return, and Review options */}
          {isClaimedByMe && (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between px-2 py-1 bg-success-soft border border-success/40 rounded-md text-xs">
 <span className="text-success-soft-foreground font-semibold flex items-center gap-1">
                  <UserCheck className="h-3 w-3" />
                  <span>{t('claimed_by_you', 'Claimed by You')}</span>
                </span>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => claimMutation.mutate({ action: 'RELEASE' })}
                  disabled={isFrozen || claimMutation.isPending}
                  className="h-6 px-1.5 text-xs text-muted-foreground hover:text-destructive"
                >
                  <UserX className="h-3 w-3 mr-1" />
                  <span>{t('unclaim', 'Unclaim')}</span>
                </Button>
              </div>

              {/* Action Trigger Buttons for Claimant */}
              <div className="grid grid-cols-2 gap-2 pt-1">
                <Button
                  size="sm"
                  variant="brand"
                  onClick={() => handleOpenAction('FORWARD')}
                  disabled={isFrozen}
                  className="gap-1.5 shadow-xs text-xs font-semibold h-8.5 w-full col-span-2"
                >
                  <Send className="h-3.5 w-3.5" />
                  <span>{t('action_forward_proposal', 'Forward to Next Stage')}</span>
                </Button>

                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => handleOpenAction('RETURN')}
                  disabled={isFrozen}
                  className={cn(
                    'gap-1.5 border-warning/40 text-warning-soft-foreground hover:bg-warning-soft text-xs font-semibold h-8 w-full',
                    !supportsReview && 'col-span-2'
                  )}
                >
                  <Undo2 className="h-3.5 w-3.5" />
                  <span>{t('action_return', 'Return')}</span>
                </Button>

                {supportsReview && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => handleOpenAction('REQUEST_REVIEW')}
                    disabled={isFrozen}
                    className="gap-1.5 text-info-soft-foreground hover:bg-info-soft text-xs font-semibold h-8 w-full"
                  >
                    <Eye className="h-3.5 w-3.5" />
                    <span>{t('action_request_review', 'Review')}</span>
                  </Button>
                )}
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Module-Specific Metadata Card Slot */}
      {metadataSlot}

      {/* Unified Routing Action Dialog */}
      <UnifiedRoutingActionDialog
        open={isRoutingDialogOpen}
        onOpenChange={setIsRoutingDialogOpen}
        entityType={entityType}
        entityId={entityId}
        defaultAction={routingAction}
        onSuccess={handleSuccess}
        onNavigateTab={onNavigateTab}
      />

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
          onSuccess={handleSuccess}
        />
      )}
    </div>
  )
}