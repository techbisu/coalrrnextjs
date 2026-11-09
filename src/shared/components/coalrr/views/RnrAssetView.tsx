'use client'

import * as React from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import {
  SectionCard,
  StateBadge,
  ApprovalPanel,
  DataTable,
  ProcessActionCenter,
  UnifiedWorkflowTimeline,
  ManualMilestonePanel,
  DownloadDossierButton,
} from '@/shared/components/coalrr'
import type { Milestone } from '@/shared/components/coalrr'
import type { Column, AvailableTransition, ReviewTaskView, StageStep, StateMeta } from '@/shared/components/coalrr'
import { GenericWorkflowActionCenter, UnifiedRoutingActionDialog } from '@/shared/components/coalrr/workflow'
import { GenericChecklistWorkspace } from '@/core/checklist/components/GenericChecklistWorkspace'
import { formatINR, formatNumber, maskPan } from '@/lib/utils/formatters'
import { routes } from '@/lib/url/UrlService'
import { MODULE_CODES, CHECKABLE_ENTITY_TYPES, WORKFLOW_CODES } from '@/core/config/module-codes.config'
import { rnrConfig } from '@/core/config/rnr.config'
import { Button } from '@/shared/components/ui/button'
import { Input } from '@/shared/components/ui/input'
import { Label } from '@/shared/components/ui/label'
import { Badge } from '@/shared/components/ui/badge'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/shared/components/ui/tabs'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/shared/components/ui/select'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription } from '@/shared/components/ui/dialog'
import { Separator } from '@/shared/components/ui/separator'
import { Checkbox } from '@/shared/components/ui/checkbox'
import { toast } from 'sonner'
import {
  Home, Plus, CheckCircle2, AlertCircle, Loader2, FileText, Shield,
  Building, ArrowRight, Eye, Sparkles, Award, Globe, Newspaper,
  CheckSquare, HelpCircle, FileCheck, Layers
} from 'lucide-react'

// ─── 7-Stage Enterprise Spine (M37) ──────────────────────────────────────────
export const RNR_ORDERED_STAGES = [
  'Drafting',
  'UnitSubmitted',
  'AreaVetting',
  'HqVetting',
  'DirectorConsent',
  'CmdSanction',
  'RnRAwardApproved',
] as const

export const RNR_STATE_META: Record<string, StateMeta> = {
  Drafting: {
    label: 'Drafting',
    color: 'bg-muted text-foreground border-border dark:bg-muted dark:text-foreground',
    icon: 'FileEdit',
    description: 'Unit office assembling R&R asset entitlement lines',
  },
  UnitSubmitted: {
    label: 'Unit Submitted',
    color: 'bg-info-soft text-info-soft-foreground border-info dark:bg-info-soft dark:text-info-soft-foreground',
    icon: 'Send',
    description: 'Submitted by Unit Office for Area Vetting',
  },
  AreaVetting: {
    label: 'Area Vetting',
    color: 'bg-warning-soft text-warning-soft-foreground border-warning dark:bg-warning-soft dark:text-warning-soft-foreground',
    icon: 'ShieldCheck',
    description: 'Area committee line-by-line statutory verification',
  },
  HqVetting: {
    label: 'HQ Vetting',
    color: 'bg-info-soft text-info-soft-foreground border-info',
    icon: 'GitBranch',
    description: 'HQ General Management committee vetting in progress',
  },
  DirectorConsent: {
    label: 'Director Consent',
    color: 'bg-info-soft text-info-soft-foreground border-info',
    icon: 'UserCheck',
    description: 'Director technical & financial concurrence granted',
  },
  CmdSanction: {
    label: 'CMD Sanction',
    color: 'bg-success-soft text-success-soft-foreground border-success',
    icon: 'Award',
    description: 'CMD statutory award sanction pending/completed',
  },
  RnRAwardApproved: {
    label: 'R&R Award Approved',
    color: 'bg-success-soft text-success-soft-foreground border-success dark:bg-success-soft dark:text-success-soft-foreground',
    icon: 'CheckCircle2',
    description: 'Statutory R&R award sanctioned and convergence ready',
  },
  Rejected: {
    label: 'Rejected',
    color: 'bg-destructive-soft text-destructive-soft-foreground border-destructive dark:bg-destructive-soft dark:text-destructive-soft-foreground',
    icon: 'AlertTriangle',
    description: 'Proposal rejected by competent authority',
  },
}

