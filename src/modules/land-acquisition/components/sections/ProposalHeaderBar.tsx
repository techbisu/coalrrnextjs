'use client'

import * as React from 'react'
import Link from 'next/link'
import { ChevronRight } from 'lucide-react'
import { BackButton } from '@/shared/components/ui/back-button'
import { Badge } from '@/shared/components/ui/badge'
import { StateBadge, EntityFileManagerTrigger, DownloadDossierButton } from '@/shared/components/coalrr'
import { ACQ_LAND_SCHEDULE } from '@/core/config/module-codes.config'
import { useAppTranslation } from '@/localization/hooks/useAppTranslation'
import { MODE_META, ScheduleDetail } from '../../types'

export interface ProposalHeaderBarProps {
  schedule: ScheduleDetail
}

export function ProposalHeaderBar({ schedule }: ProposalHeaderBarProps) {
  const t = useAppTranslation('land_acquisition')
  const mode = MODE_META[schedule.acq_mode_id]
  const modeLabel = mode
    ? (mode.labelKey ? t(mode.labelKey, mode.label) : mode.label)
    : schedule.acq_mode_id.toString()
  const checklistCode = mode?.checklistCode ?? 'CL-1'
  const modeColor = mode?.color ?? 'border-border bg-muted text-foreground'

  return (
    <div className="space-y-4">
      {/* Breadcrumb: Land Acquisition / <schedule code> */}
      <nav aria-label={t('detail.breadcrumb')} className="flex items-center gap-1.5 text-xs text-muted-foreground">
        <Link href="/proposals" className="transition-colors hover:text-brand focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-ring rounded-md">
          {t('detail.crumb_acquisition')}
        </Link>
        <ChevronRight className="h-3 w-3 shrink-0" aria-hidden="true" />
        <span aria-current="page" className="truncate font-mono font-medium text-foreground">
          {schedule.schedule_code}
        </span>
      </nav>

      {/* Clean Seamless Top Page Header */}
      <div className="flex flex-wrap items-center justify-between gap-4 pb-2 border-b border-border/60">
        <div className="flex items-center gap-3 min-w-0 flex-1">
          <BackButton variant="outline" className="shrink-0" />
          <div className="min-w-0 space-y-1">
            <div className="flex items-center gap-2.5 flex-wrap">
              <h1 className="text-xl font-bold tracking-tight text-foreground truncate">{schedule.proposal_title}</h1>
              <StateBadge state={schedule.state} size="md" />
              <Badge variant="outline" className={`font-mono text-xs font-semibold ${modeColor}`}>
                {checklistCode} &bull; {modeLabel}
              </Badge>
            </div>
            {schedule.description && (
              <p className="text-xs text-muted-foreground line-clamp-1 max-w-4xl">{schedule.description}</p>
            )}
          </div>
        </div>

        {/* Action Controls: Reusable Dossier Docket Download + Repository File Trigger */}
        <div className="flex items-center gap-2 shrink-0">
          <DownloadDossierButton
            entityType={ACQ_LAND_SCHEDULE}
            entityId={schedule.id}
            scheduleCodeOrRef={schedule.schedule_code}
            state={schedule.state}
            hideWhenDrafting
            size="sm"
          />

          <EntityFileManagerTrigger
            entityType={ACQ_LAND_SCHEDULE}
            entityId={schedule.id}
            label={t('detail.file_trigger')}
            size="sm"
          />
        </div>
      </div>
    </div>
  )
}
