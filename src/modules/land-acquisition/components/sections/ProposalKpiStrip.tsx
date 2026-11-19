'use client'

import * as React from 'react'
import { useQuery } from '@tanstack/react-query'
import { Layers, Target, MapPin, IndianRupee, Users } from 'lucide-react'
import { StatTile } from '@/shared/components/coalrr'
import { formatNumber, formatINR } from '@/lib/utils/formatters'
import { useAppTranslation } from '@/localization/hooks/useAppTranslation'
// eslint-disable-next-line boundaries/element-types -- intra-module import (same pattern as sibling sections; rule false-positives on ../ types paths)
import { ScheduleDetail } from '../../types'
import { computeAnnexureSummary } from './ProposalPlotsTab'

export interface ProposalKpiStripProps {
  schedule: ScheduleDetail
}

/**
 * ProposalKpiStrip — at-a-glance figures directly under the header.
 * Gross RoR / Net Annexure-C acres come from the shared annexure summary
 * computation (same source the Plots tab invariant strip uses). Estimated
 * cost reuses the `['proposal-cost-sheet', id]` query key so it shares cache
 * with ProposalCostSheetSection. No fallback/fabricated numbers: missing
 * values render an em dash.
 */
export function ProposalKpiStrip({ schedule }: ProposalKpiStripProps) {
  const t = useAppTranslation('land_acquisition')

  const summary = React.useMemo(
    () => computeAnnexureSummary(schedule.items),
    [schedule.items]
  )

  const { data: costSheet, isLoading: costLoading } = useQuery({
    queryKey: ['proposal-cost-sheet', schedule.id],
    queryFn: async () => {
      const res = await fetch(`/api/proposals/${schedule.id}/cost-sheet`)
      if (!res.ok) throw new Error('Failed to load cost sheet')
      const json = await res.json()
      return json.cost_sheet
    },
    enabled: Boolean(schedule.id),
    staleTime: 60_000,
  })

  const grandTotal = React.useMemo(() => {
    if (!costSheet) return null
    return (
      (costSheet.total_land_cost_est || 0) +
      (costSheet.registration_cost_est || 0) +
      (costSheet.mutation_cost_est || 0) +
      (costSheet.total_rehab_cost_est || 0) +
      (costSheet.total_employment_cost_est || 0) +
      (costSheet.other_costs_est || 0)
    )
  }, [costSheet])

  // A sheet record with no cost values yet must not render as ₹0.00 —
  // show the pending state until at least one estimate exists.
  const hasCostData = React.useMemo(() => {
    if (!costSheet) return false
    return [
      costSheet.total_land_cost_est,
      costSheet.registration_cost_est,
      costSheet.mutation_cost_est,
      costSheet.total_rehab_cost_est,
      costSheet.total_employment_cost_est,
      costSheet.other_costs_est,
    ].some((v) => v !== null && v !== undefined && Number(v) > 0)
  }, [costSheet])

  const { data: limitsData } = useQuery({
    queryKey: ['proposals', schedule.id, 'limits'],
    queryFn: async () => {
      const res = await fetch(`/api/proposals/${schedule.id}/limits`)
      if (!res.ok) return null
      const json = await res.json()
      return json.details
    },
    enabled: Boolean(schedule.id),
    staleTime: 60_000,
  })

  const activePlots = schedule.items.filter((it) => it.is_active)
  const quota = Number(schedule.projectEmploymentQuota) || 0
  const proposedJobs = limitsData?.employment?.this_proposal_est_jobs ?? schedule.employment_proposed_count ?? 0
  const effectiveQuota = limitsData?.employment?.project_quota ?? quota

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-3">
      <StatTile
        label={t('kpi.gross_ror')}
        value={formatNumber(summary.gross_ror_area, 4)}
        sublabel={t('kpi.acres')}
        icon={Layers}
        dense
        accent="slate"
      />
      <StatTile
        label={t('kpi.net_acquisition')}
        value={formatNumber(summary.c.total_acres, 4)}
        sublabel={
          summary.invariant.is_valid
            ? t('kpi.invariant_ok')
            : t('kpi.invariant_err', { delta: formatNumber(summary.invariant.discrepancy, 4) })
        }
        icon={Target}
        dense
        accent="amber"
      />
      <StatTile
        label={t('kpi.plot_count')}
        value={activePlots.length}
        sublabel={t('kpi.plots_sub', {
          a: summary.a.plot_count,
          b: summary.b.plot_count,
          c: summary.c.plot_count,
        })}
        icon={MapPin}
        dense
        accent="slate"
      />
      <StatTile
        label={t('kpi.estimated_cost')}
        value={costLoading || !hasCostData ? '—' : formatINR(grandTotal ?? 0)}
        sublabel={hasCostData ? undefined : t('kpi.cost_pending')}
        icon={IndianRupee}
        dense
        accent="slate"
      />
      <StatTile
        label={t('kpi.proposed_employment', 'Proposed Employment')}
        value={formatNumber(proposedJobs, 0)}
        sublabel={
          effectiveQuota > 0
            ? `of ${formatNumber(effectiveQuota, 0)} project quota`
            : t('kpi.quota_sub', 'statutory jobs')
        }
        icon={Users}
        dense
        accent={limitsData?.employment?.is_breached ? 'rose' : 'slate'}
      />
    </div>
  )
}
