'use client'

import React from 'react'
import { Label } from '@/shared/components/ui/label'
import { Input } from '@/shared/components/ui/input'
import { Textarea } from '@/shared/components/ui/textarea'
import { Loader2, UserCheck, Zap, Users, ShieldAlert, Inbox } from 'lucide-react'

export const BR29_MIN_JUSTIFICATION_LENGTH = 20

export interface RecipientOption {
  userId: number
  name: string
  email: string | null
  designation?: string | null
  role: string
  isAdjacentRecipient?: boolean
}

export interface RoutePreviewDesk {
  role: string
  scope: { level: string; areaCd: string | null; mineCd: string | null }
  scopeMode?: string
  assignees: RecipientOption[]
  vacant: boolean
}

export interface RoutePreviewRoute {
  machineCode: string
  targetState: string
  targetGroups: string[]
  scopeMode: string
  desks: RoutePreviewDesk[]
  assignees: RecipientOption[]
  suggestions: Array<{ userId: number; name: string; role: string }>
  warnings: string[]
  isAuto: boolean
}

export interface RoutePreviewPayload {
  success: boolean
  route: RoutePreviewRoute
}

export type RoutingSelectionMode = 'auto' | 'suggest' | 'override'

export interface RoutePreviewRecipientSectionProps {
  route: RoutePreviewRoute | null
  loadingRoute: boolean
  mode: RoutingSelectionMode
  onModeChange: (mode: RoutingSelectionMode) => void
  selectedUserId: number | null
  onSelectUserId: (userId: number | null) => void
  canOverride?: boolean
  intent?: 'forward' | 'return'
}

export function formatDeskScopeLabel(scope: {
  level?: string
  areaCd: string | null
  mineCd: string | null
}): string {
  const parts = [scope.areaCd, scope.mineCd].filter(Boolean)
  if (parts.length > 0) return parts.join(' · ')
  return scope.level === 'HQ' || !scope.level ? 'HQ' : scope.level
}

export function useWorkflowRoutePreview({
  open,
  activeModule,
  entityType,
  entityId,
  targetState,
  intent,
}: {
  open: boolean
  activeModule: string
  entityType: string
  entityId: string
  targetState: string
  intent: 'forward' | 'return'
}) {
  const [loadingRoute, setLoadingRoute] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)
  const [route, setRoute] = React.useState<RoutePreviewRoute | null>(null)
  const [mode, setMode] = React.useState<RoutingSelectionMode>('auto')
  const [selectedUserId, setSelectedUserId] = React.useState<number | null>(null)

  React.useEffect(() => {
    if (!open || !entityType || !entityId) return
    let cancelled = false

    const loadRoute = async () => {
      try {
        setLoadingRoute(true)
        setError(null)
        setMode('auto')
        setSelectedUserId(null)
        const intentParam = intent === 'return' ? '&intent=return' : ''
        const res = await fetch(
          `/api/workflow/route-preview/${encodeURIComponent(activeModule)}/${encodeURIComponent(entityType)}/${encodeURIComponent(entityId)}?transition=${encodeURIComponent(targetState)}${intentParam}`
        )
        const json = await res.json()
        if (cancelled) return
        if (json.success && json.route) {
          setRoute(json.route)
          if (json.route.suggestions?.length > 0) {
            setSelectedUserId(json.route.suggestions[0].userId)
          } else if (intent === 'return' && json.route.assignees?.length > 0) {
            setSelectedUserId(json.route.assignees[0].userId)
          }
        } else {
          setError(json.error ?? 'Failed to compute route preview')
        }
      } catch (e: unknown) {
        if (!cancelled) {
          setError(e instanceof Error ? e.message : 'Network error')
        }
      } finally {
        if (!cancelled) {
          setLoadingRoute(false)
        }
      }
    }

    loadRoute()
    return () => {
      cancelled = true
    }
  }, [open, activeModule, entityType, entityId, targetState, intent])

  return {
    loadingRoute,
    error,
    setError,
    route,
    mode,
    setMode,
    selectedUserId,
    setSelectedUserId,
  }
}

