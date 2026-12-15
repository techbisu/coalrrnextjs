'use client'

import * as React from 'react'
import { useState, useEffect, useMemo } from 'react'
import { useQuery, useMutation, useQueryClient, keepPreviousData } from '@tanstack/react-query'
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
  FileSignature,
  ArrowRight,
  ExternalLink,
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
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/shared/components/ui/tooltip'
import { useAuth } from '@/core/authorization/providers/AuthProvider'
import { useRole } from '@/core/authorization/hooks/useRole'
import { usePermission } from '@/core/authorization/hooks/usePermission'
import { isPrivileged } from '@/core/authorization/privilege'
import { useAppTranslation } from '@/localization/hooks/useAppTranslation'
import { toast } from 'sonner'
import { CHECKABLE_ENTITY_TYPES, resolveModuleCodeForEntityType } from '@/core/config/module-codes.config'
import { WORKFLOW_STAGE } from '@/core/config/workflow-stages'
import {
  isForwardTransition,
  isReturnTransition,
} from '@/shared/utils/workflow-action.utils'
import { DocumentUploader, type UploadedDoc } from '@/shared/components/coalrr/DocumentUploader'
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
  moduleCode?: string
  defaultAction?: WorkflowActionType | 'ESCALATE' | 'REVIEW_REQUEST'
  targetPhase?: string
  targetTransitionLabel?: string
  onSuccess?: () => void
  onNavigateTab?: (tab: string) => void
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
      metadata?: {
        label?: string
        variant?: string
        [key: string]: unknown
      }
    }>
  }
}

interface DeskAssignee {
  userId: number
  name: string
  email: string | null
  role: string
  scopeLabel?: string
}

interface DeskGroup {
  role: string
  scopeMode?: string
  assignees: DeskAssignee[]
}

interface SpineReadinessResponse {
  ok: boolean
  data: {
    processId: string
    flowCode: string
    state: string
    isReady: boolean
    forwardTargetState?: string
    gates: Array<{
      gate: string
      name: string
      passed: boolean
      reason?: string
      metadata?: Record<string, any>
    }>
  }
}

interface ProposalSectionsResponse {
  data: {
    allowsEdit: boolean
    allowsPlotEdit: boolean
    plotsCount: number
    totalAcres: number
    sections: Array<{
      key: string
      label: string
      isEditable: boolean
      isComplete: boolean
      errors: string[]
      summary?: string
    }>
    gate: {
      canForward: boolean
      incompleteSectionNames: string[]
    }
  }
}

