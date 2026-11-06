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
import { Label } from '@/shared/components/ui/label'
import { Textarea } from '@/shared/components/ui/textarea'
import { Send, Loader2, UserCheck, AlertCircle, Zap, Users, ShieldAlert, Inbox } from 'lucide-react'
import { MODULE_CODES, CHECKABLE_ENTITY_TYPES } from '@/core/config/module-codes.config'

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

export interface RecipientOption {
  userId: number
  name: string
  email: string | null
  designation?: string | null
  role: string
  isAdjacentRecipient?: boolean
}

interface RoutePreviewPayload {
  success: boolean
  route: {
    machineCode: string
    targetState: string
    targetGroups: string[]
    scopeMode: string
    desks: Array<{
      role: string
      scope: { level: string; areaCd: string | null; mineCd: string | null }
      assignees: RecipientOption[]
      vacant: boolean
    }>
    assignees: Array<RecipientOption>
    suggestions: Array<{ userId: number; name: string; role: string }>
    warnings: string[]
    isAuto: boolean
  }
}

export interface ForwardDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  entityType: string
  entityId: string
  targetState: string
  targetRole?: string
  actionLabel?: string
  /** Override mode renders only for users holding proposal.reassign or '*'. */
  canOverride?: boolean
  onSuccess?: () => void
}

type ForwardMode = 'auto' | 'suggest' | 'override'