export async function postWorkflowTransition(params: {
  moduleCode: string
  entityType: string
  entityId: string
  transition: string
  action: 'FORWARD' | 'RETURN'
  comments: string
  mode: RoutingSelectionMode
  selectedUserId: number | null
  fallbackError: string
}) {
  const {
    moduleCode,
    entityType,
    entityId,
    transition,
    action,
    comments,
    mode,
    selectedUserId,
    fallbackError,
  } = params

  const res = await fetch('/api/workflow/transition', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      moduleCode,
      entityType,
      entityId,
      transition,
      action,
      mode,
      ...(mode === 'suggest' && selectedUserId ? { assignees: [selectedUserId] } : {}),
      ...(mode === 'override' && selectedUserId
        ? { overrideTarget: { userId: selectedUserId, reason: comments.trim() } }
        : {}),
      comments,
    }),
  })

  const json = await res.json()
  if (!res.ok || !(json.success || json.ok)) {
    throw new Error(json.error || json.reason || fallbackError)
  }
  return json
}

export function RoutePreviewRecipientSection({
  route,
  loadingRoute,
  mode,
  onModeChange,
  selectedUserId,
  onSelectUserId,
  canOverride = false,
  intent = 'forward',
}: RoutePreviewRecipientSectionProps) {
  const computedAssignees = route?.assignees ?? []
  const hasVacantDesk = route?.desks.some((d) => d.vacant) ?? false
  const topSuggestion = route?.suggestions?.[0] ?? null
  const isReturn = intent === 'return'

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-1 rounded-md border p-1 w-fit">
        <button
          type="button"
          onClick={() => onModeChange('auto')}
          className={`flex items-center gap-1.5 px-2.5 py-1.5 text-xs rounded-md transition-colors ${
            mode === 'auto' ? 'bg-primary text-primary-foreground font-medium' : 'hover:bg-muted'
          }`}
        >
          <Zap className="w-3.5 h-3.5" /> Auto
        </button>
        <button
          type="button"
          onClick={() => onModeChange('suggest')}
          disabled={computedAssignees.length === 0}
          className={`flex items-center gap-1.5 px-2.5 py-1.5 text-xs rounded-md transition-colors disabled:opacity-40 ${
            mode === 'suggest' ? 'bg-primary text-primary-foreground font-medium' : 'hover:bg-muted'
          }`}
        >
          <Users className="w-3.5 h-3.5" /> Suggest
        </button>
        {canOverride && (
          <button
            type="button"
            onClick={() => onModeChange('override')}
            className={`flex items-center gap-1.5 px-2.5 py-1.5 text-xs rounded-md transition-colors ${
              mode === 'override'
                ? 'bg-destructive text-destructive-foreground font-medium'
                : 'hover:bg-muted'
            }`}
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
              <div
                key={`${d.role}-${i}`}
                className="flex items-center justify-between p-2.5 rounded-md border text-xs gap-2"
              >
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-semibold text-foreground">{d.role}</span>
                  <span className="px-1.5 py-0.5 rounded bg-muted text-muted-foreground font-medium">
                    {formatDeskScopeLabel(d.scope)}
                  </span>
                </div>
                {d.vacant ? (
                  <span className="flex items-center gap-1 px-1.5 py-0.5 rounded bg-warning-100 text-warning-900 dark:bg-warning-900/40 dark:text-warning-200 font-medium shrink-0">
                    <Inbox className="w-3 h-3" /> WAITING_ON_ASSIGNEE
                  </span>
                ) : (
                  <span className="text-muted-foreground shrink-0">
                    {d.assignees.length} available
                  </span>
                )}
              </div>
            ))}

            {isReturn && topSuggestion && (
              <div className="flex items-center justify-between p-2 rounded-md border border-dashed text-xs bg-muted/30">
                <div className="flex items-center gap-2">
                  <span className="text-muted-foreground">Suggested recipient:</span>
                  <span className="font-semibold text-foreground">{topSuggestion.name}</span>
                  <span className="px-1.5 py-0.5 text-xs font-semibold rounded bg-warning-100 text-warning-900 dark:bg-warning-900/40 dark:text-warning-200">
                    Last Forwarder
                  </span>
                </div>
                <span className="text-muted-foreground">{topSuggestion.role}</span>
              </div>
            )}

            {hasVacantDesk && (
              <p className="text-xs text-muted-foreground italic">
                Vacant desks route to the desk itself (WAITING_ON_ASSIGNEE) — items never strand on a departed user.
              </p>
            )}
          </div>
        ) : (
          <div className="space-y-2">
            <div className="space-y-1.5 max-h-[200px] overflow-y-auto border rounded-md p-2">
              {mode === 'override' && computedAssignees.length === 0 && (
                <p className="text-xs text-muted-foreground italic">
                  No computed recipients for this desk — enter a User ID below to pin any user.
                </p>
              )}
              {computedAssignees.map((r) => {
                const isLastForwarder = isReturn && topSuggestion?.userId === r.userId
                return (
                  <div
                    key={r.userId}
                    role="button"
                    tabIndex={0}
                    onClick={() => onSelectUserId(r.userId)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault()
                        onSelectUserId(r.userId)
                      }
                    }}
                    className={`flex items-center justify-between p-2.5 rounded-md cursor-pointer text-xs transition-colors ${
                      selectedUserId === r.userId
                        ? 'bg-success-soft border border-success dark:bg-success-soft dark:border-success font-medium'
                        : 'hover:bg-muted border border-transparent'
                    }`}
                  >
                    <div className="space-y-0.5">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="font-semibold text-foreground">{r.name}</span>
                        {isLastForwarder && (
                          <span className="px-1.5 py-0.5 text-xs font-semibold rounded bg-warning-100 text-warning-900 dark:bg-warning-900/40 dark:text-warning-200">
                            Last Forwarder
                          </span>
                        )}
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
                )
              })}
              {mode === 'suggest' && computedAssignees.length === 0 && (
                <p className="text-xs text-muted-foreground italic">
                  No recipients available — use Auto or ask an administrator.
                </p>
              )}
            </div>

            {mode === 'override' && (
              <div className="space-y-1">
                <Label htmlFor="override-user-id" className="text-xs text-muted-foreground">
                  Or pin User ID directly
                </Label>
                <Input
                  id="override-user-id"
                  type="number"
                  min={1}
                  placeholder="Enter numeric User ID..."
                  value={selectedUserId ?? ''}
                  onChange={(e) => {
                    const parsed = Number(e.target.value)
                    onSelectUserId(
                      Number.isInteger(parsed) && parsed > 0 ? parsed : null
                    )
                  }}
                  className="h-8 text-xs"
                />
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  )
}

