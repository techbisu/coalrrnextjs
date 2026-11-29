'use client'

import React, { useState, useEffect } from 'react'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/shared/components/ui/dialog'
import { Button } from '@/shared/components/ui/button'
import { Send, Loader2, AlertCircle } from 'lucide-react'
import { resolveModuleCodeForEntityType } from '@/core/config/module-codes.config'
import {
  BR29_MIN_JUSTIFICATION_LENGTH,
  RoutePreviewRecipientSection,
  WorkflowJustificationField,
  postWorkflowTransition,
  useWorkflowRoutePreview,
  type RecipientOption,
  type RoutePreviewPayload,
} from './workflow/RoutePreviewRecipientSection'

export type { RecipientOption, RoutePreviewPayload }

/**
 * ForwardDialog — Section 4.4 (M2 readiness mission, flexible forward).
 *
 * Suggestion list is pre-populated from the route-preview API (display parity:
 * the UI reads what routing will decide). Three modes:
 *   auto     → system routes to computed desks/users (default; zero clicks).
 *   suggest  → forwarder confirms/adjusts WITHIN the computed set.
 *   override → privileged-only pin of any user; requires a reason; ALWAYS
 *              timeline-logged by the API. Hidden unless `canOverride`.
 * Vacant desks (no user holds the desk role in scope) render a badge — the
 * task lands on the desk itself as WAITING_ON_ASSIGNEE, never stranded.
 */

export interface ForwardDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  entityType: string
  entityId: string
  targetState: string
  moduleCode?: string
  targetRole?: string
  actionLabel?: string
  /** Override mode renders only for users holding proposal.reassign or '*'. */
  canOverride?: boolean
  onSuccess?: () => void
}

export function ForwardDialog({
  open,
  onOpenChange,
  entityType,
  entityId,
  targetState,
  moduleCode,
  actionLabel = 'Forward Proposal',
  canOverride = false,
  onSuccess,
}: ForwardDialogProps) {
  const [submitting, setSubmitting] = useState(false)
  const [comments, setComments] = useState('')
  const [commentsTouched, setCommentsTouched] = useState(false)

  const activeModule = resolveModuleCodeForEntityType(entityType, moduleCode)
  const isCommentsValid = comments.trim().length >= BR29_MIN_JUSTIFICATION_LENGTH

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
    intent: 'forward',
  })

  useEffect(() => {
    if (open && entityType && entityId) {
      setComments('')
      setCommentsTouched(false)
    }
  }, [open, activeModule, entityType, entityId, targetState])

  const handleForward = async () => {
    setCommentsTouched(true)
    if (!isCommentsValid) {
      setError(`BR-29: Justification must be at least ${BR29_MIN_JUSTIFICATION_LENGTH} characters.`)
      return
    }
    if (mode === 'suggest' && !selectedUserId) {
      setError('Choose a recipient from the computed list, or switch to Auto.')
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
        action: 'FORWARD',
        comments,
        mode,
        selectedUserId,
        fallbackError: 'Transition blocked by workflow engine',
      })

      onOpenChange(false)
      if (onSuccess) onSuccess()
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : 'Failed to execute forward transition')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[520px]">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Send className="w-5 h-5 text-primary" />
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
          <RoutePreviewRecipientSection
            route={route}
            loadingRoute={loadingRoute}
            mode={mode}
            onModeChange={setMode}
            selectedUserId={selectedUserId}
            onSelectUserId={setSelectedUserId}
            canOverride={canOverride}
            intent="forward"
          />

          <WorkflowJustificationField
            id="comments"
            label={
              mode === 'override'
                ? 'Override reason (required, logged)'
                : 'Justification & Routing Remarks *'
            }
            placeholder={
              mode === 'override'
                ? 'Why is this route being overridden? (recorded in the workflow timeline)'
                : 'Enter instructions, notes, or justification for forwarding...'
            }
            value={comments}
            onChange={setComments}
            touched={commentsTouched}
            onBlur={() => setCommentsTouched(true)}
            rows={3}
          />
        </div>

        <DialogFooter className="gap-2 sm:gap-0">
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={submitting}>
            Cancel
          </Button>
          <Button
            onClick={handleForward}
            disabled={submitting || !isCommentsValid}
            variant={mode === 'override' ? 'destructive' : 'default'}
          >
            {submitting ? (
              <Loader2 className="w-4 h-4 animate-spin mr-2" />
            ) : (
              <Send className="w-4 h-4 mr-2" />
            )}
            {mode === 'auto' && 'Confirm & Route'}
            {mode === 'suggest' && 'Confirm Forward'}
            {mode === 'override' && 'Override & Log'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
