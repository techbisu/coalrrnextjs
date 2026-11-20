'use client'

import * as React from 'react'
import { useState, useEffect, useMemo, useCallback } from 'react'
import { useRouter } from 'next/navigation'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import {
  Layers,
  ClipboardList,
  FileCheck2,
  Landmark,
  Calendar,
  AlertCircle,
  History,
} from 'lucide-react'
import { Button } from '@/shared/components/ui/button'
import { Alert, AlertTitle, AlertDescription } from '@/shared/components/ui/alert'
import { Badge } from '@/shared/components/ui/badge'
import {
  GenericWorkflowWorkspace,
  StatutoryDeclarationDialog,
  DocumentWorkspaceModal,
  CollapsibleSectionCard,
  VerticalPhaseTimeline,
  type WorkflowWorkspaceTab,
  type AdditionalWorkflowAction,
  type StageStep,
} from '@/shared/components/coalrr'
import { useAppTranslation } from '@/localization/hooks/useAppTranslation'
import { useAuth } from '@/authorization/providers/AuthProvider'
import { useRole, usePermission } from '@/core/authorization/hooks'
import { CHECKABLE_ENTITY_TYPES, MODULE_CODES, resolveWorkflowCode } from '@/core/config/module-codes.config'
import { useWorkflowSnapshot } from '@/shared/hooks/useWorkflowSnapshot'
import { resolveProposalTitle, resolveProposalSubtitle } from '@/shared/utils/proposal.utils'
import { ScheduleDetail, MODE_META } from '../types'
import { ProposalKpiStrip } from './sections/ProposalKpiStrip'
import { ProposalMetaBreakdownCard } from './sections/ProposalMetaBreakdownCard'
import { ProposalPlotsTab } from './sections/ProposalPlotsTab'
import { SectionStatusCards } from './sections/SectionStatusCards'
import { sortPendingActions, resolveFocusTarget } from './sections/proposal-focus'
import { STATUTORY_VESTING_STATES } from './sections/ProposalHeaderBar'
import {
  ChecklistTab,
  MilestonesTab,
  ProposalFormsTab,
  ProposalRatesTab,
  StageProgressLine,
  mapUserRole,
} from './AcquisitionDetailTabs'

