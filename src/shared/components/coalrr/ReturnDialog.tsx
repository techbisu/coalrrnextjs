'use client'

import React, { useEffect, useState } from 'react'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/shared/components/ui/dialog'
import { Button } from '@/shared/components/ui/button'
import { RotateCcw, Loader2, AlertCircle } from 'lucide-react'
import { resolveModuleCodeForEntityType } from '@/core/config/module-codes.config'
import {
  BR29_MIN_JUSTIFICATION_LENGTH,
  RoutePreviewRecipientSection,
  WorkflowJustificationField,
  postWorkflowTransition,
  useWorkflowRoutePreview,
} from './workflow/RoutePreviewRecipientSection'

export interface ReturnDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  entityType: string
  entityId: string
  targetState: string
  moduleCode?: string
  actionLabel?: string
  /** Override mode renders only for users holding proposal.reassign or '*'. */
  canOverride?: boolean
  onSuccess?: () => void
}

export function ReturnDialog({
  open,
  onOpenChange,
  entityType,
  entityId,
  targetState,
  moduleCode,
  actionLabel = 'Return for Correction',
  canOverride = false,
  onSuccess,
}: ReturnDialogProps) {
  const [submitting, setSubmitting] = useState(false)
  const [reason, setReason] = useState('')
  const [reasonTouched, setReasonTouched] = useState(false)

  const activeModule = resolveModuleCodeForEntityType(entityType, moduleCode)
  const isReasonValid = reason.trim().length >= BR29_MIN_JUSTIFICATION_LENGTH

  const {
    loadingRoute,
    error,
    setError,
    route,
    mode,
    setMode,
    selectedUserId,
    setSelectedUserId,
  } = useWorkflowRoutePreview({
    open,
    activeModule,
    entityType,
    entityId,
    targetState,
    intent: 'return',
  })

  useEffect(() => {
    if (open && entityType && entityId) {
      setReason('')
      setReasonTouched(false)
    }
  }, [open, activeModule, entityType, entityId, targetState])

  const handleReturn = async () => {
    setReasonTouched(true)
    if (!isReasonValid) {
      setError(`BR-29: Return reason must be at least ${BR29_MIN_JUSTIFICATION_LENGTH} characters.`)
      return
    }
    if (mode === 'suggest' && !selectedUserId) {
      setError('Choose a return recipient from the computed list, or switch to Auto.')
      return
    }
    if (mode === 'override' && !selectedUserId) {
      setError('Select or enter a target User ID for Override mode.')
      return
    }

    try {
      setSubmitting(true)
      setError(null)

      await postWorkflowTransition({
        moduleCode: activeModule,
        entityType,
        entityId,
        transition: targetState,
        action: 'RETURN',
        comments: reason,
        mode,
        selectedUserId,
        fallbackError: 'Return failed',
      })

      onOpenChange(false)
      if (onSuccess) onSuccess()
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Return failed')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[520px]">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-destructive">
            <RotateCcw className="w-5 h-5" />
            {actionLabel}
          </DialogTitle>
        </DialogHeader>

        {error && (
          <div className="p-3 text-xs bg-destructive/10 border border-destructive/30 rounded-md text-destructive flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <div className="space-y-4 py-2">
          <p className="text-xs text-muted-foreground">
            The item will be returned to stage <span className="font-semibold">{targetState}</span>. Specify required corrections or missing documents.
          </p>

          <RoutePreviewRecipientSection
            route={route}
            loadingRoute={loadingRoute}
            mode={mode}
            onModeChange={setMode}
            selectedUserId={selectedUserId}
            onSelectUserId={setSelectedUserId}
            canOverride={canOverride}
            intent="return"
          />

          <WorkflowJustificationField
            id="return-reason"
            label="Return Reason & Correction Instructions *"
            placeholder="Specify what needs to be corrected or resubmitted..."
            value={reason}
            onChange={setReason}
            touched={reasonTouched}
            onBlur={() => setReasonTouched(true)}
            rows={4}
          />
        </div>

        <DialogFooter className="gap-2 sm:gap-0">
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={submitting}>
            Cancel
          </Button>
          <Button
            variant="destructive"
            onClick={handleReturn}
            disabled={submitting || !isReasonValid}
          >
            {submitting ? (
              <Loader2 className="w-4 h-4 animate-spin mr-2" />
            ) : (
              <RotateCcw className="w-4 h-4 mr-2" />
            )}
            Confirm Return
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
