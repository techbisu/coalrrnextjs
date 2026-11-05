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
  Clock,
  Users,
  ShieldCheck,
  ChevronRight,
  ListChecks,
  AlertTriangle,
} from 'lucide-react'
import { Card, CardHeader, CardTitle, CardContent, CardDescription } from '@/shared/components/ui/card'
import { Badge } from '@/shared/components/ui/badge'
import { Button } from '@/shared/components/ui/button'
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/shared/components/ui/tooltip'
import { UnifiedRoutingActionDialog } from './UnifiedRoutingActionDialog'
import { useAppTranslation } from '@/localization/hooks/useAppTranslation'
import { useAuth } from '@/core/authorization/providers/AuthProvider'
import { useRole } from '@/core/authorization/hooks/useRole'
import { timeAgo } from '@/lib/utils/formatters'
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

  const summary = headerResponse?.data
  const readiness = readinessResponse?.data

  const desks = summary?.holder?.desks || ['Unit Office']
  const holderUsers = summary?.holder?.users || []
  const claimant = holderUsers[0]
  const isClaimed = Boolean(claimant)

  // Gate evaluation
  const isReady = readiness?.isReady ?? true
  const gates = readiness?.gates || []
  const failingGates = gates.filter((g: any) => !g.passed)

  const handleOpenAction = (action: WorkflowActionType) => {
    setRoutingAction(action)
    setIsRoutingDialogOpen(true)
  }

  const handleSuccess = () => {
    queryClient.invalidateQueries({ queryKey: ['workflow-header', entityType, entityId] })
    queryClient.invalidateQueries({ queryKey: ['workflow-spine-readiness', entityType, entityId] })
    queryClient.invalidateQueries({ queryKey: ['workflow-spine-route'] })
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
              <Badge variant="outline" className="border-emerald-500/40 bg-emerald-500/10 text-emerald-700 text-xs gap-1">
                <CheckCircle2 className="h-3 w-3 text-emerald-600" />
                <span>{t('ready', 'Ready')}</span>
              </Badge>
            ) : (
              <Badge variant="outline" className="border-amber-500/40 bg-amber-500/10 text-amber-800 text-xs gap-1">
                <Clock className="h-3 w-3 text-amber-600" />
                <span>{t('pending', 'Prerequisites Pending')}</span>
              </Badge>
            )}
          </div>
          <CardDescription className="text-xs text-muted-foreground pt-1">
            {t('desk_prefix', 'Assigned Desk')}: <strong className="text-foreground">{desks.join(', ')}</strong>
            {isClaimed && (
              <span> &middot; {t('claimant', 'Claimed by')} <strong className="text-primary">{claimant.name}</strong></span>
            )}
          </CardDescription>
        </CardHeader>

        <CardContent className="p-4 pt-2 space-y-3">
          {/* Readiness Gate Summary */}
          {failingGates.length > 0 && (
            <div className="rounded-lg border border-amber-500/30 bg-amber-50/30 dark:bg-amber-950/20 p-2.5 space-y-1 text-xs">
              <span className="font-semibold text-amber-800 dark:text-amber-300 block">
                {t('pending_prerequisites', 'Pending Gate Requirements')}:
              </span>
              <ul className="list-disc pl-4 space-y-0.5 text-muted-foreground">
                {failingGates.map((gate: any, i: number) => (
                  <li key={i}>{gate.reason || gate.name || gate.gate}</li>
                ))}
              </ul>
            </div>
          )}

          {/* Action Trigger Buttons */}
          <div className="grid grid-cols-2 gap-2 pt-1">
            <Button
              size="sm"
              variant="brand"
              onClick={() => handleOpenAction('FORWARD')}
              className="gap-1.5 shadow-xs text-xs font-semibold h-8.5 w-full col-span-2"
            >
              <Send className="h-3.5 w-3.5" />
              <span>{t('action_forward_proposal', 'Forward to Next Stage')}</span>
            </Button>

            <Button
              variant="outline"
              size="sm"
              onClick={() => handleOpenAction('RETURN')}
              className="gap-1.5 border-amber-500/40 text-amber-800 dark:text-amber-300 hover:bg-amber-500/10 text-xs font-semibold h-8 w-full"
            >
              <Undo2 className="h-3.5 w-3.5" />
              <span>{t('action_return', 'Return')}</span>
            </Button>

            <Button
              variant="outline"
              size="sm"
              onClick={() => handleOpenAction('REQUEST_REVIEW')}
              className="gap-1.5 text-blue-700 dark:text-blue-300 hover:bg-blue-500/10 text-xs font-semibold h-8 w-full"
            >
              <Eye className="h-3.5 w-3.5" />
              <span>{t('action_request_review', 'Review')}</span>
            </Button>
          </div>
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
    </div>
  )
}
