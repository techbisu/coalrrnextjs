'use client'

import * as React from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { useRouter } from 'next/navigation'
import { Can } from '@/authorization/components/Can'
import {
  SectionCard, DataTable, StateBadge, SmartChecklist, ApprovalPanel, StatusTimeline, WorkflowActionCommandCenter, PartialAreaInputDialog, ProcessActionCenter, UnifiedWorkflowTimeline, WorkflowTimelineFeed, WorkflowActionBar,
  SectionStatusCards, UnifiedRoutingActionDialog
} from '@/shared/components/coalrr'
import { useWorkflowSnapshot } from '@/shared/hooks/useWorkflowSnapshot'
import { MODULE_CODES, CHECKABLE_ENTITY_TYPES, resolveWorkflowCode } from '@/core/config/module-codes.config'
import type { WorkflowTransitionOption } from '@/core/workflow/types/snapshot.types'

import { ProposalMetaBreakdownCard } from './sections/ProposalMetaBreakdownCard'
import { ProposalPlotsTab } from './sections/ProposalPlotsTab'
import { resolveFocusTarget, sortPendingActions } from './sections/proposal-focus'
import type {
  Column, AvailableTransition, TimelineNode, ChecklistItem, ChecklistItemStatus, StageStep,
} from '@/shared/components/coalrr'
import { cn } from '@/lib/utils'
import { formatNumber, timeAgo,  } from '@/lib/utils/formatters'
import { useUiState } from '@/providers/UiStateProvider'
import { useAuth } from '@/authorization/providers/AuthProvider'
import { routes } from '@/lib/url/UrlService'
// eslint-disable-next-line boundaries/element-types -- sanctioned cross-module composition (docs/land-acquisition.md): LA module embeds proposal sections
import { PlotScheduleManager } from '@/modules/proposal/components/PlotScheduleManager'
// eslint-disable-next-line boundaries/element-types -- sanctioned cross-module composition (docs/land-acquisition.md): LA module embeds proposal sections
import { MouzaAbstractSection } from '@/modules/proposal/components/MouzaAbstractSection'
// eslint-disable-next-line boundaries/element-types -- sanctioned cross-module composition (docs/land-acquisition.md): LA module embeds proposal sections
import { ProposalCostSheetSection } from '@/modules/proposal/components/ProposalCostSheetSection'
import { GenericChecklistWorkspace } from '@/core/checklist/components/GenericChecklistWorkspace'
import { Button } from '@/shared/components/ui/button'
import { Input } from '@/shared/components/ui/input'
import { Label } from '@/shared/components/ui/label'
import { Badge } from '@/shared/components/ui/badge'
import { Progress } from '@/shared/components/ui/progress'
import { Textarea } from '@/shared/components/ui/textarea'
import { Separator } from '@/shared/components/ui/separator'
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from '@/shared/components/ui/dialog'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/shared/components/ui/tabs'
import { Alert, AlertDescription, AlertTitle } from '@/shared/components/ui/alert'
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/shared/components/ui/tooltip'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/shared/components/ui/alert-dialog'
import { useAppTranslation } from '@/localization/hooks/useAppTranslation'
import { toast } from 'sonner'
import {
  ClipboardList, Plus, Loader2, ArrowLeft, ArrowRight, MapPin, Building2, Calendar, ShieldCheck,
  History, FileText, Layers, CheckCircle2, Circle, Clock, AlertCircle, Lock, ChevronRight,
  Trash2, ListChecks, Pencil, UploadCloud, Route
} from 'lucide-react'
import { getChecklistStatus, updateChecklistSubmission } from '@/app/actions/checklist.actions'

import {
  MODE_META, MODES, ANNEXURE_META, LAND_TYPE_COLOR,
  ScheduleListItem, ScheduleItem, ModeChecklistPayload, ScheduleDetail
  // eslint-disable-next-line boundaries/element-types -- intra-module import; rule false-flags parent-relative paths into the module's own types (probe-verified)
} from '../types'


import { PossessionWorkspaceView } from '@/shared/components/coalrr/views/PossessionWorkspaceView'
import { ManualMilestonePanel, Milestone, useMilestoneDefinitions } from '@/shared/components/coalrr/ManualMilestonePanel'
import { LimitCheckPanel } from '@/shared/components/coalrr/LimitCheckPanel'
import { ACQ_MODE_ID } from '@/core/config/module-codes.config'


function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

/** DB role name → workflow actor-role bucket (pure; shared by tabs + timeline). */
function mapUserRole(rawRole?: string): string {
  if (!rawRole) return 'unit_office'
  const lower = rawRole.toLowerCase()
  if (lower.includes('unit')) return 'unit_office'
  if (lower.includes('area')) return 'area_office'
  if (lower.includes('lre') || lower.includes('planning')) return 'gm_planning'
  if (lower.includes('finance')) return 'gm_finance'
  if (lower.includes('director')) return 'director'
  if (lower.includes('cmd')) return 'cmd'
  return 'unit_office'
}

