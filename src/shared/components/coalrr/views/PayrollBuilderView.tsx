'use client'

import * as React from 'react'
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { ProcessActionCenter, type AvailableTransition } from '@/shared/components/coalrr/ProcessActionCenter'
import { UnifiedWorkflowTimeline, type StageStep } from '@/shared/components/coalrr/UnifiedWorkflowTimeline'
import { ApprovalPanel, type ReviewTaskView } from '@/shared/components/coalrr/ApprovalPanel'
import { LimitCheckPanel, type LimitDetails } from '@/shared/components/coalrr/LimitCheckPanel'
import { StateBadge } from '@/shared/components/coalrr/StateBadge'
import { SectionSkeleton } from '@/shared/components/coalrr/SectionSkeleton'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/shared/components/ui/tabs'
import { Button } from '@/shared/components/ui/button'
import { BackButton } from '@/shared/components/ui/back-button'
import { Badge } from '@/shared/components/ui/badge'
import { Card, CardHeader, CardTitle, CardContent, CardDescription } from '@/shared/components/ui/card'
import { MODULE_CODES, CHECKABLE_ENTITY_TYPES } from '@/core/config/module-codes.config'
import { DownloadDossierButton } from '@/shared/components/coalrr/dossier/DownloadDossierButton'
import { ManualMilestonePanel, type Milestone } from '@/shared/components/coalrr/ManualMilestonePanel'
import { formatINR, formatNumber } from '@/lib/utils/formatters'
import { useUiState } from '@/providers/UiStateProvider'
import { routes } from '@/lib/url/UrlService'
import { toast } from 'sonner'
import {
  Plus,
  Award,
  FileSpreadsheet,
  ShieldCheck,
  Scale,
  Layers,
  Clock,
  Sparkles,
  CheckCircle2,
  AlertTriangle,
} from 'lucide-react'
import { useAppTranslation } from '@/localization/hooks/useAppTranslation'

import dynamic from 'next/dynamic'

const PayrollOverviewTab = dynamic(
  () => import('@/modules/payrolls/components/tabs/PayrollOverviewTab').then((m) => ({ default: m.PayrollOverviewTab })),
  { loading: () => <SectionSkeleton /> }
)
const PayrollPayeeLinesTab = dynamic(
  () => import('@/modules/payrolls/components/tabs/PayrollPayeeLinesTab').then((m) => ({ default: m.PayrollPayeeLinesTab })),
  { loading: () => <SectionSkeleton /> }
)
const PayrollComplianceTab = dynamic(
  () => import('@/modules/payrolls/components/tabs/PayrollComplianceTab').then((m) => ({ default: m.PayrollComplianceTab })),
  { loading: () => <SectionSkeleton /> }
)
const PayrollValuationsTab = dynamic(
  () => import('@/modules/payrolls/components/tabs/PayrollValuationsTab').then((m) => ({ default: m.PayrollValuationsTab })),
  { loading: () => <SectionSkeleton /> }
)
const PayrollAntiDupTab = dynamic(
  () => import('@/modules/payrolls/components/tabs/PayrollAntiDupTab').then((m) => ({ default: m.PayrollAntiDupTab })),
  { loading: () => <SectionSkeleton /> }
)
const CreatePayrollWizard = dynamic(
  () => import('@/modules/payrolls/components/CreatePayrollWizard').then((m) => ({ default: m.CreatePayrollWizard })),
  { loading: () => <SectionSkeleton /> }
)

interface PayrollLine {
  id: string
  landowner_name?: string
  plot_reference?: string
  plot_no?: string
  khatian_no?: string | null
  own_share_acres?: string | number
  payee_pan_last4?: string | null
  land_value: string | number
  asset_value: string | number
  solatium_amount: string | number
  escalation_amount: string | number
  total_award: string | number
  years_since_notification?: number
  formula_snapshot?: string
  rate_snapshot?: any
  share_reg_id?: string
}

