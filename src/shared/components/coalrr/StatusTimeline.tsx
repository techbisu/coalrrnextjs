'use client'

import * as React from 'react'
import { ScrollArea } from '@/shared/components/ui/scroll-area'
import { cn } from '@/lib/utils'
import {
  CheckCircle2, Circle, Clock, Snowflake, AlertTriangle, ChevronRight,
} from 'lucide-react'

export interface TimelineNode {
  state: string
  label: string
  status: 'done' | 'current' | 'pending' | 'skipped' | 'frozen'
  timestamp?: string
  actor?: string
  note?: string
  isBranch?: boolean
}

/**
 * @deprecated Use `UnifiedWorkflowTimeline` (@/shared/components/coalrr/UnifiedWorkflowTimeline)
 * instead. UnifiedWorkflowTimeline connects directly to the single-writer workflow spine
 * (`useWorkflowSnapshot`) and renders live state transitions, actor badges, attachments,
 * and review history.
 */
export interface StatusTimelineProps {
  nodes: TimelineNode[]
  className?: string
  maxheight?: number
}

export function StatusTimeline({ nodes, className, maxheight = 380 }: StatusTimelineProps) {
  return (
    <div 
      className={cn('overflow-y-auto overflow-x-hidden pr-3 max-h-[380px] space-y-1', className)} 
      style={{ maxHeight: maxheight }}
    >
      <ol className="relative space-y-1">
        {/* vertical line */}
        <div className="absolute left-[15px] top-2 bottom-2 w-px bg-border" />
        {nodes.map((node, i) => {
          const Icon = NODE_ICON[node.status]
          const isLast = i === nodes.length - 1
          return (
            <li
              key={`${node.state}-${i}`}
              className={cn(
                'relative flex gap-3 rounded-md px-1 py-2 transition',
                node.status === 'current' && 'bg-warning-soft/60 dark:bg-warning-soft/20',
                node.status === 'frozen' && 'bg-info-soft/40 dark:bg-info-soft/20',
              )}
            >
              <div className={cn(
                'z-10 flex h-8 w-8 shrink-0 items-center justify-center rounded-full border-2 bg-background',
                NODE_RING[node.status],
                node.status === 'current' && 'ring-4 ring-brand-ring dark:ring-brand-ring',
              )}>
                <Icon className={cn('h-4 w-4', NODE_ICON_COLOR[node.status])} />
              </div>
              <div className="min-w-0 flex-1 pt-0.5">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <span className={cn(
                      'text-sm font-medium',
                      node.status === 'pending' && 'text-muted-foreground',
                      node.status === 'done' && 'text-foreground',
                      node.status === 'current' && 'text-foreground',
                    )}>
                      {node.label}
                    </span>
                    {node.isBranch && (
                      <span className="inline-flex items-center gap-0.5 rounded bg-destructive-soft px-1.5 py-0.5 text-xs font-medium text-destructive-soft-foreground dark:bg-destructive-soft dark:text-destructive-soft-foreground">
                        <AlertTriangle className="h-2.5 w-2.5" /> branch
                      </span>
                    )}
                    {node.status === 'frozen' && (
                      <span className="inline-flex items-center gap-0.5 rounded bg-info-soft px-1.5 py-0.5 text-xs font-medium text-info-soft-foreground dark:bg-info-soft dark:text-info-soft-foreground">
                        <Snowflake className="h-2.5 w-2.5" /> frozen
                      </span>
                    )}
                  </div>
                  {node.timestamp && (
                    <span className="text-xs tabular-nums text-muted-foreground">{node.timestamp}</span>
                  )}
                </div>
                {node.actor && (
                  <p className="text-xs text-muted-foreground">by {node.actor}</p>
                )}
                {node.note && (
                  <p className="mt-0.5 text-xs italic text-muted-foreground/80">{node.note}</p>
                )}
                {node.status === 'current' && !isLast && (
                  <div className="mt-1 flex items-center gap-1 text-xs text-warning-soft-foreground dark:text-warning-soft-foreground">
                    <Clock className="h-3 w-3" /> In progress
                    <ChevronRight className="h-3 w-3" />
                  </div>
                )}
              </div>
            </li>
          )
        })}
      </ol>
    </div>
  )
}

const NODE_ICON = {
  done: CheckCircle2,
  current: Clock,
  pending: Circle,
  skipped: AlertTriangle,
  frozen: Snowflake,
} as const

const NODE_RING = {
  done: 'border-success',
  current: 'border-warning',
  pending: 'border-border',
  skipped: 'border-border',
  frozen: 'border-info',
} as const

const NODE_ICON_COLOR = {
  done: 'text-success',
  current: 'text-warning',
  pending: 'text-muted-foreground/50',
  skipped: 'text-muted-foreground',
  frozen: 'text-info',
} as const