function scrollToEl(el: HTMLElement | null): void {
  if (!el) return
  el.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth', block: 'start' })
}

const fetchPlots = async (filter?: any): Promise<any[]> => {
  const r = await fetch('/api/plots')
  if (!r.ok) throw new Error('Failed to load plots')
  const data = await r.json()
  return data
}

export function AcquisitionDetailTabs({ schedule }: { schedule: ScheduleDetail }) {
  const qc = useQueryClient()
  const router = useRouter()
  const { user } = useAuth()
  const t = useAppTranslation('land_acquisition')
  // An explicit tab choice (user click or focus-banner jump) always wins;
  // until then the active tab derives from the top pending task (action-first).
  const [chosenTab, setChosenTab] = React.useState<'checklist' | 'plots' | 'milestones' | null>(null)
  const [selectedTransition, setSelectedTransition] = React.useState<WorkflowTransitionOption | null>(null)
  const [isDialogOpen, setIsDialogOpen] = React.useState(false)
  const [isRoutingDialogOpen, setIsRoutingDialogOpen] = React.useState(false)
  const [routingActionType, setRoutingActionType] = React.useState<'FORWARD' | 'RETURN' | 'ESCALATE' | 'REVIEW_REQUEST'>('FORWARD')

  const actorRole = mapUserRole(user?.roles?.[0])

  const { data: snapshot } = useWorkflowSnapshot(
    MODULE_CODES.LAND_SCHEDULE,
    CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
    schedule.id,
    actorRole
  )

  const modeId = schedule.acq_mode_id ? Number(schedule.acq_mode_id) : undefined
  const workflowCode = resolveWorkflowCode(MODULE_CODES.LAND_SCHEDULE, modeId)
  const { data: dbStatesData, isLoading: statesLoading } = useQuery({
    queryKey: ['workflow-states', workflowCode],
    queryFn: async () => {
      const res = await fetch(`/api/workflow/states?workflowCode=${workflowCode}`)
      if (!res.ok) return []
      const json = await res.json()
      return (json.states || []) as Array<{ state_code: string; label: string; step_order: number; is_terminal: boolean }>
    },
    enabled: Boolean(workflowCode),
  })

  const handleProcessUpdated = () => {
    qc.invalidateQueries({ queryKey: ['schedules'] })
    qc.invalidateQueries({ queryKey: ['schedule', schedule.id] })
    qc.invalidateQueries({ queryKey: ['workflow', 'history', MODULE_CODES.LAND_SCHEDULE, schedule.id] })
    qc.invalidateQueries({ queryKey: ['proposals', schedule.id, 'milestones'] })
    qc.invalidateQueries({ queryKey: ['schedules', schedule.id, 'checklist-status'] })
    qc.invalidateQueries({ queryKey: ['workflow-snapshot', MODULE_CODES.LAND_SCHEDULE, CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE, schedule.id] })
    router.refresh()
  }

  const currentStateCode = snapshot?.currentState?.stateCode || schedule.state || 'Drafting'

  const pendingActions = snapshot?.currentAssignment?.pendingActions ?? []
  const incompletePending = pendingActions.filter((a) => a.status !== 'COMPLETED')

  // Promote the calculation sheet to the top of the Plots tab while its
  // submission is the pending DATA work (driven by task metadata, not state names).
  const promoteCostSheet = incompletePending.some(
    (a) =>
      String(a.type) === 'COST_CALC' ||
      (a.metadata as Record<string, unknown> | undefined)?.action_code === 'COST_CALC'
  )

  // Action-first default tab — derived during render (no effect): while the
  // user hasn't picked a tab, the top actionable pending task decides it.
  const focusTab = React.useMemo<'checklist' | 'plots' | 'milestones'>(() => {
    const top = sortPendingActions(incompletePending)[0]
    if (!top) return 'checklist'
    return resolveFocusTarget(top).tab ?? 'checklist'
  }, [snapshot, incompletePending])
  const activeTab = chosenTab ?? focusTab

  const chooseTab = (tab: 'checklist' | 'plots' | 'milestones') => setChosenTab(tab)

  const scrollToActions = () => scrollToEl(document.getElementById('proposal-actions-panel'))

  return (
    <div className={cn('space-y-6', incompletePending.length > 0 && 'pb-20 lg:pb-0')}>
      {/* Slim one-line stage progress (contextual info only) */}
      <StageProgressLine states={dbStatesData ?? []} currentStateCode={currentStateCode} loading={statesLoading} />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left Column (8 cols): Unified Timeline Feed & Main Workspace Tabs */}
        <div className="lg:col-span-8 space-y-6">
          <WorkflowTimelineFeed
            moduleCode={MODULE_CODES.LAND_SCHEDULE}
            entityType={CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE}
            entityId={schedule.id}
            userRole={actorRole}
            onExecuteAction={(action) => {
              const isPlot = action.code === 'ADD_PLOT_SCHEDULE'
              const isChecklist = action.type === 'CHECKLIST' || action.code.startsWith('CHECKLIST_')
              const targetTab: 'checklist' | 'plots' | 'milestones' = (action.metadata?.targetTab as any) || (isPlot ? 'plots' : 'checklist')
              chooseTab(targetTab)
            }}
            onRecordMilestone={() => chooseTab('milestones')}
            onSignDocument={() => chooseTab('checklist')}
            onExecuteTransition={(t) => {
              setSelectedTransition(t)
              setIsDialogOpen(true)
            }}
          />

          <SectionStatusCards
            proposalId={schedule.id}
            currentState={currentStateCode}
            onNavigateTab={(tab) => {
              if (tab === 'plots' || tab === 'cost-sheet') chooseTab('plots')
              else if (tab === 'checklist') chooseTab('checklist')
            }}
            onTriggerForward={() => {
              setRoutingActionType('FORWARD')
              setIsRoutingDialogOpen(true)
            }}
          />

          <Tabs value={activeTab} onValueChange={(val: any) => chooseTab(val)} className="w-full">
            <TabsList className="w-fit flex-wrap">
              <TabsTrigger value="checklist"><FileText className="mr-2 h-3.5 w-3.5" /> {t('tabs.checklist')}</TabsTrigger>
              <TabsTrigger value="plots"><Layers className="mr-2 h-3.5 w-3.5" /> {t('tabs.plots')}</TabsTrigger>
              <TabsTrigger value="milestones"><Calendar className="mr-2 h-3.5 w-3.5" /> {t('tabs.milestones')}</TabsTrigger>
            </TabsList>

            <TabsContent value="checklist" className="mt-4 space-y-6">
              <ChecklistTab schedule={schedule} onChanged={handleProcessUpdated} />
            </TabsContent>

            <TabsContent value="plots" className="mt-4">
              <PlotsTab schedule={schedule} onChanged={handleProcessUpdated} costSheetFirst={promoteCostSheet} />
            </TabsContent>

            <TabsContent value="milestones" className="mt-4">
              <MilestonesTab schedule={schedule} />
            </TabsContent>
          </Tabs>
        </div>

        {/* Right Sidebar Column (4 cols): Action Command Center, Proposal Metadata & Breakdown, Baseline Limits */}
        <div id="proposal-actions-panel" className="space-y-6 lg:col-span-4">
          <PendingActionBanner
            schedule={schedule}
            actorRole={actorRole}
            snapshot={snapshot}
            onSelectTab={(tab) => chooseTab(tab)}
            onActionTriggered={handleProcessUpdated}
            onSelectTransition={(t) => {
              setSelectedTransition(t)
              const action = (t.name?.toLowerCase().includes('return') || t.name?.toLowerCase().includes('reject')) ? 'RETURN' : 'FORWARD'
              setRoutingActionType(action)
              setIsRoutingDialogOpen(true)
            }}
          />
          <ProposalMetaBreakdownCard schedule={schedule} />
          <LimitsTab schedule={schedule} />
        </div>
      </div>

      <WorkflowActionCommandCenter
        open={isDialogOpen}
        onOpenChange={setIsDialogOpen}
        proposalId={schedule.id}
        moduleCode={MODULE_CODES.LAND_SCHEDULE}
        entityType={CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE}
        transition={selectedTransition as any}
      />

      <UnifiedRoutingActionDialog
        open={isRoutingDialogOpen}
        onOpenChange={setIsRoutingDialogOpen}
        entityType={CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE}
        entityId={schedule.id}
        defaultAction={routingActionType}
        onSuccess={handleProcessUpdated}
      />

      {/* Mobile: compact jump bar to the sidebar action panel — navigation only;
          transition buttons live solely in the sidebar (ui-consistency rule). */}
      {incompletePending.length > 0 && (
        <div className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-popover/95 px-4 py-3 backdrop-blur lg:hidden">
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="truncate text-xs font-bold text-foreground">
                {t('focus.mobile_pending', { count: incompletePending.length })}
              </p>
              <p className="truncate text-xs text-muted-foreground">{snapshot?.currentState?.label}</p>
            </div>
            <Button variant="outline" size="sm" className="h-9 shrink-0 bg-background text-xs font-semibold" onClick={scrollToActions}>
              {t('focus.go_to_actions')}
              <ArrowRight className="ml-1.5 h-3.5 w-3.5" />
            </Button>
          </div>
        </div>
      )}
    </div>
  )
}