interface PayrollDetail {
  id: string
  payroll_code: string
  proposal_id?: string | null
  project_id: string
  projectName: string
  projectBudgetCeiling: string
  award_no?: string | null
  meta?: string | null
  is_s14_agreed?: boolean
  acq_mode_id?: number | null
  multiplication_factor: string | number
  state: string
  landowner_count: number
  total_award: string | number
  lines: PayrollLine[]
  reviewTasks: Array<{
    id: string
    role: string
    status: string
    decided_by: string | null
    decided_at: string | null
    comment: string | null
    entry_ts: string
  }>
  entry_ts: string
}

const COMPENSATION_PAYROLL_STAGES: (StageStep & { labelKey?: string })[] = [
  { code: 'Drafting', label: 'Drafting', labelKey: 'stage_drafting', status: 'pending', order: 1 },
  { code: 'UnitSubmitted', label: 'Unit Submitted', labelKey: 'stage_unit_submitted', status: 'pending', order: 2 },
  { code: 'AreaVetting', label: 'Area Vetting', labelKey: 'stage_area_vetting', status: 'pending', order: 3 },
  { code: 'HqVetting', label: 'HQ Vetting', labelKey: 'stage_hq_vetting', status: 'pending', order: 4 },
  { code: 'DirectorConsent', label: 'Director Consent', labelKey: 'stage_director_consent', status: 'pending', order: 5 },
  { code: 'CmdSanction', label: 'CMD Sanction', labelKey: 'stage_cmd_sanction', status: 'pending', order: 6 },
  { code: 'AwardPublished', label: 'Award Published', labelKey: 'stage_award_published', status: 'pending', order: 7 },
]

const STAGE_ORDER: Record<string, number> = {
  Drafting: 1,
  UnitSubmitted: 2,
  AreaVetting: 3,
  HqVetting: 4,
  DirectorConsent: 5,
  CmdSanction: 6,
  AwardPublished: 7,
  Rejected: 99,
}

const TRANSITIONS_BY_STATE: Record<string, (AvailableTransition & { labelKey?: string })[]> = {
  Drafting: [
    { name: 'submit_unit', label: 'Submit for Unit Sign-off', labelKey: 'tr_submit_unit', role: 'unit_office' },
  ],
  UnitSubmitted: [
    { name: 'forward_area', label: 'Forward for Area Vetting', labelKey: 'tr_forward_area', role: 'area_office' },
  ],
  AreaVetting: [
    { name: 'forward_hq', label: 'Submit for HQ Clearances', labelKey: 'tr_forward_hq', role: 'area_office' },
  ],
  HqVetting: [
    { name: 'submit_directors', label: 'Forward to Directors', labelKey: 'tr_submit_directors', role: 'gm_finance' },
  ],
  DirectorConsent: [
    { name: 'submit_cmd', label: 'Submit to CMD for Sanction', labelKey: 'tr_submit_cmd', role: 'director' },
  ],
  CmdSanction: [
    { name: 'publish_award', label: 'Publish Award & Open 60-Day Claim Window', labelKey: 'tr_publish_award', role: 'cmd' },
  ],
}

async function fetchPayroll(id: string): Promise<PayrollDetail> {
  const r = await fetch(`/api/payrolls/${id}`)
  if (!r.ok) throw new Error('Failed to load compensation payroll')
  return r.json()
}

async function fetchPayrolls(): Promise<Array<{ id: string; payroll_code: string; state: string; total_award: string; landowner_count: number }>> {
  const r = await fetch('/api/payrolls')
  if (!r.ok) throw new Error('Failed to load payrolls')
  return r.json()
}