export interface WorkflowJustificationFieldProps {
  id: string
  label: string
  placeholder: string
  value: string
  onChange: (value: string) => void
  touched: boolean
  onBlur: () => void
  rows?: number
  errorText?: string
}

export function WorkflowJustificationField({
  id,
  label,
  placeholder,
  value,
  onChange,
  touched,
  onBlur,
  rows = 3,
  errorText = `Minimum ${BR29_MIN_JUSTIFICATION_LENGTH} non-whitespace characters required (BR-29).`,
}: WorkflowJustificationFieldProps) {
  const trimmedLength = value.trim().length
  const isValid = trimmedLength >= BR29_MIN_JUSTIFICATION_LENGTH
  const showError = (touched || value.length > 0) && !isValid
  const hintId = `${id}-hint`
  const errorId = `${id}-error`

  return (
    <div className="space-y-1.5">
      <Label htmlFor={id} className="text-sm font-medium">
        {label}
      </Label>
      <Textarea
        id={id}
        placeholder={placeholder}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onBlur={onBlur}
        rows={rows}
        aria-invalid={showError}
        aria-describedby={showError ? `${hintId} ${errorId}` : hintId}
        className={`text-xs ${showError ? 'border-destructive focus-visible:ring-destructive' : ''}`}
      />
      <div className="flex items-center justify-between text-xs">
        <span
          id={hintId}
          className={
            isValid
              ? 'text-success-600 dark:text-success-400 font-medium'
              : 'text-muted-foreground'
          }
        >
          {trimmedLength} / {BR29_MIN_JUSTIFICATION_LENGTH} characters minimum
        </span>
      </div>
      <div className="min-h-[1.25rem]">
        {showError && (
          <p id={errorId} role="alert" className="text-xs text-destructive font-medium">
            {errorText}
          </p>
        )}
      </div>
    </div>
  )
}

