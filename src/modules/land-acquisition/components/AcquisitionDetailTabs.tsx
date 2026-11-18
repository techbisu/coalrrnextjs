'use client'

import * as React from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { useRouter } from 'next/navigation'
import {
  Layers,
  FileText,
  ClipboardList,
  FileCheck2,
  Landmark,
  Calendar,
  FileArchive,
  Pencil,
  CheckCircle2,
  AlertCircle,
  Route,
  Loader2,
  PenTool,
  ShieldAlert,
} from 'lucide-react'
import { Button } from '@/shared/components/ui/button'
import { Badge } from '@/shared/components/ui/badge'
import { Progress } from '@/shared/components/ui/progress'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/shared/components/ui/tabs'
import {
  SectionCard,
  LimitCheckPanel,
  ManualMilestonePanel,
  DownloadDossierButton,
  type Milestone,
  useMilestoneDefinitions,
  RequiredFormsPanel,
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
            <span className="text-[10px] text-muted-foreground" title={helpText}>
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
      <p className="text-[10px] text-muted-foreground pl-6">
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

/** Slim one-line stage progress stepper widget. */
export function StageProgressLine({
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
      <span className="shrink-0 text-xs font-bold uppercase tracking-wider text-foreground">
        {t('stepper.title', 'Stage Progress')}
      </span>
      <Progress value={pct} className="h-1.5 flex-1" aria-label={t('stepper.title', 'Stage Progress')} />
      <Badge variant="secondary" className="shrink-0 font-mono text-xs">
        {t('stepper.stage_of', { current: currentIdx + 1, total: states.length })}
      </Badge>
    </div>
  )
}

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
        hideGeneratedForms={true} // Form XVI/XVII/XVIII handled by RequiredFormsPanel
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
export function ProposalFormsTab({
  schedule,
  formXXIIStatus,
  onOpenFormXXII,
  onOpenFormVII,
}: {
  schedule: ScheduleDetail
  formXXIIStatus?: any
  onOpenFormXXII?: () => void
  onOpenFormVII?: () => void
}) {
  const t = useAppTranslation('land_acquisition')
  const { handleFlagChange } = useSpecialLandFlags(schedule, t)
  const hasApprovedFormXXII =
    formXXIIStatus?.exists && (formXXIIStatus?.status === 'APPROVED' || formXXIIStatus?.file)

  return (
    <div className="space-y-6">
      {/* 1. Complete Sealed Dossier Package Download */}
      <SectionCard
        title={t('forms.dossier_title', 'Statutory Dossier Package')}
        icon={FileArchive}
        description={t(
          'forms.dossier_desc',
          'Download the complete certified statutory docket archive (.zip) containing all verified schedules, abstracts, and affidavits.'
        )}
      >
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 p-4 rounded-xl border border-border/60 bg-muted/20">
          <div className="space-y-1">
            <p className="text-xs font-semibold text-foreground">
              {t('forms.dossier_package_name', 'Sealed Land Acquisition Dossier Docket')}
            </p>
            <p className="text-xs text-muted-foreground">
              {t(
                'forms.dossier_package_sub',
                'Pre-packaged cryptographic zip containing Annexures A/B/C, Form-XVI, and gazette references.'
              )}
            </p>
          </div>
          <DownloadDossierButton
            entityType={CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE}
            entityId={schedule.id}
            scheduleCodeOrRef={schedule.schedule_code}
            state={schedule.state}
            variant="default"
            size="sm"
            className="shrink-0 bg-brand hover:bg-brand/90 text-white"
          />
        </div>
      </SectionCard>

      {/* Special Land Classification Flags (Fallback for Auto-Detection) */}
      <SectionCard
        title={t('forms.special_land_title', 'Special Land Classification')}
        icon={AlertCircle}
        description={t('forms.special_land_desc', 'Flags for special land categories affecting Form-XXII deviation approval. Auto-detected from plot land types; override if detection missed any.')}
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <SpecialLandFlagToggle
            label={t('flags.debottar', 'Debottar Land')}
            key="has_debottar_land"
            value={Boolean(schedule.has_debottar_land)}
            onChange={(val) => handleFlagChange('has_debottar_land', val)}
            helpText={t('flags.debottar_help', 'Land dedicated to religious/charitable purposes')}
          />
          <SpecialLandFlagToggle
            label={t('flags.tribal', 'Tribal Land')}
            key="has_tribal_land"
            value={Boolean(schedule.has_tribal_land)}
            onChange={(val) => handleFlagChange('has_tribal_land', val)}
            helpText={t('flags.tribal_help', 'Land under tribal protection (Scheduled Areas)')}
          />
          <SpecialLandFlagToggle
            label={t('flags.forest', 'Forest Land')}
            key="has_forest_land"
            value={Boolean(schedule.has_forest_land)}
            onChange={(val) => handleFlagChange('has_forest_land', val)}
            helpText={t('flags.forest_help', 'Forest land requiring forest clearance (NPV/CA)')}
          />
          <SpecialLandFlagToggle
            label={t('flags.disputed', 'Disputed Land')}
            key="has_disputed_land"
            value={Boolean(schedule.has_disputed_land)}
            onChange={(val) => handleFlagChange('has_disputed_land', val)}
            helpText={t('flags.disputed_help', 'Land under litigation or boundary dispute')}
          />
          <SpecialLandFlagToggle
            label={t('flags.formal_negotiation', 'Formal Negotiation')}
            key="has_formal_negotiation"
            value={Boolean(schedule.has_formal_negotiation)}
            onChange={(val) => handleFlagChange('has_formal_negotiation', val)}
            helpText={t('flags.negotiation_help', 'Formal negotiation with landowners initiated')}
          />
        </div>
        <div className="pt-2 text-xs text-muted-foreground">
          {t('flags.auto_detect_note', 'Auto-detected from plot land types on plot add. Override if any flag was missed.')}
        </div>
      </SectionCard>

      {/* 2. Board Deviation Status (Form-XXII) */}
      <SectionCard
        title={t('detail.board_deviation_title', 'Board Deviation Approvals (Form-XXII)')}
        icon={CheckCircle2}
        description={t(
          'detail.board_deviation_desc',
          'Approved revised limits and statutory sanctions for proposals exceeding project baseline thresholds.'
        )}
      >
        {hasApprovedFormXXII ? (
          <div className="space-y-4">
            {formXXIIStatus.project_limits && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="rounded-lg border border-success bg-success-soft/50 p-3 dark:bg-success-soft/20 dark:border-success">
                  <p className="text-xs font-bold uppercase tracking-wider text-success-soft-foreground">
                    {t('detail.revised_land_limit', 'Revised Land Limit')}
                  </p>
                  <p className="mt-1 text-sm font-semibold text-success-soft-foreground">
                    {Number(formXXIIStatus.project_limits.total_land_limit_acres).toLocaleString('en-IN', {
                      maximumFractionDigits: 4,
                    })}{' '}
                    Ac
                  </p>
                </div>
                <div className="rounded-lg border border-success bg-success-soft/50 p-3 dark:bg-success-soft/20 dark:border-success">
                  <p className="text-xs font-bold uppercase tracking-wider text-success-soft-foreground">
                    {t('detail.revised_budget_ceiling', 'Revised Budget Ceiling')}
                  </p>
                  <p className="mt-1 text-sm font-semibold text-success-soft-foreground">
                    ₹{' '}
                    {Number(formXXIIStatus.project_limits.total_budget_ceiling).toLocaleString('en-IN', {
                      maximumFractionDigits: 2,
                    })}
                  </p>
                </div>
                <div className="rounded-lg border border-success bg-success-soft/50 p-3 dark:bg-success-soft/20 dark:border-success">
                  <p className="text-xs font-bold uppercase tracking-wider text-success-soft-foreground">
                    {t('detail.revised_employment_quota', 'Revised Employment Quota')}
                  </p>
                  <p className="mt-1 text-sm font-semibold text-success-soft-foreground">
                    {t('detail.persons', {
                      count: formXXIIStatus.project_limits.total_employment_quota.toLocaleString('en-IN'),
                    })}
                  </p>
                </div>
              </div>
            )}

            {formXXIIStatus.file && (
              <div className="flex items-center justify-between gap-3 rounded-lg border border-border p-3 bg-muted/20 flex-wrap">
                <div className="flex items-center gap-2.5 min-w-0">
                  <Layers className="h-4 w-4 shrink-0 text-success" />
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-foreground truncate">
                      {formXXIIStatus.file.original_name}
                    </p>
                    {formXXIIStatus.file.attached_at && (
                      <p className="text-xs text-muted-foreground">
                        {t('detail.uploaded_at', {
                          date: new Date(formXXIIStatus.file.attached_at).toLocaleString('en-IN', {
                            dateStyle: 'medium',
                            timeStyle: 'short',
                          }),
                        })}
                      </p>
                    )}
                  </div>
                </div>
                <Button variant="outline" size="sm" asChild className="shrink-0 bg-background text-xs">
                  <a href={`/api/files/${formXXIIStatus.file.file_id}/download`} target="_blank" rel="noreferrer">
                    {t('detail.download_pdf', 'Download PDF')}
                  </a>
                </Button>
              </div>
            )}
          </div>
        ) : (
          <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 p-4 rounded-xl border border-dashed border-border bg-muted/20">
            <div className="space-y-1">
              <p className="text-xs font-semibold text-foreground">
                {t('forms.form_xxii_workspace_title', 'Form-XXII Board Deviation Workspace')}
              </p>
              <p className="text-xs text-muted-foreground">
                {schedule.state === 'LimitBreached'
                  ? t(
                      'forms.form_xxii_breached_desc',
                      'Limits breached. Open workspace to generate and sign Form-XXII deviation docket.'
                    )
                  : t(
                      'forms.form_xxii_normal_desc',
                      'Launch the Form-XXII interactive document engine workspace for review or advance draft.'
                    )}
              </p>
            </div>
            {onOpenFormXXII && (
              <Button
                variant={schedule.state === 'LimitBreached' ? 'destructive' : 'outline'}
                size="sm"
                onClick={onOpenFormXXII}
                className="shrink-0 text-xs font-semibold gap-1.5"
              >
                <Layers className="h-3.5 w-3.5" />
                {formXXIIStatus?.exists
                  ? t('detail.view_xxii', 'View Form-XXII')
                  : t('detail.generate_xxii', 'Generate Form-XXII')}
              </Button>
            )}
          </div>
        )}
      </SectionCard>

      {/* 3. Cross-Colliery Boundary Reconciliation (Form-VII) */}
      <SectionCard
        title={t('detail.form_vii_title', 'Form-VII — Cross-Colliery Boundary Reconciliation')}
        icon={PenTool}
        description={t(
          'detail.form_vii_desc',
          'Statutory certificate and plot-wise reconciliation with adjacent colliery or Area.'
        )}
      >
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 p-4 rounded-xl border border-border/60 bg-muted/20">
          <div className="space-y-1">
            <p className="text-xs font-semibold text-foreground">
              {t('forms.form_vii_workspace_title', 'Form-VII Interactive Document Workspace')}
            </p>
            <p className="text-xs text-muted-foreground">
              {t(
                'forms.form_vii_workspace_desc',
                'Generate, review, and e-sign the joint boundary reconciliation docket for adjacent colliery concurrence.'
              )}
            </p>
          </div>
          {onOpenFormVII && (
            <Button
              variant="default"
              size="sm"
              onClick={onOpenFormVII}
              className="shrink-0 bg-brand hover:bg-brand/90 text-white text-xs font-semibold gap-1.5"
            >
              <PenTool className="h-3.5 w-3.5" />
              {t('detail.open_form_vii', 'Generate & Sign Form-VII')}
            </Button>
          )}
        </div>
      </SectionCard>
    </div>
  )
}

