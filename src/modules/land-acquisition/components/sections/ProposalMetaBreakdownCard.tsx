'use client'

import * as React from 'react'
import Link from 'next/link'
import { PieChart } from 'lucide-react'
import { CollapsibleSectionCard } from '@/shared/components/coalrr'
import { Badge } from '@/shared/components/ui/badge'
import { UpdateAdjacentMinesDialog } from '../UpdateAdjacentMinesDialog'
import { formatNumber } from '@/lib/utils/formatters'
import { useAppTranslation } from '@/localization/hooks/useAppTranslation'
import { ScheduleDetail } from '../../types'

import { UpdateRatesDialog } from '../UpdateRatesDialog'

// One-accent rule: land categories share the brand hue at descending opacity
// steps instead of decorative status colours (status tokens = status only).
const CATEGORY_RAMP = ['bg-brand', 'bg-brand/70', 'bg-brand/45', 'bg-brand/25', 'bg-brand/15'] as const

const rampAt = (i: number) => CATEGORY_RAMP[i % CATEGORY_RAMP.length]

export interface ProposalMetaBreakdownCardProps {
  schedule: ScheduleDetail
}

export function ProposalMetaBreakdownCard({ schedule }: ProposalMetaBreakdownCardProps) {
  const t = useAppTranslation('land_acquisition')

  const categoryTotals: Record<string, number> = {}
  const totalAcres = Number(schedule.total_area_acres) || 0

  if (schedule.items && schedule.items.length > 0) {
    schedule.items.forEach((item) => {
      const type = item.land_type || 'Tenancy'
      const area = Number(item.area_acres) || 0
      categoryTotals[type] = (categoryTotals[type] || 0) + area
    })
  }

  const categories = Object.entries(categoryTotals)
    .map(([type, acres]) => ({
      type,
      acres,
      percentage: totalAcres > 0 ? (acres / totalAcres) * 100 : 0,
    }))
    .sort((a, b) => b.acres - a.acres)

  const rateTenancyWithEmp = Number((schedule as any).rate_tenancy_with_emp || 0)
  const rateTenancyNoEmp = Number((schedule as any).rate_tenancy_no_emp || 0)
  const rateGovt = Number((schedule as any).rate_govt_land || 0)
  const rateForest = Number((schedule as any).rate_forest_land || 0)

  const rateRows: Array<{ labelKey: string; value: number }> = [
    { labelKey: 'rates.tenancy_with_emp', value: rateTenancyWithEmp },
    { labelKey: 'rates.tenancy_no_emp', value: rateTenancyNoEmp },
    { labelKey: 'rates.govt', value: rateGovt },
    { labelKey: 'rates.forest', value: rateForest },
  ]

  const adjacentMines =
    Array.isArray(schedule.adjacent_collieries) && schedule.adjacent_collieries.length > 0
      ? schedule.adjacent_collieries.join(', ')
      : typeof schedule.adjacent_colliery === 'string' && schedule.adjacent_colliery.trim().length > 0
      ? schedule.adjacent_colliery
      : t('meta_card.none_selected')

  return (
    <CollapsibleSectionCard
      title={t('meta_card.title')}
      icon={PieChart}
      badge={
        <Badge variant="outline" className="font-mono text-xs">
          {t('meta_card.ac_total', { acres: formatNumber(totalAcres, 4) })}
        </Badge>
      }
    >
      <div className="space-y-4">
        {/* Proposal Administrative Specs */}
        <div className="grid grid-cols-2 gap-2 text-xs">
          <div className="rounded-md border border-border/40 bg-muted/20 p-2">
            <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">{t('meta_card.project_master')}</p>
            <Link
              href={`/projects/${schedule.project_id}`}
              className="mt-0.5 block truncate font-semibold text-brand hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-ring rounded-md"
            >
              {schedule.projectName || '—'}
            </Link>
          </div>

          <div className="rounded-md border border-border/40 bg-muted/20 p-2">
            <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">{t('meta_card.area_office_mine')}</p>
            <p className="mt-0.5 truncate font-semibold text-foreground">
              {schedule.mine_cd ? `${schedule.area_office || '—'} / ${schedule.mine_cd}` : (schedule.area_office || '—')}
            </p>
          </div>

          <div className="col-span-2 flex items-center justify-between gap-2 rounded-md border border-border/40 bg-muted/20 p-2">
            <div className="min-w-0">
              <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground">{t('meta_card.adjacent_mines')}</p>
              <p className="mt-0.5 truncate font-semibold text-foreground">{adjacentMines}</p>
            </div>
            <UpdateAdjacentMinesDialog schedule={schedule}>
              <button
                type="button"
                className="shrink-0 rounded-md px-2 py-2 text-xs font-semibold uppercase tracking-wider text-brand hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-ring"
              >
                {t('meta_card.edit')}
              </button>
            </UpdateAdjacentMinesDialog>
          </div>
        </div>

        {/* Land Category Breakdown Stacked Bar */}
        <div className="space-y-2.5 border-t border-border/60 pt-3">
          <div className="flex items-center justify-between text-xs font-semibold text-foreground">
            <span>{t('meta_card.distribution')}</span>
            <span className="text-xs text-muted-foreground">{t('meta_card.categories_count', { count: categories.length })}</span>
          </div>

          {categories.length === 0 ? (
            <div className="rounded-md border border-dashed border-border bg-muted/20 p-4 text-center text-xs text-muted-foreground">
              {t('meta_card.no_items')}
            </div>
          ) : (
            <>
              {/* Visual Multi-Segment Progress Bar — real proportions, no fake minimums */}
              <div className="flex h-3 w-full overflow-hidden rounded-full bg-muted shadow-xs" role="img"
                aria-label={t('meta_card.distribution')}>
                {categories.map((c, i) =>
                  c.percentage > 0 ? (
                    <div
                      key={c.type}
                      style={{ width: `${c.percentage}%` }}
                      className={`h-full min-w-[3px] border-r border-background transition-all duration-300 last:border-r-0 ${rampAt(i)}`}
                      title={`${c.type}: ${formatNumber(c.acres, 2)} Ac (${c.percentage.toFixed(1)}%)`}
                    />
                  ) : null
                )}
              </div>

              {/* Category Pills with matching ramp dots */}
              <div className="grid grid-cols-2 gap-2 pt-1">
                {categories.map((c, i) => (
                  <div key={c.type} className="rounded-md border border-border/60 bg-muted/20 p-2.5 text-xs transition-colors">
                    <div className="flex items-center justify-between gap-1">
                      <div className="flex min-w-0 items-center gap-1.5">
                        <span className={`h-2 w-2 shrink-0 rounded-full ${rampAt(i)}`} aria-hidden="true" />
                        <span className="truncate font-bold text-foreground">{c.type}</span>
                      </div>
                      <span className="font-mono font-semibold text-muted-foreground">{c.percentage.toFixed(0)}%</span>
                    </div>
                    <div className="mt-1 flex items-baseline justify-between">
                      <span className="font-mono font-bold text-foreground">{formatNumber(c.acres, 4)} Ac</span>
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>

        {/* Per-Acre Rate of Land Valuation Section — neutral rows, no fabricated figures */}
        <div className="space-y-2 border-t border-border/60 pt-3">
          <div className="flex items-center justify-between text-xs font-semibold text-foreground">
            <span>{t('meta_card.valuation_title')}</span>
            <UpdateRatesDialog schedule={schedule}>
              <button
                type="button"
                className="shrink-0 rounded-md px-2 py-1 text-xs font-semibold uppercase tracking-wider text-brand hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-ring"
              >
                {t('meta_card.edit')}
              </button>
            </UpdateRatesDialog>
          </div>

          <div className="grid grid-cols-1 gap-1.5 text-xs">
            {rateRows.map((row) => (
              <div
                key={row.labelKey}
                className="flex items-center justify-between gap-2 rounded-md border border-border/60 bg-muted/20 p-2"
              >
                <span className="font-medium text-muted-foreground">{t(row.labelKey)}</span>
                <span className="font-mono font-semibold text-foreground">
                  {row.value > 0
                    ? `₹ ${formatNumber(row.value, 2)} ${t('rates.per_acre')}`
                    : t('rates.not_set')}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </CollapsibleSectionCard>
  )
}
