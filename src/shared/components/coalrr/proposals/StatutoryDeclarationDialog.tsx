'use client'

import * as React from 'react'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/shared/components/ui/dialog'
import { Button } from '@/shared/components/ui/button'
import { Alert, AlertTitle, AlertDescription } from '@/shared/components/ui/alert'
import { Checkbox } from '@/shared/components/ui/checkbox'
import { Badge } from '@/shared/components/ui/badge'
import { ACQ_MODE_ID } from '@/core/config/module-codes.config'
import { useAppTranslation } from '@/localization/hooks/useAppTranslation'
import { toast } from 'sonner'
import {
  Loader2,
  ShieldCheck,
  AlertTriangle,
  CheckCircle2,
  FileCheck2,
  Info,
} from 'lucide-react'

export interface StatutoryDeclarationDialogProps {
  proposalId: string
  proposalCode: string
  modeId: number
  currentState: string
  open: boolean
  onOpenChange: (open: boolean) => void
  onSuccess: () => void
}

interface EligibilityPreviewData {
  proposal_id: string
  proposal_no: string
  proposal_title: string
  mode_id: number
  overall_status: string
  required_state: string
  statutory_vested: boolean
  total_plots: number
  eligible_plots_count: number
  dropped_plots_count: number
  annexure_b_plots_count: number
  zero_area_plots_count: number
  eligible_area_acres: number
}

