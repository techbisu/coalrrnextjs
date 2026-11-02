'use client'

import * as React from 'react'
import { useState, useEffect, useMemo } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { useForm, Controller } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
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
  Check,
  Eye,
  FileUp,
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
import { Input } from '@/shared/components/ui/input'
import { Badge } from '@/shared/components/ui/badge'
import { Switch } from '@/shared/components/ui/switch'
import { useAuth } from '@/core/authorization/providers/AuthProvider'
import { useRole } from '@/core/authorization/hooks/useRole'
import { usePermission } from '@/core/authorization/hooks/usePermission'
import { isPrivileged } from '@/core/authorization/utils/auth-user-guards'
import { useAppTranslation } from '@/localization/hooks/useAppTranslation'
import { toast } from 'sonner'
import { MODULE_CODES, CHECKABLE_ENTITY_TYPES } from '@/core/config/module-codes.config'
import {
  WorkflowActionSchema,
  type WorkflowActionInput,
  type WorkflowActionType,
} from '@/shared/schemas/workflow-action.schema'

export interface UnifiedRoutingActionDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  processId?: string
  entityType?: string
  entityId: string
  defaultAction?: WorkflowActionType | 'ESCALATE' | 'REVIEW_REQUEST'
  targetPhase?: string
  targetTransitionLabel?: string
  onSuccess?: () => void
}

interface SpineRouteResponse {
  ok: boolean
  data: {
    process: {
      id: string
      entityType: string
      entityId: string
      flowCode: string
      state: string
      claimedBy: number | null
    }
    currentState: {
      code: string
      label: string
      assignedRole?: string
    }
    routes: Array<{
      action: string
      from: string
      to: string
      targetStateLabel: string
      requiredRoles?: string[]
      requiredPermissions?: string[]
      allowed: boolean
      blockedReason?: string
      guardsStatus?: Record<string, { passed: boolean; reason?: string }>
    }>
  }
}

interface DeskAssignee {
  userId: number
  name: string
  email: string | null
  role: string
}