function PendingActionBanner({
  schedule,
  actorRole,
  snapshot,
  onSelectTab,
  onActionTriggered,
  onSelectTransition,
}: {
  schedule: ScheduleDetail;
  actorRole: string;
  snapshot?: any;
  onSelectTab: (tab: 'checklist' | 'plots' | 'milestones') => void;
  onActionTriggered?: () => void;
  onSelectTransition?: (transition: WorkflowTransitionOption) => void;
}) {
  const qc = useQueryClient()
  const t = useAppTranslation('land_acquisition')
  const pendingActions = snapshot?.currentAssignment?.pendingActions || []
  const availableTransitions = snapshot?.availableTransitions || []

  // 1. Fetch live SectionRegistry evaluation (shares cached query with SectionStatusCards)
  const { data: sectionData } = useQuery<{ data: any }>({
    queryKey: ['proposal-section-status', schedule.id],
    queryFn: async () => {
      const res = await fetch(`/api/proposals/${schedule.id}/sections`)
      if (!res.ok) throw new Error('Failed to fetch proposal sections')
      return res.json()
    },
    staleTime: 10 * 1000,
  })

  const gate = sectionData?.data?.gate
  const forwardTransition = availableTransitions.find(
    (tr: WorkflowTransitionOption) => !tr.name.toLowerCase().includes('return') && !tr.name.toLowerCase().includes('reject')
  )
  const forwardGuards = forwardTransition?.guards

  const incompleteSectionNames: string[] =
    gate?.incompleteSectionNames ??
    (forwardGuards?.blockingReasons?.map((b: any) => b.label) || [])
  const hasIncompleteSections = gate ? !gate.canForward : (forwardGuards ? !forwardGuards.canExecute : false)

  const actionableByMe = pendingActions.filter((p: any) => p.classification === 'ACTIONABLE_BY_ME' && p.status !== 'COMPLETED')
  const waitingOnOthers = pendingActions.filter((p: any) => p.classification === 'WAITING_ON_ASSIGNEE' && p.status !== 'COMPLETED')
  const incompletePendingCount = pendingActions.filter((p: any) => p.status !== 'COMPLETED').length
  const isAllPendingWorkCompleted = incompletePendingCount === 0
  const isMyActionCompleted = actionableByMe.length === 0

  const [selectedTransition, setSelectedTransition] = React.useState<WorkflowTransitionOption | null>(null)
  const [isDialogOpen, setIsDialogOpen] = React.useState(false)

  // Hoisted out of the transition map below, whose `t` (transition) param
  // would otherwise shadow the translation `t`.
  const lockTitle = t('pending_actions.lock_title')
  const lockDesc = t('pending_actions.lock_desc', { count: incompletePendingCount })

  const verify = useMutation({
    mutationFn: async ({ transitionName, comments, file, targetRecipientId }: any) => {
      let uploadedDocId: string | null = null
      if (file) {
        const formData = new FormData()
        formData.append('file', file)
        formData.append('module', MODULE_CODES.LAND_SCHEDULE)
        formData.append('document_type', 'TRANSITION_ATTACHMENT')
        try {
          const uploadRes = await fetch('/api/documents/upload', { method: 'POST', body: formData })
          if (uploadRes.ok) {
            const uploadJson = await uploadRes.json()
            uploadedDocId = uploadJson.document_id || uploadJson.id || null
          }
        } catch (err) {
          console.warn('Document upload error:', err)
        }
      }

      const payload: any = { 
        moduleCode: MODULE_CODES.LAND_SCHEDULE,
        entityType: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
        entityId: schedule.id,
        transition: transitionName,
        role: actorRole,
        comments: comments || t('pending_actions.default_comment'),
        document_id: uploadedDocId
      }
      if (targetRecipientId) payload.mine_cd = targetRecipientId

      const r = await fetch(`/api/workflow/transition`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
      const data = await r.json()
      if (!r.ok) throw new Error(data.error ?? data.message ?? 'Transition failed')
      return data
    },
    onSuccess: (data) => {
      toast.success(t('pending_actions.transitioned', { state: data.newStatusLabel ?? t('pending_actions.next_state') }))
      qc.invalidateQueries({ queryKey: ['schedules'] })
      qc.invalidateQueries({ queryKey: ['workflow-snapshot', MODULE_CODES.LAND_SCHEDULE, CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE, schedule.id] })
      if (onActionTriggered) onActionTriggered()
      setIsDialogOpen(false)
    },
    onError: (e: Error) => toast.error(t('pending_actions.transition_blocked'), { description: e.message }),
  })

  return (
    <SectionCard title={t('pending_actions.title')} icon={ShieldCheck} description={t('pending_actions.description')}>
      <div className="space-y-4">
        {/* Status Summary Banner */}
        {isAllPendingWorkCompleted && hasIncompleteSections ? (
          <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/40 text-foreground dark:bg-amber-950/20 dark:border-amber-500/30 space-y-2">
            <div className="flex items-center gap-2 text-xs font-bold text-amber-700 dark:text-amber-400">
              <Lock className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
              <span>
                {t(
                  'pending_actions.tasks_complete_sections_blocked_title',
                  'Stage Tasks Completed (100%) — Action Blocked: Mandatory Sections Incomplete'
                )}
              </span>
            </div>
            <p className="text-xs text-muted-foreground leading-relaxed">
              {t(
                'pending_actions.tasks_complete_sections_blocked_desc',
                'Desk checklist tasks are signed off, but substantive statutory sections must be finalized before forwarding. Complete the required sections below to enable forward transition:'
              )}
            </p>
            <ul className="list-disc pl-5 font-semibold text-xs text-amber-700 dark:text-amber-400 space-y-0.5">
              {incompleteSectionNames.map((name) => (
                <li key={name}>{name}</li>
              ))}
            </ul>
          </div>
        ) : isAllPendingWorkCompleted && !hasIncompleteSections ? (
          <div className="p-3.5 rounded-xl bg-success-soft border border-success text-success-soft-foreground900 dark:bg-success-soft/30 dark:border-success space-y-1">
            <div className="flex items-center gap-2 text-xs font-bold text-success-soft-foreground dark:text-success-soft-foreground">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-success" />
              <span>{t('pending_actions.all_done_title')}</span>
            </div>
            <p className="text-xs text-success-soft-foreground dark:text-success-soft-foreground">
              {t('pending_actions.all_done_desc')}
            </p>
          </div>
        ) : isMyActionCompleted && waitingOnOthers.length > 0 ? (
          <div className="p-3.5 rounded-xl bg-info-soft border border-info text-info dark:bg-info-soft/30 dark:border-info space-y-1.5">
            <div className="flex items-center gap-2 text-xs font-bold text-info dark:text-info">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-info" />
              <span>{t('pending_actions.my_done_title')}</span>
            </div>
            <p className="text-xs text-info-soft-foreground dark:text-info-soft-foreground leading-relaxed">
              {t('pending_actions.my_done_desc', {
                role:
                  waitingOnOthers[0]?.requiredPermission?.split('.').pop()?.replace(/[-_]/g, ' ') ||
                  t('pending_actions.next_signatory'),
              })}
            </p>
          </div>
        ) : (
          <div className="p-3.5 rounded-xl bg-warning-soft border border-warning/90 dark:bg-warning-soft/30 dark:border-warning space-y-1.5">
            <div className="flex items-center gap-2 text-xs font-bold text-warning-soft-foreground dark:text-warning-soft-foreground">
              <Lock className="w-4 h-4 text-warning shrink-0" />
              <span>{t('pending_actions.incomplete_title', { count: incompletePendingCount })}</span>
            </div>
            <p className="text-xs text-warning-soft-foreground dark:text-warning-soft-foreground leading-relaxed">
              {t('pending_actions.incomplete_desc')}
            </p>
          </div>
        )}

        {/* Transition Action Buttons */}
        <div className="space-y-2 pt-2 border-t border-border/60">
          <div className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
            {t('pending_actions.transitions_heading')}
          </div>

          {availableTransitions.length === 0 ? (
            <div className="p-3 rounded-lg bg-muted/40 text-xs text-muted-foreground italic flex items-center gap-2">
              <Lock className="h-3.5 w-3.5" />
              {t('pending_actions.no_transitions')}
            </div>
          ) : (
            <div className="flex flex-col gap-2">
              {availableTransitions.map((transitionOption: WorkflowTransitionOption) => {
                const isReturn = transitionOption.name.toLowerCase().includes('return') || transitionOption.name.toLowerCase().includes('reject');

                const isForwardBlockedByTasks = !isAllPendingWorkCompleted;
                const isForwardBlockedBySections = hasIncompleteSections;
                const isForwardDisabled = isForwardBlockedByTasks || isForwardBlockedBySections;
                const isReturnDisabled = !isAllPendingWorkCompleted;
                const isDisabled = isReturn ? isReturnDisabled : isForwardDisabled;

                const btn = (
                  <Button
                    key={transitionOption.transitionId || transitionOption.name}
                    size="sm"
                    disabled={isDisabled}
                    className={cn(
                      'w-full justify-between h-9 px-3.5 text-xs font-semibold shadow-xs transition-all',
                    isReturn
                      ? 'border border-destructive bg-card text-destructive hover:bg-destructive-soft dark:bg-transparent dark:hover:bg-destructive-soft/30'
                      : 'bg-brand hover:bg-brand/90 text-white',
                      isDisabled && 'opacity-60 cursor-not-allowed bg-muted200 text-muted-foreground border-border dark:bg-muted dark:text-muted-foreground'
                    )}
                    onClick={() => !isDisabled && onSelectTransition && onSelectTransition(transitionOption)}
                  >
                    <span>{transitionOption.label || transitionOption.name}</span>
                    <ChevronRight className="h-3.5 w-3.5 ml-1" />
                  </Button>
                );

                if (isDisabled) {
                  const tooltipTitle = !isReturn
                    ? isForwardBlockedBySections
                      ? t('forward_gate_blocked', 'Stage Forward Gate Blocked')
                      : lockTitle
                    : lockTitle;

                  const tooltipDesc = !isReturn
                    ? isForwardBlockedBySections
                      ? t('pending_actions.forward_blocked_by_sections_tooltip', {
                          sections: incompleteSectionNames.join(', '),
                          defaultValue: `Cannot forward: Complete mandatory section(s) first: ${incompleteSectionNames.join(', ')}`,
                        })
                      : lockDesc
                    : lockDesc;

                  return (
                    <TooltipProvider key={transitionOption.transitionId || transitionOption.name} delayDuration={150}>
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <div>{btn}</div>
                        </TooltipTrigger>
                        <TooltipContent side="top" sideOffset={6} className="text-xs max-w-xs font-medium bg-foreground text-background border border-border shadow-2xl p-3 rounded-lg">
                          <div className="flex items-center gap-1.5 font-bold text-warning">
                            <Lock className="w-3.5 h-3.5 text-warning" />
                            {tooltipTitle}
                          </div>
                          <p className="text-xs text-muted-foreground mt-1 leading-relaxed">
                            {tooltipDesc}
                          </p>
                        </TooltipContent>
                      </Tooltip>
                    </TooltipProvider>
                  );
                }

                return btn;
              })}
            </div>
          )}
        </div>
      </div>
    </SectionCard>
  )
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1">
      <Label className="text-xs font-medium text-muted-foreground">{label}</Label>
      {children}
    </div>
  )
}

