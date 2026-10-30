'use client'

import * as React from 'react'
import { useState, useEffect } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import {
  Send,
  Undo2,
  Clock,
  CheckCircle2,
  XCircle,
  AlertCircle,
  AlertTriangle,
  Users,
  ShieldAlert,
  Loader2,
  FileCheck,
  Paperclip,
  Layers,
  ArrowRight,
  HelpCircle,
  Eye,
  Check,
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
import { Switch } from '@/shared/components/ui/switch'
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/shared/components/ui/tooltip'
import { useAuth } from '@/authorization/providers/AuthProvider'
import { useRole } from '@/core/authorization/hooks/useRole'
import { usePermission } from '@/core/authorization/hooks/usePermission'
import { isPrivileged } from '@/core/authorization/utils/auth-user-guards'
import { useAppTranslation } from '@/localization/hooks/useAppTranslation'
import { toast } from 'sonner'
import { MODULE_CODES, CHECKABLE_ENTITY_TYPES } from '@/core/config/module-codes.config'
import type { RouteDesk, ResolvedRoute } from '@/core/workflow/services/TransitionRouter'
import { ExecuteRoutingActionSchema } from '@/shared/schemas/routing-action.schema'

export interface UnifiedRoutingActionDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  entityType?: string
  entityId: string
  defaultAction?: 'FORWARD' | 'RETURN' | 'ESCALATE' | 'REVIEW_REQUEST'
  targetPhase?: string
  targetTransitionLabel?: string
  onSuccess?: () => void
}

