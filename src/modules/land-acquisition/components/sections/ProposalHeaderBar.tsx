'use client'

import * as React from 'react'
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { FileCheck2 } from 'lucide-react'
import { Badge } from '@/shared/components/ui/badge'
import {
  GenericWorkflowHeroHeader,
  StatutoryDeclarationDialog,
  type AdditionalWorkflowAction,
} from '@/shared/components/coalrr'
import { ACQ_LAND_SCHEDULE } from '@/core/config/module-codes.config'
import { WORKFLOW_STATES } from '@/core/workflow/config/workflow-states.config'
import { useRole, usePermission } from '@/core/authorization/hooks'
import { useAppTranslation } from '@/localization/hooks/useAppTranslation'
import { resolveProposalTitle, resolveProposalSubtitle } from '@/shared/utils/proposal.utils'
import { MODE_META, ScheduleDetail } from '../../types'

export const STATUTORY_VESTING_STATES: ReadonlySet<string> = new Set<string>([
  WORKFLOW_STATES.LAND_SCHEDULE_CBA.GAZETTE_S9_PUBLISHED,
  WORKFLOW_STATES.LAND_SCHEDULE_RFCTLARR.SEC19_PUBLISHED,
  WORKFLOW_STATES.LAND_SCHEDULE_DP.DEED_EXECUTED,
])

export interface ProposalHeaderBarProps {
  schedule: ScheduleDetail
}

export function ProposalHeaderBar({ schedule }: ProposalHeaderBarProps) {
  const t = useAppTranslation('land_acquisition')
  const router = useRouter()
  const { hasAnyRole } = useRole()
  const { hasPermission } = usePermission()
  const [isStatutoryDialogOpen, setIsStatutoryDialogOpen] = useState(false)

  const mode = MODE_META[schedule.acq_mode_id]
  const modeLabel = mode
    ? (mode.labelKey ? t(mode.labelKey, mode.label) : mode.label)
    : schedule.acq_mode_id?.toString() || 'CBA 1957'
  const checklistCode = mode?.checklistCode ?? 'CL-1'
  const modeColor = mode?.color ?? 'border-border bg-muted text-foreground'

  const canTriggerM3 =
    hasPermission('claim.trigger_m3') ||
    hasAnyRole(['AreaLandOfficer', 'AreaGeneralManager', 'Admin', 'Super Administrator'])

  const currentState = schedule.overall_status || schedule.state || 'DRAFTING'
  const isStatutoryState = STATUTORY_VESTING_STATES.has(currentState)

  const additionalDropdownActions: AdditionalWorkflowAction[] = []
  if (canTriggerM3 && isStatutoryState) {
    additionalDropdownActions.push({
      label: t('detail.open_m3_claims', 'Open M3 Claims'),
      icon: FileCheck2,
      onClick: () => setIsStatutoryDialogOpen(true),
    })
  }

  const title = resolveProposalTitle(
    schedule.proposal_title,
    schedule.projectName,
    schedule.schedule_code
  )
  const subtitle = resolveProposalSubtitle({
    title,
    description: schedule.description,
    proposalNo: schedule.schedule_code,
    projectName: schedule.projectName,
    areaOffice: schedule.area_office,
    mineCd: schedule.mine_cd,
    totalAreaAcres: schedule.total_area_acres,
    plotsCount: schedule.items?.length,
  })

  return (
    <>
      <GenericWorkflowHeroHeader
        entityType={ACQ_LAND_SCHEDULE}
        entityId={schedule.id}
        entityCode={schedule.schedule_code}
        title={title}
        subtitle={subtitle}
        initialState={currentState}
        breadcrumbs={[
          { label: t('detail.crumb_acquisition', 'Land Acquisition'), href: '/proposals' },
        ]}
        badges={
          <Badge variant="outline" className={`font-mono text-xs font-semibold ${modeColor}`}>
            {checklistCode} &bull; {modeLabel}
          </Badge>
        }
        primaryActionLabel={t('action_forward_proposal', 'Forward Proposal')}
        additionalDropdownActions={additionalDropdownActions}
      />

      <StatutoryDeclarationDialog
        proposalId={schedule.id}
        proposalCode={schedule.schedule_code}
        modeId={schedule.acq_mode_id}
        currentState={currentState}
        open={isStatutoryDialogOpen}
        onOpenChange={setIsStatutoryDialogOpen}
        onSuccess={() => {
          router.refresh()
        }}
      />
    </>
  )
}
