'use client'

import * as React from 'react'
import { useState, useEffect } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import {
  RefreshCw,
  AlertTriangle,
  Send,
  Loader2,
  CheckCircle2,
  XCircle,
  HelpCircle,
} from 'lucide-react'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/shared/components/ui/dialog'
import { Button } from '@/shared/components/ui/button'
import { Label } from '@/shared/components/ui/label'
import { Textarea } from '@/shared/components/ui/textarea'
import { Badge } from '@/shared/components/ui/badge'
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/shared/components/ui/tooltip'
import { useAppTranslation } from '@/localization/hooks/useAppTranslation'
import { toast } from 'sonner'
import { ReExecuteRoutingActionSchema } from '@/shared/schemas/routing-action.schema'

export interface ReExecuteRouteDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  action: {
    routing_action_id: string
    action_type: string
    from_state?: string | null
    to_state?: string | null
    from_group?: string | null
    to_group?: string | null
    justification?: string
    canReExecute?: boolean
    completedTasksInTarget?: number
    [key: string]: any
  } | null
  onSuccess?: () => void
}

export function ReExecuteRouteDialog({
  open,
  onOpenChange,
  action,
  onSuccess,
}: ReExecuteRouteDialogProps) {
  const t = useAppTranslation('workflow')
  const queryClient = useQueryClient()

  const [justification, setJustification] = useState('')
  const [recommendation, setRecommendation] = useState('')
  const [correctedTarget, setCorrectedTarget] = useState('')
  const [mode, setMode] = useState<'AUTO' | 'SUGGEST' | 'RECALL'>('RECALL')
  const [errorMsg, setErrorMsg] = useState<string | null>(null)

  useEffect(() => {
    if (open && action) {
      setJustification('')
      setRecommendation('')
      setMode('RECALL')
      setCorrectedTarget(action.from_state || '')
      setErrorMsg(null)
    }
  }, [open, action])

  if (!action) return null

  const isReceivingDeskActed = (action.completedTasksInTarget ?? 0) > 0 || action.canReExecute === false
  const trimmedJustification = justification.trim()
  const isJustificationValid = trimmedJustification.length >= 20

  const reExecuteMutation = useMutation({
    mutationFn: async () => {
      const payload = {
        justification: trimmedJustification,
        recommendation: recommendation.trim() || undefined,
        toState: correctedTarget || undefined,
        targetPhase: correctedTarget || undefined,
        mode,
      }

      const parsed = ReExecuteRoutingActionSchema.safeParse(payload)
      if (!parsed.success) {
        throw new Error(parsed.error.issues.map((i) => i.message).join(', '))
      }

      const res = await fetch(`/api/workflow/routing-action/${action.routing_action_id}/re-execute`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })

      const data = await res.json()
      if (!res.ok) {
        throw new Error(data.error || 'Failed to re-execute routing action')
      }
      return data
    },
    onSuccess: () => {
      toast.success(t('re_execute_success', 'Routing action successfully executed'))
      queryClient.invalidateQueries({ queryKey: ['workflow-header'] })
      queryClient.invalidateQueries({ queryKey: ['workflow-spine-route'] })
      queryClient.invalidateQueries({ queryKey: ['workflow-spine-inbox'] })
      queryClient.invalidateQueries({ queryKey: ['workflow-snapshot'] })
      queryClient.invalidateQueries({ queryKey: ['workflow-routing-history'] })
      queryClient.invalidateQueries({ queryKey: ['proposal-workflow-header'] })
      onOpenChange(false)
      onSuccess?.()
    },
    onError: (err: any) => {
      setErrorMsg(err.message || 'Failed to re-execute action')
    },
  })

  const handleSubmit = () => {
    setErrorMsg(null)
    if (!isJustificationValid) {
      setErrorMsg(t('justification_min_error', 'Justification must contain at least 20 characters.'))
      return
    }
    reExecuteMutation.mutate()
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-sm font-bold text-brand-foreground-strong dark:text-brand-soft">
            <RefreshCw className="h-4 w-4" />
            {t('re_execute_title', 'Re-Execute & Correct Route')}
          </DialogTitle>
          <DialogDescription className="text-xs">
            {t(
              're_execute_desc',
              'Correct an erroneous dispatch. This marks the previous action superseded and re-dispatches with a fresh audit record.'
            )}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3.5 py-2 text-sm">
          {/* Pre-condition status alert */}
          {isReceivingDeskActed ? (
            <div className="p-3 rounded-lg bg-warning-500/15 border border-warning-500/30 text-warning-800 dark:text-warning-300 text-xs space-y-1">
              <div className="flex items-center gap-1.5 font-bold">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                <span>{t('receiving_desk_acted', 'Receiving Desk Has Acted')}</span>
              </div>
              <p className="text-xs opacity-90">
                {t(
                  'cannot_re_execute_desc',
                  'One or more tasks in the target stage have already been completed. Re-execution is prohibited — use formal RETURN instead.'
                )}
              </p>
            </div>
          ) : (
            <div className="p-2.5 rounded-lg bg-success-500/10 border border-success-500/20 text-success-800 dark:text-success-300 text-xs flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-success-600" />
              <span>{t('re_execute_eligible', 'Pre-condition met: 0 tasks completed in target stage.')}</span>
            </div>
          )}

          {/* Action Choice: Recall vs Re-Forward */}
          <div className="flex gap-1.5 p-1 bg-muted/60 rounded-lg border text-xs">
            <button
              type="button"
              onClick={() => {
                setMode('RECALL')
                setCorrectedTarget(action.from_state || '')
              }}
              className={`flex-1 py-1.5 px-3 font-semibold rounded-md transition-all ${
                mode === 'RECALL'
                  ? 'bg-background text-foreground shadow-xs font-bold'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              {t('recall_to_my_desk', 'Recall to My Desk')} ({action.from_state || 'Previous'})
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('AUTO')
                setCorrectedTarget(action.to_state || action.to_group || '')
              }}
              className={`flex-1 py-1.5 px-3 font-semibold rounded-md transition-all ${
                mode !== 'RECALL'
                  ? 'bg-background text-foreground shadow-xs font-bold'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              {t('re_forward_action', 'Re-Forward / Correct')}
            </button>
          </div>

          {/* Target phase info */}
          <div className="p-2.5 rounded-lg bg-muted/40 border text-xs space-y-1">
            <span className="font-semibold text-muted-foreground uppercase text-xs tracking-wider block">
              {mode === 'RECALL' ? t('recall_target_stage', 'Recall Destination') : t('target_stage', 'Current Target Stage')}:
            </span>
            <div className="flex items-center gap-2">
              <Badge variant="outline" className="font-mono text-xs font-bold">
                {mode === 'RECALL' ? (action.from_state || action.from_group || 'Previous') : (action.to_state || action.to_group || 'Target')}
              </Badge>
              <span className="text-muted-foreground text-xs">
                {mode === 'RECALL' ? t('recalling_from', 'recalling from') : t('from_state', 'from')} {mode === 'RECALL' ? (action.to_state || action.to_group) : (action.from_state || action.from_group || 'Previous')}
              </span>
            </div>
          </div>

          {/* Fresh Justification */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <Label htmlFor="re-execute-justification" className="text-xs font-bold">
                {t('fresh_justification', 'Correction Reason & Justification')} *
              </Label>
              <span className="text-xs text-muted-foreground font-mono">
                {trimmedJustification.length} / 20 {t('chars_min', 'min chars')}
              </span>
            </div>
            <Textarea
              id="re-execute-justification"
              rows={3}
              value={justification}
              onChange={(e) => setJustification(e.target.value)}
              placeholder={t(
                're_execute_justification_placeholder',
                'Explain why this route is being re-executed / corrected (min 20 chars)...'
              )}
              className="text-xs"
              disabled={isReceivingDeskActed}
            />
          </div>

          {/* Fresh Recommendation */}
          <div className="space-y-1.5">
            <Label htmlFor="re-execute-recommendation" className="text-xs font-semibold text-muted-foreground">
              {t('fresh_recommendation', 'Corrected Recommendation (Optional)')}
            </Label>
            <Textarea
              id="re-execute-recommendation"
              rows={2}
              value={recommendation}
              onChange={(e) => setRecommendation(e.target.value)}
              placeholder={t('recommendation_placeholder', 'Optional advisory comments...')}
              className="text-xs"
              disabled={isReceivingDeskActed}
            />
          </div>

          {errorMsg && <p className="text-xs text-destructive font-semibold">{errorMsg}</p>}
        </div>

        <DialogFooter className="gap-2 sm:gap-0">
          <Button variant="outline" size="sm" onClick={() => onOpenChange(false)} disabled={reExecuteMutation.isPending}>
            {t('cancel', 'Cancel')}
          </Button>

          {isReceivingDeskActed ? (
            <TooltipProvider>
              <Tooltip>
                <TooltipTrigger asChild>
                  <span>
                    <Button size="sm" disabled className="bg-muted text-muted-foreground text-xs gap-1.5">
                      <RefreshCw className="h-3.5 w-3.5" />
                      <span>{t('re_execute_action', 'Re-Execute Route')}</span>
                    </Button>
                  </span>
                </TooltipTrigger>
                <TooltipContent>
                  <p className="text-xs">{t('desk_acted_tooltip', 'Receiving desk has acted — use formal RETURN')}</p>
                </TooltipContent>
              </Tooltip>
            </TooltipProvider>
          ) : (
            <Button
              size="sm"
              onClick={handleSubmit}
              disabled={!isJustificationValid || reExecuteMutation.isPending}
              className="bg-brand hover:bg-brand-foreground-strong text-white text-xs gap-1.5 shadow-xs font-semibold"
            >
              {reExecuteMutation.isPending ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  <span>{t('re_executing', 'Re-Executing...')}</span>
                </>
              ) : (
                <>
                  <RefreshCw className="h-3.5 w-3.5" />
                  <span>{t('confirm_re_execute', 'Confirm Re-Execute')}</span>
                </>
              )}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
