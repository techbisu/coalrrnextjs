'use client'

import * as React from 'react'
import { Card, CardContent } from '@/shared/components/ui/card'
import { cn } from '@/lib/utils'
import type { LucideIcon } from 'lucide-react'
import { TrendingUp, TrendingDown } from 'lucide-react'

export type Accent = 'amber' | 'emerald' | 'rose' | 'slate' | 'violet' | 'teal'

const ACCENT_STYLES: Record<Accent, { bg: string; text: string; ring: string }> = {
  amber:   { bg: 'bg-brand-soft',                        text: 'text-brand-soft-foreground',    ring: 'ring-brand-soft-ring' },
  emerald: { bg: 'bg-success-soft',                      text: 'text-success-soft-foreground',  ring: 'ring-success' },
  rose:    { bg: 'bg-destructive-soft',                  text: 'text-destructive-soft-foreground', ring: 'ring-destructive' },
  slate:   { bg: 'bg-muted',                             text: 'text-muted-foreground',         ring: 'ring-border' },
  violet:  { bg: 'bg-info-soft',                         text: 'text-info-soft-foreground',     ring: 'ring-info' },
  teal:    { bg: 'bg-success-soft',                      text: 'text-success-soft-foreground',  ring: 'ring-success' },
}

export interface StatTileProps {
  label: string
  value: string | number
  icon: LucideIcon
  accent?: Accent
  trend?: { value: string; direction: 'up' | 'down' }
  sublabel?: string
  /** Compact variant for KPI strips - tighter padding, smaller value type. */
  dense?: boolean
}

export function StatTile({ label, value, icon: Icon, accent = 'slate', trend, sublabel, dense = false }: StatTileProps) {
  const a = ACCENT_STYLES[accent]
  return (
    <Card className="overflow-hidden border-border/60 shadow-sm transition-shadow hover:shadow-md">
      <CardContent className={cn('flex items-start justify-between gap-3', dense ? 'p-3.5' : 'p-5')}>
        <div className="min-w-0 flex-1">
          <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{label}</p>
          <p className={cn('truncate font-bold tabular-nums text-foreground', dense ? 'mt-1.5 text-xl' : 'mt-2 text-2xl')}>{value}</p>
          {sublabel && <p className="mt-0.5 text-xs text-muted-foreground">{sublabel}</p>}
          {trend && (
            <div className={cn('mt-1.5 inline-flex items-center gap-1 text-xs font-medium',
              trend.direction === 'up' ? 'text-success' : 'text-destructive')}>
              {trend.direction === 'up' ? <TrendingUp className="h-3 w-3" /> : <TrendingDown className="h-3 w-3" />}
              {trend.value}
            </div>
          )}
        </div>
        <div className={cn('flex shrink-0 items-center justify-center ring-1', dense ? 'h-8 w-8 rounded-lg' : 'h-11 w-11 rounded-xl', a.bg, a.text, a.ring)}>
          <Icon className={dense ? 'h-4 w-4' : 'h-5 w-5'} />
        </div>
      </CardContent>
    </Card>
  )
}
