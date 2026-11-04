'use client'

import * as React from 'react'
import { ManualMilestonePanel, useMilestoneDefinitions } from '@/shared/components/coalrr'
import type { Milestone } from '@/shared/components/coalrr'
import { MODULE_CODES, CHECKABLE_ENTITY_TYPES, resolveWorkflowCode } from '@/core/config/module-codes.config'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'

export interface ProposalMilestonesSectionProps {
  proposalId: string
  acqModeId?: number | string
}

export function ProposalMilestonesSection({
  proposalId,
  acqModeId,
}: ProposalMilestonesSectionProps) {
  const qc = useQueryClient()
  const workflowCode = acqModeId
    ? resolveWorkflowCode(MODULE_CODES.LAND_SCHEDULE, acqModeId)
    : MODULE_CODES.LAND_SCHEDULE

  const { definitions: milestoneDefinitions } = useMilestoneDefinitions(
    workflowCode,
    CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
    acqModeId
  )

  const { data: milestones = [] } = useQuery<Milestone[]>({
    queryKey: ['proposals', proposalId, 'milestones'],
    queryFn: async () => {
      const r = await fetch(`/api/milestones/proposal/${proposalId}`)
      if (!r.ok) return []
      return r.json()
    }
  })

  const addMilestone = useMutation({
    mutationFn: async (data: any) => {
      const r = await fetch(`/api/milestones/proposal/${proposalId}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
      })
      const json = await r.json()
      if (!r.ok) throw new Error(json.error ?? 'Failed to record milestone')
      return json
    },
    onSuccess: () => {
      toast.success('Milestone recorded')
      qc.invalidateQueries({ queryKey: ['proposals', proposalId, 'milestones'] })
    },
    onError: (err: Error) => toast.error(err.message),
  })

  return (
    <div className="space-y-4">
      <ManualMilestonePanel
        entityType={CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE}
        entityId={proposalId}
        milestones={milestones}
        config={milestoneDefinitions}
        onAddSubmit={async (ms) => {
          await addMilestone.mutateAsync(ms)
        }}
      />
    </div>
  )
}