export function StatutoryDeclarationDialog({
  proposalId,
  proposalCode,
  modeId,
  currentState,
  open,
  onOpenChange,
  onSuccess,
}: StatutoryDeclarationDialogProps) {
  const t = useAppTranslation('land_acquisition')
  const [preview, setPreview] = React.useState<EligibilityPreviewData | null>(null)
  const [isLoadingPreview, setIsLoadingPreview] = React.useState(false)
  const [previewError, setPreviewError] = React.useState<string | null>(null)
  const [isCertified, setIsCertified] = React.useState(false)
  const [isSubmitting, setIsSubmitting] = React.useState(false)

  // Fetch preview when dialog opens
  React.useEffect(() => {
    if (!open || !proposalId) {
      setPreview(null)
      setIsCertified(false)
      setPreviewError(null)
      return
    }

    let isMounted = true
    setIsLoadingPreview(true)
    setPreviewError(null)

    fetch(`/api/land-acquisition/proposals/${proposalId}/trigger-m3`)
      .then(async (res) => {
        const json = await res.json()
        if (!res.ok) {
          throw new Error(json.error || 'Failed to fetch statutory preview')
        }
        return json.data as EligibilityPreviewData
      })
      .then((data) => {
        if (isMounted) {
          setPreview(data)
          setIsLoadingPreview(false)
        }
      })
      .catch((err) => {
        if (isMounted) {
          setPreviewError(err.message || 'Error loading statutory preview')
          setIsLoadingPreview(false)
        }
      })

    return () => {
      isMounted = false
    }
  }, [open, proposalId])

  // Get Mode label and statutory badge
  const getModeDetails = (mId: number) => {
    if (mId === ACQ_MODE_ID.CBA) {
      return {
        badgeText: 'CBA Act, 1957 — Section 9 Gazette',
        statutoryName: 'Section 9 Gazette Notification',
        colorClass: 'border-destructive/40 bg-destructive/10 text-destructive',
      }
    }
    if (mId === ACQ_MODE_ID.RFCTLARR) {
      return {
        badgeText: 'RFCTLARR Act, 2013 — Section 19 Declaration',
        statutoryName: 'Section 19 Statutory Declaration',
        colorClass: 'border-info/40 bg-info/10 text-info',
      }
    }
    return {
      badgeText: 'Direct Purchase — Registered Sale Deed',
      statutoryName: 'Registered Sale Deed Execution',
      colorClass: 'border-warning/40 bg-warning/10 text-warning',
    }
  }

  const modeDetails = getModeDetails(modeId)

  const handleConfirm = async () => {
    if (!isCertified || isSubmitting) return

    setIsSubmitting(true)
    try {
      const response = await fetch(
        `/api/land-acquisition/proposals/${proposalId}/trigger-m3`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            declaration_certified: true,
          }),
        }
      )

      const result = await response.json()
      if (!response.ok) {
        throw new Error(result.error || 'Failed to trigger M3 claims availability')
      }

      toast.success(
        t(
          'trigger_m3_success',
          'M3 Claims intake opened! Eligible plots released to Module 3 and satellite freeze baseline captured.'
        )
      )
      onSuccess()
      onOpenChange(false)
    } catch (err: any) {
      console.error('[StatutoryDeclarationDialog] Execution error:', err)
      toast.error(err.message || 'Failed to trigger claims availability')
    } finally {
      setIsSubmitting(false)
    }
  }

  const canConfirm =
    isCertified &&
    !isSubmitting &&
    !isLoadingPreview &&
    preview?.statutory_vested === true &&
    (preview?.eligible_plots_count ?? 0) > 0

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <div className="flex items-center gap-2">
            <div className="p-2 rounded-lg bg-primary/10 text-primary">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div>
              <DialogTitle className="text-lg font-bold">
                {t('statutory_trigger_title', 'Statutory Land Vesting & M3 Claims Trigger')}
              </DialogTitle>
              <DialogDescription className="text-xs text-muted-foreground">
                {t(
                  'statutory_trigger_desc',
                  'Confirm statutory publication, verify plot eligibility under Contract C3 / BR-9, and unlock citizen claims intake.'
                )}
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <div className="space-y-4 py-2">
          {/* Header Metadata */}
          <div className="flex items-center justify-between p-3 rounded-lg border bg-muted/30">
            <div>
              <span className="text-xs text-muted-foreground block">
                {t('proposal_code', 'Proposal Reference')}
              </span>
              <span className="font-mono text-sm font-semibold">{proposalCode}</span>
            </div>
            <Badge variant="outline" className={`font-medium ${modeDetails.colorClass}`}>
              {modeDetails.badgeText}
            </Badge>
          </div>

          {/* Loading State */}
          {isLoadingPreview && (
            <div className="flex flex-col items-center justify-center p-8 space-y-2">
              <Loader2 className="h-6 w-6 animate-spin text-primary" />
              <p className="text-xs text-muted-foreground">
                {t('loading_eligibility_preview', 'Evaluating Contract C3 & BR-9 plot schedules...')}
              </p>
            </div>
          )}

          {/* Error State */}
          {previewError && (
            <Alert variant="destructive">
              <AlertTriangle className="h-4 w-4" />
              <AlertTitle>{t('preview_error_title', 'Eligibility Evaluation Failed')}</AlertTitle>
              <AlertDescription className="text-xs">{previewError}</AlertDescription>
            </Alert>
          )}

          {/* Preview Content */}
          {!isLoadingPreview && preview && (
            <>
              {/* Statutory Milestone Warning if not vested */}
              {!preview.statutory_vested && (
                <Alert variant="destructive">
                  <AlertTriangle className="h-4 w-4" />
                  <AlertTitle>{t('not_vested_title', 'Statutory Vesting Incomplete')}</AlertTitle>
                  <AlertDescription className="text-xs">
                    {t(
                      'not_vested_desc',
                      `This proposal is currently in "${preview.overall_status}". Statutory claims availability requires milestone "${preview.required_state}" or later.`
                    )}
                  </AlertDescription>
                </Alert>
              )}

              {/* Zero Eligible Plots Warning */}
              {preview.statutory_vested && preview.eligible_plots_count === 0 && (
                <Alert variant="destructive">
                  <AlertTriangle className="h-4 w-4" />
                  <AlertTitle>{t('no_eligible_plots_title', 'No Eligible Plots Found')}</AlertTitle>
                  <AlertDescription className="text-xs">
                    {t(
                      'no_eligible_plots_desc',
                      'All plot schedules under this proposal have been dropped or fully purchased under Annexure B.'
                    )}
                  </AlertDescription>
                </Alert>
              )}

              {/* Tally Metrics Grid */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                <div className="p-3 rounded-lg border bg-card text-center">
                  <span className="text-[11px] text-muted-foreground block">
                    {t('total_plots', 'Total Plots')}
                  </span>
                  <span className="text-lg font-bold font-mono">{preview.total_plots}</span>
                </div>
                <div className="p-3 rounded-lg border border-destructive/20 bg-destructive/5 text-center">
                  <span className="text-[11px] text-destructive block">
                    {t('dropped_plots', 'Dropped (Excluded)')}
                  </span>
                  <span className="text-lg font-bold font-mono text-destructive">
                    {preview.dropped_plots_count}
                  </span>
                </div>
                <div className="p-3 rounded-lg border border-warning/20 bg-warning/5 text-center">
                  <span className="text-[11px] text-warning block">
                    {t('annexure_b_plots', 'Annexure B (Prior)')}
                  </span>
                  <span className="text-lg font-bold font-mono text-warning">
                    {preview.annexure_b_plots_count}
                  </span>
                </div>
                <div className="p-3 rounded-lg border border-success/30 bg-success/10 text-center">
                  <span className="text-[11px] text-success block">
                    {t('eligible_plots', 'Eligible for M3')}
                  </span>
                  <span className="text-lg font-bold font-mono text-success">
                    {preview.eligible_plots_count}
                  </span>
                </div>
              </div>

              {/* Eligible Area Summary */}
              <div className="flex items-center justify-between px-3 py-2 rounded-md bg-muted/40 text-xs">
                <span className="text-muted-foreground">
                  {t('eligible_net_area', 'Eligible Net Acquisition Area:')}
                </span>
                <span className="font-mono font-semibold text-foreground">
                  {preview.eligible_area_acres.toFixed(4)} Acres
                </span>
              </div>

              {/* Statutory Legal Mandate Info Box */}
              <div className="p-3 rounded-lg border border-border/80 bg-muted/20 text-xs space-y-1.5">
                <div className="flex items-center gap-1.5 font-semibold text-foreground">
                  <Info className="h-3.5 w-3.5 text-primary" />
                  <span>{t('legal_compliance_header', 'Statutory Mandate & Safeguards')}</span>
                </div>
                <p className="text-muted-foreground leading-relaxed">
                  {t(
                    'legal_compliance_body',
                    `Triggering M3 claims availability will mark all ${preview.eligible_plots_count} eligible plots as PUBLISHED, capture an immutable satellite freeze snapshot for anti-fraud boundary tracking, open the 21-day public notice window, and spawn the parallel M6 PAF census.`
                  )}
                </p>
              </div>

              {/* Statutory Confirmation Checkbox */}
              {preview.statutory_vested && preview.eligible_plots_count > 0 && (
                <div className="flex items-start gap-3 p-3 rounded-lg border border-primary/20 bg-primary/5">
                  <Checkbox
                    id="statutory-declaration-cert"
                    checked={isCertified}
                    onCheckedChange={(checked) => setIsCertified(!!checked)}
                    className="mt-0.5"
                  />
                  <label
                    htmlFor="statutory-declaration-cert"
                    className="text-xs leading-relaxed text-foreground select-none cursor-pointer"
                  >
                    <span className="font-semibold block mb-0.5">
                      {t('statutory_certification_label', 'Statutory Vesting Certification')}
                    </span>
                    {t(
                      'statutory_declaration_text',
                      `I hereby certify under statutory mandate that the ${modeDetails.statutoryName} has been duly published and executed, land has vested in the Central Govt / ECL, and the plot schedules above are certified eligible for citizen claims intake under Contract C3 / BR-9.`
                    )}
                  </label>
                </div>
              )}
            </>
          )}
        </div>

        <DialogFooter className="gap-2 sm:gap-0">
          <Button
            variant="outline"
            size="sm"
            onClick={() => onOpenChange(false)}
            disabled={isSubmitting}
          >
            {t('cancel', 'Cancel')}
          </Button>
          <Button
            variant="brand"
            size="sm"
            onClick={handleConfirm}
            disabled={!canConfirm}
            className="gap-1.5"
          >
            {isSubmitting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                {t('triggering', 'Opening M3 Claims...')}
              </>
            ) : (
              <>
                <FileCheck2 className="h-4 w-4" />
                {t('confirm_m3_cta', 'Confirm & Open M3 Claims Intake')}
              </>
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
