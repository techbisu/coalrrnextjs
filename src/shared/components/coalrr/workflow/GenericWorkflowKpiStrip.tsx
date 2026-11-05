'use client'

import * as React from 'react'
import { StatTile, type Accent } from '../StatTile'
import type { LucideIcon } from 'lucide-react'
import { cn } from '@/lib/utils'

export interface WorkflowKpiTileConfig {
  label: string
  value: React.ReactNode
  sublabel?: string
  icon: LucideIcon
  accent?: Accent
  trend?: { value: string; direction: 'up' | 'down' }
}

export interface GenericWorkflowKpiStripProps {
  tiles: WorkflowKpiTileConfig[]
  className?: string
}

export function GenericWorkflowKpiStrip({ tiles, className }: GenericWorkflowKpiStripProps) {
  if (!tiles || tiles.length === 0) return null

  return (
    <div
      className={cn(
        'grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5',
        tiles.length === 4 && 'lg:grid-cols-4',
        tiles.length === 3 && 'lg:grid-cols-3',
        tiles.length === 2 && 'sm:grid-cols-2 lg:grid-cols-2',
        className
      )}
    >
      {tiles.map((t, idx) => (
        <StatTile
          key={idx}
          label={t.label}
          value={t.value as any}
          sublabel={t.sublabel}
          icon={t.icon}
          accent={t.accent || 'slate'}
          trend={t.trend}
          dense
        />
      ))}
    </div>
  )
}
