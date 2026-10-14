'use client'

import * as React from 'react'
import { Loader2 } from 'lucide-react'
import { useAppTranslation } from '@/localization/hooks/useAppTranslation'

export function SectionSkeleton({ title }: { title?: string }) {
  const t = useAppTranslation('common')
  return (
    <div className="rounded-lg border border-border bg-card p-6 shadow-sm min-h-[220px] flex flex-col items-center justify-center space-y-3">
      <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      <span className="text-xs text-muted-foreground font-medium">{title || t('shell.loading', 'Loading…')}</span>
    </div>
  )
}