function getTransitionsForState(state: string): AvailableTransition[] {
  // Canonical matrix mirrors rnrConfig.transitions (SSoT): a "return" moves
  // BACK to the prior stage — no standalone Returned/Published/Cancelled
  // states exist in the RNR_PAYROLL machine (M37 remapped them away).
  const map: Record<string, AvailableTransition[]> = {
    Drafting: [
      { name: 'UnitSubmitted', label: 'Submit to Area Office', role: 'unit_office' },
    ],
    UnitSubmitted: [
      { name: 'AreaVetting', label: 'Commence Area Vetting', role: 'area_office' },
      { name: 'Drafting', label: 'Return to Draft', role: 'area_office' },
    ],
    AreaVetting: [
      { name: 'HqVetting', label: 'Forward to HQ Vetting', role: 'area_office' },
      { name: 'UnitSubmitted', label: 'Return to Unit Office', role: 'area_office' },
    ],
    HqVetting: [
      { name: 'DirectorConsent', label: 'Recommend for Director Consent', role: 'gm_finance' },
      { name: 'AreaVetting', label: 'Return to Area Office', role: 'gm_finance' },
    ],
    DirectorConsent: [
      { name: 'CmdSanction', label: 'Submit for CMD Sanction', role: 'gm_land' },
      { name: 'HqVetting', label: 'Return to HQ Vetting', role: 'gm_land' },
    ],
    CmdSanction: [
      { name: 'RnRAwardApproved', label: 'Sanction R&R Award', role: 'gm_land' },
      { name: 'DirectorConsent', label: 'Return to Director', role: 'gm_land' },
      { name: 'Rejected', label: 'Reject Award', role: 'gm_land' },
    ],
    RnRAwardApproved: [],
    Rejected: [],
  }
  return map[state] ?? []
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

export interface DynamicRateItem {
  code: string
  label: string
  rate_per_unit: number
  unit: string
}

export interface RnrLine {
  id: string
  payroll_id: string
  line_kind?: string
  paf_id?: string
  paf_asset_id?: string | null
  payee_name?: string
  beneficiary_name: string
  payee_pan?: string | null
  payee_pan_last4?: string | null
  entitlement_type: string
  quantity?: string | number | null
  unit?: string | null
  sor_rate_code?: string | null
  rate_per_unit?: string | null
  amount?: string
  valuation_amount: string | number
  pwd_rate_reference?: string | null
  formula_snapshot?: string | null
  rate_snapshot?: any
  valuation_cert_file_ids?: string[] | null
  vulnerability_flag?: string | null
  entry_ts: string
}

export interface RnrPayroll {
  id: string
  payroll_code: string
  projectName?: string
  proj_cd?: string
  proposal_id?: string | null
  state: string
  total_award?: string
  total_value: string | number
  family_count?: number
  lineCount: number
  rr_award_no?: string | null
  meta?: string | null
  lines: RnrLine[]
  reviewTasks?: Array<{
    id: string
    role: string
    status: string
    decided_by?: string | null
    decided_at?: string | null
    comment?: string | null
  }>
  entry_ts: string
  updt_ts: string
}

interface ProposalOption {
  id: string
  proposal_no: string
  proj_cd?: string
  project_name?: string
}

interface PafRecord {
  id: string
  pafNumber: string
  beneficiary_name: string
  khata_number: string
  status: string
  pan_last4?: string
}

// ─── API Helpers ─────────────────────────────────────────────────────────────
async function fetchRnrPayrolls(): Promise<RnrPayroll[]> {
  const r = await fetch('/api/rnr-payrolls')
  if (!r.ok) throw new Error('Failed to load R&R payrolls')
  return r.json()
}

async function fetchRnrPayroll(id: string): Promise<RnrPayroll> {
  const r = await fetch(`/api/rnr-payrolls/${id}`)
  if (!r.ok) throw new Error('Failed to load R&R payroll')
  return r.json()
}

async function fetchDynamicRates(): Promise<DynamicRateItem[]> {
  const r = await fetch('/api/rnr-payrolls/rates')
  if (!r.ok) return []
  return r.json()
}

async function fetchProposals(): Promise<ProposalOption[]> {
  const r = await fetch('/api/proposals')
  if (!r.ok) return []
  const json = await r.json()
  const list = Array.isArray(json) ? json : json?.data || []
  return list.map((p: any) => ({
    id: p.id || p.proposal_id,
    proposal_no: p.proposal_no || p.acq_proposal_no || p.id,
    proj_cd: p.proj_cd || '',
    project_name: p.project_name || p.projectName || p.proj_cd || '',
  }))
}

async function fetchPafRecords(): Promise<PafRecord[]> {
  const r = await fetch('/api/paf/family')
  if (!r.ok) return []
  const json = await r.json()
  const list: any[] = Array.isArray(json) ? json : json?.items || json?.data || []
  return list.map((f: any) => ({
    id: f.paf_id || f.id || '',
    pafNumber: f.paf_id || f.pafNumber || '',
    beneficiary_name: f.family_head_name || f.beneficiary_name || '',
    khata_number: f.khata_number || '',
    status: f.census_state || f.status || '',
    pan_last4: f.pan_last4,
  }))
}

// ─── Main Component ──────────────────────────────────────────────────────────
export function RnrAssetView() {
  const [explicitPayrollId, setExplicitPayrollId] = React.useState<string | null>(null)
  const [activeTab, setActiveTab] = React.useState<string>('payee-schedule')
  const [createDialogOpen, setCreateDialogOpen] = React.useState(false)
  const [selectedProposalId, setSelectedProposalId] = React.useState('')
  const [actorRole, setActorRole] = React.useState('unit_office')
  const [isRoutingDialogOpen, setIsRoutingDialogOpen] = React.useState(false)
  const [routingAction, setRoutingAction] = React.useState<'FORWARD' | 'RETURN'>('FORWARD')

  // Modals state
  const [selectedSnapshot, setSelectedSnapshot] = React.useState<any | null>(null)
  const [vulnerabilityDialogOpen, setVulnerabilityDialogOpen] = React.useState(false)
  const [selectedPafForVuln, setSelectedPafForVuln] = React.useState<string>('')
  const [publishDialogOpen, setPublishDialogOpen] = React.useState(false)
  const [publishForm, setPublishForm] = React.useState({
    published_by: '',
    website_url: '',
    village_pasting_confirmed: false,
  })

  const qc = useQueryClient()

  // ── Queries ──
  const { data: payrolls, isLoading: payrollsLoading } = useQuery({
    queryKey: ['rnr-payrolls'],
    queryFn: fetchRnrPayrolls,
  })

  const { data: proposals = [] } = useQuery({
    queryKey: ['proposals-rnr'],
    queryFn: fetchProposals,
  })

  const { data: pafRecords = [] } = useQuery({
    queryKey: ['paf-records'],
    queryFn: fetchPafRecords,
  })

  const { data: dynamicRates = [] } = useQuery({
    queryKey: ['rnr-dynamic-rates'],
    queryFn: fetchDynamicRates,
  })

  // Auto-select first payroll — derived fallback (no effect-setState cascade)
  const selectedId = explicitPayrollId ?? payrolls?.[0]?.id ?? null

  const { data: payroll, isLoading: payrollLoading } = useQuery({
    queryKey: ['rnr-payroll', selectedId],
    queryFn: () => fetchRnrPayroll(selectedId!),
    enabled: !!selectedId,
  })

  // ── Mutations ──
  const createMutation = useMutation({
    mutationFn: async (proposal_id: string) => {
      const r = await fetch('/api/rnr-payrolls', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ proposal_id, is_rfctlarr_mode: true }),
      })
      if (!r.ok) {
        const d = await r.json().catch(() => ({}))
        throw new Error(d.error ?? 'Failed to create R&R payroll')
      }
      return r.json()
    },
    onSuccess: (p: RnrPayroll) => {
      toast.success(`R&R Payroll ${p.payroll_code} created`, { description: `Linked to ${p.projectName || p.proposal_id || 'Proposal'}` })
      setExplicitPayrollId(p.id)
      setCreateDialogOpen(false)
      setSelectedProposalId('')
      qc.invalidateQueries({ queryKey: ['rnr-payrolls'] })
    },
    onError: (e: Error) => toast.error('Creation failed', { description: e.message }),
  })

  const transitionMutation = useMutation({
    mutationFn: async ({ id, transition }: { id: string; transition: string }) => {
      const r = await fetch(`/api/rnr-payrolls/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ state: transition, reason: `Action by role ${actorRole}` }),
      })
      if (!r.ok) {
        const d = await r.json().catch(() => ({}))
        throw new Error(d.error ?? 'Transition failed')
      }
      return r.json()
    },
    onSuccess: (updated: RnrPayroll) => {
      toast.success(`Transitioned to ${RNR_STATE_META[updated.state]?.label || updated.state}`)
      qc.invalidateQueries({ queryKey: ['rnr-payroll', selectedId] })
      qc.invalidateQueries({ queryKey: ['rnr-payrolls'] })
    },
    onError: (e: Error) => toast.error('Transition blocked', { description: e.message }),
  })

  const generateVulnMutation = useMutation({
    mutationFn: async ({ payrollId, pafId }: { payrollId: string; pafId: string }) => {
      const r = await fetch(`/api/rnr-payrolls/${payrollId}/vulnerability`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ paf_id: pafId }),
      })
      if (!r.ok) {
        const d = await r.json().catch(() => ({}))
        throw new Error(d.error ?? 'Failed to generate vulnerability grants')
      }
      return r.json()
    },
    onSuccess: (res: { count: number; total_extra?: string }) => {
      toast.success(`Auto-Generated ${res.count} vulnerability benefit lines`, {
        description: res.total_extra ? `Additional award: ${formatINR(Number(res.total_extra))}` : undefined,
      })
      setVulnerabilityDialogOpen(false)
      setSelectedPafForVuln('')
      qc.invalidateQueries({ queryKey: ['rnr-payroll', selectedId] })
      qc.invalidateQueries({ queryKey: ['rnr-payrolls'] })
    },
    onError: (e: Error) => toast.error('Vulnerability generation failed', { description: e.message }),
  })

  const publishMutation = useMutation({
    mutationFn: async (payload: { published_by: string; website_url?: string; village_pasting_confirmed: boolean }) => {
      const r = await fetch(`/api/rnr-payrolls/${selectedId}/publish`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
      if (!r.ok) {
        const d = await r.json().catch(() => ({}))
        throw new Error(d.error ?? 'Publication failed')
      }
      return r.json()
    },
    onSuccess: (award: any) => {
      toast.success('R&R Award Successfully Published', {
        description: `Award Number: ${award.rr_award_no || 'Allocated'}`,
      })
      setPublishDialogOpen(false)
      qc.invalidateQueries({ queryKey: ['rnr-payroll', selectedId] })
      qc.invalidateQueries({ queryKey: ['rnr-payrolls'] })
    },
    onError: (e: Error) => toast.error('Publication failed', { description: e.message }),
  })

  // Milestones Query & Mutation
  const { data: milestones = [], refetch: refetchMilestones } = useQuery<Milestone[]>({
    queryKey: ['milestones', CHECKABLE_ENTITY_TYPES.RNR_PAYROLL, selectedId],
    queryFn: async () => {
      const res = await fetch(`/api/milestones/${CHECKABLE_ENTITY_TYPES.RNR_PAYROLL}/${selectedId}`)
      if (!res.ok) return []
      return res.json()
    },
    enabled: Boolean(selectedId),
  })

  const addMilestone = useMutation({
    mutationFn: async (data: any) => {
      if (!payroll) return
      const res = await fetch(`/api/milestones/${CHECKABLE_ENTITY_TYPES.RNR_PAYROLL}/${payroll.id}`, {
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
      qc.invalidateQueries({ queryKey: ['rnr-payroll', selectedId] })
      qc.invalidateQueries({ queryKey: ['workflow-header'] })
    },
    onError: (e: any) => toast.error('Failed to record milestone', { description: e.message }),
  })

  // ── Derived State ──
  const totalAwardValue = React.useMemo(() => {
    if (!payroll) return 0
    return payroll.lines?.reduce((sum, l) => sum + Number(l.amount || l.valuation_amount || 0), 0) ?? 0
  }, [payroll])

  const transitions = React.useMemo(
    () => (payroll ? getTransitionsForState(payroll.state) : []),
    [payroll]
  )

  const reviewTasks: ReviewTaskView[] = React.useMemo(
    () =>
      payroll?.reviewTasks?.map((t: any) => ({
        role: t.role,
        status: t.status as 'pending' | 'approved' | 'rejected',
        decidedBy: t.decided_by ?? undefined,
        decidedAt: t.decided_at ?? undefined,
        comment: t.comment ?? undefined,
      })) ?? [],
    [payroll?.reviewTasks]
  )

  const timelineStages: StageStep[] = React.useMemo(() => {
    const currentState = payroll?.state ?? 'Drafting'
    const currentOrder = RNR_ORDERED_STAGES.indexOf(currentState as any)
    const isApprovedOrPublished = currentState === 'RnRAwardApproved'

    return RNR_ORDERED_STAGES.map((code, idx) => {
      let status: 'done' | 'current' | 'pending' | 'skipped' = 'pending'
      if (isApprovedOrPublished) {
        status = 'done'
      } else if (idx < currentOrder) {
        status = 'done'
      } else if (idx === currentOrder) {
        status = 'current'
      }
      return {
        code,
        label: RNR_STATE_META[code]?.label ?? code,
        status,
        order: idx + 1,
      }
    })
  }, [payroll?.state])

  const handleTransition = (transitionName: string) => {
    if (!selectedId) return
    const upper = transitionName.toUpperCase()
    if (upper.includes('RETURN') || upper.startsWith('RETURN_')) {
      setRoutingAction('RETURN')
    } else {
      setRoutingAction('FORWARD')
    }
    setIsRoutingDialogOpen(true)
  }

  const handlePublishSubmit = () => {
    publishMutation.mutate({
      published_by: publishForm.published_by || 'Competent Authority',
      website_url: publishForm.website_url.trim() || undefined,
      village_pasting_confirmed: publishForm.village_pasting_confirmed,
    })
  }

  return (
    <div className="space-y-6">
      {/* ── Top Header ── */}
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-border/60 pb-4">
        <div className="flex items-start gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-warning/10 text-warning dark:bg-warning-soft0/20 dark:text-warning">
            <Home className="h-6 w-6" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-2xl font-bold tracking-tight text-foreground">R&R Asset Proposal</h1>
              <Badge variant="outline" className="border-warning bg-warning-soft/50 text-warning-soft-foreground text-xs dark:bg-warning-soft dark:text-warning-soft-foreground">
                Module M7
              </Badge>
            </div>
            <p className="text-sm text-muted-foreground">
              Rehabilitation &amp; Resettlement Asset Payroll · Statutory Valuation &amp; Vulnerability Grants
            </p>
          </div>
        </div>

        {payroll && (
          <div className="flex items-center gap-4">
            <div className="text-right">
              <p className="font-mono text-base font-semibold">{payroll.payroll_code}</p>
              <p className="text-xs text-muted-foreground">{payroll.projectName || (payroll.proposal_id ? `Proposal ${payroll.proposal_id}` : `Batch ${payroll.id}`)}</p>
            </div>
            <StateBadge state={payroll.state} meta={RNR_STATE_META[payroll.state]} size="md" />
          </div>
        )}
      </div>

      {/* ── Payroll Selector Strip ── */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-border/60 bg-muted/20 p-3">
        <div className="flex items-center gap-2 text-sm font-medium text-muted-foreground">
          <Building className="h-4 w-4 text-warning" />
          <span>Active Batches:</span>
        </div>

        <div className="flex flex-1 flex-wrap items-center gap-2 overflow-x-auto">
          {payrollsLoading ? (
            <div className="flex items-center gap-2 text-xs text-muted-foreground">
              <Loader2 className="h-3.5 w-3.5 animate-spin" /> Loading payrolls…
            </div>
          ) : !payrolls || payrolls.length === 0 ? (
            <span className="text-xs text-muted-foreground">No payroll batches exist yet.</span>
          ) : (
            payrolls.map((p) => (
              <button
                key={p.id}
                onClick={() => setExplicitPayrollId(p.id)}
                className={`rounded-full border px-3 py-1 text-xs font-medium transition ${
                  p.id === selectedId
                    ? 'border-warning bg-warning-soft text-warning-soft-foreground shadow-sm dark:bg-warning-soft dark:text-warning-soft-foreground'
                    : 'border-border bg-card text-muted-foreground hover:border-warning hover:text-foreground'
                }`}
              >
                <span className="font-mono font-semibold">{p.payroll_code}</span>
                <span className="ml-1.5 opacity-70">({p.lineCount ?? p.lines?.length ?? 0} lines)</span>
              </button>
            ))
          )}
        </div>

        <div className="flex items-center gap-2">
          {selectedId && payroll && (
            <DownloadDossierButton
              entityType={CHECKABLE_ENTITY_TYPES.RNR_PAYROLL}
              entityId={payroll.id}
              scheduleCodeOrRef={payroll.payroll_code || payroll.id}
              state={payroll.state}
              variant="outline"
              size="sm"
              className="h-9 text-xs"
            />
          )}
          <Button
            size="sm"
            className="bg-brand text-white hover:bg-warning-soft700"
            onClick={() => setCreateDialogOpen(true)}
          >
            <Plus className="mr-1.5 h-4 w-4" />
            New R&R Payroll
          </Button>
        </div>
      </div>

      {/* ── Unified Workflow Timeline ── */}
      {selectedId && payroll && (
        <UnifiedWorkflowTimeline
          moduleCode={WORKFLOW_CODES.RNR_PAYROLL}
          flowCode={WORKFLOW_CODES.RNR_PAYROLL}
          entityId={payroll.id}
          entityType={CHECKABLE_ENTITY_TYPES.RNR_PAYROLL}
          userRole={actorRole}
          stages={timelineStages}
        />
      )}

      {/* ── 12-Column Enterprise Grid ── */}
      {selectedId && payroll ? (
        <div className="grid grid-cols-12 gap-6">
          {/* Main 8-Column Panel */}
          <div className="col-span-12 lg:col-span-8 space-y-6">
            <Tabs value={activeTab} onValueChange={setActiveTab}>
              <TabsList className="flex w-full overflow-x-auto sm:grid sm:grid-cols-6 sm:h-11 p-1 bg-muted/60">
                <TabsTrigger value="payee-schedule" className="text-xs">
                  Payee Schedule
                </TabsTrigger>
                <TabsTrigger value="valuation-evidence" className="text-xs">
                  Valuation &amp; Evidence
                </TabsTrigger>
                <TabsTrigger value="vulnerability-benefits" className="text-xs">
                  Vulnerability
                </TabsTrigger>
                <TabsTrigger value="statutory-checklist" className="text-xs">
                  Checklist
                </TabsTrigger>
                <TabsTrigger value="publication-convergence" className="text-xs">
                  Publication &amp; M8
                </TabsTrigger>
                <TabsTrigger value="milestones" className="text-xs">
                  Milestones &amp; Sanctions
                </TabsTrigger>
              </TabsList>

              {/* ──────────── TAB 1: Payee Schedule ──────────── */}
              <TabsContent value="payee-schedule" className="mt-4 space-y-4">
                <PayeeScheduleTab
                  payroll={payroll}
                  onInvalidate={() => {
                    qc.invalidateQueries({ queryKey: ['rnr-payroll', selectedId] })
                    qc.invalidateQueries({ queryKey: ['rnr-payrolls'] })
                  }}
                />
              </TabsContent>

              {/* ──────────── TAB 2: Asset Valuation & Evidence ──────────── */}
              <TabsContent value="valuation-evidence" className="mt-4 space-y-4">
                <AssetValuationTab
                  payroll={payroll}
                  dynamicRates={dynamicRates}
                  pafRecords={pafRecords}
                  onViewSnapshot={(s) => setSelectedSnapshot(s)}
                  onInvalidate={() => {
                    qc.invalidateQueries({ queryKey: ['rnr-payroll', selectedId] })
                    qc.invalidateQueries({ queryKey: ['rnr-payrolls'] })
                  }}
                />
              </TabsContent>

              {/* ──────────── TAB 3: Vulnerability Benefits ──────────── */}
              <TabsContent value="vulnerability-benefits" className="mt-4 space-y-4">
                <VulnerabilityBenefitsTab
                  payroll={payroll}
                  onOpenGenerateModal={() => setVulnerabilityDialogOpen(true)}
                />
              </TabsContent>

              {/* ──────────── TAB 4: Statutory Checklist ──────────── */}
              <TabsContent value="statutory-checklist" className="mt-4 space-y-4">
                <GenericChecklistWorkspace
                  moduleCode={MODULE_CODES.RNR_PAYROLL}
                  checkableType={CHECKABLE_ENTITY_TYPES.RNR_PAYROLL}
                  checkableId={payroll.id}
                  title="R&R Statutory Checklist & Clearances"
                  description="Enforces statutory clearance gates, valuation proofs, and verification checklists"
                  readonly={payroll.state === 'RnRAwardApproved'}
                  onChanged={() => {
                    qc.invalidateQueries({ queryKey: ['rnr-payroll', selectedId] })
                  }}
                />
              </TabsContent>

              {/* ──────────── TAB 5: Publication & M8 Convergence ──────────── */}
              <TabsContent value="publication-convergence" className="mt-4 space-y-4">
                <PublicationConvergenceTab
                  payroll={payroll}
                  onOpenPublishModal={() => setPublishDialogOpen(true)}
                />
              </TabsContent>

              {/* ──────────── TAB 6: Milestones & Sanctions ──────────── */}
              <TabsContent value="milestones" className="mt-4 space-y-4">
                <SectionCard
                  title="Statutory Milestones & Sanction Orders"
                  icon={CheckCircle2}
                  description="Record CMD Sanction Orders and track apex administrative progression for this R&R payroll batch."
                >
                  <ManualMilestonePanel
                    entityType={CHECKABLE_ENTITY_TYPES.RNR_PAYROLL}
                    entityId={payroll.id}
                    milestones={milestones}
                    readOnly={false}
                    onAddSubmit={async (m) => {
                      await addMilestone.mutateAsync(m)
                    }}
                  />
                </SectionCard>
              </TabsContent>
            </Tabs>
          </div>

          {/* Sidebar 4-Column Action Center */}
          <div className="col-span-12 lg:col-span-4 space-y-6">
            {/* Actor Role Selection */}
            <SectionCard title="Actor Role Simulation" icon={Shield} description="Select stakeholder role for approval workflow">
              <Select value={actorRole} onValueChange={setActorRole}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="unit_office">Unit Office (Estate Officer)</SelectItem>
                  <SelectItem value="area_office">Area Office (Area Screening Committee)</SelectItem>
                  <SelectItem value="gm_finance">GM (Finance &amp; Accounts)</SelectItem>
                  <SelectItem value="gm_planning">GM (Planning &amp; Project)</SelectItem>
                  <SelectItem value="director">Director (Technical / Personnel)</SelectItem>
                  <SelectItem value="cmd">Chairman &amp; Managing Director (CMD)</SelectItem>
                </SelectContent>
              </Select>
            </SectionCard>

            {/* Universal Workflow Action Center (Spine Routing & Unified Dialog) */}
            <GenericWorkflowActionCenter
              entityType={CHECKABLE_ENTITY_TYPES.RNR_PAYROLL}
              entityId={payroll.id}
              onNavigateTab={(tab) => {
                if (tab === 'statutory-checklist' || tab === 'checklist') {
                  setActiveTab('statutory-checklist')
                }
              }}
              onActionSuccess={() => {
                qc.invalidateQueries({ queryKey: ['rnr-payroll', selectedId] })
                qc.invalidateQueries({ queryKey: ['rnr-payrolls'] })
                qc.invalidateQueries({ queryKey: ['workflow-header'] })
              }}
            />

            {/* Approval Panel */}
            <ApprovalPanel
              currentState={payroll.state}
              stateMeta={RNR_STATE_META[payroll.state]}
              reviewTasks={reviewTasks}
              availableTransitions={transitions}
              actorRole={actorRole}
              onAction={handleTransition}
            />

            {/* Batch Summary Card */}
            <SectionCard title="Batch Summary" icon={Layers} description="Aggregate figures and award reference">
              <div className="grid grid-cols-2 gap-3">
                <div className="rounded-lg border border-border/60 bg-card p-2.5">
                  <p className="text-xs font-medium text-muted-foreground uppercase">Total Award</p>
                  <p className="mt-1 font-bold text-warning-soft-foreground dark:text-warning-soft-foreground tabular-nums">
                    {formatINR(totalAwardValue)}
                  </p>
                </div>
                <div className="rounded-lg border border-border/60 bg-card p-2.5">
                  <p className="text-xs font-medium text-muted-foreground uppercase">Award Number</p>
                  <p className="mt-1 font-mono text-xs font-semibold truncate" title={payroll.rr_award_no || 'Pending'}>
                    {payroll.rr_award_no || 'Pending Sanction'}
                  </p>
                </div>
                <div className="rounded-lg border border-border/60 bg-card p-2.5">
                  <p className="text-xs font-medium text-muted-foreground uppercase">Line Items</p>
                  <p className="mt-1 font-bold tabular-nums">{payroll.lines?.length ?? 0}</p>
                </div>
                <div className="rounded-lg border border-border/60 bg-card p-2.5">
                  <p className="text-xs font-medium text-muted-foreground uppercase">Families</p>
                  <p className="mt-1 font-bold tabular-nums">
                    {payroll.family_count ?? new Set(payroll.lines?.map((l) => l.paf_id)).size}
                  </p>
                </div>
              </div>
            </SectionCard>
          </div>
        </div>
      ) : selectedId && payrollLoading ? (
        <div className="flex items-center justify-center gap-2 py-24 text-muted-foreground">
          <Loader2 className="h-6 w-6 animate-spin text-warning" />
          <span>Loading R&amp;R Payroll batch…</span>
        </div>
      ) : null}

      {/* ── Create Payroll Modal ── */}
      <Dialog open={createDialogOpen} onOpenChange={setCreateDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Create New R&amp;R Payroll Batch</DialogTitle>
            <DialogDescription>
              Initialize a clean M7 statutory payroll batch under an active acquisition proposal.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="space-y-1.5">
              <Label className="text-xs font-medium text-muted-foreground">Acquisition Proposal</Label>
              <Select value={selectedProposalId} onValueChange={setSelectedProposalId}>
                <SelectTrigger>
                  <SelectValue placeholder="Select a proposal…" />
                </SelectTrigger>
                <SelectContent>
                  {proposals?.map((p) => (
                    <SelectItem key={p.id} value={p.id}>
                      {p.proposal_no} {p.project_name ? `(${p.project_name})` : ''}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCreateDialogOpen(false)}>
              Cancel
            </Button>
            <Button
              className="bg-brand hover:bg-brand/90 text-white"
              disabled={!selectedProposalId || createMutation.isPending}
              onClick={() => createMutation.mutate(selectedProposalId)}
            >
              {createMutation.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Plus className="mr-2 h-4 w-4" />}
              Create Batch
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── Snapshot Viewer Modal ── */}
      <Dialog open={!!selectedSnapshot} onOpenChange={(open) => !open && setSelectedSnapshot(null)}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <FileCheck className="h-5 w-5 text-warning" />
              Immutable Rate Snapshot
            </DialogTitle>
            <DialogDescription>
              Audit-proof statutory rate book valuation capture preserved at line entry.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-2 text-xs">
            {selectedSnapshot && (
              <>
                <div className="grid grid-cols-2 gap-2 rounded-lg border border-border/60 bg-muted/20 p-3">
                  <div>
                    <span className="text-muted-foreground font-medium">Valuation Type:</span>
                    <p className="font-semibold">{selectedSnapshot.valuation_type || 'N/A'}</p>
                  </div>
                  <div>
                    <span className="text-muted-foreground font-medium">Rate Code:</span>
                    <p className="font-mono font-semibold">{selectedSnapshot.rate_code || 'N/A'}</p>
                  </div>
                  <div>
                    <span className="text-muted-foreground font-medium">Rate Per Unit:</span>
                    <p className="font-semibold tabular-nums">{selectedSnapshot.rate_per_unit ? formatINR(Number(selectedSnapshot.rate_per_unit)) : 'N/A'}</p>
                  </div>
                  <div>
                    <span className="text-muted-foreground font-medium">Quantity:</span>
                    <p className="font-semibold tabular-nums">{selectedSnapshot.quantity || '1'}</p>
                  </div>
                  {selectedSnapshot.resolved_at && (
                    <div className="col-span-2">
                      <span className="text-muted-foreground font-medium">Resolved Timestamp:</span>
                      <p className="font-mono text-xs ">{new Date(selectedSnapshot.resolved_at).toLocaleString()}</p>
                    </div>
                  )}
                </div>
                <div>
                  <Label className="text-xs font-medium text-muted-foreground uppercase">Raw JSON Audit Record</Label>
                  <pre className="mt-1 max-h-48 overflow-auto rounded bg-foreground p-3 font-mono text-xs text-background/90">
                    {JSON.stringify(selectedSnapshot, null, 2)}
                  </pre>
                </div>
              </>
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setSelectedSnapshot(null)}>
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── Vulnerability Benefits Trigger Modal ── */}
      <Dialog open={vulnerabilityDialogOpen} onOpenChange={setVulnerabilityDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Sparkles className="h-5 w-5 text-warning" />
              Auto-Generate Vulnerability Benefits
            </DialogTitle>
            <DialogDescription>
              Evaluates PAF census records for female-headed, disabled, SC/ST, and BPL criteria, generating statutory grants.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="space-y-1.5">
              <Label className="text-xs font-medium text-muted-foreground">Select PAF Family</Label>
              <Select value={selectedPafForVuln} onValueChange={setSelectedPafForVuln}>
                <SelectTrigger>
                  <SelectValue placeholder="Select target PAF record…" />
                </SelectTrigger>
                <SelectContent>
                  {pafRecords.map((p) => (
                    <SelectItem key={p.id} value={p.id}>
                      {p.pafNumber} — {p.beneficiary_name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="rounded-lg border border-warning bg-warning-soft/50 p-3 text-xs text-warning-soft-foreground dark:border-warning dark:bg-warning-soft/30 dark:text-warning-soft-foreground space-y-1">
              <p className="font-semibold">Statutory R&amp;R Grant Schedules:</p>
              <ul className="list-disc pl-4 space-y-0.5 opacity-90">
                <li>Female-headed household: ₹25,000</li>
                <li>Person with disability in family: ₹30,000</li>
                <li>Scheduled Caste / Scheduled Tribe: ₹20,000</li>
                <li>Below Poverty Line (BPL): ₹15,000</li>
              </ul>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setVulnerabilityDialogOpen(false)}>
              Cancel
            </Button>
            <Button
              className="bg-brand text-white hover:bg-warning-soft700"
              disabled={!selectedPafForVuln || generateVulnMutation.isPending}
              onClick={() => {
                if (payroll) {
                  generateVulnMutation.mutate({ payrollId: payroll.id, pafId: selectedPafForVuln })
                }
              }}
            >
              {generateVulnMutation.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Sparkles className="mr-2 h-4 w-4" />}
              Generate Grants
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── Publish R&R Award Modal ── */}
      <Dialog open={publishDialogOpen} onOpenChange={setPublishDialogOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Award className="h-5 w-5 text-warning" />
              Publish Statutory R&amp;R Award
            </DialogTitle>
            <DialogDescription>
              Record statutory gazette and public notice metadata to complete R&amp;R payroll award publication.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-2 text-xs">
            <div className="space-y-1.5">
              <Label className="text-xs font-medium text-muted-foreground">Published By / Officer Attribution</Label>
              <Input
                value={publishForm.published_by}
                onChange={(e) => setPublishForm((f) => ({ ...f, published_by: e.target.value }))}
                placeholder="e.g. Special Land Acquisition Officer / Competent Authority"
              />
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs font-medium text-muted-foreground">Official Website Gazette URL</Label>
              <Input
                value={publishForm.website_url}
                onChange={(e) => setPublishForm((f) => ({ ...f, website_url: e.target.value }))}
                placeholder="https://coal.gov.in/awards/rnr-2026-001"
              />
            </div>
            <div className="flex items-center space-x-2 pt-1">
              <Checkbox
                id="village-pasting"
                checked={publishForm.village_pasting_confirmed}
                onCheckedChange={(c) => setPublishForm((f) => ({ ...f, village_pasting_confirmed: !!c }))}
              />
              <Label htmlFor="village-pasting" className="text-xs font-normal cursor-pointer leading-tight">
                I certify that copies of the R&amp;R award notice have been pasted at public offices in the affected villages.
              </Label>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setPublishDialogOpen(false)}>
              Cancel
            </Button>
            <Button
              className="bg-brand text-white hover:bg-warning-soft700"
              disabled={!publishForm.village_pasting_confirmed || publishMutation.isPending}
              onClick={handlePublishSubmit}
            >
              {publishMutation.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Award className="mr-2 h-4 w-4" />}
              Publish Award
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Unified Routing Action Dialog for Forward / Return */}
      {payroll && (
        <UnifiedRoutingActionDialog
          open={isRoutingDialogOpen}
          onOpenChange={setIsRoutingDialogOpen}
          entityType={CHECKABLE_ENTITY_TYPES.RNR_PAYROLL}
          entityId={payroll.id}
          defaultAction={routingAction}
          onNavigateTab={(tab) => {
            if (tab === 'statutory-checklist' || tab === 'checklist') {
              setActiveTab('statutory-checklist')
            }
          }}
          onSuccess={() => {
            qc.invalidateQueries({ queryKey: ['rnr-payroll', selectedId] })
            qc.invalidateQueries({ queryKey: ['rnr-payrolls'] })
            qc.invalidateQueries({ queryKey: ['workflow-header'] })
          }}
        />
      )}
    </div>
  )
}

// ─── TAB 1: Payee Schedule with Masked PAN ────────────────────────────────────
function PayeeScheduleTab({
  payroll,
  onInvalidate,
}: {
  payroll: RnrPayroll
  onInvalidate: () => void
}) {
  const isDrafting = payroll.state === 'Drafting'

  const columns: Column<RnrLine>[] = [
    {
      key: 'payee_name',
      header: 'Payee / Beneficiary',
      sortable: true,
      render: (r) => (
        <div>
          <p className="font-semibold text-foreground">{r.payee_name || r.beneficiary_name}</p>
          <p className="font-mono text-xs text-muted-foreground">PAF: {r.paf_id || 'N/A'}</p>
        </div>
      ),
    },
    {
      key: 'line_kind',
      header: 'Line Kind',
      sortable: true,
      render: (r) => {
        const kind = r.line_kind || 'ASSET'
        const color =
          kind === 'VULNERABLE'
            ? 'bg-info-soft text-info-soft-foreground border-info dark:bg-info-soft dark:text-info-soft-foreground'
            : kind === 'SHIFTING'
            ? 'bg-info-soft text-info border-info dark:bg-info-soft dark:text-info-soft-foreground'
            : kind === 'ANNUITY_CONVERSION'
            ? 'bg-info-soft text-info-soft-foreground border-info dark:bg-info-soft dark:text-info-soft-foreground'
            : 'bg-warning-soft text-warning-soft-foreground border-warning dark:bg-warning-soft dark:text-brand-soft-foreground'
        return (
          <Badge variant="outline" className={`text-xs font-medium ${color}`}>
            {kind}
          </Badge>
        )
      },
    },
    {
      key: 'payee_pan',
      header: 'PAN (Masked)',
      render: (r) => (
        <span className="font-mono text-xs font-medium tracking-wider text-foreground dark:text-muted-foreground">
          {maskPan(r.payee_pan_last4, r.payee_pan)}
        </span>
      ),
    },
    {
      key: 'entitlement_type',
      header: 'Entitlement Ref',
      render: (r) => (
        <span className="text-xs text-muted-foreground">{r.entitlement_type || r.sor_rate_code || '—'}</span>
      ),
    },
    {
      key: 'valuation_amount',
      header: 'Entitlement Award',
      align: 'right',
      sortable: true,
      render: (r) => (
        <span className="font-bold tabular-nums text-foreground">
          {formatINR(Number(r.amount || r.valuation_amount || 0))}
        </span>
      ),
    },
  ]

  const total = payroll.lines?.reduce((s, l) => s + Number(l.amount || l.valuation_amount || 0), 0) ?? 0

  return (
    <SectionCard
      title="Statutory Payee Schedule"
      icon={FileText}
      description={`${payroll.lines?.length ?? 0} scheduled payees · PII-protected with PAN masking`}
    >
      <DataTable
        columns={columns}
        data={payroll.lines || []}
        getRowId={(r) => r.id}
        pageSize={10}
        emptyMessage="No payees scheduled yet."
      />
      {payroll.lines?.length > 0 && (
        <div className="mt-4 flex items-center justify-between rounded-lg border border-border/60 bg-muted/20 px-4 py-3">
          <span className="text-xs font-medium uppercase text-muted-foreground">Aggregate Schedule Total</span>
          <span className="text-lg font-bold text-warning-soft-foreground dark:text-warning-soft-foreground tabular-nums">
            {formatINR(total)}
          </span>
        </div>
      )}
    </SectionCard>
  )
}

// ─── TAB 2: Asset Valuation & Evidence ────────────────────────────────────────
function AssetValuationTab({
  payroll,
  dynamicRates,
  pafRecords,
  onViewSnapshot,
  onInvalidate,
}: {
  payroll: RnrPayroll
  dynamicRates: DynamicRateItem[]
  pafRecords: PafRecord[]
  onViewSnapshot: (snapshot: any) => void
  onInvalidate: () => void
}) {
  const [addDialogOpen, setAddDialogOpen] = React.useState(false)
  const isDrafting = payroll.state === 'Drafting'

  // Dynamic Add Line Form
  const [form, setForm] = React.useState({
    line_kind: 'ASSET',
    paf_id: '',
    paf_asset_id: '',
    payee_name: '',
    payee_pan_last4: '',
    entitlement_type: '',
    sor_rate_code: '',
    quantity: '1',
    unit: 'unit',
    rate_per_unit: '',
    expert_amount: '',
    pwd_rate_reference: '',
    cert_file_id: '',
  })

  const addLineMutation = useMutation({
    mutationFn: async (payload: any) => {
      const r = await fetch(`/api/rnr-payrolls/${payroll.id}/lines`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
      if (!r.ok) {
        const d = await r.json().catch(() => ({}))
        throw new Error(d.error ?? 'Failed to add valuation line')
      }
      return r.json()
    },
    onSuccess: (line: any) => {
      toast.success(`Valuation line added for ${line.payee_name || line.beneficiary_name}`)
      setAddDialogOpen(false)
      setForm({
        line_kind: 'ASSET',
        paf_id: '',
        paf_asset_id: '',
        payee_name: '',
        payee_pan_last4: '',
        entitlement_type: '',
        sor_rate_code: '',
        quantity: '1',
        unit: 'unit',
        rate_per_unit: '',
        expert_amount: '',
        pwd_rate_reference: '',
        cert_file_id: '',
      })
      onInvalidate()
    },
    onError: (e: Error) => toast.error('Failed to add line', { description: e.message }),
  })

  const deleteLineMutation = useMutation({
    mutationFn: async (lineId: string) => {
      const r = await fetch(`/api/rnr-payrolls/${payroll.id}/lines/${lineId}`, { method: 'DELETE' })
      if (!r.ok) throw new Error('Failed to delete line')
      return r.json()
    },
    onSuccess: () => {
      toast.success('Line removed')
      onInvalidate()
    },
    onError: (e: Error) => toast.error(e.message),
  })

  const handleRateCodeChange = (rateCode: string) => {
    const found = dynamicRates.find((r) => r.code === rateCode)
    if (found) {
      setForm((f) => ({
        ...f,
        sor_rate_code: rateCode,
        entitlement_type: found.label,
        rate_per_unit: String(found.rate_per_unit),
        unit: found.unit,
      }))
    }
  }

  const handlePafSelect = (pafId: string) => {
    const paf = pafRecords.find((r) => r.id === pafId)
    if (paf) {
      setForm((f) => ({
        ...f,
        paf_id: pafId,
        payee_name: paf.beneficiary_name,
        payee_pan_last4: paf.pan_last4 || f.payee_pan_last4,
      }))
    }
  }

  const columns: Column<RnrLine>[] = [
    {
      key: 'line_kind',
      header: 'Kind',
      render: (r) => (
        <Badge variant="outline" className="text-xs uppercase">
          {r.line_kind || 'ASSET'}
        </Badge>
      ),
    },
    {
      key: 'paf_asset_id',
      header: 'Asset Ref / Entitlement',
      render: (r) => (
        <div>
          <p className="font-semibold text-xs text-foreground">{r.entitlement_type || r.sor_rate_code || 'Asset Line'}</p>
          <p className="font-mono text-xs text-muted-foreground">{r.paf_asset_id || r.paf_id || '—'}</p>
        </div>
      ),
    },
    {
      key: 'quantity',
      header: 'Qty & Unit',
      align: 'center',
      render: (r) => (
        <span className="font-mono text-xs">
          {r.quantity || 1} {r.unit || 'unit'}
        </span>
      ),
    },
    {
      key: 'rate_per_unit',
      header: 'Rate / Unit',
      align: 'right',
      render: (r) => (
        <span className="tabular-nums text-xs font-medium">
          {r.rate_per_unit ? formatINR(Number(r.rate_per_unit)) : '—'}
        </span>
      ),
    },
    {
      key: 'valuation_amount',
      header: 'Valuation Amount',
      align: 'right',
      sortable: true,
      render: (r) => (
        <span className="font-bold tabular-nums text-warning-soft-foreground dark:text-warning-soft-foreground">
          {formatINR(Number(r.amount || r.valuation_amount || 0))}
        </span>
      ),
    },
    {
      key: 'rate_snapshot',
      header: 'Snapshot',
      align: 'center',
      render: (r) => {
        const snap = r.rate_snapshot || (r.formula_snapshot ? (() => { try { return JSON.parse(r.formula_snapshot) } catch { return null } })() : null)
        return snap ? (
          <Button
            size="sm"
            variant="ghost"
            className="h-7 text-xs text-warning hover:text-brand-foreground-strong gap-1"
            onClick={() => onViewSnapshot(snap)}
          >
            <Eye className="h-3.5 w-3.5" />
            View
          </Button>
        ) : (
          <span className="text-xs text-muted-foreground">—</span>
        )
      },
    },
    {
      key: '_actions',
      header: '',
      align: 'right',
      render: (r) =>
        isDrafting ? (
          <Button
            size="icon"
            variant="ghost"
            className="h-7 w-7 text-muted-foreground hover:text-destructive"
            onClick={() => deleteLineMutation.mutate(r.id)}
            disabled={deleteLineMutation.isPending}
          >
            <span className="text-xs text-destructive hover:text-destructive-soft-foreground">Delete</span>
          </Button>
        ) : null,
    },
  ]

  return (
    <>
      <SectionCard
        title="Asset Valuation &amp; Statutory Evidence"
        icon={Shield}
        description="Line-by-line statutory math precision, rate books, and immutable audit snapshots"
        action={
          isDrafting && (
            <Button size="sm" className="bg-brand hover:bg-brand/90 text-white" onClick={() => setAddDialogOpen(true)}>
              <Plus className="mr-1.5 h-4 w-4" />
              Add Valuation Line
            </Button>
          )
        }
      >
        <DataTable
          columns={columns}
          data={payroll.lines || []}
          getRowId={(r) => r.id}
          pageSize={10}
          emptyMessage="No valuation lines added yet."
        />
      </SectionCard>

      {/* Add Line Modal */}
      <Dialog open={addDialogOpen} onOpenChange={setAddDialogOpen}>
        <DialogContent className="sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>Add R&amp;R Asset Valuation Line</DialogTitle>
            <DialogDescription>
              Assign asset or statutory entitlement lines with immutable rate snapshot capture.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-2 text-xs">
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label className="text-xs font-medium text-muted-foreground">Line Kind</Label>
                <Select value={form.line_kind} onValueChange={(v) => setForm((f) => ({ ...f, line_kind: v }))}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="ASSET">ASSET (Structures / Trees / Wells)</SelectItem>
                    <SelectItem value="SHIFTING">SHIFTING (Relocation Grant)</SelectItem>
                    <SelectItem value="ANNUITY_CONVERSION">ANNUITY_CONVERSION (Lump Sum)</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-medium text-muted-foreground">PAF Reference (optional)</Label>
                <Select value={form.paf_id} onValueChange={handlePafSelect}>
                  <SelectTrigger>
                    <SelectValue placeholder="Select PAF..." />
                  </SelectTrigger>
                  <SelectContent>
                    {pafRecords.map((p) => (
                      <SelectItem key={p.id} value={p.id}>
                        {p.pafNumber} — {p.beneficiary_name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label className="text-xs font-medium text-muted-foreground">Payee Name</Label>
                <Input
                  value={form.payee_name}
                  onChange={(e) => setForm((f) => ({ ...f, payee_name: e.target.value }))}
                  placeholder="e.g. Ramesh Kumar"
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs font-medium text-muted-foreground">PAN Last 4 Digits</Label>
                <Input
                  maxLength={4}
                  value={form.payee_pan_last4}
                  onChange={(e) => setForm((f) => ({ ...f, payee_pan_last4: e.target.value }))}
                  placeholder="e.g. 1234"
                />
              </div>
            </div>

            {form.line_kind === 'ASSET' && (
              <div className="space-y-1.5">
                <Label className="text-xs font-medium text-muted-foreground">PAF Asset ID</Label>
                <Input
                  value={form.paf_asset_id}
                  onChange={(e) => setForm((f) => ({ ...f, paf_asset_id: e.target.value }))}
                  placeholder="e.g. ASSET-001"
                />
              </div>
            )}

            <div className="space-y-1.5">
              <Label className="text-xs font-medium text-muted-foreground">Dynamic Rate Lookup (SOR Book)</Label>
              <Select value={form.sor_rate_code} onValueChange={handleRateCodeChange}>
                <SelectTrigger>
                  <SelectValue placeholder="Select from active SOR rate catalog…" />
                </SelectTrigger>
                <SelectContent>
                  {dynamicRates.map((r) => (
                    <SelectItem key={r.code} value={r.code}>
                      {r.label} — {formatINR(r.rate_per_unit)} / {r.unit}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div className="space-y-1.5">
                <Label className="text-xs font-medium text-muted-foreground">Quantity</Label>
                <Input
                  type="number"
                  value={form.quantity}
                  onChange={(e) => setForm((f) => ({ ...f, quantity: e.target.value }))}
                  placeholder="1"
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs font-medium text-muted-foreground">Unit</Label>
                <Input
                  value={form.unit}
                  onChange={(e) => setForm((f) => ({ ...f, unit: e.target.value }))}
                  placeholder="unit / sqm"
                />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs font-medium text-muted-foreground">Rate / Unit (₹)</Label>
                <Input
                  type="number"
                  value={form.rate_per_unit}
                  onChange={(e) => setForm((f) => ({ ...f, rate_per_unit: e.target.value }))}
                  placeholder="e.g. 2500.50"
                />
              </div>
            </div>

            <Separator />

            <div className="space-y-1.5">
              <Label className="text-xs font-medium text-muted-foreground">
                Or: Expert Certificate Amount (Overrides Rate Book)
              </Label>
              <div className="grid grid-cols-2 gap-3">
                <Input
                  type="number"
                  value={form.expert_amount}
                  onChange={(e) => setForm((f) => ({ ...f, expert_amount: e.target.value }))}
                  placeholder="Certified ₹ amount"
                />
                <Input
                  value={form.cert_file_id}
                  onChange={(e) => setForm((f) => ({ ...f, cert_file_id: e.target.value }))}
                  placeholder="Valuation Cert File ID"
                />
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setAddDialogOpen(false)}>
              Cancel
            </Button>
            <Button
              className="bg-brand text-white hover:bg-warning-soft700"
              disabled={!form.payee_name || addLineMutation.isPending}
              onClick={() => {
                const payload: any = {
                  payroll_id: payroll.id,
                  line_kind: form.line_kind,
                  paf_id: form.paf_id || undefined,
                  paf_asset_id: form.paf_asset_id || undefined,
                  payee_name: form.payee_name,
                  payee_pan_last4: form.payee_pan_last4 || undefined,
                  quantity: form.quantity ? Number(form.quantity) : 1,
                  unit: form.unit || 'unit',
                  sor_rate_code: form.sor_rate_code || undefined,
                  rate_per_unit: form.rate_per_unit ? Number(form.rate_per_unit) : undefined,
                  expert_amount: form.expert_amount ? Number(form.expert_amount) : undefined,
                  valuation_cert_file_ids: form.cert_file_id ? [form.cert_file_id] : [],
                }
                addLineMutation.mutate(payload)
              }}
            >
              {addLineMutation.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Plus className="mr-2 h-4 w-4" />}
              Save Line Item
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  )
}

// ─── TAB 3: Vulnerability Benefits ───────────────────────────────────────────
function VulnerabilityBenefitsTab({
  payroll,
  onOpenGenerateModal,
}: {
  payroll: RnrPayroll
  onOpenGenerateModal: () => void
}) {
  const isDrafting = payroll.state === 'Drafting'
  const vulnLines = (payroll.lines || []).filter(
    (l) => l.line_kind === 'VULNERABLE' || l.vulnerability_flag != null
  )

  const getVulnBadge = (flag?: string | null) => {
    switch (flag) {
      case 'FEMALE_HEADED':
        return <Badge className="bg-destructive-soft text-destructive-soft-foreground border-destructive">Female-Headed (₹25,000)</Badge>
      case 'DISABLED_MEMBER':
        return <Badge className="bg-info-soft text-info-soft-foreground border-info">Disabled Member (₹30,000)</Badge>
      case 'SC_ST':
        return <Badge className="bg-warning-soft text-warning-soft-foreground border-warning dark:bg-warning-soft dark:text-warning-soft-foreground">SC / ST Category (₹20,000)</Badge>
      case 'BPL':
        return <Badge className="bg-success-soft text-success-soft-foreground border-success dark:bg-success-soft dark:text-success-soft-foreground">Below Poverty Line (₹15,000)</Badge>
      default:
        return <Badge variant="outline">Vulnerable Family</Badge>
    }
  }

  const columns: Column<RnrLine>[] = [
    {
      key: 'payee_name',
      header: 'Beneficiary',
      sortable: true,
      render: (r) => (
        <div>
          <p className="font-semibold text-xs text-foreground">{r.payee_name || r.beneficiary_name}</p>
          <p className="font-mono text-xs text-muted-foreground">PAF: {r.paf_id || 'N/A'}</p>
        </div>
      ),
    },
    {
      key: 'vulnerability_flag',
      header: 'Vulnerability Category',
      render: (r) => getVulnBadge(r.vulnerability_flag || r.entitlement_type),
    },
    {
      key: 'valuation_amount',
      header: 'Statutory Grant',
      align: 'right',
      render: (r) => (
        <span className="font-bold tabular-nums text-foreground">
          {formatINR(Number(r.amount || r.valuation_amount || 0))}
        </span>
      ),
    },
    {
      key: '_badge',
      header: 'Engine Status',
      align: 'center',
      render: () => (
        <Badge variant="outline" className="text-xs border-success bg-success-soft text-success-soft-foreground dark:bg-success-soft">
          Auto-Generated
        </Badge>
      ),
    },
  ]

  const totalVuln = vulnLines.reduce((acc, l) => acc + Number(l.amount || l.valuation_amount || 0), 0)

  return (
    <SectionCard
      title="Vulnerability Benefits &amp; Special Allowances"
      icon={Sparkles}
      description="Automated statutory additions for vulnerable households per Schedule II RFCTLARR &amp; CIL R&amp;R Policy"
      action={
        isDrafting && (
          <Button size="sm" className="bg-brand hover:bg-brand/90 text-white" onClick={onOpenGenerateModal}>
            <Sparkles className="mr-1.5 h-4 w-4" />
            Auto-Generate Benefits
          </Button>
        )
      }
    >
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-4">
        <div className="rounded-lg border border-destructive bg-destructive-soft/50 p-3 dark:border-destructive dark:bg-destructive-soft/20">
          <p className="text-xs font-semibold text-destructive-soft-foreground dark:text-destructive-soft-foreground">Female-Headed</p>
          <p className="text-base font-bold text-destructive-soft-foreground dark:text-destructive-soft-foreground">₹25,000</p>
        </div>
        <div className="rounded-lg border border-info bg-info-soft/50 p-3 dark:border-info dark:bg-info-soft/20">
          <p className="text-xs font-semibold text-info dark:text-info-soft-foreground">Disabled Member</p>
          <p className="text-base font-bold text-info-soft-foreground dark:text-info">₹30,000</p>
        </div>
        <div className="rounded-lg border border-warning bg-warning-soft/50 p-3 dark:border-warning dark:bg-warning-soft/20">
          <p className="text-xs font-semibold text-warning-soft-foreground dark:text-brand-soft-foreground">SC / ST Household</p>
          <p className="text-base font-bold text-warning-soft-foreground dark:text-warning-soft-foreground">₹20,000</p>
        </div>
        <div className="rounded-lg border border-success bg-success-soft/50 p-3 dark:border-success dark:bg-success-soft/20">
          <p className="text-xs font-semibold text-success-soft-foreground900 dark:text-success-soft-foreground">BPL Household</p>
          <p className="text-base font-bold text-success-soft-foreground dark:text-success-soft-foreground">₹15,000</p>
        </div>
      </div>

      <DataTable
        columns={columns}
        data={vulnLines}
        getRowId={(r) => r.id}
        pageSize={10}
        emptyMessage="No vulnerability benefits generated yet. Click 'Auto-Generate Benefits' to evaluate PAF records."
      />

      {vulnLines.length > 0 && (
        <div className="mt-4 flex items-center justify-between rounded-lg border border-border/60 bg-muted/20 px-4 py-3">
          <span className="text-xs font-medium uppercase text-muted-foreground">Total Vulnerability Grants</span>
          <span className="text-lg font-bold text-warning-soft-foreground dark:text-warning-soft-foreground tabular-nums">
            {formatINR(totalVuln)}
          </span>
        </div>
      )}
    </SectionCard>
  )
}

// ─── TAB 5: Publication & M8 Convergence Order ────────────────────────────────
function PublicationConvergenceTab({
  payroll,
  onOpenPublishModal,
}: {
  payroll: RnrPayroll
  onOpenPublishModal: () => void
}) {
  // M7-5 canonical gates: publication is invoked FROM CmdSanction and the
  // machine terminates at RnRAwardApproved — no standalone 'Published' state.
  const isAwardApproved = payroll.state === rnrConfig.payrollStates.RNR_AWARD_APPROVED
  const canPublish = payroll.state === rnrConfig.publishPreconditionState

  let metaObj: any = {}
  try {
    metaObj = payroll.meta ? JSON.parse(payroll.meta) : {}
  } catch {
    metaObj = {}
  }

  const publicationRecord = metaObj.award_publication

  return (
    <div className="space-y-6">
      {/* Statutory Award Banner */}
      <SectionCard
        title="Statutory R&amp;R Award Sanction"
        icon={Award}
        description="Official award reference allocated upon CMD statutory sanction"
        action={
          canPublish && (
            <Button size="sm" className="bg-brand hover:bg-brand/90 text-white" onClick={onOpenPublishModal}>
              <Award className="mr-1.5 h-4 w-4" />
              Publish Award
            </Button>
          )
        }
      >
        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 rounded-xl border border-warning bg-warning-soft/50 p-4 dark:border-warning dark:bg-warning-soft/30">
          <div>
            <span className="text-xs font-medium text-warning-soft-foreground dark:text-warning-soft-foreground uppercase tracking-wide">
              Official R&amp;R Award Reference Number
            </span>
            <p className="mt-1 font-mono text-xl font-bold text-foreground">
              {payroll.rr_award_no || 'Pending Final Sanction'}
            </p>
          </div>
          <StateBadge state={payroll.state} meta={RNR_STATE_META[payroll.state]} size="md" />
        </div>

        {/* Publication details if published */}
        {publicationRecord && (
          <div className="mt-4 space-y-2 rounded-lg border border-border/60 bg-card p-4 text-xs">
            <h4 className="font-semibold text-foreground flex items-center gap-1.5">
              <CheckCircle2 className="h-4 w-4 text-success" />
              Official Publication Record
            </h4>
            <div className="grid grid-cols-2 gap-3 pt-1">
              <div>
                <span className="text-muted-foreground">Published By:</span>
                <p className="font-medium">{publicationRecord.published_by}</p>
              </div>
              <div>
                <span className="text-muted-foreground">Published At:</span>
                <p className="font-mono">{new Date(publicationRecord.published_at).toLocaleString()}</p>
              </div>
              {publicationRecord.website_url && (
                <div className="col-span-2">
                  <span className="text-muted-foreground">Website Notice:</span>
                  <a
                    href={publicationRecord.website_url}
                    target="_blank"
                    rel="noreferrer"
                    className="block font-mono text-warning hover:underline truncate"
                  >
                    {publicationRecord.website_url}
                  </a>
                </div>
              )}
              {publicationRecord.newspaper_references?.length > 0 && (
                <div className="col-span-2">
                  <span className="text-muted-foreground">Newspaper Publications:</span>
                  <p className="font-medium">{publicationRecord.newspaper_references.join(', ')}</p>
                </div>
              )}
            </div>
          </div>
        )}
      </SectionCard>

      {/* M8 Convergence Order Readiness Panel */}
      <SectionCard
        title="M8 Convergence Order Readiness"
        icon={FileCheck}
        description="Gate unlock criteria for M8 final possession and joint land-asset convergence order"
      >
        <div className="space-y-3">
          <div className="flex items-center justify-between rounded-lg border border-border/60 p-3">
            <div className="flex items-center gap-2.5">
              {isAwardApproved ? (
                <CheckCircle2 className="h-5 w-5 text-success" />
              ) : (
                <AlertCircle className="h-5 w-5 text-warning" />
              )}
              <div>
                <p className="text-xs font-semibold">R&amp;R Asset Award Sanctioned</p>
                <p className="text-xs text-muted-foreground">
                  Requires CMD approval (RnRAwardApproved or Published state)
                </p>
              </div>
            </div>
            <Badge variant={isAwardApproved ? 'default' : 'secondary'} className={isAwardApproved ? 'bg-brand' : ''}>
              {isAwardApproved ? 'Satisfied' : 'Pending'}
            </Badge>
          </div>

          <div className="flex items-center justify-between rounded-lg border border-border/60 p-3">
            <div className="flex items-center gap-2.5">
              {payroll.rr_award_no ? (
                <CheckCircle2 className="h-5 w-5 text-success" />
              ) : (
                <AlertCircle className="h-5 w-5 text-warning" />
              )}
              <div>
                <p className="text-xs font-semibold">Statutory Award Number Allocated</p>
                <p className="text-xs text-muted-foreground">
                  Official award identifier assigned to batch
                </p>
              </div>
            </div>
            <Badge variant={payroll.rr_award_no ? 'default' : 'secondary'} className={payroll.rr_award_no ? 'bg-brand' : ''}>
              {payroll.rr_award_no ? 'Satisfied' : 'Pending'}
            </Badge>
          </div>

          <div className="flex items-center justify-between rounded-lg border border-border/60 p-3">
            <div className="flex items-center gap-2.5">
              {(payroll.lines?.length ?? 0) > 0 ? (
                <CheckCircle2 className="h-5 w-5 text-success" />
              ) : (
                <AlertCircle className="h-5 w-5 text-warning" />
              )}
              <div>
                <p className="text-xs font-semibold">Payee Schedule Reconciled</p>
                <p className="text-xs text-muted-foreground">
                  Batch contains verified entitlement and valuation lines
                </p>
              </div>
            </div>
            <Badge variant={(payroll.lines?.length ?? 0) > 0 ? 'default' : 'secondary'} className={(payroll.lines?.length ?? 0) > 0 ? 'bg-brand' : ''}>
              {(payroll.lines?.length ?? 0) > 0 ? 'Satisfied' : 'Pending'}
            </Badge>
          </div>

          {/* Convergence Readiness Status */}
          <div className={`mt-4 rounded-xl border p-4 text-center ${
            isAwardApproved
              ? 'border-success bg-success-soft text-success-soft-foreground dark:border-success dark:bg-success-soft/40 dark:text-success-soft-foreground'
              : 'border-warning bg-warning-soft text-warning-soft-foreground dark:border-warning dark:bg-warning-soft/40 dark:text-warning-soft-foreground'
          }`}>
            <p className="text-sm font-bold">
              {isAwardApproved
                ? 'Ready for M8 Convergence Order Integration'
                : 'Pending Statutory Sanctions for M8 Gate Unlock'}
            </p>
            <p className="mt-1 text-xs opacity-80">
              {isAwardApproved
                ? 'R&R asset payroll satisfies all prerequisite gates to converge with M4 Land Compensation for final possession hand-over.'
                : 'Complete the 7-stage approval spine to unlock the joint convergence order.'}
            </p>
          </div>
        </div>
      </SectionCard>
    </div>
  )
}

export default RnrAssetView
