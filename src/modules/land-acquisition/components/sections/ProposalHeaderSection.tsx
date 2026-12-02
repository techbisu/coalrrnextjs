'use client'

import * as React from 'react'
import { useState, useEffect } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Clock, AlertTriangle, MessageSquare, Users, ShieldAlert, ArrowRight, ExternalLink } from 'lucide-react'
import { Badge } from '@/shared/components/ui/badge'
import { Button } from '@/shared/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/shared/components/ui/dialog'
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/shared/components/ui/tooltip'
import { EntityFileManagerTrigger } from '@/shared/components/coalrr'
import { ACQ_LAND_SCHEDULE } from '@/core/config/module-codes.config'
import { useAppTranslation } from '@/localization/hooks/useAppTranslation'
import { timeAgo } from '@/lib/utils/formatters'
import type { WorkflowHeaderSummary } from '@/core/workflow/services/WorkflowHeaderService'
import { realtimePool } from '@/shared/utils/realtime-client'

export interface ProposalHeaderSectionProps {
  schedule: {
    id: string
    schedule_code: string
    state: string
    proposal_title?: string
    description?: string
    acq_mode_id?: number
    [key: string]: any
  }
  userRole?: string
  checklistSummary?: {
    total: number
    completed: number
    isComplete: boolean
  }
  onExecuteAction?: () => void
  onOpenDocumentWorkspace?: (templateCode: string) => void
}