/** Tab 4: Normative Valuation Rates & Project Thresholds */
export function ProposalRatesTab({ schedule }: { schedule: ScheduleDetail }) {
  const t = useAppTranslation('land_acquisition')

  const rateTenancyWithEmp = Number(schedule.rate_tenancy_with_emp || 0)
  const rateTenancyNoEmp = Number(schedule.rate_tenancy_no_emp || 0)
  const rateGovt = Number(schedule.rate_govt_land || 0)
  const rateForest = Number(schedule.rate_forest_land || 0)

  const rateRows: Array<{ labelKey: string; defaultLabel: string; value: number }> = [
    {
      labelKey: 'rates.tenancy_with_emp',
      defaultLabel: 'Tenancy Land (With Employment)',
      value: rateTenancyWithEmp,
    },
    {
      labelKey: 'rates.tenancy_no_emp',
      defaultLabel: 'Tenancy Land (Monetary / No Employment)',
      value: rateTenancyNoEmp,
    },
    { labelKey: 'rates.govt', defaultLabel: 'Government Land (Transfer Norm)', value: rateGovt },
    {
      labelKey: 'rates.forest',
      defaultLabel: 'Forest Land (NPV & Compensatory Afforestation)',
      value: rateForest,
    },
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

      <LimitsTab schedule={schedule} />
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

  const currentStateCode = snapshot?.currentState?.stateCode || schedule.state || 'Drafting'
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
        <TabsTrigger value="forms" className="gap-1.5">
          <FileCheck2 className="h-3.5 w-3.5" />
          <span>{t('tabs.forms', 'Forms')}</span>
        </TabsTrigger>
        <TabsTrigger value="required-forms" className="gap-1.5">
          <FileText className="h-3.5 w-3.5" />
          <span>{t('tabs.required_forms', 'Required Forms')}</span>
        </TabsTrigger>
        <TabsTrigger value="rates" className="gap-1.5">
          <Landmark className="h-3.5 w-3.5" />
          <span>{t('tabs.rates', 'Rates')}</span>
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

      <TabsContent value="forms" className="mt-4 space-y-6">
        <ProposalFormsTab schedule={schedule} />
      </TabsContent>

      <TabsContent value="required-forms" className="mt-4 space-y-6">
        <RequiredFormsPanel
          proposalId={schedule.id}
          currentState={currentStateCode}
          moduleCode={MODULE_CODES.LAND_SCHEDULE}
          userPermissions={user?.permissions || []}
          userRoles={user?.roles || []}
          acqModeId={schedule.acq_mode_id ? Number(schedule.acq_mode_id) : undefined}
          onGenerateForm={(templateCode) => openDocWorkspace(templateCode, 'generate')}
          onSignForm={(instanceId, templateCode) => openDocWorkspace(templateCode, 'sign', instanceId)}
          onViewForm={(instanceId, templateCode) => openDocWorkspace(templateCode, 'view', instanceId)}
        />
      </TabsContent>

      {docWorkspace.isOpen && (
        <DocumentWorkspaceModal
          isOpen={docWorkspace.isOpen}
          onOpenChange={closeDocWorkspace}
          templateCode={docWorkspace.templateCode}
          businessId={schedule.id}
          contextId={docWorkspace.instanceId}
        />
      )}

      <TabsContent value="rates" className="mt-4 space-y-6">
        <ProposalRatesTab schedule={schedule} />
      </TabsContent>

      <TabsContent value="milestones" className="mt-4 space-y-6">
        <MilestonesTab schedule={schedule} />
      </TabsContent>
    </Tabs>
  )
}
