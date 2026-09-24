'use client'

import * as React from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/shared/components/ui/card'
import { Badge } from '@/shared/components/ui/badge'
import { Skeleton } from '@/shared/components/ui/skeleton'
import { cn } from '@/lib/utils'
import { Calculator, AlertCircle, IndianRupee, TrendingUp, Plus } from 'lucide-react'

export interface MathPreviewResultLike {
  solatium: string
  escalation: string
  total: string
  breakdown: { base: string; solatium: string; escalation: string }
  formula?: string
}

export interface MathPreviewPanelProps {
  result: MathPreviewResultLike | null
  loading?: boolean
  error?: string
  formula?: string
  className?: string
  /** When true, show "live preview" pulse on changes */
  live?: boolean
}

export function MathPreviewPanel({
  result,
  loading,
  error,
  formula,
  className,
  live = true,
}: MathPreviewPanelProps) {
  const totalKey = result?.total ?? ''
  return (
    <Card className={cn('border-warning/60 bg-gradient-to-br from-brand-soft/40 to-card shadow-sm dark:border-warning/40 dark:from-brand-soft/10', className)}>
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-warning-soft text-warning-soft-foreground dark:bg-warning-soft dark:text-brand-soft-foreground">
              <Calculator className="h-4 w-4" />
            </div>
            <div>
              <CardTitle className="text-sm">Math Engine Preview</CardTitle>
              <CardDescription className="text-xs">Live statutory calculation (decimal.js — no floats)</CardDescription>
            </div>
          </div>
          {live && !error && result && (
            <Badge variant="outline" className="gap-1 border-success bg-success-soft text-xs text-success-soft-foreground dark:bg-success-soft dark:text-success-soft-foreground">
              <span className="relative flex h-1.5 w-1.5">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-success-soft400 opacity-75" />
                <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-success/10" />
              </span>
              LIVE
            </Badge>
          )}
        </div>
      </CardHeader>

      <CardContent className="space-y-3 pt-0">
        {loading ? (
          <div className="space-y-2">
            <Skeleton className="h-16 w-full" />
            <Skeleton className="h-16 w-full" />
          </div>
        ) : error ? (
          <div className="flex items-start gap-2 rounded-md border border-destructive bg-destructive-soft p-3 text-sm text-destructive-soft-foreground dark:border-destructive dark:bg-destructive-soft/30 dark:text-destructive-soft-foreground">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
            <div>
              <p className="font-medium">Calculation unavailable</p>
              <p className="mt-0.5 text-xs">{error}</p>
            </div>
          </div>
        ) : !result ? (
          <div className="flex items-center justify-center gap-2 rounded-md border border-dashed border-border bg-muted/20 px-3 py-8 text-center text-sm text-muted-foreground">
            <Calculator className="h-4 w-4 opacity-50" />
            Enter values to see calculated award
          </div>
        ) : (
          <>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              <StatTile
                label="Base Value"
                value={result.breakdown.base}
                icon={IndianRupee}
                formula="land + asset"
              />
              <StatTile
                label="Solatium (100%)"
                value={result.solatium}
                icon={Plus}
                formula="100% × (land + asset)"
                accent="violet"
              />
              <StatTile
                label="Escalation (12% p.a.)"
                value={result.escalation}
                icon={TrendingUp}
                formula="12% × land × years"
                accent="amber"
              />
            </div>

            <AnimatePresence mode="wait">
              <motion.div
                key={totalKey}
                initial={live ? { scale: 0.98, opacity: 0.6 } : false}
                animate={{ scale: 1, opacity: 1 }}
                transition={{ duration: 0.18 }}
                className="flex items-center justify-between rounded-lg border border-success bg-success-soft px-4 py-3 dark:border-success dark:bg-success-soft/40"
              >
                <div>
                  <p className="text-xs font-medium uppercase tracking-wide text-success-soft-foreground dark:text-success-soft-foreground">Total Award</p>
                  <p className="text-xs text-success/80 dark:text-success/80">Payable to landowner</p>
                </div>
                <p className="text-2xl font-bold tabular-nums text-success-soft-foreground dark:text-success-soft-foreground break-all">
                  {result.total}
                </p>
              </motion.div>
            </AnimatePresence>

            {formula && (
              <p className="rounded-md bg-muted/40 px-2.5 py-1.5 font-mono text-xs leading-relaxed text-muted-foreground">
                {formula}
              </p>
            )}
          </>
        )}
      </CardContent>
    </Card>
  )
}

function StatTile({
  label, value, icon: Icon, formula, accent = 'slate',
}: {
  label: string
  value: string
  icon: React.ComponentType<{ className?: string }>
  formula: string
  accent?: 'slate' | 'violet' | 'amber'
}) {
  const colors: Record<string, string> = {
    slate: 'text-muted-foreground bg-muted dark:bg-muted dark:text-muted-foreground',
    violet: 'text-info-soft-foreground bg-info-soft dark:bg-info-soft dark:text-info-soft-foreground',
    amber: 'text-warning bg-warning-soft dark:bg-warning-soft dark:text-brand-soft-foreground',
  }
  return (
    <div className="rounded-lg border border-border/60 bg-card p-3">
      <div className="flex items-center justify-between">
        <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{label}</p>
        <div className={cn('flex h-6 w-6 items-center justify-center rounded', colors[accent])}>
          <Icon className="h-3.5 w-3.5" />
        </div>
      </div>
      <p className="mt-1 text-base font-semibold tabular-nums break-all">{value}</p>
      <p className="mt-0.5 font-mono text-xs text-muted-foreground/80 break-words">{formula}</p>
    </div>
  )
}