export function ProposalHeaderSection({
  schedule,
  userRole,
}: ProposalHeaderSectionProps) {
  const t = useAppTranslation('workflow')
  const queryClient = useQueryClient()
  const [isReviewDialogOpen, setIsReviewDialogOpen] = useState(false)

  // 1. Fetch Header Summary from Canonical Single Spine
  const { data: headerResponse, isLoading } = useQuery<{ data: WorkflowHeaderSummary }>({
    queryKey: ['proposal-workflow-header', schedule.id],
    queryFn: async () => {
      const res = await fetch(`/api/proposals/${schedule.id}/workflow-header`)
      if (!res.ok) {
        throw new Error('Failed to fetch workflow header')
      }
      return res.json()
    },
    staleTime: 15 * 1000,
    refetchInterval: 30 * 1000,
  })

  // 2. Realtime SSE listener (multiplexed via shared connection pool)
  useEffect(() => {
    if (!schedule.id) return
    const sseUrl = `/api/workflow/realtime/stream?entityType=${ACQ_LAND_SCHEDULE}&entityId=${encodeURIComponent(
      schedule.id
    )}`

    const handleUpdate = () => {
      queryClient.invalidateQueries({
        queryKey: ['proposal-workflow-header', schedule.id],
      })
    }

    const unsub1 = realtimePool.subscribe(sseUrl, 'WORKFLOW_UPDATED', handleUpdate)
    const unsub2 = realtimePool.subscribe(sseUrl, 'WORKFLOW_ROUTE_CHANGED', handleUpdate)
    const unsub3 = realtimePool.subscribe(sseUrl, 'SECTION_COMPLETED', handleUpdate)

    return () => {
      unsub1()
      unsub2()
      unsub3()
    }
  }, [schedule.id, queryClient])

  const summary = headerResponse?.data

  // Derived state from resolveCurrentState query (or fallback to schedule.state)
  const currentStateCode = summary?.currentState.stateCode || schedule.state || 'DRAFTING'
  const currentStateLabel = summary?.currentState.label || currentStateCode
  const currentStateColor = summary?.currentState.color || 'bg-muted text-foreground border-border'

  // Holder details
  const desks = summary?.holder.desks || ['Unit Office']
  const userNames = summary?.holder.users.map((u) => u.name) || []
  const vacantCount = summary?.holder.vacantCount ?? 0
  const sinceTs = summary?.holder.sinceTs ?? Date.now()

  // Review-Out details
  const reviewOut = summary?.reviewOut
  const isReviewOutOpen = Boolean(reviewOut?.isOpen)

  // SLA details
  const sla = summary?.sla
  const isOverdue = Boolean(sla?.isOverdue)

  return (
    <div className="space-y-3">
      {/* Primary Workspace Header Card */}
      <div className="flex flex-wrap items-center justify-between gap-3 bg-card p-3.5 border rounded-xl shadow-xs">
        {/* Left: State Badge + Holder Strip */}
        <div className="flex flex-wrap items-center gap-3 min-w-0">
          {/* Canonical State Badge */}
          <div className="flex items-center gap-2 shrink-0">
            <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
              {t('state_label', 'Status')}:
            </span>
            <Badge
              variant="outline"
              className={`px-2.5 py-1 text-xs font-bold tracking-tight border shadow-xs ${currentStateColor}`}
            >
              {currentStateLabel}
            </Badge>
          </div>

          {/* Current Holder Strip */}
          <div className="flex items-center gap-2 text-xs text-muted-foreground bg-muted/40 px-3 py-1.5 rounded-lg border border-border/50">
            <Users className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
            <span>
              <strong className="text-foreground">{t('holder_with', 'With')}: </strong>
              {desks.join(', ')}
              {userNames.length > 0 && (
                <span> — users <span className="text-foreground font-medium">{userNames.join(', ')}</span></span>
              )}
              {vacantCount > 0 && (
                <span className="text-warning-600 dark:text-warning-400 font-semibold">
                  , {vacantCount} {t('vacant', 'VACANT')}
                </span>
              )}
              <span className="opacity-70"> · {t('since', 'since')} {timeAgo(sinceTs)}</span>
            </span>

            {/* SLA Chip (Overdue) */}
            {isOverdue && (
              <TooltipProvider>
                <Tooltip>
                  <TooltipTrigger asChild>
                    <Badge
                      variant="destructive"
                      className="ml-1 gap-1 text-xs font-semibold bg-destructive-600 hover:bg-destructive-700 text-white shadow-xs cursor-help animate-pulse"
                    >
                      <AlertTriangle className="h-3 w-3" />
                      {sla?.overdueDays && sla.overdueDays > 0
                        ? t('sla_overdue_days', `Overdue by ${sla.overdueDays}d`)
                        : t('sla_overdue_hours', `Overdue by ${Math.max(1, sla?.overdueHours ?? 1)}h`)}
                    </Badge>
                  </TooltipTrigger>
                  <TooltipContent>
                    <p className="text-xs">
                      {t('sla_deadline_passed', 'Statutory SLA deadline passed')}: {sla?.dueAt ? new Date(sla.dueAt).toLocaleDateString() : 'Immediate'}
                    </p>
                  </TooltipContent>
                </Tooltip>
              </TooltipProvider>
            )}
          </div>

          {/* Review-Out Badge (when REVIEW_REQUEST open) */}
          {isReviewOutOpen && (
            <div className="flex items-center gap-1.5">
              <Badge
                variant="outline"
                className="gap-1.5 px-2.5 py-1 text-xs font-semibold bg-warning-500/15 text-warning-800 dark:text-warning-300 border-warning-500/30"
              >
                <Clock className="h-3 w-3 text-warning-600 dark:text-warning-400 animate-spin" />
                <span>
                  {t('review_out', 'Out for review')}: {reviewOut?.reviewerName || 'Reviewer'} · {reviewOut?.requestedAtTs ? timeAgo(reviewOut.requestedAtTs) : 'Pending'}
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
            </div>
          )}
        </div>

        {/* Right: Actions */}
        <div className="flex items-center gap-2 shrink-0">
          <EntityFileManagerTrigger
            entityType={ACQ_LAND_SCHEDULE}
            entityId={schedule.id}
            label={t('open_file_repo', 'File Workspace')}
            size="sm"
          />
        </div>
      </div>

      {/* Review Request Comment Dialog */}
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
    </div>
  )
}
