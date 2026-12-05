'use client'

import * as React from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { useRouter } from 'next/navigation'
import {
  FileText,
  ClipboardList,
  FileCheck2,
  Landmark,
  Calendar,
  AlertCircle,
  CheckCircle2,
  Route,
  Loader2,
  ShieldAlert,
  Pencil,
  Layers,
} from 'lucide-react'
import { Button } from '@/shared/components/ui/button'
import { Badge } from '@/shared/components/ui/badge'
import { Progress } from '@/shared/components/ui/progress'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/shared/components/ui/tabs'
import {
  SectionCard,
  LimitCheckPanel,
  ManualMilestonePanel,
  type Milestone,
  useMilestoneDefinitions,
  DocumentWorkspaceModal,
} from '@/shared/components/coalrr'
import { GenericChecklistWorkspace } from '@/core/checklist/components/GenericChecklistWorkspace'
import { ProposalPlotsTab } from './sections/ProposalPlotsTab'
import { SectionStatusCards } from './sections/SectionStatusCards'
import { UpdateRatesDialog } from './UpdateRatesDialog'
import { MODULE_CODES, CHECKABLE_ENTITY_TYPES, resolveWorkflowCode, ACQ_MODE_ID } from '@/core/config/module-codes.config'
import { useWorkflowSnapshot } from '@/shared/hooks/useWorkflowSnapshot'
import { useAuth } from '@/authorization/providers/AuthProvider'
import { useAppTranslation } from '@/localization/hooks/useAppTranslation'
import { formatNumber } from '@/lib/utils/formatters'
import { toast } from 'sonner'
import { ScheduleDetail, MODE_META } from '../types'
import { Switch } from '@/shared/components/ui/switch'
import { Label } from '@/shared/components/ui/label'
import { Separator } from '@/shared/components/ui/separator'

/** DB role name → workflow actor-role bucket (pure; shared by tabs + timeline). */
export function mapUserRole(rawRole?: string): string {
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

/** Special Land Flag Toggle Component */
function SpecialLandFlagToggle({
  label,
  value,
  onChange,
  helpText,
}: {
  label: string
  value: boolean
  onChange: (val: boolean) => void
  helpText: string
}) {
  const t = useAppTranslation('land_acquisition')
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Label className="text-xs font-medium text-foreground">{label}</Label>
          {helpText && (
            <span className="text-xs text-muted-foreground" title={helpText}>
              ℹ️
            </span>
          )}
        </div>
        <Switch
          checked={value}
          onCheckedChange={onChange}
          aria-label={label}
        />
      </div>
      <p className="text-xs text-muted-foreground pl-6">
        {helpText}
      </p>
    </div>
  )
}

/** Special Land Classification Flags Handler */
function useSpecialLandFlags(schedule: ScheduleDetail, t: ReturnType<typeof useAppTranslation>) {
  const qc = useQueryClient()

  const handleFlagChange = React.useCallback(
    async (flagKey: string, newValue: boolean) => {
      try {
        const res = await fetch(`/api/proposals/${schedule.id}/special-flags`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ [flagKey]: newValue }),
        })
        if (!res.ok) {
          const data = await res.json().catch(() => ({}))
          throw new Error(data.error || 'Failed to update flag')
        }
        // Invalidate relevant queries
        qc.invalidateQueries({ queryKey: ['schedule', schedule.id] })
        qc.invalidateQueries({ queryKey: ['proposals', schedule.id] })
        toast.success(t('flags.updated', 'Special land flag updated'))
      } catch (err: any) {
        toast.error(t('flags.update_failed'), { description: err.message })
      }
    },
    [schedule.id, qc, t]
  )

  return { handleFlagChange }
}

/** Canonical StageProgressLine re-export (spec DEC-40 / platform standards). */
export { StageProgressLine, type StageProgressLineProps } from '@/shared/components/coalrr'


/** Tab 2: CL-1 Statutory Checklist Workspace */
export function ChecklistTab({
  schedule,
  onChanged,
}: {
  schedule: ScheduleDetail
  onChanged?: () => void
}) {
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
        title={t('tabs.checklist', 'Statutory Checklist')}
        description={t('tabs.checklist_desc', { mode: modeLabel })}
        onChanged={onChanged || (() => {})}
        hideGeneratedForms={false}
      />
    </div>
  )
}

