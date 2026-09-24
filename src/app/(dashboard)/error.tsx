'use client'

import React from 'react'
import { AlertTriangle, RefreshCw } from 'lucide-react'
import { Button } from '@/shared/components/ui/button'
import { useAppTranslation } from '@/localization/hooks/useAppTranslation'

interface DashboardErrorProps {
  error: Error & { digest?: string }
  reset: () => void
}

export default function DashboardError({ error, reset }: DashboardErrorProps) {
  const t = useAppTranslation('error')
  return (
    <div className="flex min-h-[400px] flex-col items-center justify-center gap-4 p-6 text-center">
      <div className="rounded-full bg-destructive/10 p-4">
        <AlertTriangle className="h-8 w-8 text-destructive" />
      </div>

      <div className="space-y-1">
        <h2 className="text-lg font-semibold text-foreground">{t('title')}</h2>
        <p className="text-sm text-muted-foreground max-w-md">
          {t('desc')}
        </p>
      </div>

      {process.env.NODE_ENV === 'development' && error?.message && (
        <div className="mt-2 max-w-lg rounded-lg border border-destructive/20 bg-destructive/5 p-3 text-left">
          <p className="text-xs font-mono text-destructive break-all">
            {error.message}
          </p>
          {error.digest && (
            <p className="text-xs text-muted-foreground mt-1">
              {t('digest')} {error.digest}
            </p>
          )}
        </div>
      )}

      <Button onClick={reset} variant="outline" className="mt-2 gap-2">
        <RefreshCw className="h-4 w-4" />
        {t('try_again')}
      </Button>
    </div>
  )
}