export function AcquisitionDetail({ schedule }: { schedule: ScheduleDetail }) {
  const t = useAppTranslation('land_acquisition')
  const router = useRouter()
  const qc = useQueryClient()
  const { user } = useAuth()
  const { hasRole, hasAnyRole } = useRole()
  const { hasPermission } = usePermission()

  const [formXXIIStatus, setFormXXIIStatus] = useState<{
    exists: boolean
    status?: string
    instance_id?: string
    file?: {
      file_id: string
      original_name: string
      attached_at: string
      attached_by: string | null
      mime_type: string | null
      size_bytes: string | null
    } | null
    project_limits?: {
      project_id: string
      project_name: string
      total_land_limit_acres: string
      total_budget_ceiling: string
      total_employment_quota: number
    } | null
  } | null>(null)

  const [isWorkspaceOpen, setIsWorkspaceOpen] = useState(false)
  const [workspaceTemplateCode, setWorkspaceTemplateCode] = useState<string>('FORM_XXII')
  const [isStatutoryDialogOpen, setIsStatutoryDialogOpen] = useState(false)
  const [costSheetDialogOpen, setCostSheetDialogOpen] = useState(false)
  const [chosenTab, setChosenTab] = useState<string | null>(null)

  const actorRole = mapUserRole(user?.roles?.[0])

  const { data: snapshot } = useWorkflowSnapshot(
    MODULE_CODES.LAND_SCHEDULE,
    CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
    schedule.id,
    actorRole
  )

  const currentState = snapshot?.currentState?.stateCode || schedule.overall_status || schedule.state || 'Drafting'

  useEffect(() => {
    if (currentState !== 'Drafting') {
      fetch(`/api/proposals/${schedule.id}/form-xxii`)
        .then((res) => res.json())
        .then((data) => setFormXXIIStatus(data))
        .catch(console.error)
    }
  }, [schedule.id, currentState, isWorkspaceOpen])

  const handleOpenWorkspace = (template: string = 'FORM_XXII') => {
    setWorkspaceTemplateCode(template)
    setIsWorkspaceOpen(true)
  }

  const handleGenerateForm = () => {
    handleOpenWorkspace('FORM_XXII')
  }

  const handleProcessUpdated = useCallback(() => {
    qc.invalidateQueries({ queryKey: ['schedules'] })
    qc.invalidateQueries({ queryKey: ['schedule', schedule.id] })
    qc.invalidateQueries({ queryKey: ['workflow', 'history', MODULE_CODES.LAND_SCHEDULE, schedule.id] })
    qc.invalidateQueries({ queryKey: ['proposals', schedule.id, 'milestones'] })
    qc.invalidateQueries({ queryKey: ['schedules', schedule.id, 'checklist-status'] })
    qc.invalidateQueries({
      queryKey: ['workflow-snapshot', MODULE_CODES.LAND_SCHEDULE, CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE, schedule.id],
    })
    qc.invalidateQueries({
      queryKey: ['workflow-header', CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE, schedule.id],
    })
    qc.invalidateQueries({
      queryKey: ['workflow-spine-readiness', CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE, schedule.id],
    })
    router.refresh()
  }, [qc, router, schedule.id])

  // Workflow states (for stage progress line)
  const modeId = schedule.acq_mode_id ? Number(schedule.acq_mode_id) : undefined
  const workflowCode = resolveWorkflowCode(MODULE_CODES.LAND_SCHEDULE, modeId)
  const { data: dbStatesData, isLoading: statesLoading } = useQuery({
    queryKey: ['workflow-states', workflowCode],
    queryFn: async () => {
      const res = await fetch(`/api/workflow/states?workflowCode=${workflowCode}`)
      if (!res.ok) return []
      const json = await res.json()
      return (json.states || []) as Array<{
        state_code: string
        label: string
        step_order: number
        is_terminal: boolean
      }>
    },
    enabled: Boolean(workflowCode),
  })

  // Mode resolution & badge metadata
  const mode = MODE_META[schedule.acq_mode_id]
  const modeLabel = mode
    ? mode.labelKey
      ? t(mode.labelKey, mode.label)
      : mode.label
    : schedule.acq_mode_id?.toString() || 'CBA 1957'
  const checklistCode = mode?.checklistCode ?? 'CL-1'
  const modeColor = mode?.color ?? 'border-border bg-muted text-foreground'

  // Statutory check & Open M3 Claims trigger
  const canTriggerM3 =
    hasPermission('claim.trigger_m3') ||
    hasAnyRole(['AreaLandOfficer', 'AreaGeneralManager', 'Admin', 'Super Administrator'])

  const isStatutoryState = STATUTORY_VESTING_STATES.has(currentState)

  const additionalDropdownActions: AdditionalWorkflowAction[] = []
  if (canTriggerM3 && isStatutoryState) {
    additionalDropdownActions.push({
      label: t('detail.open_m3_claims', 'Open M3 Claims'),
      icon: FileCheck2,
      onClick: () => setIsStatutoryDialogOpen(true),
    })
  }

  // Pending tasks & Cost sheet prioritization
  const pendingActions = snapshot?.currentAssignment?.pendingActions ?? []
  const incompletePending = pendingActions.filter((a) => a.status !== 'COMPLETED')
  const promoteCostSheet = incompletePending.some(
    (a) =>
      String(a.type) === 'COST_CALC' ||
      (a.metadata as Record<string, unknown> | undefined)?.action_code === 'COST_CALC'
  )

  // Action-first default tab
  const focusTab = useMemo<string>(() => {
    const top = sortPendingActions(incompletePending)[0]
    if (!top) return 'plots'
    const target = resolveFocusTarget(top).tab
    return target ?? 'plots'
  }, [incompletePending])

  const activeTab = chosenTab ?? focusTab
  const handleTabChange = (tabId: string) => setChosenTab(tabId)

  // Stages for timeline
  const stages: StageStep[] =
    snapshot?.assignments && snapshot.assignments.length > 0
      ? snapshot.assignments.map((a) => ({
          code: a.id.replace('assignment-', ''),
          label: a.stageName,
          description: a.stageDescription,
          status: a.status === 'CURRENT' ? 'current' : a.status === 'COMPLETED' ? 'done' : 'pending',
        }))
      : [{ code: currentState, label: currentState, status: 'current' }]

  const isLimitBreached = currentState === 'LimitBreached' || schedule.state === 'LimitBreached'

  const title = useMemo(() => {
    return resolveProposalTitle(
      schedule.proposal_title,
      schedule.projectName,
      schedule.schedule_code
    )
  }, [schedule.proposal_title, schedule.projectName, schedule.schedule_code])

  const subtitle = useMemo(() => {
    return resolveProposalSubtitle({
      title,
      description: schedule.description,
      proposalNo: schedule.schedule_code,
      projectName: schedule.projectName,
      areaOffice: schedule.area_office,
      mineCd: schedule.mine_cd,
      totalAreaAcres: schedule.total_area_acres,
      plotsCount: schedule.items?.length,
    })
  }, [
    title,
    schedule.description,
    schedule.schedule_code,
    schedule.projectName,
    schedule.area_office,
    schedule.mine_cd,
    schedule.total_area_acres,
    schedule.items?.length,
  ])

  // Define the 5 canonical WorkflowWorkspaceTab items
  const tabs: WorkflowWorkspaceTab[] = useMemo(() => {
    return [
      {
        id: 'plots',
        label: t('tabs.plots', 'Plots'),
        icon: Layers,
        badge: (
          <Badge variant="secondary" className="ml-1.5 h-4 px-1 text-[10px] font-mono font-bold">
            {schedule.items?.length ?? 0}
          </Badge>
        ),
        content: (
          <div className="space-y-6">
            <SectionStatusCards
              proposalId={schedule.id}
              currentState={currentState}
              onOpenRatesModal={() => setCostSheetDialogOpen(true)}
              onNavigateTab={(tab) => {
                if (tab === 'plots' || tab === 'cost-sheet') handleTabChange('plots')
                else if (tab === 'checklist') handleTabChange('checklist')
              }}
            />
            <ProposalPlotsTab
              schedule={schedule}
              onChanged={handleProcessUpdated}
              costSheetFirst={promoteCostSheet}
              open={costSheetDialogOpen}
              onOpenChange={setCostSheetDialogOpen}
            />
          </div>
        ),
      },
      {
        id: 'checklist',
        label: t('tabs.checklist', 'Checklist'),
        icon: ClipboardList,
        content: <ChecklistTab schedule={schedule} onChanged={handleProcessUpdated} />,
      },
      {
        id: 'forms',
        label: t('tabs.forms', 'Forms'),
        icon: FileCheck2,
        badge: isLimitBreached ? (
          <span className="ml-1.5 flex h-2 w-2 rounded-full bg-destructive" />
        ) : undefined,
        content: (
          <ProposalFormsTab
            schedule={schedule}
            formXXIIStatus={formXXIIStatus}
            onOpenFormXXII={() => handleOpenWorkspace('FORM_XXII')}
            onOpenFormVII={() => handleOpenWorkspace('FORM_VII')}
          />
        ),
      },
      {
        id: 'rates',
        label: t('tabs.rates', 'Rates'),
        icon: Landmark,
        content: <ProposalRatesTab schedule={schedule} />,
      },
      {
        id: 'milestones',
        label: t('tabs.milestones', 'Milestones'),
        icon: Calendar,
        content: <MilestonesTab schedule={schedule} />,
      },
    ]
  }, [
    schedule,
    currentState,
    t,
    promoteCostSheet,
    handleProcessUpdated,
    isLimitBreached,
    formXXIIStatus,
  ])

  return (
    <>
      <GenericWorkflowWorkspace
        entityType={CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE}
        entityId={schedule.id}
        entityCode={schedule.schedule_code}
        title={title}
        subtitle={subtitle}
        initialState={currentState}
        breadcrumbs={[
          { label: t('detail.crumb_acquisition', 'Land Acquisition'), href: '/proposals' },
        ]}
        badges={
          <Badge variant="outline" className={`font-mono text-xs font-semibold ${modeColor}`}>
            {checklistCode} &bull; {modeLabel}
          </Badge>
        }
        primaryActionLabel={t('action_forward_proposal', 'Forward Proposal')}
        additionalDropdownActions={additionalDropdownActions}
        onActionSuccess={handleProcessUpdated}
        kpiSlot={
          <div className="space-y-4">
            {isLimitBreached && (
              <Alert
                variant="destructive"
                className="bg-destructive-soft/70 border-destructive dark:bg-destructive-soft/30 dark:border-destructive"
              >
                <AlertCircle className="h-4 w-4 text-destructive" />
                <AlertTitle className="text-destructive-soft-foreground dark:text-destructive-soft-foreground font-bold">
                  {t('detail.limit_breached_title', 'Project Baseline Limits Breached')}
                </AlertTitle>
                <AlertDescription className="mt-2 text-destructive-soft-foreground dark:text-destructive-soft-foreground space-y-3">
                  <p className="text-xs leading-relaxed">
                    {t(
                      'detail.limit_breached_desc',
                      'This land acquisition proposal exceeds authorized project limits for land area, budget, or employment quota. A Form-XXII Board Deviation Approval is required before this proposal can proceed to sanction.'
                    )}
                  </p>
                  <div className="flex items-center gap-3 flex-wrap">
                    <Button
                      variant="destructive"
                      size="sm"
                      onClick={handleGenerateForm}
                      className="shadow-xs text-xs font-semibold gap-1.5"
                    >
                      <Layers className="h-3.5 w-3.5" />
                      {formXXIIStatus?.exists
                        ? t('detail.view_xxii', 'View Form-XXII Workspace')
                        : t('detail.generate_xxii', 'Generate Form-XXII Deviation')}
                    </Button>
                  </div>
                </AlertDescription>
              </Alert>
            )}

            <ProposalKpiStrip schedule={schedule} />
          </div>
        }
        tabs={tabs}
        activeTab={activeTab}
        onTabChange={handleTabChange}
        metadataSlot={<ProposalMetaBreakdownCard schedule={schedule} />}
        sidebarSlot={
          <div className="space-y-6">
            <StageProgressLine
              states={dbStatesData ?? []}
              currentStateCode={currentState}
              loading={statesLoading}
            />
            <CollapsibleSectionCard
              title={t('sidebar.timeline_title', 'Workflow Progression')}
              subtitle={t('sidebar.timeline_subtitle', 'Live statutory route timeline')}
              icon={History}
              defaultOpen={false}
            >
              <VerticalPhaseTimeline
                moduleCode={MODULE_CODES.LAND_SCHEDULE}
                entityId={schedule.id}
                stages={stages}
                maxHeight={400}
                onExecuteTransition={(transition) => {
                  // This will be handled by the GenericWorkflowActionCenter in the sidebar
                  // We can trigger the action through the same mechanism
                }}
                onSelectTab={(tab) => handleTabChange(tab)}
              />
            </CollapsibleSectionCard>
          </div>
        }
      />

      <DocumentWorkspaceModal
        isOpen={isWorkspaceOpen}
        onOpenChange={setIsWorkspaceOpen}
        templateCode={workspaceTemplateCode}
        businessId={schedule.id}
      />

      <StatutoryDeclarationDialog
        proposalId={schedule.id}
        proposalCode={schedule.schedule_code}
        modeId={schedule.acq_mode_id}
        currentState={currentState}
        open={isStatutoryDialogOpen}
        onOpenChange={setIsStatutoryDialogOpen}
        onSuccess={() => {
          handleProcessUpdated()
        }}
      />
    </>
  )
}