/** Baseline Limits check panel */
export function LimitsTab({ schedule }: { schedule: ScheduleDetail }) {
  const { data: limits, isLoading: loadingLimits } = useQuery({
    queryKey: ['proposals', schedule.id, 'limits'],
    queryFn: async () => {
      const r = await fetch(`/api/proposals/${schedule.id}/limits`)
      if (!r.ok) throw new Error('Failed to load limits')
      const json = await r.json()
      return json.details
    },
  })

  return <LimitCheckPanel limits={limits || null} loading={loadingLimits} />
}

/** Tab 5: Milestones panel with add/edit/delete mutations */
export function MilestonesTab({ schedule }: { schedule: ScheduleDetail }) {
  const qc = useQueryClient()
  const t = useAppTranslation('land_acquisition')
  const modeId = schedule.acq_mode_id ? Number(schedule.acq_mode_id) : undefined
  const workflowCode = modeId ? resolveWorkflowCode(MODULE_CODES.LAND_SCHEDULE, modeId) : MODULE_CODES.LAND_SCHEDULE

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
    },
  })

  const addMilestone = useMutation({
    mutationFn: async (newMilestone: {
      milestone_type: string
      authority: string
      reference_no?: string
      outcome?: string
      remarks?: string
      document_id?: string | null
    }) => {
      const r = await fetch(`/api/milestones/proposal/${schedule.id}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(newMilestone),
      })
      if (!r.ok) {
        const errData = await r.json().catch(() => ({}))
        throw new Error(errData.message || errData.error || 'Failed to record milestone')
      }
      return r.json()
    },
    onSuccess: () => {
      toast.success(t('milestones.added_toast', 'Milestone recorded successfully'))
      qc.invalidateQueries({ queryKey: ['proposals', schedule.id, 'milestones'] })
    },
    onError: (e: Error) =>
      toast.error(t('milestones.add_fail', 'Failed to add milestone'), { description: e.message }),
  })

  const deleteMilestone = useMutation({
    mutationFn: async (milestoneId: string) => {
      const r = await fetch(`/api/milestones/proposal/${schedule.id}/${milestoneId}`, {
        method: 'DELETE',
      })
      if (!r.ok) {
        const errData = await r.json().catch(() => ({}))
        throw new Error(errData.error || errData.message || 'Failed to delete milestone')
      }
      return r.json()
    },
    onSuccess: () => {
      toast.success(t('milestones.deleted_toast', 'Milestone deleted successfully'))
      qc.invalidateQueries({ queryKey: ['proposals', schedule.id, 'milestones'] })
    },
    onError: (e: Error) =>
      toast.error(t('milestones.delete_fail', 'Failed to delete milestone'), { description: e.message }),
  })

  const editMilestone = useMutation({
    mutationFn: async ({
      id,
      data,
    }: {
      id: string
      data: {
        milestone_type: string
        authority: string
        reference_no?: string
        outcome?: string
        remarks?: string
        document_id?: string | null
      }
    }) => {
      const r = await fetch(`/api/milestones/proposal/${schedule.id}/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
      })
      if (!r.ok) {
        const errData = await r.json().catch(() => ({}))
        throw new Error(errData.error || errData.message || 'Failed to update milestone')
      }
      return r.json()
    },
    onSuccess: () => {
      toast.success(t('milestones.updated_toast', 'Milestone updated successfully'))
      qc.invalidateQueries({ queryKey: ['proposals', schedule.id, 'milestones'] })
    },
    onError: (e: Error) =>
      toast.error(t('milestones.update_fail', 'Failed to update milestone'), { description: e.message }),
  })

  const isDirectPurchase = schedule.acq_mode_id === ACQ_MODE_ID.DIRECT_PURCHASE

  const modeMilestoneDefinitions = React.useMemo(() => {
    if (!milestoneDefinitions || milestoneDefinitions.length === 0) return []
    const matching = milestoneDefinitions.filter(
      (d) =>
        !d.module_code ||
        d.module_code === workflowCode ||
        d.module_code === MODULE_CODES.LAND_SCHEDULE ||
        d.id === 'OTHER_MILESTONE' ||
        d.id === 'CMD_SANCTION' ||
        d.id === 'BOARD_SANCTION'
    )
    return matching.length > 0 ? matching : milestoneDefinitions
  }, [milestoneDefinitions, workflowCode])

  return (
    <div className="space-y-4">
      <SectionCard
        title={
          isDirectPurchase
            ? t('milestones.dp_title', 'Direct Purchase Milestones')
            : t('milestones.std_title', 'Statutory Milestones')
        }
        icon={CheckCircle2}
        description={
          isDirectPurchase
            ? t('milestones.dp_desc', 'Track deeds, registrations, and administrative sanctions')
            : t('milestones.std_desc', 'Track gazette notifications, hearings, and statutory publications')
        }
      >
        {isLoading || definitionsLoading ? (
          <div className="flex justify-center p-8">
            <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
          </div>
        ) : (
          <ManualMilestonePanel
            entityType={CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE}
            entityId={schedule.id}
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

/** Tab 3: Statutory Forms & Dossiers */
export function ProposalRatesTab({ schedule }: { schedule: ScheduleDetail }) {
  const t = useAppTranslation('land_acquisition')
  const rateGovt = Number(schedule.rate_govt_land || 0)
  const rateForest = Number(schedule.rate_forest_land || 0)

  const rateRows: Array<{ labelKey: string; defaultLabel: string; value: number }> = [
    { labelKey: 'rates.govt', defaultLabel: 'Government Land (Transfer Norm)', value: rateGovt },
    { labelKey: 'rates.forest', defaultLabel: 'Forest Land (NPV & Compensatory Afforestation)', value: rateForest },
  ]

  return (
    <div className="space-y-6">
      <SectionCard
        title={t('meta_card.valuation_title', 'Per-Acre Land Valuation & Compensation Rates')}
        icon={Landmark}
        description={t(
          'rates.description',
          'Normative valuation rates used to calculate compensation, solvency limits, and project budget ceilings.'
        )}
      >
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <span className="text-xs text-muted-foreground">
              {t('rates.sub_desc', 'Normative rates are configured per colliery and acquisition mode.')}
            </span>
            <UpdateRatesDialog schedule={schedule}>
              <Button
                variant="outline"
                size="sm"
                className="gap-1.5 text-xs font-semibold text-brand border-brand/40 hover:bg-brand/10"
              >
                <Pencil className="h-3.5 w-3.5" />
                {t('rates.edit_rates', 'Update Valuation Rates')}
              </Button>
            </UpdateRatesDialog>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {rateRows.map((row) => (
              <div
                key={row.labelKey}
                className="flex items-center justify-between gap-2 rounded-lg border border-border/60 bg-muted/20 p-3 text-xs"
              >
                <span className="font-medium text-muted-foreground">{t(row.labelKey, row.defaultLabel)}</span>
                <span className="font-mono font-bold text-foreground">
                  {row.value > 0
                    ? `₹ ${formatNumber(row.value, 2)} ${t('rates.per_acre', '/ Ac')}`
                    : t('rates.not_set', 'Not Set')}
                </span>
              </div>
            ))}
          </div>
        </div>
      </SectionCard>
    </div>
  )
}

/**
 * AcquisitionDetailTabs — Clean standalone tabs container for M2 Land Acquisition.
 * Does NOT duplicate the outer 8/4 grid, hero header, or action center, which
 * are natively orchestrated by GenericWorkflowWorkspace in AcquisitionDetail.tsx.
 */
export function AcquisitionDetailTabs({
  schedule,
  onProcessUpdated,
}: {
  schedule: ScheduleDetail
  onProcessUpdated?: () => void
}) {
  const qc = useQueryClient()
  const router = useRouter()
  const { user } = useAuth()
  const t = useAppTranslation('land_acquisition')
  const [activeTab, setActiveTab] = React.useState<string>('plots')
  const [docWorkspace, setDocWorkspace] = React.useState<{
    isOpen: boolean
    templateCode: string
    instanceId?: string
    mode: 'generate' | 'sign' | 'view'
  }>({ isOpen: false, templateCode: '', mode: 'generate' })

  const openDocWorkspace = React.useCallback(
    (templateCode: string, mode: 'generate' | 'sign' | 'view', instanceId?: string) => {
      setDocWorkspace({ isOpen: true, templateCode, instanceId, mode })
    },
    []
  )

  const closeDocWorkspace = React.useCallback(() => {
    setDocWorkspace({ isOpen: false, templateCode: '', mode: 'generate' })
  }, [])

  const actorRole = mapUserRole(user?.roles?.[0])
  const { data: snapshot } = useWorkflowSnapshot(
    MODULE_CODES.LAND_SCHEDULE,
    CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
    schedule.id,
    actorRole
  )

  const currentStateCode = snapshot?.currentState?.stateCode || schedule.state || 'DRAFTING'
  const pendingActions = snapshot?.currentAssignment?.pendingActions ?? []
  const incompletePending = pendingActions.filter((a) => a.status !== 'COMPLETED')
  const promoteCostSheet = incompletePending.some(
    (a) =>
      String(a.type) === 'COST_CALC' ||
      (a.metadata as Record<string, unknown> | undefined)?.action_code === 'COST_CALC'
  )

  const handleUpdate = () => {
    qc.invalidateQueries({ queryKey: ['schedules'] })
    qc.invalidateQueries({ queryKey: ['schedule', schedule.id] })
    qc.invalidateQueries({ queryKey: ['workflow', 'history', MODULE_CODES.LAND_SCHEDULE, schedule.id] })
    qc.invalidateQueries({ queryKey: ['proposals', schedule.id, 'milestones'] })
    qc.invalidateQueries({ queryKey: ['schedules', schedule.id, 'checklist-status'] })
    qc.invalidateQueries({
      queryKey: ['workflow-snapshot', MODULE_CODES.LAND_SCHEDULE, CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE, schedule.id],
    })
    onProcessUpdated?.()
    router.refresh()
  }

  return (
    <>
      <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
      <TabsList className="w-fit flex-wrap">
        <TabsTrigger value="plots" className="gap-1.5">
          <Layers className="h-3.5 w-3.5" />
          <span>{t('tabs.plots', 'Plots')}</span>
        </TabsTrigger>
        <TabsTrigger value="checklist" className="gap-1.5">
          <ClipboardList className="h-3.5 w-3.5" />
          <span>{t('tabs.checklist', 'Checklist')}</span>
        </TabsTrigger>
        <TabsTrigger value="milestones" className="gap-1.5">
          <Calendar className="h-3.5 w-3.5" />
          <span>{t('tabs.milestones', 'Milestones')}</span>
        </TabsTrigger>
      </TabsList>

      <TabsContent value="plots" className="mt-4 space-y-6">
        <SectionStatusCards
          proposalId={schedule.id}
          currentState={currentStateCode}
          onNavigateTab={(tab) => {
            if (tab === 'plots' || tab === 'cost-sheet') setActiveTab('plots')
            else if (tab === 'checklist') setActiveTab('checklist')
          }}
        />
        <ProposalPlotsTab schedule={schedule} onChanged={handleUpdate} costSheetFirst={promoteCostSheet} />
      </TabsContent>

      <TabsContent value="checklist" className="mt-4 space-y-6">
        <ChecklistTab schedule={schedule} onChanged={handleUpdate} />
      </TabsContent>
      <TabsContent value="rates" className="mt-4 space-y-6">
        <ProposalRatesTab schedule={schedule} />
      </TabsContent>

      <TabsContent value="milestones" className="mt-4 space-y-6">
        <MilestonesTab schedule={schedule} />
      </TabsContent>
    </Tabs>
    {docWorkspace.isOpen && (
      <DocumentWorkspaceModal
        isOpen={docWorkspace.isOpen}
        onOpenChange={closeDocWorkspace}
        templateCode={docWorkspace.templateCode}
        businessId={schedule.id}
        contextId={docWorkspace.instanceId}
      />
    )}
    </>
  )
}