export function ForwardDialog({
  open,
  onOpenChange,
  entityType,
  entityId,
  targetState,
  actionLabel = 'Forward Proposal',
  canOverride = false,
  onSuccess,
}: ForwardDialogProps) {
  const [loadingRoute, setLoadingRoute] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [route, setRoute] = useState<RoutePreviewPayload['route'] | null>(null)
  const [mode, setMode] = useState<ForwardMode>('auto')
  const [selectedUserId, setSelectedUserId] = useState<number | null>(null)
  const [comments, setComments] = useState('')

  useEffect(() => {
    if (open && entityType && entityId) {
      fetchRoute()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, entityType, entityId, targetState])

  const fetchRoute = async () => {
    try {
      setLoadingRoute(true)
      setError(null)
      setMode('auto')
      setSelectedUserId(null)
      const res = await fetch(
        `/api/workflow/route-preview/${MODULE_CODES.LAND_SCHEDULE}/${encodeURIComponent(entityType)}/${encodeURIComponent(entityId)}?transition=${encodeURIComponent(targetState)}`
      )
      const json = await res.json()
      if (json.success && json.route) {
        setRoute(json.route)
        // Pre-select the top computed suggestion (SUGGEST starts pre-populated).
        if (json.route.suggestions.length > 0) {
          setSelectedUserId(json.route.suggestions[0].userId)
        }
      } else {
        setError(json.error ?? 'Failed to compute route preview')
      }
    } catch (e: any) {
      setError(e.message ?? 'Network error')
    } finally {
      setLoadingRoute(false)
    }
  }

  const hasVacantDesk = route?.desks.some(d => d.vacant) ?? false

  const handleForward = async () => {
    try {
      setSubmitting(true)
      setError(null)

      if (mode === 'suggest' && !selectedUserId) {
        setError('Choose a recipient from the computed list, or switch to Auto.')
        return
      }
      if (mode === 'override' && comments.trim().length < 3) {
        setError('Override requires a reason (min 3 characters) — overrides are always logged.')
        return
      }

      const res = await fetch('/api/workflow/transition', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          moduleCode: MODULE_CODES.LAND_SCHEDULE,
          entityType,
          entityId,
          transition: targetState,
          mode,
          ...(mode === 'suggest' && selectedUserId ? { assignees: [selectedUserId] } : {}),
          ...(mode === 'override' && selectedUserId
            ? { overrideTarget: { userId: selectedUserId, reason: comments.trim() } }
            : {}),
          comments,
        }),
      })

      const json = await res.json()
      if (res.ok && (json.success || json.ok)) {
        onOpenChange(false)
        if (onSuccess) onSuccess()
      } else {
        setError(json.error ?? json.reason ?? 'Transition blocked by workflow engine')
      }
    } catch (e: any) {
      setError(e.message ?? 'Failed to execute forward transition')
    } finally {
      setSubmitting(false)
    }
  }

  const computedAssignees = route?.assignees ?? []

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
          {/* Mode toggle (Section 4.4) — Auto is the default for the statutory chain */}
          <div className="flex items-center gap-1 rounded-md border p-1 w-fit">
            <button
              type="button"
              onClick={() => setMode('auto')}
              className={`flex items-center gap-1.5 px-2.5 py-1.5 text-xs rounded-md transition-colors ${mode === 'auto' ? 'bg-primary text-primary-foreground font-medium' : 'hover:bg-muted'}`}
            >
              <Zap className="w-3.5 h-3.5" /> Auto
            </button>
            <button
              type="button"
              onClick={() => setMode('suggest')}
              disabled={computedAssignees.length === 0}
              className={`flex items-center gap-1.5 px-2.5 py-1.5 text-xs rounded-md transition-colors disabled:opacity-40 ${mode === 'suggest' ? 'bg-primary text-primary-foreground font-medium' : 'hover:bg-muted'}`}
            >
              <Users className="w-3.5 h-3.5" /> Suggest
            </button>
            {canOverride && (
              <button
                type="button"
                onClick={() => setMode('override')}
                className={`flex items-center gap-1.5 px-2.5 py-1.5 text-xs rounded-md transition-colors ${mode === 'override' ? 'bg-destructive text-destructive-foreground font-medium' : 'hover:bg-muted'}`}
              >
                <ShieldAlert className="w-3.5 h-3.5" /> Override
              </button>
            )}
          </div>

          <div className="space-y-2">
            <Label className="text-sm font-medium">
              {mode === 'auto' && 'System-routed desks (Auto)'}
              {mode === 'suggest' && 'Computed recipients (Suggest — pick within the set)'}
              {mode === 'override' && 'Override target (always timeline-logged)'}
            </Label>

            {loadingRoute ? (
              <div className="p-3 border rounded-md flex items-center gap-2 text-sm text-muted-foreground">
                <Loader2 className="w-4 h-4 animate-spin text-primary" />
                Computing route...
              </div>
            ) : mode === 'auto' ? (
              <div className="space-y-1.5">
                {route?.desks.map((d, i) => (
                  <div key={`${d.role}-${i}`} className="flex items-center justify-between p-2.5 rounded-md border text-xs">
                    <div>
                      <span className="font-semibold text-foreground">{d.role}</span>
                      <span className="text-muted-foreground ml-2">
                        {[d.scope.areaCd, d.scope.mineCd].filter(Boolean).join(' · ') || 'HQ'}
                      </span>
                    </div>
                    {d.vacant ? (
                      <span className="flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 dark:bg-amber-900/40 dark:text-amber-200 font-medium">
                        <Inbox className="w-3 h-3" /> Vacant desk — lands on desk
                      </span>
                    ) : (
                      <span className="text-muted-foreground">
                        {d.assignees.length} available
                      </span>
                    )}
                  </div>
                ))}
                {hasVacantDesk && (
                  <p className="text-xs text-muted-foreground italic">
                    Vacant desks route to the desk itself (WAITING_ON_ASSIGNEE) — proposals never strand on a departed user.
                  </p>
                )}
              </div>
            ) : (
              <div className="space-y-1.5 max-h-[200px] overflow-y-auto border rounded-md p-2">
                {mode === 'override' && route?.assignees.length === 0 && (
                  <p className="text-xs text-muted-foreground italic">
                    No computed recipients for this desk — override may pin any user.
                  </p>
                )}
                {computedAssignees.map((r) => (
                  <div
                    key={r.userId}
                    onClick={() => setSelectedUserId(r.userId)}
                    className={`flex items-center justify-between p-2.5 rounded-md cursor-pointer text-xs transition-colors ${
                      selectedUserId === r.userId
                        ? 'bg-success-soft border border-success dark:bg-success-soft dark:border-success font-medium'
                        : 'hover:bg-muted border border-transparent'
                    }`}
                  >
                    <div className="space-y-0.5">
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-foreground">{r.name}</span>
                        {r.isAdjacentRecipient && (
                          <span className="px-1.5 py-0.5 text-xs font-semibold bg-info-soft text-info-soft-foreground dark:bg-info-soft dark:text-info-soft-foreground rounded">
                            Adjacent Officer
                          </span>
                        )}
                      </div>
                      <div className="text-muted-foreground text-xs">
                        {r.designation ?? r.role}
                      </div>
                    </div>
                    {selectedUserId === r.userId && (
                      <UserCheck className="w-4 h-4 text-success shrink-0 ml-2" />
                    )}
                  </div>
                ))}
                {mode === 'suggest' && computedAssignees.length === 0 && (
                  <p className="text-xs text-muted-foreground italic">
                    No recipients available — use Auto or ask an administrator.
                  </p>
                )}
              </div>
            )}
          </div>

          <div className="space-y-2">
            <Label htmlFor="comments" className="text-sm font-medium">
              {mode === 'override' ? 'Override reason (required, logged)' : 'Justification & Routing Remarks'}
            </Label>
            <Textarea
              id="comments"
              placeholder={
                mode === 'override'
                  ? 'Why is this route being overridden? (recorded in the workflow timeline)'
                  : 'Enter instructions, notes, or justification for forwarding...'
              }
              value={comments}
              onChange={(e) => setComments(e.target.value)}
              rows={3}
              className="text-xs"
            />
          </div>
        </div>

        <DialogFooter className="gap-2 sm:gap-0">
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={submitting}>
            Cancel
          </Button>
          <Button
            onClick={handleForward}
            disabled={submitting || (mode === 'override' && comments.trim().length < 3)}
            variant={mode === 'override' ? 'destructive' : 'default'}
          >
            {submitting ? <Loader2 className="w-4 h-4 animate-spin mr-2" /> : <Send className="w-4 h-4 mr-2" />}
            {mode === 'auto' && 'Confirm & Route'}
            {mode === 'suggest' && 'Confirm Forward'}
            {mode === 'override' && 'Override & Log'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
