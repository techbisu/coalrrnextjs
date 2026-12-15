'use client'

import * as React from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import {
  SectionCard,
  StateBadge,
  DataTable,
  UnifiedWorkflowTimeline,
  StageProgressLine,
  ManualMilestonePanel,
  DownloadDossierButton,
} from '@/shared/components/coalrr'
import type { Milestone, Column } from '@/shared/components/coalrr'
import { GenericWorkflowActionCenter } from '@/shared/components/coalrr/workflow'
import { GenericChecklistWorkspace } from '@/core/checklist/components/GenericChecklistWorkspace'
import { formatINR, formatNumber, maskPan } from '@/lib/utils/formatters'
import { resolveRnrModeSummary } from '@/lib/utils/acq-mode'
import { routes } from '@/lib/url/UrlService'
import { MODULE_CODES, CHECKABLE_ENTITY_TYPES, WORKFLOW_CODES } from '@/core/config/module-codes.config'
import { rnrConfig } from '@/core/config/rnr.config'
import { WORKFLOW_STAGE } from '@/core/config/workflow-stages'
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
  CheckSquare, HelpCircle, FileCheck, Layers, Users, Trash2
} from 'lucide-react';

import dynamic from 'next/dynamic';
import { SectionSkeleton } from '@/shared/components/coalrr/SectionSkeleton';

// Static imports to avoid Turbopack dynamic import chunk loading issues
import { PayeeScheduleTab } from './rnr/PayeeScheduleTab';
import { AssetValuationTab } from './rnr/AssetValuationTab';

import { VulnerabilityBenefitsTab } from './rnr/VulnerabilityBenefitsTab';

const PublicationConvergenceTab = dynamic(
  () => import('./rnr/PublicationConvergenceTab').then((m) => ({ default: m.PublicationConvergenceTab })),
  { loading: () => <SectionSkeleton /> }
);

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

export interface PafRecord {
  id: string
  pafNumber: string
  beneficiary_name: string
  pan_last4?: string | null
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
  proposal_code?: string
  proj_cd?: string
  project_name?: string
  acq_mode_id?: number | null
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
  if (!r.ok) {
    throw new Error(`Dynamic rates request failed (${r.status})`)
  }
  return r.json()
}

async function fetchProposals(): Promise<ProposalOption[]> {
  const r = await fetch('/api/proposals')
  if (!r.ok) return []
  const json = await r.json()
  const list = Array.isArray(json) ? json : json?.data || []
  return list.map((p: any) => {
    const formattedCode =
      p.proposal_code ||
      p.proposal_no ||
      p.schedule_code ||
      p.proposal_title ||
      p.acq_proposal_no ||
      (p.id ? `Proposal #${p.id.slice(0, 8)}` : 'Proposal')
    return {
      id: p.id || p.proposal_id,
      proposal_no: formattedCode,
      proposal_code: formattedCode,
      proj_cd: p.proj_cd || p.project_id || '',
      project_name: p.project_name || p.projectName || p.proj_cd || p.project_id || '',
      acq_mode_id:
        p.acq_mode_id != null && Number.isFinite(Number(p.acq_mode_id))
          ? Number(p.acq_mode_id)
          : null,
    }
  })
}