export function PayrollBuilderView() {
  const t = useAppTranslation('payroll_builder')
  const qc = useQueryClient()
  const router = useRouter()
  const { selectedPayrollId, selectPayroll, actorRole, setActorRole } = useUiState()
  const [isWizardOpen, setIsWizardOpen] = useState(false)
  const [activeTab, setActiveTab] = useState('overview')

  const { data: payrollList, isLoading: listLoading } = useQuery({
    queryKey: ['payrolls'],
    queryFn: fetchPayrolls,
  })

  const { data: payroll, isLoading: payrollLoading } = useQuery({
    queryKey: ['payroll', selectedPayrollId],
    queryFn: () => fetchPayroll(selectedPayrollId!),
    enabled: !!selectedPayrollId,
  })

  // ── LIVE project limits (M4 review fix H8) ──
  // Same canonical sources the creation wizard uses: the proposal-limit engine
  // when the batch is proposal-linked, else the project-limit endpoint. The
  // sidebar must never render simulated statutory limits.
  const limitsProjectId = payroll?.project_id
  const limitsProposalId = payroll?.proposal_id ?? null

  const limitsQuery = useQuery({
    queryKey: ['payroll-limits', limitsProjectId, limitsProposalId],
    enabled: !!limitsProjectId,
    retry: false,
    queryFn: async (): Promise<LimitDetails> => {
      if (limitsProposalId) {
        // Proposal-linked batch: canonical proposal-limit engine (area / budget /
        // employment computed against live project totals).
        const res = await fetch(`/api/proposals/${limitsProposalId}/limits`)
        if (!res.ok) throw new Error('proposal limit check unavailable')
        const data = await res.json()
        if (!data?.details) throw new Error('proposal limit details missing')
        return data.details as LimitDetails
      }
      // Standalone batch: live project ceilings (area is proposal-scoped and
      // therefore not applicable to standalone compensation batches).
      const res = await fetch(`/api/projects/${encodeURIComponent(limitsProjectId!)}/limits`)
      if (!res.ok) throw new Error('project limit check unavailable')
      const data = await res.json()
      const l = data?.limits
      if (!l) throw new Error('project limit payload missing')
      return {
        area: {
          project_limit_acres: Number(l.area?.approved_acres ?? 0),
          other_proposals_acres: 0,
          this_proposal_acres: 0,
          total_acres: Number(l.area?.used_acres ?? 0),
          is_breached: Boolean(l.area?.is_breached),
        },
        budget: {
          project_ceiling_inr: Number(l.budget?.ceiling_inr ?? 0),
          estimated_total_inr: Number(l.budget?.used_est_inr ?? 0),
          this_proposal_est_inr: 0,
          is_breached: Boolean(l.budget?.is_breached),
        },
        employment: {
          project_quota: Number(l.employment?.quota ?? 0),
          estimated_total_jobs: Number(l.employment?.used_est ?? 0),
          this_proposal_est_jobs: 0,
          is_breached: Boolean(l.employment?.is_breached),
        },
      }
    },
  })
  const limitDetails: LimitDetails | null = limitsQuery.data ?? null
  const limitsLoading = limitsQuery.isPending && limitsQuery.isEnabled !== false && !!limitsProjectId

  // Workflow Transition Mutation
  const transition = useMutation({
    mutationFn: async (transitionName: string) => {
      if (!payroll) return
      const r = await fetch('/api/workflow/transition', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          moduleCode: MODULE_CODES.COMPENSATION_PAYROLL,
          entityType: CHECKABLE_ENTITY_TYPES.COMPENSATION_PAYROLL,
          entityId: payroll.id,
          transition: transitionName,
          role: actorRole,
        }),
      })
      const data = await r.json()
      if (!r.ok || (!data.ok && !data.success)) throw new Error(data.reason || data.error || 'Transition failed')
      return data
    },
    onSuccess: (data) => {
      toast.success(t('transitioned_to', { state: data.newStatusLabel || 'Next Stage' }), {
        description: data.spawnedTasks?.length ? t('spawned_tasks', { count: data.spawnedTasks.length }) : undefined,
      })
      qc.invalidateQueries({ queryKey: ['payroll', selectedPayrollId] })
      qc.invalidateQueries({ queryKey: ['payrolls'] })
    },
    onError: (e: Error) => {
      toast.error(t('transition_blocked_title', 'Workflow Transition Blocked'), { description: e.message })
    },
  })

  // Award Publication Mutation
  const publishAward = useMutation({
    mutationFn: async () => {
      if (!payroll) return
      const r = await fetch(`/api/payrolls/${payroll.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'publish_award',
          published_by: actorRole || 'CMD_ECL',
          village_pasting_confirmed: true,
        }),
      })
      const data = await r.json()
      if (!r.ok) throw new Error(data.error || 'Failed to publish award')
      return data
    },
    onSuccess: (data) => {
      toast.success(t('award_published', 'Award Published Successfully'), {
        description: t('award_published_desc', { award_no: data.award_no }, 'Permanent Award No: {award_no}'),
      })
      qc.invalidateQueries({ queryKey: ['payroll', selectedPayrollId] })
      qc.invalidateQueries({ queryKey: ['payrolls'] })
    },
    onError: (e: Error) => {
      toast.error(t('publication_failed', 'Publication Failed'), { description: e.message })
    },
  })

  // Milestones Query & Mutation
  const { data: milestones = [], refetch: refetchMilestones } = useQuery<Milestone[]>({
    queryKey: ['milestones', CHECKABLE_ENTITY_TYPES.COMPENSATION_PAYROLL, selectedPayrollId],
    queryFn: async () => {
      const res = await fetch(`/api/milestones/${CHECKABLE_ENTITY_TYPES.COMPENSATION_PAYROLL}/${selectedPayrollId}`)
      if (!res.ok) return []
      return res.json()
    },
    enabled: Boolean(selectedPayrollId),
  })

  const addMilestone = useMutation({
    mutationFn: async (data: any) => {
      if (!payroll) return
      const res = await fetch(`/api/milestones/${CHECKABLE_ENTITY_TYPES.COMPENSATION_PAYROLL}/${payroll.id}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
      })
      if (!res.ok) {
        const err = await res.json().catch(() => ({}))
        throw new Error(err.message || 'Failed to record milestone')
      }
      return res.json()
    },
    onSuccess: () => {
      toast.success('Statutory milestone recorded successfully')
      refetchMilestones()
      qc.invalidateQueries({ queryKey: ['payroll', selectedPayrollId] })
      qc.invalidateQueries({ queryKey: ['workflow-header'] })
    },
    onError: (e: any) => toast.error('Failed to record milestone', { description: e.message }),
  })

  // When no payroll is selected, render list view
  if (!selectedPayrollId || !payroll) {
    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="text-2xl font-bold tracking-tight">{t('view_title', 'Land Compensation Payrolls')}</h2>
            <p className="text-sm text-muted-foreground">
              {t('view_subtitle', 'Statutory batch compensation management under RFCTLARR 2013 & CBA Act 1957.')}
            </p>
          </div>
          <Button onClick={() => setIsWizardOpen(true)}>
            <Plus className="mr-2 h-4 w-4" />
            {t('view_init_batch', 'Initialize Payroll Batch')}
          </Button>
        </div>

        {listLoading ? (
          <SectionSkeleton title={t('view_loading', 'Loading compensation payroll batches...')} />
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {payrollList?.map((p) => (
              <button
                key={p.id}
                onClick={() => {
                  selectPayroll(p.id)
                  router.push(routes.payroll.list())
                }}
                className="rounded-xl border border-border/70 bg-card p-5 text-left transition-all hover:border-brand-ring hover:shadow-md group"
              >
                <div className="flex items-center justify-between">
                  <span className="font-mono text-sm font-semibold text-foreground group-hover:text-success-soft-foreground">
                    {p.payroll_code}
                  </span>
                  <StateBadge state={p.state} />
                </div>
                <p className="mt-3 text-xs text-muted-foreground font-medium">
                  {t('view_registered_payees', { count: p.landowner_count }, '{count} Registered Payees')}
                </p>
                <p className="mt-1 text-xl font-bold tabular-nums text-foreground">
                  {formatINR(p.total_award)}
                </p>
              </button>
            ))}
          </div>
        )}

        <CreatePayrollWizard
          open={isWizardOpen}
          onOpenChange={setIsWizardOpen}
          onSuccess={(id) => {
            selectPayroll(id)
            qc.invalidateQueries({ queryKey: ['payrolls'] })
          }}
        />
      </div>
    )
  }

  // Parse review tasks for ApprovalPanel
  const reviewTasks: ReviewTaskView[] = (payroll.reviewTasks || []).map((r) => ({
    role: r.role,
    status: r.status as 'pending' | 'approved' | 'rejected',
    decidedBy: r.decided_by || undefined,
    decidedAt: r.decided_at || undefined,
    comment: r.comment || undefined,
  }))

  // Available transitions (labels localized via the seeded payroll_builder namespace)
  const currentTransitions = (TRANSITIONS_BY_STATE[payroll.state] || []).map((tr) => ({
    ...tr,
    label: t(tr.labelKey!, tr.label),
  }))

  // Dynamic Stage Steps with completed/current status
  const currentOrder = STAGE_ORDER[payroll.state] || 1
  const stageSteps: StageStep[] = COMPENSATION_PAYROLL_STAGES.map((s) => ({
    ...s,
    label: t(s.labelKey!, s.label),
    status:
      s.order! < currentOrder
        ? 'done'
        : s.code === payroll.state
        ? 'current'
        : 'pending',
  }))

  return (
    <div className="space-y-6">
      {/* Top Breadcrumb & Selector Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <BackButton
            variant="outline"
            size="sm"
            onClick={() => {
              selectPayroll(null)
              router.push(routes.payroll.list())
            }}
            className="h-8 text-xs border-dashed gap-1"
          >
            {t('view_back_to_batches', 'Back to Batches')}
          </BackButton>
          <div className="h-4 w-[1px] bg-border mx-1" />
          <span className="font-mono text-sm font-semibold">{payroll.payroll_code}</span>
          <StateBadge state={payroll.state} size="sm" />
          {payroll.award_no && (
            <Badge variant="outline" className="border-info bg-info-soft text-info-soft-foreground dark:bg-info-soft dark:text-info-soft-foreground font-mono text-xs">
              {t('view_award', { award_no: payroll.award_no }, 'Award: {award_no}')}
            </Badge>
          )}
        </div>

        <div className="flex items-center gap-2">
          <DownloadDossierButton
            entityType={CHECKABLE_ENTITY_TYPES.COMPENSATION_PAYROLL}
            entityId={payroll.id}
            scheduleCodeOrRef={payroll.payroll_code}
            state={payroll.state}
            variant="outline"
            size="sm"
            className="h-9 text-xs"
          />
          <Button
            size="sm"
            onClick={() => setIsWizardOpen(true)}
            className="h-9 text-xs"
          >
            <Plus className="mr-1.5 h-3.5 w-3.5" />
            {t('view_new_batch', 'New Batch')}
          </Button>
        </div>
      </div>

      {/* TOP COMMAND CENTER: ProcessActionCenter */}
      <ProcessActionCenter
        entityId={payroll.id}
        entityCode={payroll.payroll_code}
        entityTypeLabel={t('view_entity_type', 'Compensation Payroll')}
        currentStage={payroll.state}
        userRole={actorRole}
        availableTransitions={currentTransitions}
        onAction={(tName) => transition.mutate(tName)}
      />

      {/* 12-COLUMN ENTERPRISE WORKSPACE */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* LEFT 8 COLUMNS: TABBED WORKSPACE */}
        <div className="lg:col-span-8 space-y-4">
          <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
            <TabsList className="flex w-full overflow-x-auto sm:grid sm:grid-cols-6 sm:h-10 p-1">
              <TabsTrigger value="overview" className="text-xs font-semibold">
                {t('tab_overview', 'Overview')}
              </TabsTrigger>
              <TabsTrigger value="payees" className="text-xs font-semibold">
                {t('tab_payees', { count: payroll.landowner_count }, 'Payees ({count})')}
              </TabsTrigger>
              <TabsTrigger value="compliance" className="text-xs font-semibold">
                {t('tab_compliance', 'Compliance')}
              </TabsTrigger>
              <TabsTrigger value="valuations" className="text-xs font-semibold">
                {t('tab_valuations', 'Valuations')}
              </TabsTrigger>
              <TabsTrigger value="antidup" className="text-xs font-semibold">
                {t('tab_antidup', 'Anti-Dup (CL-1.1)')}
              </TabsTrigger>
              <TabsTrigger value="milestones" className="text-xs font-semibold">
                Milestones & Sanctions
              </TabsTrigger>
            </TabsList>

            <TabsContent value="overview" className="mt-4 animate-in fade-in-50 duration-200">
              <PayrollOverviewTab payroll={payroll} />
            </TabsContent>

            <TabsContent value="payees" className="mt-4 animate-in fade-in-50 duration-200">
              <PayrollPayeeLinesTab payroll={payroll} />
            </TabsContent>

            <TabsContent value="compliance" className="mt-4 animate-in fade-in-50 duration-200">
              <PayrollComplianceTab payroll={payroll} />
            </TabsContent>

            <TabsContent value="valuations" className="mt-4 animate-in fade-in-50 duration-200">
              <PayrollValuationsTab payroll={payroll} />
            </TabsContent>

            <TabsContent value="antidup" className="mt-4 animate-in fade-in-50 duration-200">
              <PayrollAntiDupTab payroll={payroll} />
            </TabsContent>

            <TabsContent value="milestones" className="mt-4 animate-in fade-in-50 duration-200">
              <Card className="border-border">
                <CardHeader className="pb-3">
                  <CardTitle className="text-sm font-semibold flex items-center gap-2">
                    <CheckCircle2 className="h-4 w-4 text-primary" />
                    Statutory Milestones & Apex Sanctions
                  </CardTitle>
                  <CardDescription className="text-xs">
                    Record CMD Sanction Orders and track apex administrative progression for this compensation batch.
                  </CardDescription>
                </CardHeader>
                <CardContent>
                  <ManualMilestonePanel
                    entityType={CHECKABLE_ENTITY_TYPES.COMPENSATION_PAYROLL}
                    entityId={payroll.id}
                    milestones={milestones}
                    readOnly={false}
                    onAddSubmit={async (m) => {
                      await addMilestone.mutateAsync(m)
                    }}
                  />
                </CardContent>
              </Card>
            </TabsContent>
          </Tabs>
        </div>

        {/* RIGHT 4 COLUMNS: STICKY SIDEBAR */}
        <div className="lg:col-span-4 space-y-6">
          {/* Active Actor Role Selector */}
          <Card className="border-border bg-card shadow-sm">
            <CardHeader className="pb-2">
              <CardTitle className="text-xs font-semibold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                <ShieldCheck className="h-4 w-4 text-primary" />
                {t('actor_perspective', 'Active Actor Perspective')}
              </CardTitle>
            </CardHeader>
            <CardContent>
              <select
                value={actorRole}
                onChange={(e) => setActorRole(e.target.value)}
                className="h-9 w-full rounded-md border border-border bg-background px-3 text-xs font-medium"
              >
                <option value="unit_office">{t('role_opt_unit_office', 'Unit Office / Surveyor')}</option>
                <option value="area_office">{t('role_opt_area_office', 'Area Land Officer / AGM')}</option>
                <option value="gm_planning">{t('role_opt_gm_planning', 'GM (Planning)')}</option>
                <option value="gm_finance">{t('role_opt_gm_finance', 'GM (Finance)')}</option>
              </select>
            </CardContent>
          </Card>

          {/* Award Publication Banner (when in CmdSanction state) */}
          {payroll.state === 'CmdSanction' && (
            <Card className="border-warning bg-warning-soft/70 dark:bg-warning-soft dark:border-warning shadow-sm">
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-bold text-warning-soft-foreground dark:text-warning-soft-foreground flex items-center gap-1.5">
                  <Award className="h-4 w-4 text-warning" />
                  {t('cmd_sanction_granted', 'CMD Sanction Granted')}
                </CardTitle>
                <CardDescription className="text-xs text-warning/90 dark:text-brand-soft-foreground">
                  {t('cmd_sanction_desc', 'Issue official Gazette award number and launch 60-day public objection / payout window.')}
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-2">
                <DownloadDossierButton
                  entityType={CHECKABLE_ENTITY_TYPES.COMPENSATION_PAYROLL}
                  entityId={payroll.id}
                  scheduleCodeOrRef={payroll.payroll_code}
                  state={payroll.state}
                  variant="outline"
                  size="sm"
                  className="w-full h-8 text-xs bg-white/80 dark:bg-card"
                />
                <Button
                  className="w-full bg-brand hover:bg-brand/90 text-white text-xs h-9"
                  disabled={publishAward.isPending}
                  onClick={() => publishAward.mutate()}
                >
                  {publishAward.isPending ? t('publishing_award', 'Publishing Award...') : t('issue_award', 'Issue Award & Open Claim Window')}
                </Button>
              </CardContent>
            </Card>
          )}

          {/* Award Published Terminal Card (when in AwardPublished state) */}
          {payroll.state === 'AwardPublished' && (
            <AwardPublishedTerminalCard payroll={payroll} />
          )}

          {/* Workflow Transitions & Approval Panel */}
          <ApprovalPanel
            currentState={payroll.state}
            reviewTasks={reviewTasks}
            availableTransitions={currentTransitions}
            actorRole={actorRole}
            onAction={(tName) => transition.mutate(tName)}
          />

          {/* Unified Timeline & Audit Trail */}
          <UnifiedWorkflowTimeline
            moduleCode={MODULE_CODES.COMPENSATION_PAYROLL}
            entityId={payroll.id}
            entityType={CHECKABLE_ENTITY_TYPES.COMPENSATION_PAYROLL}
            userRole={actorRole}
            stages={stageSteps}
          />

          {/* Project Limits & Budget Ceilings — LIVE from the limit engine */}
          {limitsLoading ? (
            <Card>
              <CardContent className="py-6 text-center text-xs text-muted-foreground">
                {t('limits_checking', 'Checking live project limits (area, budget ceiling, employment quota)...')}
              </CardContent>
            </Card>
          ) : limitDetails ? (
            <LimitCheckPanel limits={limitDetails} />
          ) : (
            <Card className="border-warning bg-warning-soft/70 dark:bg-warning-soft dark:border-warning">
              <CardHeader className="pb-2">
                <CardTitle className="text-xs font-semibold text-warning-soft-foreground dark:text-warning-soft-foreground flex items-center gap-1.5">
                  <AlertTriangle className="h-4 w-4 text-warning" />
                  {t('limits_unavailable', 'Limit check unavailable')}
                </CardTitle>
                <CardDescription className="text-xs text-warning/90 dark:text-brand-soft-foreground">
                  {t('limits_unavailable_desc', 'Live project limits could not be loaded. Verify the project reference and proposal linkage — do not proceed on assumed limits.')}
                </CardDescription>
              </CardHeader>
            </Card>
          )}
        </div>
      </div>

      {/* Creation Wizard */}
      <CreatePayrollWizard
        open={isWizardOpen}
        onOpenChange={setIsWizardOpen}
        onSuccess={(id) => {
          selectPayroll(id)
          qc.invalidateQueries({ queryKey: ['payrolls'] })
        }}
      />
    </div>
  )
}

