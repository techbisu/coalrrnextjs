'use client'

import * as React from 'react'
import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  Send,
  Undo2,
  Eye,
  CheckCircle2,
  AlertCircle,
  AlertTriangle,
  Clock,
  Users,
  ShieldCheck,
  ChevronRight,
  Loader2,
} from 'lucide-react'
import { Badge } from '@/shared/components/ui/badge'
import { Button } from '@/shared/components/ui/button'
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/shared/components/ui/tooltip'
import { useAuth } from '@/core/authorization/providers/AuthProvider'
import { useRole } from '@/core/authorization/hooks/useRole'
import { useAppTranslation } from '@/localization/hooks/useAppTranslation'
import { CHECKABLE_ENTITY_TYPES } from '@/core/config/module-codes.config'
import { UnifiedRoutingActionDialog } from '@/shared/components/coalrr/workflow/UnifiedRoutingActionDialog'
import type { WorkflowHeaderSummary } from '@/core/workflow/services/WorkflowHeaderService'
import type { WorkflowActionType } from '@/shared/schemas/workflow-action.schema'
import { cn } from '@/lib/utils'

export interface ProposalWorkflowActionsBannerProps {
  schedule: {
    id: string
    schedule_code?: string
    state: string
    proposal_title?: string
    acq_mode_id?: number
    [key: string]: any
  }
  onNavigateTab?: (tab: string) => void
  onActionCompleted?: () => void
  className?: string
}

