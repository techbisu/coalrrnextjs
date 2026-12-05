'use client'

import * as React from 'react'
import { Loader2 } from 'lucide-react'
import { useAppTranslation } from '@/localization/hooks/useAppTranslation'

/**
 * Route-level skeleton for a lazily loaded module view.
 *
 * Distinct from `SectionSkeleton` (which is used inside already-mounted tabs):
 * this one reserves the full workspace height so the shell does not jump when
 * the module chunk resolves.
 */
export function ViewSkeleton() {
  const t = useAppTranslation('common')

  return (
    <div
      data-testid="module-view-skeleton"
      className="flex min-h-[420px] w-full flex-col items-center justify-center gap-3 rounded-lg border border-border bg-card p-8 shadow-sm"
      role="status"
      aria-live="polite"
    >
      <Loader2 className="h-7 w-7 animate-spin text-muted-foreground" />
      <span className="text-xs font-medium text-muted-foreground">
        {t('shell.loading', 'Loading module…')}
      </span>
    </div>
  )
}
