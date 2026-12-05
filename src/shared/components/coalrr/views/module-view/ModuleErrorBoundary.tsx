'use client'

import * as React from 'react'
import { AlertTriangle, RefreshCw } from 'lucide-react'
import { Button } from '@/shared/components/ui/button'
import { useAppTranslation } from '@/localization/hooks/useAppTranslation'

export interface ModuleErrorBoundaryProps {
  /** Stable module identifier used in logs and the retry card. */
  module: string
  children: React.ReactNode
}

interface ModuleErrorBoundaryState {
  error: Error | null
}

const CHUNK_LOAD_ERROR_PATTERN = /ChunkLoadError|Failed to fetch dynamically imported module|Importing a module script failed|error loading dynamically imported module/i

function ModuleErrorCard({
  module,
  isChunkError,
  errorMessage,
  onRetry,
}: {
  module: string
  isChunkError: boolean
  errorMessage?: string
  onRetry: () => void
}) {
  const t = useAppTranslation('common')

  return (
    <div
      data-testid="module-error-card"
      data-module={module}
      className="flex min-h-[320px] w-full flex-col items-center justify-center gap-4 rounded-lg border border-destructive/30 bg-destructive/5 p-6 text-center"
      role="alert"
    >
      <div className="rounded-full bg-destructive/10 p-3">
        <AlertTriangle className="h-6 w-6 text-destructive" />
      </div>

      <div className="space-y-1">
        <h2 className="text-base font-semibold text-foreground">
          {isChunkError
            ? t('module.errors.chunk_title', 'This module failed to load')
            : t('module.errors.crash_title', 'This module encountered an error')}
        </h2>
        <p className="max-w-md text-sm text-muted-foreground">
          {isChunkError
            ? t(
                'module.errors.chunk_desc',
                'A newer version of the application may be available. Reload to fetch the latest module.'
              )
            : t(
                'module.errors.crash_desc',
                'The rest of the workspace is still available. Retry to reload just this module.'
              )}
        </p>
      </div>

      {process.env.NODE_ENV === 'development' && errorMessage ? (
        <p className="max-w-lg break-all rounded border border-destructive/20 bg-background/60 p-2 font-mono text-[11px] text-destructive">
          {errorMessage}
        </p>
      ) : null}

      <Button onClick={onRetry} variant="outline" size="sm" className="gap-2">
        <RefreshCw className="h-4 w-4" />
        {isChunkError
          ? t('module.actions.reload', 'Reload page')
          : t('module.actions.retry', 'Retry module')}
      </Button>
    </div>
  )
}

/**
 * Contains a crash to one module.
 *
 * A chunk-load failure after a deploy means the running build no longer serves
 * that chunk, so retrying in place cannot succeed — reload to pick up the new
 * build. A runtime crash is recoverable by remounting only this subtree, which
 * keeps the sidebar and sibling modules interactive.
 */
export class ModuleErrorBoundary extends React.Component<
  ModuleErrorBoundaryProps,
  ModuleErrorBoundaryState
> {
  state: ModuleErrorBoundaryState = { error: null }

  static getDerivedStateFromError(error: Error): ModuleErrorBoundaryState {
    return { error }
  }

  componentDidCatch(error: Error, errorInfo: React.ErrorInfo) {
    const isChunkError = CHUNK_LOAD_ERROR_PATTERN.test(error.message)
    console.error('[ModuleErrorBoundary] module crashed', {
      module: this.props.module,
      isChunkError,
      message: error.message,
      componentStack: errorInfo.componentStack,
    })
  }

  private handleRetry = () => {
    const isChunkError = this.state.error
      ? CHUNK_LOAD_ERROR_PATTERN.test(this.state.error.message)
      : false

    if (isChunkError && typeof window !== 'undefined') {
      window.location.reload()
      return
    }

    this.setState({ error: null })
  }

  render() {
    const { error } = this.state

    if (error) {
      return (
        <ModuleErrorCard
          module={this.props.module}
          isChunkError={CHUNK_LOAD_ERROR_PATTERN.test(error.message)}
          errorMessage={error.message}
          onRetry={this.handleRetry}
        />
      )
    }

    return this.props.children
  }
}