export function ProposalWorkflowActionsBanner({
  schedule,
  onNavigateTab,
  onActionCompleted,
  className,
}: ProposalWorkflowActionsBannerProps) {
  const t = useAppTranslation('workflow')
  const queryClient = useQueryClient()
  const { user } = useAuth()
  const { hasRole, hasAnyRole } = useRole()

  const [isRoutingDialogOpen, setIsRoutingDialogOpen] = useState(false)
  const [routingAction, setRoutingAction] = useState<WorkflowActionType>('FORWARD')

  // 1. Fetch Workflow Header Summary (desks, claimant, SLA, active stage)
  const { data: headerResponse, isLoading: isHeaderLoading } = useQuery<{ data: WorkflowHeaderSummary }>({
    queryKey: ['proposal-workflow-header', schedule.id],
    queryFn: async () => {
      const res = await fetch(`/api/proposals/${schedule.id}/workflow-header`)
      if (!res.ok) throw new Error('Failed to fetch workflow header')
      return res.json()
    },
    staleTime: 15 * 1000,
  })

  // 2. Fetch live Section Readiness & Gate evaluation
  const { data: sectionResponse, isLoading: isSectionsLoading } = useQuery({
    queryKey: ['proposal-section-status', schedule.id],
    queryFn: async () => {
      const res = await fetch(`/api/proposals/${schedule.id}/sections`)
      if (!res.ok) return null
      return res.json()
    },
    staleTime: 10 * 1000,
  })

  const summary = headerResponse?.data
  const currentStateCode = summary?.currentState.stateCode || schedule.state || 'Drafting'
  const currentStateLabel = summary?.currentState.label || currentStateCode
  const currentStateColor = summary?.currentState.color || 'bg-muted text-foreground border-border'

  // Desk holder & claimant information
  const desks = summary?.holder.desks || ['Unit Office']
  const holderUsers = summary?.holder.users || []
  const claimant = holderUsers[0]
  const isClaimed = Boolean(claimant)
  const isVacant = summary?.holder.vacantCount ? summary.holder.vacantCount > 0 : !isClaimed

  // Determine if actionable by logged in user
  const currentUserId = user?.id ? Number(user.id) : null
  const isClaimedByMe = currentUserId !== null && claimant?.id === currentUserId
  const isUserEligibleForDesk = desks.some((deskRole) => hasRole(deskRole)) || isClaimedByMe
  const isActionableByMe = isClaimedByMe || (isVacant && isUserEligibleForDesk)

  // Gate readiness
  const gate = sectionResponse?.data?.gate
  const canForward = gate?.canForward ?? false
  const incompleteSectionNames: string[] = gate?.incompleteSectionNames || []
  const incompleteCount = incompleteSectionNames.length

  const handleOpenAction = (action: WorkflowActionType) => {
    setRoutingAction(action)
    setIsRoutingDialogOpen(true)
  }

  const handleSuccess = () => {
    queryClient.invalidateQueries({ queryKey: ['proposal-workflow-header', schedule.id] })
    queryClient.invalidateQueries({ queryKey: ['proposal-section-status', schedule.id] })
    queryClient.invalidateQueries({ queryKey: ['workflow-spine-route'] })
    queryClient.invalidateQueries({ queryKey: ['workflow-spine-readiness'] })
    onActionCompleted?.()
  }

  return (
    <div
      className={cn(
        'rounded-xl border bg-card p-3.5 shadow-xs transition-all flex flex-col gap-3 md:flex-row md:items-center md:justify-between',
        isActionableByMe ? 'border-primary/40 bg-gradient-to-r from-card to-primary/5' : 'border-border',
        className
      )}
    >
      {/* Left: State Pill + Desk Claimant + User Actionable Status */}
      <div className="flex flex-wrap items-center gap-2.5 min-w-0">
        {/* Canonical Current State Pill */}
        <Badge
          variant="outline"
          className={cn('px-2.5 py-1 text-xs font-bold tracking-tight border shadow-xs', currentStateColor)}
        >
          {currentStateLabel}
        </Badge>

        {/* Desk Holder / Claimant Info */}
        <div className="flex items-center gap-1.5 text-xs text-muted-foreground bg-muted/40 px-2.5 py-1 rounded-lg border border-border/50">
          <Users className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
          <span>
            <strong className="text-foreground">{t('desk_holder_prefix', 'Desk')}:</strong> {desks.join(', ')}
          </span>
          {isClaimed ? (
            <span className="text-foreground font-medium">
              — {t('claimed_by', 'Claimed by')} <strong className="text-primary">{claimant.name}</strong>
            </span>
          ) : (
            <Badge
              variant="outline"
              className="ml-1 px-1.5 py-0 text-[10px] font-bold border-amber-500/40 bg-amber-500/10 text-amber-800 dark:text-amber-300"
            >
              {t('desk_unassigned', 'UNCLAIMED')}
            </Badge>
          )}
        </div>

        {/* Actionable by You Badge */}
        {isActionableByMe && (
          <Badge
            variant="outline"
            className="gap-1 px-2.5 py-1 text-xs font-semibold bg-emerald-500/15 text-emerald-800 dark:text-emerald-300 border-emerald-500/30"
          >
            <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
            <span>{t('actionable_by_you', 'Actionable by You')}</span>
          </Badge>
        )}

        {/* Pre-Flight Readiness Quick Badge */}
        {canForward ? (
          <Badge
            variant="outline"
            className="gap-1.5 px-2.5 py-1 text-xs font-semibold bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/30"
          >
            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
            <span>{t('ready_to_forward', 'Ready to Forward')}</span>
          </Badge>
        ) : (
          <TooltipProvider>
            <Tooltip>
              <TooltipTrigger asChild>
                <button
                  type="button"
                  onClick={() => {
                    const firstIncomplete = incompleteSectionNames[0]?.toLowerCase() || ''
                    if (firstIncomplete.includes('plot') || firstIncomplete.includes('cost')) {
                      onNavigateTab?.('plots')
                    } else {
                      onNavigateTab?.('checklist')
                    }
                  }}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium bg-amber-500/15 text-amber-800 dark:text-amber-300 border border-amber-500/30 hover:bg-amber-500/25 transition-colors cursor-pointer"
                >
                  <AlertCircle className="h-3.5 w-3.5 text-amber-600" />
                  <span>
                    {t('prerequisites_pending_count', {
                      defaultValue: `Prerequisites Pending (${incompleteCount})`,
                      count: incompleteCount,
                    })}
                  </span>
                </button>
              </TooltipTrigger>
              <TooltipContent className="max-w-xs text-xs">
                <p className="font-semibold mb-1">{t('pending_sections_title', 'Pending Prerequisites:')}</p>
                <ul className="list-disc pl-4 space-y-0.5">
                  {incompleteSectionNames.map((name, i) => (
                    <li key={i}>{name}</li>
                  ))}
                </ul>
              </TooltipContent>
            </Tooltip>
          </TooltipProvider>
        )}
      </div>

      {/* Right: Primary Workflow Transition Actions */}
      <div className="flex items-center gap-2 shrink-0 flex-wrap">
        {/* Forward Proposal Button */}
        <Button
          size="sm"
          onClick={() => handleOpenAction('FORWARD')}
          className="gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white shadow-xs text-xs font-semibold h-8"
        >
          <Send className="h-3.5 w-3.5" />
          <span>{t('action_forward_proposal', 'Forward Proposal')}</span>
        </Button>

        {/* Return Proposal Button */}
        <Button
          variant="outline"
          size="sm"
          onClick={() => handleOpenAction('RETURN')}
          className="gap-1.5 border-amber-500/40 text-amber-800 dark:text-amber-300 hover:bg-amber-500/10 text-xs font-semibold h-8"
        >
          <Undo2 className="h-3.5 w-3.5" />
          <span>{t('action_return_proposal', 'Return')}</span>
        </Button>

        {/* Advisory Review Button */}
        <Button
          variant="ghost"
          size="sm"
          onClick={() => handleOpenAction('REQUEST_REVIEW')}
          className="gap-1.5 text-blue-700 dark:text-blue-300 hover:bg-blue-500/10 text-xs font-semibold h-8"
        >
          <Eye className="h-3.5 w-3.5" />
          <span>{t('action_advisory_review', 'Request Review')}</span>
        </Button>
      </div>

      {/* Modal Dialog for executing chosen action */}
      <UnifiedRoutingActionDialog
        open={isRoutingDialogOpen}
        onOpenChange={setIsRoutingDialogOpen}
        entityType={CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE}
        entityId={schedule.id}
        defaultAction={routingAction}
        onSuccess={handleSuccess}
        onNavigateTab={onNavigateTab}
      />
    </div>
  )
}

