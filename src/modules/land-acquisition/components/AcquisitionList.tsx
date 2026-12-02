'use client'

import * as React from 'react'
import Link from 'next/link'
import { ClipboardList, Layers } from 'lucide-react'
import { StateBadge } from '@/shared/components/coalrr'
import { formatNumber, timeAgo } from '@/lib/utils/formatters'
import { Badge } from '@/shared/components/ui/badge'
import { Alert, AlertDescription, AlertTitle } from '@/shared/components/ui/alert'
import { MODE_META, ANNEXURE_META, ScheduleListItem } from '../types'
import { NewProposalAction } from './NewProposalAction'
import { Can } from '@/authorization/components/Can'
import { useAppTranslation } from '@/localization/hooks/useAppTranslation'

function AnnexurePill({ tag, count }: { tag: 'A' | 'B' | 'C'; count: number }) {
  const meta = ANNEXURE_META[tag]
  return (
    <div className={`rounded-md border px-2 py-1 ${meta.color}`} title={`Annexure ${meta.label} (${meta.desc})`}>
      <div className="text-xs font-semibold uppercase">Anx. {meta.label}</div>
      <div className="text-sm font-bold tabular-nums">{count}</div>
    </div>
  )
}

export function AcquisitionList({ schedules }: { schedules: ScheduleListItem[] }) {
  const t = useAppTranslation('land_acquisition')
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold tracking-tight">{t('title')}</h2>
          <p className="text-sm text-muted-foreground">
            Module M2 · Plot schedules · CL-1 mode-specific checklists · spec §1.2.1 Journey A
          </p>
        </div>
        <Can permission="acquisition.create">
          <NewProposalAction />
        </Can>
      </div>

      {schedules.length === 0 ? (
        <Alert>
          <ClipboardList className="h-4 w-4" />
          <AlertTitle>{t('no_proposals_title', 'No acquisition proposals yet')}</AlertTitle>
          <AlertDescription>
            {t('no_proposals_desc', 'Create your first land acquisition proposal against a locked project baseline to begin the CL-1 checklist + area/HQ vetting workflow.')}
          </AlertDescription>
        </Alert>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {schedules.map((s) => {
            const mode = MODE_META[s.acq_mode_id] ?? {
              label: s.acq_mode_id.toString(), checklistCode: 'CL-1', color: 'border-border bg-muted text-foreground',
            }
            return (
              <Link
                key={s.id}
                href={`/proposals?schedule_id=${s.id}`}
                className="group flex flex-col rounded-lg border border-border/60 bg-card p-4 text-left transition hover:border-warning hover:shadow-md"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-sm font-medium">{s.schedule_code}</span>
                  <StateBadge state={s.state} />
                </div>

                {s.proposal_title && s.proposal_title !== s.schedule_code && (
                  <h3 className="mt-2 line-clamp-1 text-sm font-semibold">{s.proposal_title}</h3>
                )}
                {s.description && (
                  <p className="mt-1 line-clamp-2 text-xs text-muted-foreground">{s.description}</p>
                )}
                <div className="mt-1.5">
                  <p className="text-xs font-medium text-muted-foreground">{s.projectName}</p>
                  {s.ecl_proj_cd && (
                    <p className="mt-0.5 text-xs text-muted-foreground font-mono">{s.ecl_proj_cd}</p>
                  )}
                </div>

                <div className="mt-3 flex flex-wrap items-center gap-1.5">
                  <Badge variant="outline" className={`font-mono text-xs ${mode.color}`}>
                    {mode.checklistCode} · {mode.label}
                  </Badge>
                </div>

                <div className="mt-3 grid grid-cols-1 sm:grid-cols-3 gap-2 border-t border-border/60 pt-3 text-center">
                  <AnnexurePill tag="A" count={s.itemSummary?.annexure_a ?? 0} />
                  <AnnexurePill tag="B" count={s.itemSummary?.annexure_b ?? 0} />
                  <AnnexurePill tag="C" count={s.itemSummary?.annexure_c ?? 0} />
                </div>

                <div className="mt-3 flex items-center justify-between text-xs text-muted-foreground">
                  <span className="inline-flex items-center gap-1">
                    <Layers className="h-3 w-3" />
                    {formatNumber(s.total_area_acres, 4)} ac
                  </span>
                  <span>{timeAgo(String(s.entry_ts))}</span>
                </div>
              </Link>
            )
          })}
        </div>
      )}
    </div>
  )
}