async function fetchPafRecords(): Promise<PafRecord[]> {
  const r = await fetch('/api/paf/family')
  if (!r.ok) {
    throw new Error(`PAF family request failed (${r.status})`)
  }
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

  // Both datasets are only needed by the valuation and vulnerability surfaces.
  // Fetching them at workspace mount pulled every PAF family in the system into
  // client memory before any payroll was even selected.
  const { data: pafRecords = [] } = useQuery({
    queryKey: ['paf-records'],
    queryFn: fetchPafRecords,
    enabled: activeTab === 'valuation-evidence' || activeTab === 'vulnerability-benefits',
  })

  const { data: dynamicRates = [] } = useQuery({
    queryKey: ['rnr-dynamic-rates'],
    queryFn: fetchDynamicRates,
    enabled: activeTab === 'valuation-evidence',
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
      const targetProposal = proposals?.find((prop) => prop.id === proposal_id)
      const derivedMode = resolveRnrModeSummary(targetProposal?.acq_mode_id)
      const payload: {
        proposal_id: string
        acq_mode_id?: number
        is_rfctlarr_mode?: boolean
      } = { proposal_id }
      if (derivedMode.acq_mode_id !== null) {
        payload.acq_mode_id = derivedMode.acq_mode_id
        payload.is_rfctlarr_mode = derivedMode.is_rfctlarr_mode
      }
      const r = await fetch('/api/rnr-payrolls', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
      if (!r.ok) {
        const d = await r.json().catch(() => ({}))
        throw new Error(d.error ?? 'Failed to create R&R payroll')
      }
      return r.json()
    },
    onSuccess: (p: RnrPayroll) => {
      const linkedProposal = proposals?.find((prop) => prop.id === p.proposal_id)
      const linkedLabel =
        linkedProposal?.proposal_code ||
        linkedProposal?.proposal_no ||
        p.projectName ||
        (p.proposal_id ? `Proposal #${p.proposal_id.slice(0, 8)}` : 'Proposal')
      toast.success(`R&R Payroll ${p.payroll_code} created`, { description: `Linked to ${linkedLabel}` })
      setExplicitPayrollId(p.id)
      setCreateDialogOpen(false)
      setSelectedProposalId('')
      qc.invalidateQueries({ queryKey: ['rnr-payrolls'] })
    },
    onError: (e: Error) => toast.error('Creation failed', { description: e.message }),
  })

  const populateMutation = useMutation({
    mutationFn: async () => {
      if (!payroll) return
      const r = await fetch(`/api/rnr-payrolls/${payroll.id}/populate-lines`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ proposal_id: payroll.proposal_id }),
      })
      if (!r.ok) {
        const d = await r.json().catch(() => ({}))
        throw new Error(d.error ?? 'Failed to populate R&R payroll lines')
      }
      return r.json()
    },
    onSuccess: (data: any) => {
      const message =
        data?.message ||
        (data?.lines_created != null
          ? `Materialized ${data.lines_created} lines for ${data.families_processed ?? 0} families`
          : 'Lines materialized from PAF Census successfully')
      toast.success(message)
      qc.invalidateQueries({ queryKey: ['rnr-payroll', selectedId] })
      qc.invalidateQueries({ queryKey: ['rnr-payrolls'] })
    },
    onError: (e: Error) => toast.error('Assembly failed', { description: e.message }),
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
      const data = await res.json()
      return data.milestones || []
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
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-warning/10 text-warning dark:bg-warning/20 dark:text-warning">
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

        {payroll && (() => {
          const linkedProposal = proposals?.find((prop) => prop.id === payroll.proposal_id)
          const propLabel =
            linkedProposal?.proposal_code ||
            linkedProposal?.proposal_no ||
            (payroll.proposal_id ? `Proposal #${payroll.proposal_id.slice(0, 8)}` : `Batch #${payroll.id.slice(0, 8)}`)
          const subtitle = payroll.projectName ? `${payroll.projectName} · ${propLabel}` : propLabel
          return (
            <div className="flex items-center gap-4">
              <div className="text-right">
                <p className="font-mono text-base font-semibold">{payroll.payroll_code}</p>
                <p className="text-xs text-muted-foreground">{subtitle}</p>
              </div>
              <StateBadge state={payroll.state} size="md" />
            </div>
          )
        })()}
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
            <>
              <DownloadDossierButton
                entityType={CHECKABLE_ENTITY_TYPES.RNR_PAYROLL}
                entityId={payroll.id}
                scheduleCodeOrRef={payroll.payroll_code || payroll.id}
                state={payroll.state}
                variant="outline"
                size="sm"
                className="h-9 text-xs"
              />
              <Button
                size="sm"
                variant="outline"
                className="border-warning text-warning-foreground hover:bg-warning-soft hover:text-warning-soft-foreground"
                onClick={() => populateMutation.mutate()}
                disabled={payroll.state !== WORKFLOW_STAGE.DRAFTING || populateMutation.isPending}
              >
                {populateMutation.isPending ? (
                  <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />
                ) : (
                  <Users className="mr-1.5 h-4 w-4" />
                )}
                Assemble from PAF Census
              </Button>
            </>
          )}
          <Button
            size="sm"
            className="bg-brand text-white hover:bg-brand/90"
            onClick={() => setCreateDialogOpen(true)}
          >
            <Plus className="mr-1.5 h-4 w-4" />
            New R&R Payroll
          </Button>
        </div>
      </div>

      {/* ── Canonical Workflow Stage Progress Bar ── */}
      {selectedId && payroll && (
        <StageProgressLine
          workflowCode={WORKFLOW_CODES.RNR_PAYROLL}
          currentStateCode={payroll.state}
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
                  readonly={payroll.state === WORKFLOW_STAGE.RNR_AWARD_APPROVED}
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
                qc.invalidateQueries({ queryKey: ['workflow-history'] })
                qc.invalidateQueries({ queryKey: ['workflow-states'] })
              }}
            />

            {/* Unified Workflow Timeline & Audit Trail (DEC-40) */}
            <UnifiedWorkflowTimeline
              moduleCode={WORKFLOW_CODES.RNR_PAYROLL}
              flowCode={WORKFLOW_CODES.RNR_PAYROLL}
              entityId={payroll.id}
              entityType={CHECKABLE_ENTITY_TYPES.RNR_PAYROLL}
              defaultOpen={false}
              sortOrder="desc"
              showStepper={false}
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
                  {proposals?.map((p) => {
                    const label = p.project_name ? `${p.proposal_no} (${p.project_name})` : p.proposal_no
                    return (
                      <SelectItem key={p.id} value={p.id}>
                        {label}
                      </SelectItem>
                    )
                  })}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label className="text-xs font-medium text-muted-foreground">Governing Acquisition Policy</Label>
              {(() => {
                const selectedProposal = proposals?.find((p) => p.id === selectedProposalId)
                const derivedPolicy = resolveRnrModeSummary(selectedProposal?.acq_mode_id)
                if (!selectedProposalId) {
                  return (
                    <div className="rounded-md border border-dashed border-border/80 bg-muted/20 px-3 py-2 text-xs text-muted-foreground">
                      Select an acquisition proposal to resolve its governing policy automatically.
                    </div>
                  )
                }
                if (derivedPolicy.error) {
                  return (
                    <div className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive">
                      {derivedPolicy.error}
                    </div>
                  )
                }
                if (derivedPolicy.alias) {
                  return (
                    <div className="flex items-center justify-between gap-2 rounded-md border border-border/80 bg-muted/30 px-3 py-2 text-xs">
                      <div className="flex items-center gap-2 min-w-0">
                        <Badge variant="outline" className="shrink-0 font-mono">
                          {derivedPolicy.alias}
                        </Badge>
                        <span className="truncate font-medium text-foreground">
                          {rnrConfig.modes[derivedPolicy.alias].label}
                        </span>
                      </div>
                      <span className="shrink-0 font-mono text-[11px] text-muted-foreground">
                        Mode #{derivedPolicy.acq_mode_id} · Locked
                      </span>
                    </div>
                  )
                }
                return (
                  <div className="rounded-md border border-border/80 bg-muted/30 px-3 py-2 text-xs text-muted-foreground">
                    Derived automatically on server from the selected proposal.
                  </div>
                )
              })()}
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setCreateDialogOpen(false)}>
              Cancel
            </Button>
            <Button
              className="bg-brand hover:bg-brand/90 text-white"
              disabled={
                !selectedProposalId ||
                createMutation.isPending ||
                Boolean(
                  resolveRnrModeSummary(
                    proposals?.find((p) => p.id === selectedProposalId)?.acq_mode_id
                  ).error
                )
              }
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
              className="bg-brand text-white hover:bg-brand/90"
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
              className="bg-brand text-white hover:bg-brand/90"
              disabled={!publishForm.village_pasting_confirmed || publishMutation.isPending}
              onClick={handlePublishSubmit}
            >
              {publishMutation.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Award className="mr-2 h-4 w-4" />}
              Publish Award
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>


    </div>
  )
}