export function UnifiedRoutingActionDialog({
  open,
  onOpenChange,
  entityType = CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
  entityId,
  defaultAction = 'FORWARD',
  targetPhase,
  targetTransitionLabel,
  onSuccess,
}: UnifiedRoutingActionDialogProps) {
  const t = useAppTranslation('workflow')
  const queryClient = useQueryClient()
  const { user } = useAuth()
  const { hasRole } = useRole()
  const { hasPermission } = usePermission()

  // State
  const [actionType, setActionType] = useState<'FORWARD' | 'RETURN' | 'ESCALATE' | 'REVIEW_REQUEST'>(defaultAction)
  const [mode, setMode] = useState<'AUTO' | 'SUGGEST' | 'OVERRIDE'>('AUTO')
  const [isReviewOnly, setIsReviewOnly] = useState(defaultAction === 'REVIEW_REQUEST')
  const [selectedAssigneeIds, setSelectedAssigneeIds] = useState<number[]>([])
  const [reviewerUserId, setReviewerUserId] = useState<number | null>(null)
  const [selectedReturnTarget, setSelectedReturnTarget] = useState<string>('Drafting')
  const [justification, setJustification] = useState('')
  const [recommendation, setRecommendation] = useState('')
  const [overrideReason, setOverrideReason] = useState('')
  const [supportingFileId, setSupportingFileId] = useState<string | null>(null)
  const [validationError, setValidationError] = useState<string | null>(null)

  // Reset when dialog opens or defaultAction changes
  useEffect(() => {
    if (open) {
      setActionType(defaultAction)
      setIsReviewOnly(defaultAction === 'REVIEW_REQUEST')
      setMode('AUTO')
      setJustification('')
      setRecommendation('')
      setOverrideReason('')
      setValidationError(null)
      setSelectedAssigneeIds([])
      setReviewerUserId(null)
    }
  }, [open, defaultAction])

  // Sync Review Only toggle with Action Type
  const handleReviewOnlyToggle = (checked: boolean) => {
    setIsReviewOnly(checked)
    if (checked) {
      setActionType('REVIEW_REQUEST')
    } else {
      setActionType(defaultAction === 'REVIEW_REQUEST' ? 'FORWARD' : defaultAction)
    }
  }

  // Check if current user is privileged for OVERRIDE mode
  const canOverride = user ? (isPrivileged(user) || hasPermission('*') || hasRole('Admin')) : false

  // 1. Fetch Section Evaluation & Gate Status
  const { data: sectionData, isLoading: isSectionsLoading } = useQuery({
    queryKey: ['proposal-section-status', entityId],
    queryFn: async () => {
      const res = await fetch(`/api/proposals/${entityId}/sections`)
      if (!res.ok) throw new Error('Failed to evaluate sections')
      return res.json()
    },
    enabled: open,
    staleTime: 10 * 1000,
  })

  // 2. Fetch Route Preview from TransitionRouter
  const transitionParam =
    actionType === 'RETURN'
      ? 'return'
      : (targetPhase || 'forward')

  const {
    data: routePreviewData,
    isLoading: isRouteLoading,
    isError: isRouteError,
    error: routeError,
  } = useQuery<{ success: boolean; route: ResolvedRoute }>({
    queryKey: ['workflow-route-preview', entityId, transitionParam],
    queryFn: async () => {
      const res = await fetch(
        `/api/workflow/route-preview/LAND_SCHEDULE/${encodeURIComponent(entityType)}/${encodeURIComponent(
          entityId
        )}?transition=${encodeURIComponent(transitionParam)}`
      )
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}))
        throw new Error(errData.error || 'Failed to fetch route preview')
      }
      return res.json()
    },
    enabled: open,
    staleTime: 15 * 1000,
  })

  // 3. Backward multi-hop targets for RETURN variant
  const backwardTargets = [
    { code: 'Drafting', label: 'Unit Initiation & Drafting' },
    { code: 'UnitSubmitted', label: 'Unit Verification' },
    { code: 'AreaVetting', label: 'Area Level Review' },
    { code: 'HqVetting', label: 'Headquarters Review' },
  ]

  const route = routePreviewData?.route
  const desks = route?.desks || []
  const suggestions = route?.suggestions || []
  const assignees = route?.assignees || []

  // Collect candidate users across assignees array and desk assignees
  const candidateUsers = React.useMemo(() => {
    if (assignees.length > 0) return assignees
    if (desks.length > 0) {
      const list: Array<{ userId: number; name: string; email: string | null; role: string }> = []
      const seen = new Set<number>()
      for (const d of desks) {
        for (const a of d.assignees) {
          if (!seen.has(a.userId)) {
            seen.add(a.userId)
            list.push({ ...a, role: d.role })
          }
        }
      }
      return list
    }
    return []
  }, [assignees, desks])

  const destinationStage = route?.targetState || targetPhase
  const destinationStageLabel =
    targetTransitionLabel ||
    destinationStage ||
    t('next_statutory_stage', 'Next statutory stage')

  // Gate summary checks
  const sections = sectionData?.data?.sections || []
  const incompleteSections = sections.filter((s: any) => !s.isComplete)
  const isGateBlocked = actionType === 'FORWARD' && incompleteSections.length > 0 && !isReviewOnly
  const isTargetMissing = !isReviewOnly && actionType !== 'RETURN' && !destinationStage

  // Justification Validation
  const trimmedJustification = justification.trim()
  const isJustificationValid = trimmedJustification.length >= 20

  // Execute Routing Action Mutation
  const executeMutation = useMutation({
    mutationFn: async () => {
      // Validate with shared Zod schema
      const payload: Record<string, any> = {
        entityType,
        entityId,
        action: isReviewOnly ? 'REVIEW_REQUEST' : actionType,
        mode,
        justification: trimmedJustification,
        recommendation: recommendation.trim() || undefined,
        supportingFileId: supportingFileId || undefined,
      }

      if (actionType === 'RETURN') {
        payload.toState = selectedReturnTarget
        payload.targetPhase = selectedReturnTarget
      } else if (destinationStage) {
        payload.toState = destinationStage
        payload.targetPhase = destinationStage
      } else if (!isReviewOnly) {
        throw new Error('Destination state or target phase could not be determined.')
      }

      if (isReviewOnly && reviewerUserId) {
        payload.reviewerUserId = reviewerUserId
      }

      if (mode === 'SUGGEST' && selectedAssigneeIds.length > 0) {
        payload.assignedUserIds = selectedAssigneeIds
      }

      if (mode === 'OVERRIDE') {
        if (!overrideReason.trim()) {
          throw new Error('Override reason is required in OVERRIDE mode.')
        }
        payload.justification = `[OVERRIDE: ${overrideReason.trim()}] ${trimmedJustification}`
      }

      const parsed = ExecuteRoutingActionSchema.safeParse(payload)
      if (!parsed.success) {
        throw new Error(parsed.error.issues.map((i) => i.message).join(', '))
      }

      const res = await fetch('/api/workflow/routing-action', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })

      const data = await res.json()
      if (!res.ok) {
        throw new Error(data.error || 'Failed to execute routing action')
      }
      return data
    },
    onSuccess: () => {
      toast.success(
        isReviewOnly
          ? t('review_request_sent', 'Review advisory request sent successfully')
          : t('routing_action_success', 'Routing action executed successfully')
      )
      queryClient.invalidateQueries({ queryKey: ['workflow-snapshot'] })
      queryClient.invalidateQueries({ queryKey: ['proposal-workflow-header'] })
      queryClient.invalidateQueries({ queryKey: ['proposal-section-status'] })
      queryClient.invalidateQueries({ queryKey: ['workflow-routing-history'] })
      onOpenChange(false)
      onSuccess?.()
    },
    onError: (err: any) => {
      setValidationError(err.message || 'Error executing action')
      toast.error(err.message || 'Routing action failed')
    },
  })

  const handleSubmit = () => {
    setValidationError(null)
    if (!isJustificationValid) {
      setValidationError(t('justification_min_error', 'Justification must contain at least 20 characters.'))
      return
    }
    if (isGateBlocked) {
      setValidationError(t('gate_blocked_error', 'Cannot advance: mandatory sections are incomplete.'))
      return
    }
    if (isTargetMissing) {
      setValidationError(t('target_missing_error', 'Target statutory stage could not be resolved. Please wait for route resolution or select a valid transition.'))
      return
    }
    executeMutation.mutate()
  }

  const toggleAssignee = (userId: number) => {
    setSelectedAssigneeIds((prev) =>
      prev.includes(userId) ? prev.filter((id) => id !== userId) : [...prev, userId]
    )
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <div className="flex items-center justify-between gap-3 pr-6">
            <DialogTitle className="flex items-center gap-2 text-base font-bold">
              {actionType === 'RETURN' ? (
                <Undo2 className="h-5 w-5 text-amber-600 dark:text-amber-400" />
              ) : isReviewOnly ? (
                <Eye className="h-5 w-5 text-blue-600 dark:text-blue-400" />
              ) : (
                <Send className="h-5 w-5 text-emerald-600 dark:text-emerald-400" />
              )}
              <span>
                {isReviewOnly
                  ? t('title_send_review', 'Send for Review Only')
                  : actionType === 'RETURN'
                  ? t('title_return_proposal', 'Return Proposal to Previous Stage')
                  : t('title_forward_proposal', 'Route Proposal Forward')}
              </span>
            </DialogTitle>

            {/* Review-Only Toggle (Formal Forwards) */}
            {actionType !== 'RETURN' && (
              <div className="flex items-center gap-2 text-xs bg-muted/60 px-2.5 py-1 rounded-full border">
                <Switch
                  id="review-only-switch"
                  checked={isReviewOnly}
                  onCheckedChange={handleReviewOnlyToggle}
                />
                <Label htmlFor="review-only-switch" className="text-xs font-semibold cursor-pointer">
                  {t('review_only_mode', 'Review Only')}
                </Label>
              </div>
            )}
          </div>
          <DialogDescription className="text-xs">
            {isReviewOnly
              ? t('review_only_desc', 'Advisory review only: task will NOT advance workflow stage.')
              : actionType === 'RETURN'
              ? t('return_desc', 'Select previous stage and document reasons for return.')
              : t('forward_desc', 'Verify stage gates and route proposal to the designated desk.')}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-2 text-sm">
          {/* STEP 1: Route Target & Mode Preview */}
          <div className="rounded-xl border bg-card p-3.5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                <Users className="h-3.5 w-3.5 text-primary" />
                {t('step_1_route', 'Step 1: Target Route Preview')}
              </span>

              {/* Mode Toggle: AUTO (default) / SUGGEST / OVERRIDE */}
              <div className="inline-flex rounded-lg border bg-muted/40 p-0.5 text-xs">
                <button
                  type="button"
                  onClick={() => setMode('AUTO')}
                  className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition-all ${
                    mode === 'AUTO' ? 'bg-background text-foreground shadow-xs' : 'text-muted-foreground'
                  }`}
                >
                  {t('mode_auto', 'AUTO')}
                </button>
                <button
                  type="button"
                  onClick={() => setMode('SUGGEST')}
                  className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition-all ${
                    mode === 'SUGGEST' ? 'bg-background text-foreground shadow-xs' : 'text-muted-foreground'
                  }`}
                >
                  {t('mode_suggest', 'SUGGEST')}
                </button>
                {canOverride && (
                  <button
                    type="button"
                    onClick={() => setMode('OVERRIDE')}
                    className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition-all ${
                      mode === 'OVERRIDE'
                        ? 'bg-destructive/10 text-destructive border border-destructive/30'
                        : 'text-muted-foreground'
                    }`}
                  >
                    {t('mode_override', 'OVERRIDE')}
                  </button>
                )}
              </div>
            </div>

            {/* Target Display for RETURN Variant */}
            {actionType === 'RETURN' ? (
              <div className="space-y-2">
                <Label className="text-xs font-semibold">{t('select_return_target', 'Return Destination Stage')}</Label>
                <div className="grid grid-cols-2 gap-2">
                  {backwardTargets.map((target) => (
                    <button
                      key={target.code}
                      type="button"
                      onClick={() => setSelectedReturnTarget(target.code)}
                      className={`p-2.5 rounded-lg border text-left text-xs transition-all ${
                        selectedReturnTarget === target.code
                          ? 'border-amber-600 bg-amber-500/10 font-bold text-foreground'
                          : 'border-border bg-muted/20 hover:bg-muted/40 text-muted-foreground'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span>{target.label}</span>
                        {selectedReturnTarget === target.code && <Check className="h-3.5 w-3.5 text-amber-600" />}
                      </div>
                      <span className="text-[10px] opacity-70 block mt-0.5 font-mono">{target.code}</span>
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              /* Forward Target Banner, Desks & Candidate Users */
              <div className="space-y-3">
                {/* Target Stage Badge / Banner */}
                <div className="p-3 rounded-lg border border-primary/20 bg-primary/5 flex items-center justify-between gap-3 flex-wrap">
                  <div className="space-y-0.5">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground block">
                      {t('target_destination_stage', 'Destination Stage')}
                    </span>
                    <span className="font-semibold text-sm text-foreground">
                      {destinationStageLabel}
                    </span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {destinationStage && (
                      <Badge variant="outline" className="font-mono text-xs bg-background">
                        {destinationStage}
                      </Badge>
                    )}
                    {desks.length > 0 && (
                      <Badge variant="secondary" className="text-xs">
                        {desks.map((d) => d.role).join(', ')}
                      </Badge>
                    )}
                  </div>
                </div>

                {/* Route preview error notice */}
                {isRouteError && (
                  <div className="p-3 rounded-lg bg-destructive/10 text-destructive border border-destructive/20 text-xs flex items-start gap-2">
                    <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                    <div>
                      <p className="font-semibold">{t('route_preview_error_title', 'Route preview unavailable')}</p>
                      <p className="text-[11px] opacity-90">
                        {(routeError as Error)?.message || t('route_preview_failed', 'Could not resolve target route for this transition.')}
                      </p>
                    </div>
                  </div>
                )}

                {isRouteLoading ? (
                  <div className="flex items-center gap-2 py-3 text-xs text-muted-foreground">
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    <span>{t('resolving_route', 'Resolving canonical desks and assignees...')}</span>
                  </div>
                ) : desks.length > 0 ? (
                  <div className="space-y-2">
                    <Label className="text-xs font-semibold text-muted-foreground">
                      {t('target_desks_label', 'Receiving Desk(s) & Candidate Personnel')}
                    </Label>
                    {desks.map((desk, idx) => (
                      <div
                        key={idx}
                        className={`p-2.5 rounded-lg border text-xs flex items-center justify-between flex-wrap gap-2 ${
                          desk.vacant ? 'border-amber-500/40 bg-amber-500/5' : 'border-border bg-muted/20'
                        }`}
                      >
                        <div className="space-y-0.5">
                          <div className="flex items-center gap-2">
                            <span className="font-semibold text-foreground">{desk.role}</span>
                            <Badge variant="outline" className="text-[10px] uppercase font-mono">
                              {desk.scope.level}
                            </Badge>
                            {desk.vacant && (
                              <Badge variant="destructive" className="text-[10px] font-semibold">
                                {t('vacant_desk', 'VACANT DESK')}
                              </Badge>
                            )}
                          </div>
                          <p className="text-[11px] text-muted-foreground">
                            {desk.assignees.length > 0
                              ? desk.assignees.map((a) => a.name).join(', ')
                              : t('no_scoped_users', 'No active users hold this desk role in scope')}
                          </p>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : !isRouteError ? (
                  <p className="text-xs text-muted-foreground">{t('auto_target_next', 'Target: Next statutory stage in workflow chain.')}</p>
                ) : null}

                {/* SUGGEST or OVERRIDE Mode Assignee Picker */}
                {(mode === 'SUGGEST' || mode === 'OVERRIDE') && candidateUsers.length > 0 && (
                  <div className="pt-2 border-t space-y-1.5">
                    <Label className="text-xs font-semibold">{t('select_assignees', 'Designate Specific Assignee(s)')}</Label>
                    <div className="flex flex-wrap gap-1.5">
                      {candidateUsers.map((a) => {
                        const isSelected = selectedAssigneeIds.includes(a.userId)
                        return (
                          <button
                            key={a.userId}
                            type="button"
                            onClick={() => toggleAssignee(a.userId)}
                            className={`px-2.5 py-1 rounded-md text-xs border transition-all flex items-center gap-1.5 ${
                              isSelected
                                ? 'bg-primary text-primary-foreground border-primary font-medium'
                                : 'bg-background hover:bg-muted text-foreground border-border'
                            }`}
                          >
                            <span>{a.name}</span>
                            <span className="opacity-70 text-[10px]">({a.role})</span>
                            {isSelected && <Check className="h-3 w-3" />}
                          </button>
                        )
                      })}
                    </div>
                  </div>
                )}

                {/* OVERRIDE Mode Reason */}
                {mode === 'OVERRIDE' && (
                  <div className="p-3 rounded-lg border border-destructive/40 bg-destructive-soft/10 space-y-2">
                    <Label className="text-xs font-bold text-destructive">
                      {t('override_reason_required', 'Mandatory Override Reason (Audited)')} *
                    </Label>
                    <Textarea
                      rows={2}
                      value={overrideReason}
                      onChange={(e) => setOverrideReason(e.target.value)}
                      placeholder={t('override_placeholder', 'Document reason for routing override...')}
                      className="text-xs border-destructive/40"
                    />
                  </div>
                )}
              </div>
            )}
          </div>

          {/* STEP 2: Substance (Justification, Recommendation, Attachments) */}
          <div className="rounded-xl border bg-card p-3.5 space-y-3">
            <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
              <FileCheck className="h-3.5 w-3.5 text-primary" />
              {t('step_2_substance', 'Step 2: Substance & Audit Trail')}
            </span>

            {/* Justification Textarea */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <Label htmlFor="routing-justification" className="text-xs font-bold">
                  {t('justification_label', 'Justification / Purpose')} *
                </Label>
                <span
                  className={`text-[11px] font-mono ${
                    isJustificationValid ? 'text-muted-foreground' : 'text-destructive font-bold'
                  }`}
                >
                  {trimmedJustification.length} / 20 {t('chars_min', 'min chars')}
                </span>
              </div>
              <Textarea
                id="routing-justification"
                rows={3}
                value={justification}
                onChange={(e) => setJustification(e.target.value)}
                placeholder={t(
                  'justification_placeholder',
                  'Detailed statutory justification for this routing action (minimum 20 characters)...'
                )}
                className={`text-xs ${
                  trimmedJustification.length > 0 && !isJustificationValid ? 'border-destructive focus-visible:ring-destructive' : ''
                }`}
              />
            </div>

            {/* Recommendation Textarea (Optional) */}
            <div className="space-y-1.5">
              <Label htmlFor="routing-recommendation" className="text-xs font-semibold text-muted-foreground">
                {t('recommendation_label', 'Recommendation for Receiving Desk (Optional)')}
              </Label>
              <Textarea
                id="routing-recommendation"
                rows={2}
                value={recommendation}
                onChange={(e) => setRecommendation(e.target.value)}
                placeholder={t('recommendation_placeholder', 'Optional advisory comments or instructions traveling with the task...')}
                className="text-xs"
              />
            </div>
          </div>

          {/* Gate Summary: renders sections ✓/✗ by name */}
          <div className="rounded-xl border bg-muted/20 p-3.5 space-y-2">
            <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
              <ShieldAlert className="h-3.5 w-3.5 text-primary" />
              {t('gate_summary_title', 'Stage Gate Pre-Conditions')}
            </span>

            {isSectionsLoading ? (
              <div className="flex items-center gap-2 py-2 text-xs text-muted-foreground">
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                <span>{t('evaluating_gates', 'Evaluating section completeness invariants...')}</span>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                {sections.map((sec: any) => (
                  <div
                    key={sec.key}
                    className={`p-2 rounded-lg border flex items-center justify-between gap-2 ${
                      sec.isComplete ? 'bg-emerald-500/5 border-emerald-500/20' : 'bg-destructive/5 border-destructive/20'
                    }`}
                  >
                    <span className="font-medium text-foreground">{sec.label}</span>
                    <Badge
                      variant="outline"
                      className={`text-[10px] gap-1 ${
                        sec.isComplete
                          ? 'text-emerald-700 dark:text-emerald-300 border-emerald-500/30'
                          : 'text-destructive border-destructive/30 font-bold'
                      }`}
                    >
                      {sec.isComplete ? (
                        <>
                          <CheckCircle2 className="h-3 w-3 text-emerald-600" />
                          <span>✓</span>
                        </>
                      ) : (
                        <>
                          <XCircle className="h-3 w-3 text-destructive" />
                          <span>✗</span>
                        </>
                      )}
                    </Badge>
                  </div>
                ))}
              </div>
            )}

            {/* Incomplete warning banner */}
            {isGateBlocked && (
              <p className="text-xs text-destructive font-semibold pt-1">
                {t(
                  'gate_blocks_forward',
                  'Incomplete sections block stage advancement. Switch to "Review Only" for non-advancement review.'
                )}
              </p>
            )}
          </div>

          {/* Validation Error Banner */}
          {validationError && (
            <div className="p-3 rounded-lg bg-destructive/10 text-destructive border border-destructive/20 text-xs flex items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{validationError}</span>
            </div>
          )}
        </div>

        <DialogFooter className="gap-2 sm:gap-0">
          <Button variant="outline" size="sm" onClick={() => onOpenChange(false)} disabled={executeMutation.isPending}>
            {t('cancel', 'Cancel')}
          </Button>
          <Button
            size="sm"
            onClick={handleSubmit}
            disabled={!isJustificationValid || isGateBlocked || isTargetMissing || executeMutation.isPending}
            className={`gap-1.5 shadow-sm text-xs font-semibold ${
              actionType === 'RETURN'
                ? 'bg-amber-600 hover:bg-amber-700 text-white'
                : 'bg-emerald-600 hover:bg-emerald-700 text-white'
            }`}
          >
            {executeMutation.isPending ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                <span>{t('executing', 'Routing...')}</span>
              </>
            ) : (
              <>
                {actionType === 'RETURN' ? <Undo2 className="h-3.5 w-3.5" /> : <Send className="h-3.5 w-3.5" />}
                <span>
                  {isReviewOnly
                    ? t('confirm_send_review', 'Confirm Review Request')
                    : actionType === 'RETURN'
                    ? t('confirm_return', 'Confirm Return')
                    : t('confirm_forward', 'Confirm & Route')}
                </span>
              </>
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