export function UnifiedRoutingActionDialog({
  open,
  onOpenChange,
  processId: initialProcessId,
  entityType = CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
  entityId,
  moduleCode,
  defaultAction = 'FORWARD',
  targetPhase,
  targetTransitionLabel,
  onSuccess,
  onNavigateTab,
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
    getValues,
    watch,
    reset,
    formState: { errors },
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

  // Attached supporting documents managed via Global File Uploader
  const [attachedDocs, setAttachedDocs] = useState<UploadedDoc[]>([])

  const routingModuleCode = useMemo<string>(
    () => resolveModuleCodeForEntityType(entityType, moduleCode),
    [entityType, moduleCode]
  )

  const watchedAction = watch('action')
  const watchedComments = watch('comments') || ''
  const watchedToState = watch('toState')
  const watchedTargetUserId = watch('targetUserId')

  const trimmedJustification = watchedComments.trim()
  const charCount = trimmedJustification.length
  const isJustificationValid = charCount >= 20

  // 1. Fetch available routes from Derived Spine Endpoint
  const spineRouteQueryKey = ['workflow-spine-route', initialProcessId, entityType, entityId]
  const {
    data: spineData,
    isLoading: isSpineLoading,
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
  const isRoutingPreviewSupported =
    entityType === CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE ||
    entityType === CHECKABLE_ENTITY_TYPES.COMPENSATION_PAYROLL ||
    entityType === CHECKABLE_ENTITY_TYPES.RNR_PAYROLL ||
    entityType === CHECKABLE_ENTITY_TYPES.PAF_FAMILY ||
    entityType === CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION

  const { data: routePreviewData, isLoading: isDesksLoading } = useQuery({
    queryKey: ['workflow-route-preview', routingModuleCode, entityType, entityId, watchedAction, watchedToState],
    queryFn: async () => {
      const isReturn = watchedAction === 'RETURN'
      const transitionParam = isReturn ? watchedToState || 'return' : watchedToState || 'forward'
      const intentParam = isReturn ? '&intent=return' : ''
      const res = await fetch(
        `/api/workflow/route-preview/${encodeURIComponent(routingModuleCode)}/${encodeURIComponent(entityType)}/${encodeURIComponent(
          entityId
        )}?transition=${encodeURIComponent(transitionParam)}${intentParam}`
      )
      const data = await res.json().catch(() => null)
      if (!res.ok) {
        return {
          route: null,
          previewError: (data as { error?: string } | null)?.error || `Unable to load routing candidates (${res.status})`,
        }
      }
      return data
    },
    enabled: open && isRoutingPreviewSupported,
    placeholderData: keepPreviousData,
    staleTime: 15 * 1000,
  })

  // 3. Fetch Pre-flight Readiness from Spine
  const { data: readinessData, isLoading: isReadinessLoading } = useQuery<SpineReadinessResponse>({
    queryKey: ['workflow-spine-readiness', entityType, entityId],
    queryFn: async () => {
      const res = await fetch(
        `/api/workflow/spine/readiness?entityType=${encodeURIComponent(entityType)}&entityId=${encodeURIComponent(
          entityId
        )}`
      )
      if (!res.ok) return null
      return res.json()
    },
    enabled: open,
    staleTime: 10 * 1000,
  })

  // 4. Fetch Proposal Section Breakdown (when applicable)
  const isAcqProposal = entityType === CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE
  const { data: sectionData } = useQuery<ProposalSectionsResponse>({
    queryKey: ['proposal-section-status', entityId],
    queryFn: async () => {
      const res = await fetch(`/api/proposals/${entityId}/sections`)
      if (!res.ok) return null
      return res.json()
    },
    enabled: open && isAcqProposal,
    staleTime: 10 * 1000,
  })

  // Available routes and process metadata from Spine
  const spineRoutes = useMemo(() => spineData?.data?.routes || [], [spineData?.data?.routes])
  const forwardRoutes = useMemo(
    () => spineRoutes.filter((r) => isForwardTransition(r)),
    [spineRoutes]
  )
  const currentProcessState = spineData?.data?.process?.state || 'DRAFTING'
  const spineProcessId = spineData?.data?.process?.id
  const claimedBy = spineData?.data?.process?.claimedBy

  const currentUserId = user?.id ? Number(user.id) : null
  const actorRoles = user?.roles || []
  const actorPerms = user?.permissions || []
  const privileged = isPrivileged({ permissions: actorPerms, roles: actorRoles })
  const isClaimedByOther = Boolean(
    claimedBy !== null &&
    claimedBy !== undefined &&
    currentUserId !== null &&
    claimedBy !== currentUserId &&
    !privileged
  )

  // Dynamic Return Destinations derived from Spine RETURN transitions (zero hardcoding)
  const dynamicReturnTargets = useMemo(() => {
    const returnRoutes = spineRoutes.filter((r) => isReturnTransition(r))
    if (returnRoutes.length > 0) {
      const seen = new Set<string>()
      const targets: Array<{
        code: string
        label: string
        allowed: boolean
        blockedReason?: string
      }> = []
      for (const r of returnRoutes) {
        if (seen.has(r.to)) continue
        seen.add(r.to)
        targets.push({
          code: r.to,
          label: r.targetStateLabel || r.to,
          allowed: r.allowed,
          blockedReason: r.blockedReason,
        })
      }
      return targets
    }
    // Fallback if at later stages
    if (currentProcessState !== WORKFLOW_STAGE.DRAFTING) {
      return [
        {
          code: 'DRAFTING',
          label: 'Unit Initiation & Drafting (Prior Stage)',
          allowed: true,
          blockedReason: undefined,
        },
      ]
    }
    return []
  }, [spineRoutes, currentProcessState])

  // Reset form and attachments on open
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
      setAttachedDocs([])
    }
  }, [open, targetPhase, initialProcessId, resolvedDefaultAction, reset])

  // Sync processId and default toState when spine data loads (strictly guarded against recursive updates)
  useEffect(() => {
    if (open && spineProcessId) {
      const currentProcessId = getValues('processId')
      if (currentProcessId !== spineProcessId) {
        setValue('processId', spineProcessId, { shouldValidate: false })
      }

      const currentToState = getValues('toState')
      if (!currentToState) {
        if (targetPhase) {
          setValue('toState', targetPhase, { shouldValidate: false })
        } else if (resolvedDefaultAction === 'RETURN') {
          setValue('toState', dynamicReturnTargets[0]?.code || 'DRAFTING', { shouldValidate: false })
        } else if (resolvedDefaultAction === 'REQUEST_REVIEW') {
          setValue('toState', currentProcessState, { shouldValidate: false })
        } else {
          // Prefer forward to next stage (advance state) over staying in the same state (internal handoff)
          const nextStageRoute = forwardRoutes.find(
            (r) => r.to !== currentProcessState
          )
          const matchingRoute =
            nextStageRoute ||
            forwardRoutes.find((r) => r.action === defaultAction) ||
            forwardRoutes[0]

          if (matchingRoute) {
            setValue('toState', matchingRoute.to, { shouldValidate: false })
          }
        }
      }
    }
  }, [open, spineProcessId, forwardRoutes, currentProcessState, defaultAction, targetPhase, dynamicReturnTargets, setValue, getValues])

  // Group candidate users by operational role and filter out current acting user
  const groupedCandidates = useMemo<DeskGroup[]>(() => {
    const currentUserId = user?.id ? Number(user.id) : null
    const roleMap = new Map<string, DeskAssignee[]>()

    const routeDesks = routePreviewData?.route?.desks || []
    for (const d of routeDesks) {
      const roleName = d.role || 'Unspecified Role'
      if (!roleMap.has(roleName)) {
        roleMap.set(roleName, [])
      }
      const targetList = roleMap.get(roleName)!
      const scopeLabel = d.scope?.mineCd
        ? `Unit: ${d.scope.mineCd}`
        : d.scope?.areaCd
          ? `Area: ${d.scope.areaCd}`
          : d.scope?.level
            ? `Level: ${d.scope.level}`
            : undefined

      for (const a of d.assignees || []) {
        if (currentUserId !== null && a.userId === currentUserId) continue
        const assigneeRole = a.role || roleName
        if (!roleMap.has(assigneeRole)) {
          roleMap.set(assigneeRole, [])
        }
        const targetList = roleMap.get(assigneeRole)!
        if (!targetList.some((existing) => existing.userId === a.userId)) {
          targetList.push({
            userId: a.userId,
            name: a.name,
            email: a.email,
            role: assigneeRole,
            scopeLabel,
          })
        }
      }
    }

    // Direct route assignees fallback
    const directAssignees = routePreviewData?.route?.assignees || []
    for (const a of directAssignees) {
      if (currentUserId !== null && a.userId === currentUserId) continue
      const roleName = a.role || 'Operational Officer'
      if (!roleMap.has(roleName)) {
        roleMap.set(roleName, [])
      }
      const targetList = roleMap.get(roleName)!
      if (!targetList.some((existing) => existing.userId === a.userId)) {
        targetList.push({
          userId: a.userId,
          name: a.name,
          email: a.email,
          role: roleName,
        })
      }
    }

    const groups: DeskGroup[] = []
    for (const [role, assignees] of roleMap.entries()) {
      if (assignees.length > 0) {
        groups.push({ role, assignees })
      }
    }
    return groups
  }, [routePreviewData, user?.id])

  // Flat list for value lookup
  const allCandidateUsers = useMemo<DeskAssignee[]>(() => {
    return groupedCandidates.flatMap((g) => g.assignees)
  }, [groupedCandidates])

  // Selected candidate details
  const selectedCandidate = useMemo(() => {
    if (!watchedTargetUserId) return null
    return allCandidateUsers.find((u) => u.userId === watchedTargetUserId) || null
  }, [watchedTargetUserId, allCandidateUsers])

  // Parse Pre-Flight Badges and Invariants
  const preflightGates = useMemo(() => {
    const gates = readinessData?.data?.gates || []
    const sections = sectionData?.data?.sections || []

    // 1. BR-9 Golden Invariant (B + C == T)
    const plotsGate = gates.find((g) => g.gate === 'plotsValidated')
    const plotSection = sections.find((s) => s.key === 'PLOT_SCHEDULE')
    const br9Passed = plotsGate ? plotsGate.passed : plotSection ? plotSection.isComplete : true
    const br9Reason = plotsGate?.reason || (plotSection?.errors?.[0] ?? undefined)

    // 2. Cost Sheet & Rates
    const costSection = sections.find((s) => s.key === 'CALCULATION_SHEET')
    const ratesSection = sections.find((s) => s.key === 'RATES')
    const costSheetPassed = costSection ? costSection.isComplete : true
    const costSheetReason = costSection?.errors?.[0]
    const ratesPassed = ratesSection ? ratesSection.isComplete : true
    const ratesReason = ratesSection?.errors?.[0]

    // 3. Mandatory Checklist
    const checklistGate = gates.find((g) => g.gate === 'checklistComplete')
    const checklistPassed = checklistGate ? checklistGate.passed : true
    const checklistReason = checklistGate?.reason

    // 4. Form-XVI / Form-VII Attestation & Signatures
    const docsGate = gates.find((g) => g.gate === 'documentsSigned')
    const docsPassed = docsGate ? docsGate.passed : true
    const docsReason = docsGate?.reason

    // 5. Adjacent Colliery Tagging
    const adjacentSection = sections.find((s) => s.key === 'ADJACENT_MINES')
    const adjacentPassed = adjacentSection ? adjacentSection.isComplete : true
    const adjacentReason = adjacentSection?.errors?.[0]

    return {
      br9: { passed: br9Passed, reason: br9Reason },
      costSheet: { passed: costSheetPassed, reason: costSheetReason },
      rates: { passed: ratesPassed, reason: ratesReason },
      checklist: { passed: checklistPassed, reason: checklistReason },
      attestation: { passed: docsPassed, reason: docsReason },
      adjacentMines: { passed: adjacentPassed, reason: adjacentReason },
    }
  }, [readinessData, sectionData])

  // Execute Route Mutation calling POST /api/workflow/spine/route
  const executeMutation = useMutation({
    mutationFn: async (values: WorkflowActionInput) => {
      const supportingFileId = values.supportingFileId || attachedDocs[0]?.id
      const supportingFileIds = attachedDocs.map((d) => d.id).filter(Boolean) as string[]
      const attachmentsPayload = attachedDocs.map((d) => ({
        fileId: d.id,
        file_id: d.id,
        fileName: d.file_name,
        file_name: d.file_name,
        fileSizeKb: d.file_size_kb,
        mimeType: d.mime_type,
      }))

      const preflightTasks = [
        ...(preflightGates.costSheet?.passed
          ? [
              {
                id: `preflight_cost_sheet_${values.processId}`,
                taskType: 'CUSTOM' as const,
                title: 'Cost Sheet & Statutory Valuation Rates Vetted',
                status: 'VERIFIED',
              },
            ]
          : []),
        ...(preflightGates.adjacentMines?.passed
          ? [
              {
                id: `preflight_adjacent_mines_${values.processId}`,
                taskType: 'CUSTOM' as const,
                title: 'Adjacent Colliery Safety & Distance Tagging Cleared',
                status: 'CLEARED',
              },
            ]
          : []),
      ]

      const selectedForwardRoute =
        values.action === 'FORWARD'
          ? forwardRoutes.find((r) => r.to === values.toState && r.action.toUpperCase() === 'FORWARD') ||
            forwardRoutes.find((r) => r.to === values.toState) ||
            spineRoutes.find((r) => r.to === values.toState && isForwardTransition(r))
          : undefined
      const selectedReturnRoute =
        values.action === 'RETURN'
          ? spineRoutes.find((r) => r.to === values.toState && r.action.toUpperCase() === 'RETURN') ||
            spineRoutes.find((r) => r.to === values.toState && isReturnTransition(r))
          : undefined
      const resolvedSpineAction =
        values.action === 'FORWARD' && selectedForwardRoute?.action
          ? selectedForwardRoute.action
          : values.action === 'RETURN' && selectedReturnRoute?.action
            ? selectedReturnRoute.action
            : values.action

      const payload: Record<string, any> = {
        processId: values.processId,
        action: resolvedSpineAction,
        toState: values.toState,
        justification: values.comments.trim(),
        meta: {
          targetUserId: values.targetUserId,
          targetRole: values.targetRole,
          supportingFileId: supportingFileId || undefined,
          supportingFileIds: supportingFileIds.length > 0 ? supportingFileIds : undefined,
          attachmentFileIds: supportingFileIds.length > 0 ? supportingFileIds : undefined,
          attachments: attachmentsPayload.length > 0 ? attachmentsPayload : undefined,
          ...(preflightTasks.length > 0 ? { tasks_completed: preflightTasks } : {}),
        },
        attachmentFileIds: supportingFileIds.length > 0 ? supportingFileIds : undefined,
        attachments: attachmentsPayload.length > 0 ? attachmentsPayload : undefined,
        tasksCompleted: preflightTasks.length > 0 ? preflightTasks : undefined,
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
      queryClient.invalidateQueries({ queryKey: ['workflow-routing-history'] })
      queryClient.invalidateQueries({ queryKey: ['workflow-spine-readiness'] })
      queryClient.invalidateQueries({ queryKey: ['proposal-workflow-header'] })
      queryClient.invalidateQueries({ queryKey: ['proposal-section-status'] })
      queryClient.invalidateQueries({ queryKey: ['workflow-header'] })
      queryClient.invalidateQueries({ queryKey: ['employment'] })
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

  const handleActionChange = (newAction: WorkflowActionType) => {
    setValue('action', newAction, { shouldValidate: true })
    if (newAction === 'RETURN') {
      setValue('toState', dynamicReturnTargets[0]?.code || 'DRAFTING', { shouldValidate: true })
    } else if (newAction === 'REQUEST_REVIEW') {
      setValue('toState', currentProcessState, { shouldValidate: true })
    } else {
      const forwardRoute = forwardRoutes.find((r) => r.to !== currentProcessState) || forwardRoutes[0]
      setValue('toState', forwardRoute?.to || targetPhase || '', { shouldValidate: true })
    }
  }

  const handleNavigateToRequirement = (tabName: string) => {
    onOpenChange(false)
    onNavigateTab?.(tabName)
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent size="xl" className="max-h-[85vh] overflow-y-auto gap-3">
        <DialogHeader>
          <div className="flex items-center justify-between gap-3 pr-6">
            <DialogTitle className="flex items-center gap-2 text-base font-bold">
              {watchedAction === 'RETURN' ? (
                <Undo2 className="h-5 w-5 text-warning" />
              ) : watchedAction === 'REQUEST_REVIEW' ? (
                <Eye className="h-5 w-5 text-info" />
              ) : (
                <Send className="h-5 w-5 text-success" />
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

        <form onSubmit={handleSubmit(onFormSubmit)} className="space-y-3 py-2 text-sm">
          {/* Claim Lock Warning */}
          {isClaimedByOther && (
            <div className="p-3 rounded-lg bg-warning-soft border border-warning/30 text-warning-soft-foreground text-xs flex items-center gap-2">
              <ShieldAlert className="h-4 w-4 shrink-0 text-warning" />
              <span>
                {t(
                  'dialog_claimed_by_other',
                  { id: claimedBy },
                  `This workflow is claimed by Officer #${claimedBy}. Only the claimant can execute workflow transitions.`
                )}
              </span>
            </div>
          )}
          {/* Action Selector Pills */}
          <div className="rounded-xl border bg-muted/30 p-2 space-y-2">
            <Label className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
              {t('select_action_type', 'Action Intent')}
            </Label>
            <div className="grid grid-cols-3 gap-1">
              <button
                type="button"
                onClick={() => handleActionChange('FORWARD')}
                className={`p-2.5 rounded-lg border text-xs font-semibold flex items-center justify-center gap-1.5 transition-all ${
                  watchedAction === 'FORWARD'
                    ? 'bg-success-solid text-success-foreground border-success-solid shadow-sm'
                    : 'bg-background hover:bg-muted text-foreground border-border'
                }`}
              >
                <Send className="h-2.5 w-2.5" />
                <span className="text-xs">{t('action_forward', 'Forward')}</span>
              </button>

              <button
                type="button"
                onClick={() => handleActionChange('RETURN')}
                className={`p-2.5 rounded-lg border text-xs font-semibold flex items-center justify-center gap-1.5 transition-all ${
                  watchedAction === 'RETURN'
                    ? 'bg-warning-solid text-warning-foreground border-warning-solid shadow-sm'
                    : 'bg-background hover:bg-muted text-foreground border-border'
                }`}
              >
                <Undo2 className="h-2.5 w-2.5" />
                <span className="text-xs">{t('action_return', 'Return')}</span>
              </button>

              <button
                type="button"
                onClick={() => handleActionChange('REQUEST_REVIEW')}
                className={`p-2.5 rounded-lg border text-xs font-semibold flex items-center justify-center gap-1.5 transition-all ${
                  watchedAction === 'REQUEST_REVIEW'
                    ? 'bg-info-solid text-info-foreground border-info-solid shadow-sm'
                    : 'bg-background hover:bg-muted text-foreground border-border'
                }`}
              >
                <Eye className="h-2.5 w-2.5" />
                <span className="text-xs">{t('action_advisory', 'Advisory')}</span>
              </button>
            </div>
          </div>

          {/* ACTIONABLE PRE-FLIGHT READINESS BADGES */}
          {watchedAction === 'FORWARD' && (
            <div className="rounded-xl border bg-card p-2.5 space-y-2 shadow-xs">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1">
                  <ShieldAlert className="h-3 w-3 text-primary" />
                  {t('preflight_readiness_title', 'Actionable Pre-Flight Readiness')}
                </span>
                {isReadinessLoading && <Loader2 className="h-2.5 w-2.5 animate-spin text-muted-foreground" />}
              </div>

              <div className="flex flex-wrap gap-1.5 pt-1">
                {/* 1. BR-9 Golden Invariant Badge */}
                {preflightGates.br9.passed ? (
                  <Badge
                    variant="outline"
                    className="gap-1 px-2 py-0.5 text-xs bg-success-soft text-success-soft-foreground border-success/30"
                  >
                    <CheckCircle2 className="h-2.5 w-2.5" />
                    <span className="text-xs">{t('br9_balanced', 'BR-9 Balanced')}</span>
                  </Badge>
                ) : (
                  <button
                    type="button"
                    onClick={() => handleNavigateToRequirement('plots')}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-destructive/15 text-destructive border border-destructive/30 hover:bg-destructive/25 transition-colors cursor-pointer"
                    title={preflightGates.br9.reason || 'Click to view and correct plot schedule areas'}
                  >
                    <XCircle className="h-2.5 w-2.5 text-destructive" />
                    <span className="text-xs">{t('br9_breached', 'BR-9 Breached')}</span>
                    <ExternalLink className="h-2 w-2 opacity-70" />
                  </button>
                )}

                {/* 2. Cost Sheet & Rates Badge */}
                {preflightGates.costSheet.passed && preflightGates.rates.passed ? (
                  <Badge
                    variant="outline"
                    className="gap-1 px-2 py-0.5 text-xs bg-success-soft text-success-soft-foreground border-success/30"
                  >
                    <CheckCircle2 className="h-2.5 w-2.5" />
                    <span className="text-xs">{t('cost_sheet_finalized', 'Cost Sheet & Rates OK')}</span>
                  </Badge>
                ) : (
                  <button
                    type="button"
                    onClick={() => handleNavigateToRequirement('plots')}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-warning-soft text-warning-soft-foreground border border-warning/30 hover:bg-warning-soft/70 transition-colors cursor-pointer"
                    title={preflightGates.costSheet.reason || preflightGates.rates.reason || 'Click to complete cost sheet calculation'}
                  >
                    <AlertCircle className="h-2.5 w-2.5 text-warning" />
                    <span className="text-xs">
                      {!preflightGates.costSheet.passed
                        ? t('cost_sheet_pending', 'Cost Sheet Pending')
                        : t('rates_pending', 'Rates Missing')}
                    </span>
                    <ExternalLink className="h-2 w-2 opacity-70" />
                  </button>
                )}

                {/* 3. Mandatory Checklist Badge */}
                {preflightGates.checklist.passed ? (
                  <Badge
                    variant="outline"
                    className="gap-1 px-2 py-0.5 text-xs bg-success-soft text-success-soft-foreground border-success/30"
                  >
                    <CheckCircle2 className="h-2.5 w-2.5" />
                    <span className="text-xs">{t('checklist_satisfied', 'Checklist Cleared')}</span>
                  </Badge>
                ) : (
                  <button
                    type="button"
                    onClick={() => handleNavigateToRequirement('checklist')}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-warning-soft text-warning-soft-foreground border border-warning/30 hover:bg-warning-soft/70 transition-colors cursor-pointer"
                    title={preflightGates.checklist.reason || 'Click to review required statutory checklist items'}
                  >
                    <AlertTriangle className="h-2.5 w-2.5 text-warning" />
                    <span className="text-xs">{t('checklist_pending', 'Checklist Pending')}</span>
                    <ExternalLink className="h-2 w-2 opacity-70" />
                  </button>
                )}

                {/* 4. Form-XVI / Form-VII Attestation Badge */}
                {preflightGates.attestation.passed ? (
                  <Badge
                    variant="outline"
                    className="gap-1 px-2 py-0.5 text-xs bg-success-soft text-success-soft-foreground border-success/30"
                  >
                    <CheckCircle2 className="h-2.5 w-2.5" />
                    <span className="text-xs">{t('form_xvi_signed', 'Forms Attested')}</span>
                  </Badge>
                ) : (
                  <Badge
                    variant="outline"
                    className="gap-1 px-2 py-0.5 text-xs bg-destructive-soft text-destructive-soft-foreground border-destructive/30"
                    title={preflightGates.attestation.reason}
                  >
                    <AlertTriangle className="h-2.5 w-2.5 text-destructive" />
                    <span className="text-xs">{t('missing_signatures', 'Missing Signatures')}</span>
                  </Badge>
                )}
              </div>
            </div>
          )}

          {/* STEP 1: Target State & Operational Recipient Resolution */}
          <div className="rounded-xl border bg-card p-2.5 space-y-2">
            <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1">
              <Users className="h-3 w-3 text-primary" />
              {t('step_1_destination', 'Destination Desk & Recipient')}
            </span>

            {/* Target selection based on action */}
            {watchedAction === 'RETURN' ? (
              <div className="space-y-2">
                <Label className="text-xs font-semibold">{t('return_destination', 'Return Destination Stage')}</Label>
                {dynamicReturnTargets.length > 0 ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {dynamicReturnTargets.map((target) => (
                      <button
                        key={target.code}
                        type="button"
                        onClick={() => setValue('toState', target.code, { shouldValidate: true })}
                        className={`p-2.5 rounded-lg border text-left text-xs transition-all ${
                          watchedToState === target.code
                            ? 'border-warning bg-warning-soft font-bold text-foreground'
                            : 'border-border bg-muted/20 hover:bg-muted/40 text-muted-foreground'
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-semibold text-foreground">{target.label}</span>
                          {watchedToState === target.code && <Check className="h-3.5 w-3.5 text-warning" />}
                        </div>
                        <span className="text-xs opacity-70 block mt-0.5 font-mono">{target.code}</span>
                      </button>
                    ))}
                  </div>
                ) : (
                  <div className="p-3 rounded-lg border bg-muted/20 text-xs text-muted-foreground">
                    {t('no_return_targets', 'Current stage has no prior return destinations available.')}
                  </div>
                )}
              </div>
            ) : watchedAction === 'REQUEST_REVIEW' ? (
              <div className="p-3 rounded-lg border border-info/30 bg-info-soft/50 text-xs text-muted-foreground space-y-1">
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
                ) : forwardRoutes.length > 0 ? (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {forwardRoutes
                      .filter((r) => r.to !== currentProcessState)
                      // Deduplicate by target state: if both FORWARD and REQUEST_REVIEW
                      // go to the same state (e.g. AREA_VETTING from CROSS_COLLIERY_VERIFICATION),
                      // show only one button per target state
                      .reduce((acc: any[], r) => {
                        if (!acc.find((existing) => existing.to === r.to)) {
                          acc.push(r)
                        }
                        return acc
                      }, [])
                      .map((r, idx) => {
                        const isInternalHandoff = r.to === currentProcessState
                        return (
                          <button
                            key={idx}
                            type="button"
                            onClick={() => setValue('toState', r.to, { shouldValidate: true })}
                            className={`p-2.5 rounded-lg border text-left text-xs transition-all ${
                              watchedToState === r.to
                                ? isInternalHandoff
                                  ? 'border-info bg-info-soft font-bold text-foreground'
                                  : 'border-success bg-success-soft font-bold text-foreground'
                                : 'border-border bg-muted/20 hover:bg-muted/40 text-muted-foreground'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-1.5">
                              <span className="font-semibold text-foreground truncate">
                                {r.targetStateLabel || r.to}
                              </span>
                              {watchedToState === r.to && (
                                <Check
                                  className={`h-3.5 w-3.5 shrink-0 ${
                                    isInternalHandoff ? 'text-info' : 'text-success'
                                  }`}
                                />
                              )}
                            </div>
                            <div className="flex items-center gap-1.5 mt-1">
                              <span className="text-xs opacity-70 font-mono">{r.to}</span>
                              <Badge
                                variant="outline"
                                className={`text-xs px-1.5 py-0 font-medium ${
                                  isInternalHandoff
                                    ? 'bg-info-soft text-info-soft-foreground border-info/30'
                                    : 'bg-success-soft text-success-soft-foreground border-success/30'
                                }`}
                              >
                                {isInternalHandoff
                                  ? t('internal_handoff', 'Internal Unit Handoff')
                                  : t('next_stage', 'Next Stage')}
                              </Badge>
                            </div>
                            {!r.allowed && (
                              <span className="text-xs text-destructive block mt-1">
                                {r.blockedReason || t('prerequisite_pending', 'Prerequisites pending')}
                              </span>
                            )}
                          </button>
                        )
                      })}
                  </div>
                ) : (
                  <div className="p-2.5 rounded-lg border bg-muted/20 text-xs">
                    <span className="font-medium text-foreground">
                      {targetTransitionLabel || targetPhase || t('next_statutory_desk', 'Next Statutory Stage')}
                    </span>
                    {targetPhase && <span className="text-xs font-mono block opacity-70">{targetPhase}</span>}
                  </div>
                )}
              </div>
            )}

            {/* Operational Candidate Recipient Resolution Dropdown */}
            <div className="space-y-1.5 pt-1 border-t border-border/50">
              <Label htmlFor="desk-recipient-select" className="text-xs font-semibold text-muted-foreground flex items-center justify-between">
                <span>{t('desk_recipient_label', 'Designated Desk Recipient (Operational Role)')}</span>
                {isDesksLoading && <Loader2 className="h-3 w-3 animate-spin text-muted-foreground" />}
              </Label>
              <select
                id="desk-recipient-select"
                value={watchedTargetUserId || ''}
                onChange={(e) => {
                  const val = e.target.value ? Number(e.target.value) : undefined
                  setValue('targetUserId', val, { shouldValidate: true, shouldDirty: true, shouldTouch: true })
                  const chosen = allCandidateUsers.find((u) => u.userId === val)
                  setValue('targetRole', chosen?.role ?? undefined, { shouldValidate: false, shouldDirty: true })
                }}
                className="w-full h-8 rounded-md border border-input bg-background px-2.5 text-xs text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
              >
                <option value="">{t('auto_desk_routing', '-- Automatic Desk Assignment (Unpinned) --')}</option>
                {groupedCandidates.map((group) => (
                  <optgroup key={group.role} label={group.role}>
                    {group.assignees.map((u) => (
                      <option key={`${group.role}-${u.userId}`} value={u.userId}>
                        {u.name} ({u.role}){u.scopeLabel ? ` — [${u.scopeLabel}]` : ''}
                      </option>
                    ))}
                  </optgroup>
                ))}
              </select>

              {/* Non-blocking empty-candidate / preview error helper notice */}
              {!isDesksLoading && isRoutingPreviewSupported && allCandidateUsers.length === 0 && (
                <p className="text-xs text-muted-foreground mt-1">
                  {routePreviewData?.previewError ||
                    t(
                      'no_desk_candidates_notice',
                      'No specific desk officers found for the selected stage. Automatic desk routing will be used on submit.'
                    )}
                </p>
              )}

              {/* Selected Candidate Scope Pill */}
              {selectedCandidate && (
                <div className="flex items-center gap-2 mt-1.5 px-2.5 py-1 rounded-md bg-muted/50 border border-border/60 text-xs text-muted-foreground">
                  <span className="font-medium text-foreground">{selectedCandidate.name}</span>
                  <Badge variant="outline" className="text-xs px-1.5 py-0 border-primary/40 text-primary">
                    {selectedCandidate.role}
                  </Badge>
                  {selectedCandidate.scopeLabel && (
                    <span className="text-xs font-mono opacity-80">[{selectedCandidate.scopeLabel}]</span>
                  )}
                </div>
              )}
            </div>
          </div>

          {/* STEP 2: Substance — Mandatory Justification */}
          <div className="rounded-xl border bg-card p-2.5 space-y-2">
            <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1">
              <FileCheck className="h-3 w-3 text-primary" />
              {t('step_2_justification', 'Mandatory Justification (BR-29)')}
            </span>

            <div className="space-y-1">
              <div className="flex items-center justify-between">
                <Label htmlFor="routing-comments" className="text-xs font-bold">
                  {t('comments_label', 'Statutory Action Comments / Justification')} *
                </Label>
                <span
                  id="justification-char-counter"
                  className={`text-xs font-mono ${
                    isJustificationValid ? 'text-success font-semibold' : 'text-destructive font-bold'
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
                    rows={2}
                    placeholder={t(
                      'justification_placeholder',
                      'Statutory justification (min 20 chars)...'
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
                <p className="text-xs text-destructive flex items-center gap-1 font-medium">
                  <AlertTriangle className="h-3 w-3 shrink-0" />
                  <span>{t('justification_too_short', 'Minimum 20 characters required (BR-29).')}</span>
                </p>
              )}

              {errors.comments && (
                <p className="text-xs text-destructive font-medium">
                  {errors.comments.message}
                </p>
              )}
            </div>

            {/* Optional Supporting File Attachment */}
            <div className="space-y-1 pt-1 border-t border-border/40">
              <DocumentUploader
                checklist_item_key="workflow_transition_attachment"
                label={t('attach_supporting_docs', 'Supporting Docs')}
                mode="multiple"
                documents={attachedDocs}
                onChange={(docs) => {
                  const docList = Array.isArray(docs) ? docs : [docs]
                  setAttachedDocs(docList)
                  if (docList.length > 0 && docList[0]?.id) {
                    setValue('supportingFileId', docList[0].id, { shouldValidate: true, shouldDirty: true })
                  } else {
                    setValue('supportingFileId', undefined, { shouldValidate: true, shouldDirty: true })
                  }
                }}
                onRemove={(docToRemove) => {
                  setAttachedDocs((prev) => {
                    const updated = prev.filter((d) => d.id !== docToRemove.id)
                    if (updated.length > 0 && updated[0]?.id) {
                      setValue('supportingFileId', updated[0].id, { shouldValidate: true, shouldDirty: true })
                    } else {
                      setValue('supportingFileId', undefined, { shouldValidate: true, shouldDirty: true })
                    }
                    return updated
                  })
                }}
                entity_type={entityType}
                entity_id={entityId}
                module={routingModuleCode}
                tag="workflow_supporting"
                disabled={executeMutation.isPending}
              />
            </div>
          </div>

          <DialogFooter className="gap-2">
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
              variant={
                watchedAction === 'RETURN' ? 'warning' : watchedAction === 'REQUEST_REVIEW' ? 'info' : 'brand'
              }
              disabled={!isJustificationValid || executeMutation.isPending || isClaimedByOther}
              className="gap-1.5 shadow-sm text-xs font-semibold"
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
