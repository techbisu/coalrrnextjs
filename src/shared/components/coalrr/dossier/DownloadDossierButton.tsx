'use client'

import * as React from 'react'
import { Button } from '@/shared/components/ui/button'
import { FileArchive, Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import { useAppTranslation } from '@/localization/hooks/useAppTranslation'
import { cn } from '@/lib/utils'

export interface DownloadDossierButtonProps {
  /** Checkable entity type (e.g. acq_land_schedule, form_i_claim, employment_application) */
  entityType: string
  /** Entity identifier */
  entityId: string
  /** Optional human-readable code or reference for fallback filename */
  scheduleCodeOrRef?: string
  /** Current state or phase of the entity */
  state?: string
  /** When true, hides the button if state === 'Drafting' (defaults to false) */
  hideWhenDrafting?: boolean
  /** Button label override */
  label?: string
  /** Button visual size */
  size?: 'default' | 'sm' | 'lg' | 'icon'
  /** Button visual variant */
  variant?: 'default' | 'destructive' | 'outline' | 'secondary' | 'ghost' | 'link'
  /** Optional extra classes */
  className?: string
  /** Disable button */
  disabled?: boolean
}

/**
 * DownloadDossierButton
 *
 * Universal reusable UI button to download a complete docket archive (.zip)
 * across any module (Land Acquisition, Claims, Employment, Payroll, Possession).
 *
 * Automatically triggers the polymorphic `/api/dossier/[entityType]/[entityId]/download`
 * endpoint, streams the byte-carrying ZIP, and preserves filename headers.
 */
export function DownloadDossierButton({
  entityType,
  entityId,
  scheduleCodeOrRef,
  state,
  hideWhenDrafting = false,
  label,
  size = 'sm',
  variant = 'outline',
  className,
  disabled = false,
}: DownloadDossierButtonProps) {
  const t = useAppTranslation('land_acquisition')
  const [isDownloading, setIsDownloading] = React.useState(false)

  // Guard: if hideWhenDrafting is enabled and state is Drafting, don't render
  if (hideWhenDrafting && state?.toLowerCase() === 'drafting') {
    return null
  }

  const handleDownload = async () => {
    try {
      setIsDownloading(true)
      const res = await fetch(`/api/dossier/${encodeURIComponent(entityType)}/${encodeURIComponent(entityId)}/download`)
      if (!res.ok) {
        const err = await res.json().catch(() => ({ error: 'Failed to download dossier' }))
        throw new Error(err.error || err.message || 'Failed to download dossier')
      }

      const blob = await res.blob()
      const url = window.URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url

      const disposition = res.headers.get('content-disposition')
      let fileName = `dossier-${scheduleCodeOrRef || entityId}.zip`
      if (disposition && disposition.includes('filename=')) {
        const match = disposition.match(/filename="?([^"]+)"?/)
        if (match && match[1]) fileName = match[1]
      }
      a.download = fileName
      document.body.appendChild(a)
      a.click()
      window.URL.revokeObjectURL(url)
      document.body.removeChild(a)

      toast.success(t('detail.dossier_download_started', 'Dossier docket download started'))
    } catch (e: any) {
      toast.error(t('detail.dossier_download_fail', 'Failed to download dossier docket'), {
        description: e.message,
      })
    } finally {
      setIsDownloading(false)
    }
  }

  const displayLabel = label ?? t('detail.download_dossier', 'Download Dossier Docket')

  return (
    <Button
      variant={variant}
      size={size}
      onClick={handleDownload}
      disabled={disabled || isDownloading}
      className={cn(
        'gap-1.5 font-medium text-xs border-brand/40 text-brand hover:bg-brand/10 hover:text-brand transition-colors',
        className
      )}
    >
      {isDownloading ? (
        <Loader2 className="h-3.5 w-3.5 animate-spin" />
      ) : (
        <FileArchive className="h-3.5 w-3.5" />
      )}
      {displayLabel}
    </Button>
  )
}