export function UnifiedRoutingActionDialog({
  open,
  onOpenChange,
  processId: initialProcessId,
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

  const resolvedDefaultAction: WorkflowActionType =
    defaultAction === 'ESCALATE'
      ? 'FORWARD'
      : defaultAction === 'REVIEW_REQUEST'
        ? 'REQUEST_REVIEW'
        : defaultAction || 'FORWARD'

  // Form management with strict Zod validation
  const {
    control,
    handleSubmit,
    setValue,
    watch,
    reset,
    formState: { errors, isValid },
  } = useForm<WorkflowActionInput>({
    resolver: zodResolver(WorkflowActionSchema),
    mode: 'onTouched',
    reValidateMode: 'onChange',
    defaultValues: {
      processId: initialProcessId || '',
      action: resolvedDefaultAction,
      toState: targetPhase || '',
      comments: '',
      targetUserId: undefined,
      targetRole: undefined,
      supportingFileId: undefined,
    },
  })

  const watchedAction = watch('action')
  const watchedComments = watch('comments') || ''
  const watchedToState = watch('toState')
  const watchedProcessId = watch('processId')
  const watchedTargetUserId = watch('targetUserId')

  const trimmedJustification = watchedComments.trim()
  const charCount = trimmedJustification.length
  const isJustificationValid = charCount >= 20

  // 1. Fetch available routes from Derived Spine Endpoint
  const spineRouteQueryKey = ['workflow-spine-route', initialProcessId, entityType, entityId]
  const {
    data: spineData,
    isLoading: isSpineLoading,
    isError: isSpineError,
    error: spineError,
  } = useQuery<SpineRouteResponse>({
    queryKey: spineRouteQueryKey,
    queryFn: async () => {
      const url = initialProcessId
        ? `/api/workflow/spine/route?processId=${encodeURIComponent(initialProcessId)}`
        : `/api/workflow/spine/route?entityType=${encodeURIComponent(entityType)}&entityId=${encodeURIComponent(entityId)}`
      const res = await fetch(url)
      if (!res.ok) {
        const err = await res.json().catch(() => ({}))
        throw new Error(err.error || 'Failed to fetch available spine routes')
      }
      return res.json()
    },
    enabled: open,
    staleTime: 10 * 1000,
  })

  // 2. Fetch Desk preview and assignees from Route Preview
  const { data: routePreviewData, isLoading: isDesksLoading } = useQuery({
    queryKey: ['workflow-route-preview', entityId, watchedAction, watchedToState],
    queryFn: async () => {
      const transitionParam = watchedAction === 'RETURN' ? 'return' : watchedToState || 'forward'
      const res = await fetch(
        `/api/workflow/route-preview/LAND_SCHEDULE/${encodeURIComponent(entityType)}/${encodeURIComponent(
          entityId
        )}?transition=${encodeURIComponent(transitionParam)}`
      )
      if (!res.ok) return null
      return res.json()
    },
    enabled: open && entityType === CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
    staleTime: 15 * 1000,
  })

  // Sync processId and default toState when spine data loads
  useEffect(() => {
    if (open && spineData?.data) {
      const resolvedProcessId = spineData.data.process.id
      setValue('processId', resolvedProcessId, { shouldValidate: true })

      const availableRoutes = spineData.data.routes || []
      const matchingRoute = availableRoutes.find(
        (r) => r.action === defaultAction || (defaultAction === 'FORWARD' && r.action !== 'RETURN')
      )

      if (targetPhase) {
        setValue('toState', targetPhase, { shouldValidate: true })
      } else if (matchingRoute) {
        setValue('toState', matchingRoute.to, { shouldValidate: true })
      }
    }
  }, [open, spineData, defaultAction, targetPhase, setValue])

  // Reset on open change
  useEffect(() => {
    if (open) {
      reset({
        processId: initialProcessId || '',
        action: resolvedDefaultAction,
        toState: targetPhase || '',
        comments: '',
        targetUserId: undefined,
        targetRole: undefined,
        supportingFileId: undefined,
      })
    }
  }, [open, defaultAction, targetPhase, initialProcessId, reset])

  // Extract candidate users matching target desk role (excluding current actor)
  const candidateUsers = useMemo<DeskAssignee[]>(() => {
    const list: DeskAssignee[] = []
    const seen = new Set<number>()
    const currentUserId = user?.id ? Number(user.id) : null

    const routeDesks = routePreviewData?.route?.desks || []
    for (const d of routeDesks) {
      for (const a of d.assignees || []) {
        if (!seen.has(a.userId) && (currentUserId === null || a.userId !== currentUserId)) {
          seen.add(a.userId)
          list.push({ ...a, role: d.role })
        }
      }
    }

    const routeAssignees = routePreviewData?.route?.assignees || []
    for (const a of routeAssignees) {
      if (!seen.has(a.userId) && (currentUserId === null || a.userId !== currentUserId)) {
        seen.add(a.userId)
        list.push(a)
      }
    }

    return list
  }, [routePreviewData, user])

  // Execute Route Mutation calling POST /api/workflow/spine/route
  const executeMutation = useMutation({
    mutationFn: async (values: WorkflowActionInput) => {
      const payload: Record<string, any> = {
        processId: values.processId,
        action: values.action,
        toState: values.toState,
        justification: values.comments.trim(),
        meta: {
          targetUserId: values.targetUserId,
          targetRole: values.targetRole,
          supportingFileId: values.supportingFileId,
        },
      }

      const res = await fetch('/api/workflow/spine/route', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })

      const data = await res.json()
      if (!res.ok) {
        throw new Error(data.error || 'Failed to execute workflow action')
      }
      return data
    },
    onSuccess: () => {
      toast.success(t('workflow_action_success', 'Workflow transition recorded successfully'))
      queryClient.invalidateQueries({ queryKey: ['workflow-spine-route'] })
      queryClient.invalidateQueries({ queryKey: ['workflow-inbox'] })
      queryClient.invalidateQueries({ queryKey: ['workflow-history'] })
      queryClient.invalidateQueries({ queryKey: ['workflow-readiness'] })
      queryClient.invalidateQueries({ queryKey: ['proposal-workflow-header'] })
      queryClient.invalidateQueries({ queryKey: ['proposal-section-status'] })
      onOpenChange(false)
      onSuccess?.()
    },
    onError: (err: any) => {
      toast.error(err.message || 'Routing transition failed')
    },
  })

  const onFormSubmit = (data: WorkflowActionInput) => {
    executeMutation.mutate(data)
  }

  // Available routes from Spine
  const spineRoutes = spineData?.data?.routes || []
  const currentProcessState = spineData?.data?.process?.state || 'Unknown'

  // Backward targets for return mode
  const backwardTargets = [
    { code: 'Drafting', label: 'Unit Initiation & Drafting' },
    { code: 'UnitSubmitted', label: 'Unit Verification' },
    { code: 'AreaVetting', label: 'Area Level Review' },
    { code: 'HqVetting', label: 'Headquarters Review' },
  ]

  const handleActionChange = (newAction: WorkflowActionType) => {
    setValue('action', newAction, { shouldValidate: true })
    if (newAction === 'RETURN') {
      setValue('toState', 'Drafting', { shouldValidate: true })
    } else if (newAction === 'REQUEST_REVIEW') {
      setValue('toState', currentProcessState, { shouldValidate: true })
    } else {
      const forwardRoute = spineRoutes.find((r) => r.action !== 'RETURN')
      setValue('toState', forwardRoute?.to || targetPhase || '', { shouldValidate: true })
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <div className="flex items-center justify-between gap-3 pr-6">
            <DialogTitle className="flex items-center gap-2 text-base font-bold">
              {watchedAction === 'RETURN' ? (
                <Undo2 className="h-5 w-5 text-amber-600 dark:text-amber-400" />
              ) : watchedAction === 'REQUEST_REVIEW' ? (
                <Eye className="h-5 w-5 text-blue-600 dark:text-blue-400" />
              ) : (
                <Send className="h-5 w-5 text-emerald-600 dark:text-emerald-400" />
              )}
              <span>
                {watchedAction === 'RETURN'
                  ? t('title_return_workflow', 'Return to Previous Desk / Stage')
                  : watchedAction === 'REQUEST_REVIEW'
                    ? t('title_request_advisory', 'Request Advisory Review')
                    : t('title_forward_workflow', 'Promote & Forward Workflow')}
              </span>
            </DialogTitle>
          </div>
          <DialogDescription className="text-xs">
            {watchedAction === 'RETURN'
              ? t('return_workflow_desc', 'Select destination desk or prior stage and document mandatory justification.')
              : watchedAction === 'REQUEST_REVIEW'
                ? t('review_workflow_desc', 'Request advisory consultation from peer or specialized review desks without advancing state.')
                : t('forward_workflow_desc', 'Advance process to next statutory desk upon prerequisite satisfaction.')}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit(onFormSubmit)} className="space-y-4 py-2 text-sm">
          {/* Action Selector Pills */}
          <div className="rounded-xl border bg-muted/30 p-3 space-y-2">
            <Label className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
              {t('select_action_type', 'Action Intent')}
            </Label>
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => handleActionChange('FORWARD')}
                className={`p-2.5 rounded-lg border text-xs font-semibold flex items-center justify-center gap-1.5 transition-all ${
                  watchedAction === 'FORWARD'
                    ? 'bg-emerald-600 text-white border-emerald-600 shadow-sm'
                    : 'bg-background hover:bg-muted text-foreground border-border'
                }`}
              >
                <Send className="h-3.5 w-3.5" />
                <span>{t('action_forward', 'Forward')}</span>
              </button>

              <button
                type="button"
                onClick={() => handleActionChange('RETURN')}
                className={`p-2.5 rounded-lg border text-xs font-semibold flex items-center justify-center gap-1.5 transition-all ${
                  watchedAction === 'RETURN'
                    ? 'bg-amber-600 text-white border-amber-600 shadow-sm'
                    : 'bg-background hover:bg-muted text-foreground border-border'
                }`}
              >
                <Undo2 className="h-3.5 w-3.5" />
                <span>{t('action_return', 'Return')}</span>
              </button>

              <button
                type="button"
                onClick={() => handleActionChange('REQUEST_REVIEW')}
                className={`p-2.5 rounded-lg border text-xs font-semibold flex items-center justify-center gap-1.5 transition-all ${
                  watchedAction === 'REQUEST_REVIEW'
                    ? 'bg-blue-600 text-white border-blue-600 shadow-sm'
                    : 'bg-background hover:bg-muted text-foreground border-border'
                }`}
              >
                <Eye className="h-3.5 w-3.5" />
                <span>{t('action_advisory', 'Advisory Review')}</span>
              </button>
            </div>
          </div>

          {/* STEP 1: Target State & Desk Recipient Resolution */}
          <div className="rounded-xl border bg-card p-3.5 space-y-3">
            <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
              <Users className="h-3.5 w-3.5 text-primary" />
              {t('step_1_destination', 'Destination Desk & Recipient Resolution')}
            </span>

            {/* Target selection based on action */}
            {watchedAction === 'RETURN' ? (
              <div className="space-y-2">
                <Label className="text-xs font-semibold">{t('return_destination', 'Return Destination Stage')}</Label>
                <div className="grid grid-cols-2 gap-2">
                  {backwardTargets.map((target) => (
                    <button
                      key={target.code}
                      type="button"
                      onClick={() => setValue('toState', target.code, { shouldValidate: true })}
                      className={`p-2 rounded-lg border text-left text-xs transition-all ${
                        watchedToState === target.code
                          ? 'border-amber-600 bg-amber-500/10 font-bold text-foreground'
                          : 'border-border bg-muted/20 hover:bg-muted/40 text-muted-foreground'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span>{target.label}</span>
                        {watchedToState === target.code && <Check className="h-3.5 w-3.5 text-amber-600" />}
                      </div>
                      <span className="text-[10px] opacity-70 block mt-0.5 font-mono">{target.code}</span>
                    </button>
                  ))}
                </div>
              </div>
            ) : watchedAction === 'REQUEST_REVIEW' ? (
              <div className="p-3 rounded-lg border border-blue-500/20 bg-blue-500/5 text-xs text-muted-foreground space-y-1">
                <p className="font-semibold text-foreground">
                  {t('advisory_retention', 'Current State Retained:')} <span className="font-mono">{currentProcessState}</span>
                </p>
                <p>{t('advisory_desc', 'Advisory consultation requests feedback from receiving desk officers without promoting state.')}</p>
              </div>
            ) : (
              <div className="space-y-2">
                <Label className="text-xs font-semibold">{t('target_stage_label', 'Forward Target Stage')}</Label>
                {isSpineLoading ? (
                  <div className="flex items-center gap-2 py-2 text-xs text-muted-foreground">
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    <span>{t('resolving_routes', 'Resolving available transitions from spine engine...')}</span>
                  </div>
                ) : spineRoutes.length > 0 ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {spineRoutes
                      .filter((r) => r.action !== 'RETURN')
                      .map((r, idx) => (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => setValue('toState', r.to, { shouldValidate: true })}
                          className={`p-2.5 rounded-lg border text-left text-xs transition-all ${
                            watchedToState === r.to
                              ? 'border-emerald-600 bg-emerald-500/10 font-bold text-foreground'
                              : 'border-border bg-muted/20 hover:bg-muted/40 text-muted-foreground'
                          }`}
                        >
                          <div className="flex items-center justify-between">
                            <span className="font-medium text-foreground">{r.targetStateLabel || r.to}</span>
                            {watchedToState === r.to && <Check className="h-3.5 w-3.5 text-emerald-600" />}
                          </div>
                          <span className="text-[10px] opacity-70 block mt-0.5 font-mono">{r.to}</span>
                          {!r.allowed && (
                            <span className="text-[10px] text-destructive block mt-1">
                              {r.blockedReason || t('prerequisite_pending', 'Prerequisites pending')}
                            </span>
                          )}
                        </button>
                      ))}
                  </div>
                ) : (
                  <div className="p-2.5 rounded-lg border bg-muted/20 text-xs">
                    <span className="font-medium text-foreground">
                      {targetTransitionLabel || targetPhase || t('next_statutory_desk', 'Next Statutory Stage')}
                    </span>
                    {targetPhase && <span className="text-[10px] font-mono block opacity-70">{targetPhase}</span>}
                  </div>
                )}
              </div>
            )}

            {/* Candidate Recipient Resolution Dropdown */}
            <div className="space-y-1.5 pt-1 border-t border-border/50">
              <Label htmlFor="desk-recipient-select" className="text-xs font-semibold text-muted-foreground flex items-center justify-between">
                <span>{t('desk_recipient_label', 'Designated Desk Recipient (Optional)')}</span>
                {isDesksLoading && <Loader2 className="h-3 w-3 animate-spin text-muted-foreground" />}
              </Label>
              <select
                id="desk-recipient-select"
                value={watchedTargetUserId || ''}
                onChange={(e) => {
                  const val = e.target.value ? Number(e.target.value) : undefined
                  setValue('targetUserId', val, { shouldValidate: true })
                  const chosen = candidateUsers.find((u) => u.userId === val)
                  setValue('targetRole', chosen?.role, { shouldValidate: true })
                }}
                className="w-full h-8 rounded-md border border-input bg-background px-2.5 text-xs text-foreground focus:outline-none focus:ring-1 focus:ring-ring"
              >
                <option value="">{t('auto_desk_routing', '-- Automatic Desk Assignment (Unpinned) --')}</option>
                {candidateUsers.map((u) => (
                  <option key={u.userId} value={u.userId}>
                    {u.name} ({u.role})
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* STEP 2: Substance — Mandatory 20-Character Justification & Live Counter */}
          <div className="rounded-xl border bg-card p-3.5 space-y-3">
            <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
              <FileCheck className="h-3.5 w-3.5 text-primary" />
              {t('step_2_justification', 'Mandatory Justification (BR-29)')}
            </span>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <Label htmlFor="routing-comments" className="text-xs font-bold">
                  {t('comments_label', 'Statutory Action Comments / Justification')} *
                </Label>
                <span
                  id="justification-char-counter"
                  className={`text-[11px] font-mono ${
                    isJustificationValid ? 'text-emerald-600 dark:text-emerald-400 font-semibold' : 'text-destructive font-bold'
                  }`}
                >
                  {charCount} / 20 {t('chars_min', 'characters minimum')}
                </span>
              </div>

              <Controller
                name="comments"
                control={control}
                render={({ field }) => (
                  <Textarea
                    {...field}
                    id="routing-comments"
                    rows={3}
                    placeholder={t(
                      'justification_placeholder',
                      'Detailed statutory justification explaining the basis of this routing action (minimum 20 characters)...'
                    )}
                    className={`text-xs ${
                      charCount > 0 && !isJustificationValid
                        ? 'border-destructive focus-visible:ring-destructive'
                        : ''
                    }`}
                  />
                )}
              />

              {charCount > 0 && !isJustificationValid && (
                <p className="text-[11px] text-destructive flex items-center gap-1 font-medium">
                  <AlertTriangle className="h-3 w-3 shrink-0" />
                  <span>{t('justification_too_short', 'Minimum 20 non-whitespace characters required before submission (BR-29).')}</span>
                </p>
              )}

              {errors.comments && (
                <p className="text-[11px] text-destructive font-medium">
                  {errors.comments.message}
                </p>
              )}
            </div>

            {/* Optional Supporting File Attachment */}
            <div className="space-y-1.5 pt-1 border-t border-border/50">
              <Label htmlFor="supporting-file-id" className="text-xs font-semibold text-muted-foreground flex items-center gap-1.5">
                <Paperclip className="h-3 w-3" />
                <span>{t('supporting_file_id', 'Supporting Document UUID (Optional)')}</span>
              </Label>
              <Controller
                name="supportingFileId"
                control={control}
                render={({ field }) => (
                  <Input
                    {...field}
                    value={field.value || ''}
                    id="supporting-file-id"
                    placeholder="e.g. 550e8400-e29b-41d4-a716-446655440000"
                    className="h-8 text-xs font-mono"
                  />
                )}
              />
            </div>
          </div>

          <DialogFooter className="gap-2 sm:gap-0">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => onOpenChange(false)}
              disabled={executeMutation.isPending}
            >
              {t('cancel', 'Cancel')}
            </Button>
            <Button
              type="submit"
              size="sm"
              disabled={!isJustificationValid || executeMutation.isPending}
              className={`gap-1.5 shadow-sm text-xs font-semibold ${
                watchedAction === 'RETURN'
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
                  {watchedAction === 'RETURN' ? (
                    <Undo2 className="h-3.5 w-3.5" />
                  ) : watchedAction === 'REQUEST_REVIEW' ? (
                    <Eye className="h-3.5 w-3.5" />
                  ) : (
                    <Send className="h-3.5 w-3.5" />
                  )}
                  <span>
                    {watchedAction === 'RETURN'
                      ? t('confirm_return', 'Confirm Return')
                      : watchedAction === 'REQUEST_REVIEW'
                        ? t('confirm_review_request', 'Submit Advisory Request')
                        : t('confirm_forward', 'Confirm & Route')}
                  </span>
                </>
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