function AwardPublishedTerminalCard({ payroll }: { payroll: PayrollDetail }) {
  const t = useAppTranslation('payroll_builder')
  let metaObj: any = {}
  try {
    metaObj = payroll.meta ? (typeof payroll.meta === 'string' ? JSON.parse(payroll.meta) : payroll.meta) : {}
  } catch {
    metaObj = {}
  }

  const pub = metaObj.award_publication || {}
  const expiresAt = pub.claim_window_expires_at ? new Date(pub.claim_window_expires_at).getTime() : null
  const now = Date.now()
  const daysRemaining = expiresAt ? Math.max(0, Math.ceil((expiresAt - now) / (1000 * 60 * 60 * 24))) : 0
  const isWindowExpired = expiresAt ? now >= expiresAt : false

  const unbankedCount = (payroll.lines || []).filter((l) => !l.payee_pan_last4).length

  return (
    <Card className="border-success bg-success-soft/70 dark:bg-success-soft dark:border-success-solid shadow-md">
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between">
          <Badge className="bg-brand hover:bg-brand/90 text-white font-mono text-xs">
            {t('terminal_card.award_published', 'Award Published')}
          </Badge>
          <span className="font-mono text-xs font-bold text-success-soft-foreground dark:text-success-soft-foreground">
            {payroll.award_no || t('terminal_card.permanent_award', 'Permanent Award')}
          </span>
        </div>
        <CardTitle className="text-sm font-bold text-success-soft-foreground900 dark:text-success-soft-foreground100 flex items-center gap-1.5 mt-2">
          <Award className="h-4 w-4 text-success" />
          {t('terminal_card.statutory_award_finalized', 'Statutory Award Finalized')}
        </CardTitle>
        <CardDescription className="text-xs text-success-soft-foreground/90 dark:text-success-soft-foreground">
          {t('terminal_card.gazette_published_desc', 'Gazette notification published. Public claim & objection period active under Coal Bearing Areas Act / RFCTLARR.')}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {/* Countdown Clock */}
        <div className="rounded-lg border border-success/80 bg-background/80 p-3 flex items-center gap-3">
          <Clock className={`h-5 w-5 ${isWindowExpired ? 'text-destructive' : 'text-success animate-pulse'}`} />
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              {t('terminal_card.claim_window_title', '60-Day Statutory Claim Window')}
            </p>
            <p className="text-sm font-bold tabular-nums text-foreground">
              {isWindowExpired
                ? t('terminal_card.claim_window_closed', 'Claim Window Closed (Tribunal Deposit Pending)')
                : t('terminal_card.days_remaining', { days: daysRemaining }, `${daysRemaining} Days Remaining`)}
            </p>
          </div>
        </div>

        {/* Unbanked / Missing PAN Payee Warning */}
        {unbankedCount > 0 && (
          <div className="rounded-lg border border-warning bg-warning-soft/80 dark:bg-warning-soft/40 p-2.5 flex items-start gap-2">
            <AlertTriangle className="h-4 w-4 text-warning shrink-0 mt-0.5" />
            <p className="text-xs text-warning-soft-foreground dark:text-warning-soft-foreground">
              {t('terminal_card.unbanked_warning', { count: unbankedCount }, `${unbankedCount} payee(s) have unverified PAN/bank accounts. Claims must be submitted before window expiry to prevent automatic tribunal deposit.`)}
            </p>
          </div>
        )}

        {/* Action triggers */}
        <div className="space-y-2 pt-1">
          <Button
            size="sm"
            variant="outline"
            className="w-full text-xs h-8 border-success dark:border-success hover:bg-success-soft/50 dark:hover:bg-success-soft900/50"
            onClick={() => {
              window.open(`/api/payrolls/${encodeURIComponent(payroll.id)}/export?doc=award-schedule`, '_blank')
            }}
          >
            {t('terminal_card.export_award_schedule', 'Export Award Schedule (PDF)')}
          </Button>
          <Button
            size="sm"
            variant="outline"
            className="w-full text-xs h-8 border-success dark:border-success hover:bg-success-soft/50 dark:hover:bg-success-soft900/50"
            onClick={() => {
              window.open(`/api/payrolls/${encodeURIComponent(payroll.id)}/export?doc=form-xi`, '_blank')
            }}
          >
            {t('terminal_card.print_form_xi', 'Print Form-XI Public Notice')}
          </Button>
        </div>
      </CardContent>
    </Card>
  )
}

export default PayrollBuilderView
