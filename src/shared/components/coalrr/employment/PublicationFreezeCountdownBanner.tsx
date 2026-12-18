'use client'

import * as React from 'react'
import { Clock, Download, FileText, Lock, ShieldCheck } from 'lucide-react'
import { Button } from '@/shared/components/ui/button'
import { Badge } from '@/shared/components/ui/badge'
import { useAppTranslation } from '@/localization/hooks/useAppTranslation'
import { formatDateTime } from '@/lib/utils/formatters'
import type { FreezeStatusDTO } from '@/core/workflow/repositories/IWorkflowFreezeRepository'
import { cn } from '@/lib/utils'

export interface PublicationFreezeCountdownBannerProps {
  applicationId?: string
  entityId?: string
  currentState: string
  freezeStatus?: FreezeStatusDTO | null
  publicationExpiresTs?: number | string | null
  publicationData?: Record<string, any> | null
  documentPdfFileId?: string | null
  formXivPdfFileId?: string | null
  onOpenDocumentWorkspace?: () => void
  onPreviewWorkspace?: () => void
  translationNamespace?: string
  className?: string
}

function formatCountdown(totalSeconds: number): string {
  const clamped = Math.max(0, Math.floor(totalSeconds))
  const days = Math.floor(clamped / 86400)
  const hours = Math.floor((clamped % 86400) / 3600)
  const minutes = Math.floor((clamped % 3600) / 60)
  const seconds = clamped % 60
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${pad(days)}d ${pad(hours)}h ${pad(minutes)}m ${pad(seconds)}s`
}

function resolveEpochSeconds(val: number | string | null | undefined): number | null {
  if (val === null || val === undefined || val === '') return null
  const num = Number(val)
  if (!Number.isFinite(num) || num <= 0) return null
  return num > 1e11 ? Math.floor(num / 1000) : Math.floor(num)
}

function computeRemainingSeconds(
  expiresAtTs: number | null,
  fallbackSeconds?: number
): number {
  if (expiresAtTs !== null) {
    const nowSec = Math.floor(Date.now() / 1000)
    return Math.max(0, expiresAtTs - nowSec)
  }
  return Math.max(0, Math.floor(fallbackSeconds ?? 0))
}

export function PublicationFreezeCountdownBanner({
  currentState: _currentState,
  freezeStatus,
  publicationExpiresTs,
  publicationData,
  documentPdfFileId,
  formXivPdfFileId,
  onOpenDocumentWorkspace,
  onPreviewWorkspace,
  translationNamespace = 'employment',
  className,
}: PublicationFreezeCountdownBannerProps) {
  const t = useAppTranslation(translationNamespace)

  const expiresAtTs = React.useMemo(() => {
    const fromFreeze = resolveEpochSeconds(freezeStatus?.expiresAtTs)
    if (fromFreeze !== null) return fromFreeze
    return resolveEpochSeconds(publicationExpiresTs)
  }, [freezeStatus?.expiresAtTs, publicationExpiresTs])

  const startedAtTs = React.useMemo(() => {
    const fromFreeze = resolveEpochSeconds(freezeStatus?.createdAtTs)
    if (fromFreeze !== null) return fromFreeze
    if (publicationData?.published_at) {
      const parsedMs = new Date(publicationData.published_at).getTime()
      if (Number.isFinite(parsedMs) && parsedMs > 0) {
        return Math.floor(parsedMs / 1000)
      }
    }
    return null
  }, [freezeStatus?.createdAtTs, publicationData?.published_at])

  const [remainingSeconds, setRemainingSeconds] = React.useState<number>(() =>
    computeRemainingSeconds(expiresAtTs, freezeStatus?.remainingSeconds)
  )

  React.useEffect(() => {
    setRemainingSeconds(computeRemainingSeconds(expiresAtTs, freezeStatus?.remainingSeconds))
    if (expiresAtTs === null) return

    const timer = setInterval(() => {
      const next = computeRemainingSeconds(expiresAtTs, freezeStatus?.remainingSeconds)
      setRemainingSeconds(next)
    }, 1000)

    return () => clearInterval(timer)
  }, [expiresAtTs, freezeStatus?.remainingSeconds])

  const isFrozen = Boolean(freezeStatus?.isFrozen)
  const isWindowElapsed = remainingSeconds === 0
  const pdfFileId = (documentPdfFileId ?? formXivPdfFileId ?? null) || null
  const handlePreview = onOpenDocumentWorkspace ?? onPreviewWorkspace

  const containerTone = isFrozen && !isWindowElapsed
    ? 'border-warning/30 bg-warning-soft text-warning-soft-foreground'
    : 'border-info/30 bg-info-soft text-info-soft-foreground'

  const badgeTone = isFrozen && !isWindowElapsed
    ? 'bg-warning-soft text-warning-soft-foreground border-warning/30'
    : 'bg-info-soft text-info-soft-foreground border-info/30'

  return (
    <div
      data-testid="publication-freeze-countdown-banner"
      className={cn(
        'rounded-xl border p-4 shadow-xs space-y-3',
        containerTone,
        className
      )}
    >
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div className="flex items-start gap-2.5 min-w-0">
          {isFrozen && !isWindowElapsed ? (
            <Lock className="h-4 w-4 shrink-0 mt-0.5" />
          ) : (
            <ShieldCheck className="h-4 w-4 shrink-0 mt-0.5" />
          )}
          <div className="min-w-0 space-y-0.5">
            <h4 className="text-sm font-bold leading-snug">
              {t('publication_freeze_title', '21-Day Statutory Website Publication Window')}
            </h4>
            <p className="text-xs opacity-90 leading-relaxed">
              {freezeStatus?.reason ||
                t(
                  'publication_freeze_desc',
                  'Application is locked against edits during the mandatory 21-day public objection window.'
                )}
            </p>
          </div>
        </div>

        <Badge variant="outline" className={cn('text-xs font-semibold shrink-0', badgeTone)}>
          {isFrozen && !isWindowElapsed
            ? t('publication_freeze_active_badge', 'Freeze Active — 21-Day Notice')
            : t(
                'publication_freeze_expired_badge',
                '21-Day Statutory Window Completed — Ready for Sweep / Clearance'
              )}
        </Badge>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs">
        <div className="rounded-lg border border-border/60 bg-card text-foreground p-2.5">
          <p className="text-xs text-muted-foreground font-medium">
            {t('publication_countdown_label', 'Time Remaining')}
          </p>
          <p
            data-testid="publication-countdown-timer"
            className="font-mono text-sm font-bold tabular-nums mt-0.5 flex items-center gap-1.5"
          >
            <Clock className="h-3.5 w-3.5 shrink-0 text-brand" />
            {isWindowElapsed
              ? t(
                  'publication_freeze_expired_badge',
                  '21-Day Statutory Window Completed — Ready for Sweep / Clearance'
                )
              : formatCountdown(remainingSeconds)}
          </p>
        </div>

        <div className="rounded-lg border border-border/60 bg-card text-foreground p-2.5">
          <p className="text-xs text-muted-foreground font-medium">
            {t('publication_started_at', 'Published On')}
          </p>
          <p className="font-medium mt-0.5">
            {startedAtTs ? formatDateTime(startedAtTs * 1000) : '—'}
          </p>
        </div>

        <div className="rounded-lg border border-border/60 bg-card text-foreground p-2.5">
          <p className="text-xs text-muted-foreground font-medium">
            {t('publication_expires_at', 'Notice Window Ends')}
          </p>
          <p className="font-medium mt-0.5">
            {expiresAtTs ? formatDateTime(expiresAtTs * 1000) : '—'}
          </p>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 pt-1">
        {handlePreview && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handlePreview}
            className="h-8 text-xs gap-1.5 font-medium bg-card text-foreground border-border"
          >
            <FileText className="h-3.5 w-3.5 text-brand" />
            <span>{t('preview_form_xiv_workspace', 'Preview Form-XIV Workspace')}</span>
          </Button>
        )}

        {pdfFileId ? (
          <Button
            variant="outline"
            size="sm"
            asChild
            className="h-8 text-xs gap-1.5 font-medium bg-card text-foreground border-border"
          >
            <a
              href={`/api/files/${encodeURIComponent(pdfFileId)}/download?format=pdf`}
              target="_blank"
              rel="noopener noreferrer"
            >
              <Download className="h-3.5 w-3.5 text-brand" />
              <span>
                {t('download_form_xiv_notice', 'Download Website Publication PDF (Form-XIV)')}
              </span>
            </a>
          </Button>
        ) : handlePreview ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handlePreview}
            className="h-8 text-xs gap-1.5 font-medium bg-card text-foreground border-border"
          >
            <Download className="h-3.5 w-3.5 text-brand" />
            <span>
              {t('download_form_xiv_notice', 'Download Website Publication PDF (Form-XIV)')}
            </span>
          </Button>
        ) : null}
      </div>
    </div>
  )
}