// Normalize raw db state (e.g. DRAFTING -> Drafting, SUBMITTED -> UnitSubmitted)
function getNormalizedState(stateStr: string) {
  if (!stateStr) return 'Drafting'
  if (stateStr === 'DRAFT' || stateStr === 'DRAFTING') return 'Drafting'
  if (stateStr === 'SUBMITTED') return 'UnitSubmitted'
  return stateStr
}

// ─── Tab 1: Plots & Annexures ────────────────────────────────────────────
function PlotsTab({
  schedule, onChanged, costSheetFirst,
}: {
  schedule: ScheduleDetail
  onChanged: () => void
  costSheetFirst?: boolean
}) {
  return <ProposalPlotsTab schedule={schedule} onChanged={onChanged} costSheetFirst={costSheetFirst} />
}

function AddPlotDialog({
  open, onOpenChange, schedule_id, existingPlotIds, onAdded,
}: {
  open: boolean
  onOpenChange: (b: boolean) => void
  schedule_id: string
  existingPlotIds: string[]
  onAdded: () => void
}) {
  const { data: plots, isLoading } = useQuery({
    queryKey: ['plots'],
    queryFn: fetchPlots,
    enabled: open,
  })

  const availablePlots = React.useMemo(
    () => (plots ?? []).filter((p) => !existingPlotIds.includes(p.id)),
    [plots, existingPlotIds],
  )

  const [plot_id, setPlotId] = React.useState('')
  const [tag, setTag] = React.useState<'A' | 'B' | 'C'>('A')

  React.useEffect(() => {
    if (!open) { setPlotId(''); setTag('A') }
  }, [open])

  const add = useMutation({
    mutationFn: async () => {
      const r = await fetch(`/api/schedules/${schedule_id}/items`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ plot_id, annexure_tag: tag }),
      })
      const data = await r.json()
      if (!r.ok) throw new Error(data.error ?? 'Failed to add plot')
      return data as { plot_number: string; total_area_acres: string }
    },
    onSuccess: (data) => {
      toast.success(`Plot ${data.plot_number} added`, {
        description: `Schedule total now ${formatNumber(data.total_area_acres, 4)} acres`,
      })
      setPlotId('')
      setTag('A')
      onOpenChange(false)
      onAdded()
    },
    onError: (e: Error) => toast.error(e.message),
  })

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Add Plot to Schedule</DialogTitle>
          <DialogDescription>
            Select an available plot and assign it to an annexure class. Plot must not already be
            active in another schedule.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <Field label="Available Plot">
            {isLoading ? (
              <div className="flex items-center gap-2 text-xs text-muted-foreground">
                <Loader2 className="h-3 w-3 animate-spin" /> Loading plots…
              </div>
            ) : availablePlots.length === 0 ? (
              <Alert variant="destructive">
                <AlertCircle className="h-4 w-4" />
                <AlertTitle>No plots available</AlertTitle>
                <AlertDescription>
                  All plots in the registry are already attached to this schedule.
                </AlertDescription>
              </Alert>
            ) : (
              <select
                value={plot_id}
                onChange={(e) => setPlotId(e.target.value)}
                className="h-9 w-full rounded-md border border-border bg-background px-2 text-sm"
              >
                <option value="">Select a plot…</option>
                {availablePlots.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.plot_number} · {p.mouza} · {p.land_type} · {formatNumber(p.area_acres, 4)} ac
                  </option>
                ))}
              </select>
            )}
          </Field>

          <Field label="Annexure Tag">
            <div className="grid grid-cols-3 gap-2">
              {(['A', 'B', 'C'] as const).map((t) => {
                const meta = ANNEXURE_META[t]
                const selected = tag === t
                return (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setTag(t)}
                    className={`rounded-md border px-3 py-2 text-left transition ${
                      selected ? meta.color + ' ring-2 ring-offset-1 ring-brand-ring' : 'border-border bg-card hover:border-warning'
                    }`}
                  >
                    <div className="font-mono text-xs font-bold">Annexure {meta.label}</div>
                    <div className="text-xs opacity-80">{meta.desc}</div>
                  </button>
                )
              })}
            </div>
          </Field>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancel</Button>
          <Button
            onClick={() => add.mutate()}
            disabled={!plot_id || add.isPending}
            className="bg-brand hover:bg-brand/90"
          >
            {add.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
            Add Plot
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

// ─── Tab 2: CL-1 Checklist ───────────────────────────────────────────────
function ChecklistTab({
  schedule, onChanged,
}: {
  schedule: ScheduleDetail
  onChanged: () => void
}) {
  const qc = useQueryClient()
  const { user } = useAuth()
  const t = useAppTranslation('land_acquisition')
  const modeMeta = MODE_META[schedule.acq_mode_id]
  const modeLabel = modeMeta
    ? (modeMeta.labelKey ? t(modeMeta.labelKey, modeMeta.label) : modeMeta.label)
    : String(schedule.acq_mode_id)

  return (
    <div className="space-y-4">
      <GenericChecklistWorkspace
        moduleCode={MODULE_CODES.LAND_SCHEDULE}
        checkableType={CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE}
        checkableId={schedule.id}
        userId={user?.id || 'system'}
        title={t('tabs.checklist')}
        description={t('tabs.checklist_desc', { mode: modeLabel })}
        onChanged={onChanged}
      />
    </div>
  )
}

function StatusGlyph({ status }: { status: ChecklistItemStatus }) {
  if (status === 'complete') return <CheckCircle2 className="h-4 w-4 text-success shrink-0" />
  if (status === 'in_progress') return <Clock className="h-4 w-4 text-warning shrink-0" />
  if (status === 'skipped') return <AlertCircle className="h-4 w-4 text-muted-foreground shrink-0" />
  return <Circle className="h-4 w-4 text-muted-foreground/40 shrink-0" />
}



function LimitsTab({ schedule }: { schedule: ScheduleDetail }) {
  const { data: limits, isLoading: loadingLimits } = useQuery({
    queryKey: ['proposals', schedule.id, 'limits'],
    queryFn: async () => {
      const r = await fetch(`/api/proposals/${schedule.id}/limits`)
      if (!r.ok) throw new Error('Failed to load limits')
      const json = await r.json()
      return json.details
    }
  })

  return <LimitCheckPanel limits={limits || null} loading={loadingLimits} />
}

// ─── Tab 4: Timeline ─────────────────────────────────────────────────────
function TimelineTab({ schedule }: { schedule: ScheduleDetail }) {
  const { user } = useAuth()
  const { data: snapshot } = useWorkflowSnapshot(
    MODULE_CODES.LAND_SCHEDULE,
    CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
    schedule.id,
    mapUserRole(user?.roles?.[0])
  )

  const stages: StageStep[] = snapshot?.assignments && snapshot.assignments.length > 0
    ? snapshot.assignments.map(a => ({
        code: a.id.replace('assignment-', ''),
        label: a.stageName,
        description: a.stageDescription,
        status: a.status === 'CURRENT' ? 'current' : a.status === 'COMPLETED' ? 'done' : 'pending'
      }))
    : [{ code: schedule.state, label: schedule.state, status: 'current' }]

  return (
    <div className="space-y-6">
      <UnifiedWorkflowTimeline
        moduleCode={MODULE_CODES.LAND_SCHEDULE}
        entityId={schedule.id}
        stages={stages}
        maxHeight={550}
      />
    </div>
  )
}

function MilestonesTab({ schedule }: { schedule: ScheduleDetail }) {
  const qc = useQueryClient()
  const t = useAppTranslation('land_acquisition')
  const modeId = schedule.acq_mode_id ? Number(schedule.acq_mode_id) : undefined
  const workflowCode = modeId ? resolveWorkflowCode(MODULE_CODES.LAND_SCHEDULE, modeId) : MODULE_CODES.LAND_SCHEDULE

  // DB-driven definitions (milestone_definition table) via the definitions API —
  // no hardcoded milestone lists in the client.
  const { definitions: milestoneDefinitions, isLoading: definitionsLoading } = useMilestoneDefinitions(
    workflowCode,
    CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
    modeId
  )
  const { data: milestones, isLoading } = useQuery<Milestone[]>({
    queryKey: ['proposals', schedule.id, 'milestones'],
    queryFn: async () => {
      const r = await fetch(`/api/milestones/proposal/${schedule.id}`)
      if (!r.ok) throw new Error('Failed to load milestones')
      return r.json()
    }
  })

  const addMilestone = useMutation({
    mutationFn: async (newMilestone: { milestone_type: string; authority: string; reference_no?: string; outcome?: string; remarks?: string; document_id?: string | null }) => {
      const r = await fetch(`/api/milestones/proposal/${schedule.id}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(newMilestone),
      })
      if (!r.ok) {
        const errData = await r.json().catch(() => ({}));
        throw new Error(errData.message || errData.error || 'Failed to record milestone');
      }
      return r.json()
    },
    onSuccess: () => {
      toast.success(t('milestones.added_toast'))
      qc.invalidateQueries({ queryKey: ['proposals', schedule.id, 'milestones'] })
    },
    onError: (e: Error) => toast.error(t('milestones.add_fail'), { description: e.message })
  })

  const deleteMilestone = useMutation({
    mutationFn: async (milestoneId: string) => {
      const r = await fetch(`/api/milestones/proposal/${schedule.id}/${milestoneId}`, {
        method: 'DELETE',
      })
      if (!r.ok) {
        const errData = await r.json().catch(() => ({}));
        throw new Error(errData.error || errData.message || 'Failed to delete milestone');
      }
      return r.json()
    },
    onSuccess: () => {
      toast.success(t('milestones.deleted_toast'))
      qc.invalidateQueries({ queryKey: ['proposals', schedule.id, 'milestones'] })
    },
    onError: (e: Error) => toast.error(t('milestones.delete_fail'), { description: e.message })
  })

  const editMilestone = useMutation({
    mutationFn: async ({ id, data }: { id: string, data: { milestone_type: string; authority: string; reference_no?: string; outcome?: string; remarks?: string; document_id?: string | null } }) => {
      const r = await fetch(`/api/milestones/proposal/${schedule.id}/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
      })
      if (!r.ok) {
        const errData = await r.json().catch(() => ({}));
        throw new Error(errData.error || errData.message || 'Failed to update milestone');
      }
      return r.json()
    },
    onSuccess: () => {
      toast.success(t('milestones.updated_toast'))
      qc.invalidateQueries({ queryKey: ['proposals', schedule.id, 'milestones'] })
    },
    onError: (e: Error) => toast.error(t('milestones.update_fail'), { description: e.message })
  })

  const isDirectPurchase = schedule.acq_mode_id === ACQ_MODE_ID.DIRECT_PURCHASE

  const modeMilestoneDefinitions = React.useMemo(() => {
    if (!milestoneDefinitions || milestoneDefinitions.length === 0) return []
    const matching = milestoneDefinitions.filter(d => 
      !d.module_code || d.module_code === workflowCode || d.id === 'OTHER_MILESTONE'
    )
    return matching.length > 0 ? matching : milestoneDefinitions
  }, [milestoneDefinitions, workflowCode])

  return (
    <div className="space-y-4">
      <SectionCard 
        title={isDirectPurchase ? t('milestones.dp_title') : t('milestones.std_title')}
        icon={CheckCircle2} 
        description={
          isDirectPurchase 
            ? t('milestones.dp_desc')
            : t('milestones.std_desc')
        }
      >
        {isLoading || definitionsLoading ? (
          <div className="flex justify-center p-8"><Loader2 className="h-6 w-6 animate-spin text-muted-foreground" /></div>
        ) : (
          <ManualMilestonePanel 
            milestones={milestones || []} 
            readOnly={false} 
            config={modeMilestoneDefinitions}
            onAddSubmit={async (m) => {
              await addMilestone.mutateAsync(m)
            }}
            onEditSubmit={async (id, m) => {
              await editMilestone.mutateAsync({ id, data: m })
            }}
            onDeleteSubmit={async (id) => {
              await deleteMilestone.mutateAsync(id)
            }}
          />
        )}
      </SectionCard>
    </div>
  )
}

function StageProgressLine({
  states,
  currentStateCode,
  loading,
}: {
  states: Array<{ state_code: string; label: string; step_order: number; is_terminal: boolean }>
  currentStateCode: string
  loading?: boolean
}) {
  const t = useAppTranslation('land_acquisition')

  if (loading && states.length === 0) return null
  if (states.length === 0) return null

  const currentIdx = states.findIndex((s) => s.state_code === currentStateCode)
  if (currentIdx < 0) return null

  const currentOrder = states[currentIdx].step_order
  const done = states.filter((s) => s.step_order < currentOrder).length
  const pct = Math.round((done / states.length) * 100)

  return (
    <div className="flex items-center gap-3 rounded-lg border border-border/60 bg-card px-4 py-2 shadow-xs">
      <Route className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
      <span className="shrink-0 text-xs font-bold uppercase tracking-wider text-foreground">{t('stepper.title')}</span>
      <Progress value={pct} className="h-1.5 flex-1" aria-label={t('stepper.title')} />
      <Badge variant="secondary" className="shrink-0 font-mono text-xs">
        {t('stepper.stage_of', { current: currentIdx + 1, total: states.length })}
      </Badge>
    </div>
  )
}
