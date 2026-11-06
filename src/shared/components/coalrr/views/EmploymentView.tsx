'use client'

import * as React from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { SectionCard, StateBadge } from '@/shared/components/coalrr'
import { formatNumber } from '@/lib/utils/formatters'
import { employmentConfig } from '@/core/config/employment.config'
import { MODULE_CODES, CHECKABLE_ENTITY_TYPES } from '@/core/config/module-codes.config'
import { DOCUMENT_TEMPLATES } from '@/core/config/document-engine.config'
import { GenericChecklistWorkspace } from '@/core/checklist/components/GenericChecklistWorkspace'
import { GenericWorkflowActionCenter } from '@/shared/components/coalrr/workflow/GenericWorkflowActionCenter'
import { UnifiedWorkflowTimeline } from '@/shared/components/coalrr/workflow/UnifiedWorkflowTimeline'
import { DocumentWorkspaceModal } from '@/shared/components/coalrr/DocumentWorkspaceModal'
import { Button } from '@/shared/components/ui/button'
import { Badge } from '@/shared/components/ui/badge'
import { Input } from '@/shared/components/ui/input'
import { Label } from '@/shared/components/ui/label'
import { Progress } from '@/shared/components/ui/progress'
import { Separator } from '@/shared/components/ui/separator'
import { Alert, AlertDescription } from '@/shared/components/ui/alert'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/shared/components/ui/tabs'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/shared/components/ui/dialog'
import { toast } from 'sonner'
import {
  Users,
  TrendingUp,
  CheckCircle2,
  AlertCircle,
  Lock,
  Loader2,
  BarChart3,
  Shield,
  FileText,
  Clock,
  Award,
  Briefcase,
  Download,
  CheckCircle,
  XCircle,
  Copy,
  Search,
  ExternalLink,
  ChevronRight,
  ListChecks,
  History,
  FileCheck2,
  Sparkles,
  Building2,
  UserCheck,
  Scale,
  ShieldCheck,
} from 'lucide-react'
import { useAppTranslation } from '@/localization/hooks/useAppTranslation'
import { cn } from '@/lib/utils'

// ─── Types ─────────────────────────────────────────────────────

interface Contribution {
  share_acres: string
  claimant_name: string
  plot_number: string
}

interface TemporalFormIX {
  proj_cd: string
  project_name: string
  total_project_area_acres: number
  consumed_acres: number
  remaining_acres: number
  consumption_percentage: number
}

interface TemporalFormX {
  proj_cd: string
  project_name: string
  sanctioned_jobs: number
  consumed_jobs: number
  remaining_jobs: number
  quota_exhaustion_percentage: number
  quota_position_label: string
}

interface EmploymentApp {
  id: string
  application_id: string
  application_code: string
  project_id: string
  projectName: string
  nominee_name: string
  nominee_gender?: string
  nominee_category?: string
  state: string
  job_serial_no?: number | null
  job_serial_code?: string | null
  pool_id?: string | null
  nominee_pool?: {
    pool_id: string
  } | null

  // Temporal data
  form_ix?: TemporalFormIX
  form_x?: TemporalFormX
  form_ix_balance_acres: string
  form_x_balance_jobs: number

  // Live threshold
  livePooledAcreage: string
  threshold: string
  hasCrossedThreshold: boolean
  remainingToThreshold: string
  apply_button_unlocked: boolean
  exception_flags: string | null
  contributionCount: number
  contributions: Contribution[]
  entry_ts: string
  updt_ts?: string | null
}

interface GateCheckItem {
  gate_no: number
  code: string
  title: string
  status: 'PASSED' | 'FAILED' | 'NOT_APPLICABLE' | 'PENDING'
  message: string
  details?: Record<string, unknown>
}

interface GateCheckResponse {
  application_id: string
  application_code: string
  all_gates_passed: boolean
  can_appoint: boolean
  current_state: string
  gates: GateCheckItem[]
}

// ─── Canonical 9-State Configuration ──────────────────────────

const CANONICAL_STATES = [
  'POOLING',
  'THRESHOLD_MET',
  'FORM_V_SUBMITTED',
  'UNIT_VERIFICATION',
  'AREA_VERIFICATION',
  'HQ_SCREENING',
  'WEBSITE_PUBLICATION',
  'APPOINTED',
  'REJECTED',
] as const

const LINEAR_STEP_SEQUENCE = [
  'POOLING',
  'THRESHOLD_MET',
  'FORM_V_SUBMITTED',
  'UNIT_VERIFICATION',
  'AREA_VERIFICATION',
  'HQ_SCREENING',
  'WEBSITE_PUBLICATION',
  'APPOINTED',
] as const

const STATE_CONFIG: Record<string, { color: string; label: string; stepOrder: number }> = {
  POOLING: { color: 'bg-muted text-foreground border-border', label: 'Pooling', stepOrder: 1 },
  THRESHOLD_MET: { color: 'bg-blue-50 text-blue-700 border-blue-300 dark:bg-blue-950/40 dark:text-blue-300', label: 'Threshold Met', stepOrder: 2 },
  FORM_V_SUBMITTED: { color: 'bg-blue-50 text-blue-700 border-blue-300 dark:bg-blue-950/40 dark:text-blue-300', label: 'Form-V Submitted', stepOrder: 3 },
  UNIT_VERIFICATION: { color: 'bg-blue-50 text-blue-700 border-blue-300 dark:bg-blue-950/40 dark:text-blue-300', label: 'Unit Verification', stepOrder: 4 },
  AREA_VERIFICATION: { color: 'bg-blue-50 text-blue-700 border-blue-300 dark:bg-blue-950/40 dark:text-blue-300', label: 'Area Verification', stepOrder: 5 },
  HQ_SCREENING: { color: 'bg-amber-50 text-amber-700 border-amber-300 dark:bg-amber-950/40 dark:text-amber-300', label: 'HQ Screening', stepOrder: 6 },
  WEBSITE_PUBLICATION: { color: 'bg-blue-50 text-blue-700 border-blue-300 dark:bg-blue-950/40 dark:text-blue-300', label: 'Website Publication', stepOrder: 7 },
  APPOINTED: { color: 'bg-emerald-50 text-emerald-700 border-emerald-300 dark:bg-emerald-950/40 dark:text-emerald-300', label: 'Appointed', stepOrder: 8 },
  REJECTED: { color: 'bg-rose-50 text-rose-700 border-rose-300 dark:bg-rose-950/40 dark:text-rose-300', label: 'Rejected', stepOrder: 9 },

  // Shims
  Drafting: { color: 'bg-muted text-foreground border-border', label: 'Drafting', stepOrder: 1 },
  Submitted: { color: 'bg-blue-50 text-blue-700 border-blue-300 dark:bg-blue-950/40 dark:text-blue-300', label: 'Submitted', stepOrder: 3 },
  MathVerification: { color: 'bg-blue-50 text-blue-700 border-blue-300 dark:bg-blue-950/40 dark:text-blue-300', label: 'Math Verification', stepOrder: 4 },
  CL4Checklist: { color: 'bg-blue-50 text-blue-700 border-blue-300 dark:bg-blue-950/40 dark:text-blue-300', label: 'CL-4 Checklist', stepOrder: 5 },
  AwaitingHQ: { color: 'bg-amber-50 text-amber-700 border-amber-300 dark:bg-amber-950/40 dark:text-amber-300', label: 'Awaiting HQ', stepOrder: 6 },
  TransparencyWindow: { color: 'bg-blue-50 text-blue-700 border-blue-300 dark:bg-blue-950/40 dark:text-blue-300', label: 'Transparency Window', stepOrder: 7 },
  Completed: { color: 'bg-emerald-50 text-emerald-700 border-emerald-300 dark:bg-emerald-950/40 dark:text-emerald-300', label: 'Completed', stepOrder: 8 },
}

async function fetchEmploymentApps(): Promise<EmploymentApp[]> {
  const r = await fetch('/api/employment')
  if (!r.ok) throw new Error('Failed to load employment applications')
  return r.json()
}

async function fetchApplicationGates(id: string): Promise<GateCheckResponse> {
  const r = await fetch(`/api/employment/${id}/gates`)
  if (!r.ok) throw new Error('Failed to load application gate status')
  return r.json()
}

// ─── Main Component ────────────────────────────────────────────

export function EmploymentView() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const idFromUrl = searchParams.get('id')
  const t = useAppTranslation('employment')
  const qc = useQueryClient()
  const [selectedId, setSelectedId] = React.useState<string | null>(null)
  const [filter, setFilter] = React.useState('All')
  const [searchQuery, setSearchQuery] = React.useState('')
  const [activeTab, setActiveTab] = React.useState<'dossier' | 'checklist' | 'gates' | 'timeline'>('dossier')

  // Document workspace modal state
  const [docWorkspaceOpen, setDocWorkspaceOpen] = React.useState(false)
  const [selectedDocTemplate, setSelectedDocTemplate] = React.useState<string>(DOCUMENT_TEMPLATES.FORM_V)

  // Appointment dialog state
  const [appointDialogOpen, setAppointDialogOpen] = React.useState(false)
  const [postTitle, setPostTitle] = React.useState('General Mazdoor (Cat-I)')
  const [unitCd, setUnitCd] = React.useState('UNIT-01')
  const [joiningDate, setJoiningDate] = React.useState(
    new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10)
  )

  const { data: apps, isLoading } = useQuery({
    queryKey: ['employment'],
    queryFn: fetchEmploymentApps,
  })

  // Auto-select application from URL (?id=...) or fallback to first
  React.useEffect(() => {
    if (idFromUrl) {
      if (selectedId !== idFromUrl) {
        setSelectedId(idFromUrl)
      }
    } else if (!selectedId && apps && apps.length > 0) {
      setSelectedId(apps[0].id)
    }
  }, [apps, idFromUrl, selectedId])

  // Reset filter to 'All' if targeted application is filtered out
  React.useEffect(() => {
    if (idFromUrl && apps && apps.length > 0) {
      const targetApp = apps.find((a) => a.id === idFromUrl || a.application_id === idFromUrl)
      if (targetApp && filter !== 'All' && targetApp.state !== filter) {
        setFilter('All')
      }
    }
  }, [apps, idFromUrl, filter])

  const selected = React.useMemo(() => {
    return apps?.find((a) => a.id === selectedId || a.application_id === selectedId) ?? null
  }, [apps, selectedId])

  // Live 8-Gate checklist query
  const { data: gateData, isLoading: gatesLoading, refetch: refetchGates } = useQuery({
    queryKey: ['employment-gates', selected?.id],
    queryFn: () => fetchApplicationGates(selected!.id),
    enabled: !!selected?.id,
    refetchInterval: 15000,
  })

  // Appoint mutation
  const appointMutation = useMutation({
    mutationFn: async () => {
      if (!selected) throw new Error('No application selected')
      const r = await fetch(`/api/employment/${selected.id}/appoint`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          post_title: postTitle,
          unit_cd: unitCd,
          joining_date: joiningDate,
        }),
      })
      const data = await r.json()
      if (!r.ok) throw new Error(data.error || 'Failed to appoint nominee')
      return data
    },
    onSuccess: (data) => {
      toast.success(t('appointment_confirmed', 'Nominee Appointed Successfully!'), {
        description: `Permanent Job Serial Allocated: ${data.job_serial_code}`,
      })
      setAppointDialogOpen(false)
      qc.invalidateQueries({ queryKey: ['employment'] })
      qc.invalidateQueries({ queryKey: ['employment-gates', selected?.id] })
    },
    onError: (err: Error) => {
      toast.error(t('appointment_failed', 'Appointment Rejected'), {
        description: err.message,
      })
    },
  })

  const filteredApps = React.useMemo(() => {
    if (!apps) return []
    return apps.filter((a) => {
      const matchesFilter = filter === 'All' || a.state === filter
      const q = searchQuery.toLowerCase().trim()
      const matchesSearch =
        q === '' ||
        a.application_code.toLowerCase().includes(q) ||
        a.nominee_name.toLowerCase().includes(q) ||
        a.projectName.toLowerCase().includes(q)
      return matchesFilter && matchesSearch
    })
  }, [apps, filter, searchQuery])

  // Count per canonical state
  const stateCounts = React.useMemo(() => {
    const counts: Record<string, number> = {}
    for (const s of CANONICAL_STATES) {
      counts[s] = (apps ?? []).filter((a) => a.state === s).length
    }
    return counts
  }, [apps])

  if (isLoading) {
    return (
      <div className="grid grid-cols-12 gap-6">
        <div className="col-span-12 lg:col-span-3 h-96 animate-pulse rounded-lg bg-muted" />
        <div className="col-span-12 lg:col-span-5 h-96 animate-pulse rounded-lg bg-muted" />
        <div className="col-span-12 lg:col-span-4 h-96 animate-pulse rounded-lg bg-muted" />
      </div>
    )
  }

  // Dynamic Form-IX and Form-X data from temporal ledger
  const formIX = selected?.form_ix
  const formX = selected?.form_x

  const totalAreaAcres = formIX?.total_project_area_acres ?? 100
  const consumedAreaAcres = formIX?.consumed_acres ?? Number(selected?.form_ix_balance_acres || 0)
  const formIXPct = totalAreaAcres > 0 ? Math.min(100, (consumedAreaAcres / totalAreaAcres) * 100) : 0

  const totalSanctionedJobs = formX?.sanctioned_jobs ?? 50
  const consumedJobs = formX?.consumed_jobs ?? (totalSanctionedJobs - (selected?.form_x_balance_jobs ?? 0))
  const remainingJobs = formX?.remaining_jobs ?? (selected?.form_x_balance_jobs ?? 0)
  const formXPct = totalSanctionedJobs > 0 ? Math.min(100, (consumedJobs / totalSanctionedJobs) * 100) : 0

  const isAppointed = selected?.state === 'APPOINTED' || !!selected?.job_serial_code
  const permanentSerial =
    selected?.job_serial_code ||
    (isAppointed ? `JOB/${selected?.project_id}/${String(selected?.job_serial_no || 1).padStart(4, '0')}` : null)

  const openDocumentWorkspace = (templateCode: string) => {
    setSelectedDocTemplate(templateCode)
    setDocWorkspaceOpen(true)
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/40 pb-4">
        <div>
          <h2 className="text-xl font-bold tracking-tight text-foreground flex items-center gap-2">
            <Briefcase className="h-6 w-6 text-amber-600 dark:text-amber-400" />
            {t('title', 'M10 Employment Verification & Statutory Appointment Workspace')}
          </h2>
          <p className="text-xs text-muted-foreground mt-0.5">
            {t(
              'subtitle',
              'Comprehensive Colliery Desk: Dossier, Statutory Clearances, Live 8-Gate Vetting, and Unified Tier Workflow'
            )}
          </p>
        </div>
      </div>

      {/* ─── 12-Column Responsive Layout ─── */}
      <div className="grid grid-cols-12 gap-6 items-start">
        {/* ═══════════════════════════════════════════════════════════════════
            LEFT COLUMN (cols 1-3): Inbox & Application Selection
           ═══════════════════════════════════════════════════════════════════ */}
        <div className="col-span-12 lg:col-span-3 space-y-4">
          <SectionCard title={t('inbox_title', 'Applications Inbox')} icon={Users}>
            <div className="space-y-3">
              {/* Search input */}
              <div className="relative">
                <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
                <Input
                  placeholder={t('search_placeholder', 'Search nominee, code...')}
                  className="pl-8 text-xs h-8"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                />
              </div>

              {/* Status Filter Scrollable Pills */}
              <div className="flex flex-wrap gap-1">
                <button
                  onClick={() => setFilter('All')}
                  className={`rounded-full px-2.5 py-0.5 text-xs font-medium transition ${
                    filter === 'All'
                      ? 'bg-amber-500/10 text-amber-700 font-semibold dark:text-amber-300'
                      : 'bg-muted text-muted-foreground hover:bg-muted/80'
                  }`}
                >
                  All ({apps?.length ?? 0})
                </button>
                {CANONICAL_STATES.map((s) => {
                  const count = stateCounts[s] ?? 0
                  if (count === 0 && filter !== s) return null
                  const meta = STATE_CONFIG[s]
                  return (
                    <button
                      key={s}
                      onClick={() => setFilter(s)}
                      className={`rounded-full px-2 py-0.5 text-xs font-medium transition ${
                        filter === s
                          ? 'bg-amber-500/10 text-amber-700 font-semibold dark:text-amber-300'
                          : 'bg-muted/70 text-muted-foreground hover:bg-muted'
                      }`}
                    >
                      {meta?.label ?? s} ({count})
                    </button>
                  )
                })}
              </div>

              <Separator />

              {/* Applications List */}
              <div className="space-y-2 max-h-[620px] overflow-y-auto pr-1">
                {filteredApps.length === 0 ? (
                  <div className="py-8 text-center text-xs text-muted-foreground">
                    <p>{t('no_applications_match', 'No applications found matching filter')}</p>
                  </div>
                ) : (
                  filteredApps.map((app) => {
                    const isSelected = selected?.id === app.id
                    const pooled = Number(app.livePooledAcreage) || 0
                    const thresholdPct = Math.min(100, (pooled / employmentConfig.minPoolAcreage) * 100)
                    const stateMeta = STATE_CONFIG[app.state] ?? { color: 'bg-muted text-foreground', label: app.state }

                    return (
                      <div
                        key={app.id}
                        onClick={() => setSelectedId(app.id)}
                        className={`cursor-pointer rounded-lg border p-3 transition ${
                          isSelected
                            ? 'border-amber-500 bg-amber-500/10 shadow-xs dark:bg-amber-950/20'
                            : 'border-border/60 bg-card hover:border-amber-400'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="font-mono text-xs font-semibold">{app.application_code}</span>
                          <span className={`rounded px-1.5 py-0.5 text-xs font-medium border ${stateMeta.color}`}>
                            {stateMeta.label}
                          </span>
                        </div>
                        <p className="mt-1 text-xs font-medium text-foreground truncate">{app.nominee_name}</p>
                        <p className="text-xs text-muted-foreground truncate">{app.projectName}</p>

                        <div className="mt-2 flex items-center justify-between text-xs text-muted-foreground">
                          <span className="font-mono tabular-nums">{formatNumber(app.livePooledAcreage, 4)} ac</span>
                          <span className={app.hasCrossedThreshold ? 'text-emerald-600 font-semibold' : 'text-amber-600'}>
                            {thresholdPct.toFixed(0)}%
                          </span>
                        </div>
                        <Progress
                          value={thresholdPct}
                          className="h-1.5 mt-0.5"
                        />
                      </div>
                    )
                  })
                )}
              </div>
            </div>
          </SectionCard>
        </div>

        {/* ═══════════════════════════════════════════════════════════════════
            CENTER COLUMN (cols 4-8): 4-Tabbed Comprehensive Verification Workspace
           ═══════════════════════════════════════════════════════════════════ */}
        <div className="col-span-12 lg:col-span-6 space-y-6">
          {!selected ? (
            <SectionCard title={t('select_app', 'Application Dossier')} icon={FileText}>
              <div className="py-16 text-center text-sm text-muted-foreground">
                <Briefcase className="mx-auto mb-3 h-10 w-10 opacity-30 text-amber-500" />
                <p>{t('select_prompt', 'Select an application from the left panel to inspect the dossier, checklist, and gates.')}</p>
              </div>
            </SectionCard>
          ) : (
            <div className="space-y-4">
              {/* Stepper Header */}
              <div className="rounded-xl border border-border bg-card p-4 shadow-xs space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <h3 className="text-base font-bold text-foreground">
                      {selected.nominee_name} — <span className="font-mono text-sm">{selected.application_code}</span>
                    </h3>
                    <p className="text-xs text-muted-foreground">
                      {selected.projectName} · Stage: <strong>{STATE_CONFIG[selected.state]?.label ?? selected.state}</strong>
                    </p>
                  </div>
                  <div className="flex items-center gap-2 self-start sm:self-auto flex-wrap">
                    {(selected.pool_id || selected.nominee_pool?.pool_id) && (
                      <Button
                        variant="outline"
                        size="sm"
                        className="gap-1.5 text-xs font-medium"
                        onClick={() => router.push(`/nomination/${selected.pool_id || selected.nominee_pool?.pool_id}`)}
                      >
                        <Users className="h-3.5 w-3.5 text-brand" />
                        View Nominee Pool ({formatNumber(selected.livePooledAcreage, 4)} ac)
                        <ExternalLink className="h-3 w-3 opacity-60" />
                      </Button>
                    )}
                    <Badge variant="outline" className={cn('text-xs', STATE_CONFIG[selected.state]?.color)}>
                      {STATE_CONFIG[selected.state]?.label ?? selected.state}
                    </Badge>
                  </div>
                </div>

                {/* 9-Stage Pipeline Stepper */}
                <div className="rounded-lg border border-border/60 bg-muted/20 p-2.5">
                  <div className="grid grid-cols-4 sm:grid-cols-8 gap-1 text-center">
                    {LINEAR_STEP_SEQUENCE.map((st, idx) => {
                      const currentIdx = LINEAR_STEP_SEQUENCE.indexOf(selected.state as any)
                      const isDone = currentIdx > idx || selected.state === 'APPOINTED'
                      const isCurrent = selected.state === st

                      let badgeColor = 'bg-muted text-muted-foreground border-transparent'
                      if (isDone) badgeColor = 'bg-emerald-50 text-emerald-700 border-emerald-300 font-semibold dark:bg-emerald-950/40 dark:text-emerald-300'
                      if (isCurrent) badgeColor = 'bg-amber-100 text-amber-900 border-amber-400 font-bold ring-1 ring-amber-500 dark:bg-amber-950/60 dark:text-amber-200'

                      return (
                        <div key={st} className="flex flex-col items-center">
                          <span className={`w-full truncate rounded py-1 px-0.5 text-[10px] border ${badgeColor}`}>
                            {idx + 1}. {st.replace('_', ' ').slice(0, 7)}
                          </span>
                        </div>
                      )
                    })}
                  </div>
                </div>
              </div>

              {/* 4 Tabs: Dossier, Checklist, 8-Gates, Timeline */}
              <Tabs value={activeTab} onValueChange={(val: any) => setActiveTab(val)} className="w-full space-y-4">
                <TabsList className="grid w-full grid-cols-4">
                  <TabsTrigger value="dossier" className="text-xs gap-1.5">
                    <FileText className="h-3.5 w-3.5" />
                    Dossier &amp; Forms
                  </TabsTrigger>
                  <TabsTrigger value="checklist" className="text-xs gap-1.5">
                    <ListChecks className="h-3.5 w-3.5" />
                    Checklist
                  </TabsTrigger>
                  <TabsTrigger value="gates" className="text-xs gap-1.5">
                    <ShieldCheck className="h-3.5 w-3.5" />
                    8-Gate Vetting
                  </TabsTrigger>
                  <TabsTrigger value="timeline" className="text-xs gap-1.5">
                    <History className="h-3.5 w-3.5" />
                    Timeline
                  </TabsTrigger>
                </TabsList>

                {/* ─── TAB 1: DOSSIER & STATUTORY FORMS ─── */}
                <TabsContent value="dossier" className="space-y-4 focus-visible:outline-none">
                  {/* Candidate Bio Particulars */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                    <div className="rounded-lg border border-border/60 bg-card p-3">
                      <p className="text-[10px] text-muted-foreground uppercase font-semibold">Gender</p>
                      <p className="font-bold text-sm text-foreground mt-0.5">
                        {selected.nominee_gender === 'F' ? 'Female' : selected.nominee_gender === 'T' ? 'Transgender' : 'Male'}
                      </p>
                    </div>
                    <div className="rounded-lg border border-border/60 bg-card p-3">
                      <p className="text-[10px] text-muted-foreground uppercase font-semibold">Category</p>
                      <p className="font-bold text-sm text-foreground mt-0.5">{selected.nominee_category || 'General'}</p>
                    </div>
                    <div className="rounded-lg border border-border/60 bg-card p-3">
                      <p className="text-[10px] text-muted-foreground uppercase font-semibold">Pooled Acreage</p>
                      <p className="font-mono font-bold text-sm text-foreground mt-0.5">
                        {formatNumber(selected.livePooledAcreage, 4)} ac
                      </p>
                    </div>
                    <div className="rounded-lg border border-border/60 bg-card p-3">
                      <p className="text-[10px] text-muted-foreground uppercase font-semibold">Family Shares</p>
                      <p className="font-bold text-sm text-foreground mt-0.5">{selected.contributionCount} plot(s)</p>
                    </div>
                  </div>

                  {/* Temporal Form-IX & Form-X Bars */}
                  <div className="rounded-xl border border-border/60 bg-muted/10 p-4 space-y-3">
                    <h4 className="text-xs font-bold text-foreground flex items-center gap-2">
                      <Scale className="h-4 w-4 text-emerald-600" />
                      Temporal Ledger Quota Tracking (M73 Ledger Invariant)
                    </h4>

                    {/* Form-IX: Land Deducted */}
                    <div className="space-y-1 text-xs">
                      <div className="flex items-center justify-between">
                        <span className="font-medium flex items-center gap-1.5">
                          <BarChart3 className="h-3.5 w-3.5 text-emerald-600" />
                          Form-IX: Project Land Deducted for Employment
                        </span>
                        <span className="font-mono font-semibold tabular-nums">
                          {formatNumber(consumedAreaAcres, 4)} / {formatNumber(totalAreaAcres, 4)} ac
                        </span>
                      </div>
                      <Progress value={formIXPct} className="h-2" />
                      <div className="flex justify-between text-[11px] text-muted-foreground">
                        <span>{formIXPct.toFixed(1)}% land consumed</span>
                        <span>{formatNumber(totalAreaAcres - consumedAreaAcres, 4)} ac remaining</span>
                      </div>
                    </div>

                    {/* Form-X: Jobs Deducted */}
                    <div className="space-y-1 text-xs pt-1">
                      <div className="flex items-center justify-between">
                        <span className="font-medium flex items-center gap-1.5">
                          <Briefcase className="h-3.5 w-3.5 text-amber-600" />
                          Form-X: Project Employment Quota Consumption
                        </span>
                        <span className="font-mono font-semibold tabular-nums">
                          {consumedJobs} / {totalSanctionedJobs} jobs
                        </span>
                      </div>
                      <Progress value={formXPct} className="h-2" />
                      <div className="flex justify-between text-[11px] text-muted-foreground">
                        <span>{formXPct.toFixed(1)}% quota exhausted</span>
                        <span className="font-semibold text-foreground">{remainingJobs} jobs remaining</span>
                      </div>
                    </div>
                  </div>

                  {/* 5 Statutory Forms Card Grid */}
                  <div className="space-y-3">
                    <h4 className="text-xs font-bold text-foreground flex items-center gap-2">
                      <FileCheck2 className="h-4 w-4 text-emerald-600" />
                      Statutory Dossier Documents &amp; Generated Forms
                    </h4>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {[
                        {
                          code: DOCUMENT_TEMPLATES.FORM_V,
                          title: 'Form-V: Application for Employment',
                          desc: 'Statutory candidate application for permanent employment under Land Loser Scheme.',
                        },
                        {
                          code: DOCUMENT_TEMPLATES.FORM_VI,
                          title: 'Form-VI: Screening Committee Report',
                          desc: 'Colliery Committee scrutiny report on family dependency and land verification.',
                        },
                        {
                          code: DOCUMENT_TEMPLATES.FORM_C,
                          title: 'Form-C: Indemnity Bond & Undertaking',
                          desc: 'Notarized legal indemnity bond executed by land loser and nominated candidate.',
                        },
                        {
                          code: DOCUMENT_TEMPLATES.FORM_VIII,
                          title: 'Form-VIII: Land Loss Verification',
                          desc: 'Revenue certificate verifying land acquisition and title handover to ECL.',
                        },
                        {
                          code: DOCUMENT_TEMPLATES.FORM_A,
                          title: 'Form-A: Nomination Act & Pooling',
                          desc: 'Statutory nomination deed and land acreage pooling agreement.',
                        },
                      ].map((form) => (
                        <div
                          key={form.code}
                          className="rounded-xl border border-border bg-card p-3.5 space-y-2.5 text-xs shadow-2xs hover:border-border/80 transition-all"
                        >
                          <div className="flex items-start justify-between gap-1">
                            <div>
                              <span className="font-bold text-foreground">{form.title}</span>
                              <p className="text-[11px] text-muted-foreground leading-relaxed mt-0.5">
                                {form.desc}
                              </p>
                            </div>
                            <Badge variant="outline" className="text-[10px] shrink-0 font-mono">
                              {form.code}
                            </Badge>
                          </div>

                          <div className="flex items-center gap-2 pt-1 border-t border-border/50">
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => openDocumentWorkspace(form.code)}
                              className="h-7 text-xs flex-1 gap-1"
                            >
                              <FileText className="h-3.5 w-3.5" /> Open Workspace
                            </Button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </TabsContent>

                {/* ─── TAB 2: DOCUMENT CHECKLIST & ATTACHMENTS ─── */}
                <TabsContent value="checklist" className="focus-visible:outline-none">
                  <GenericChecklistWorkspace
                    moduleCode={MODULE_CODES.EMPLOYMENT_APP}
                    checkableType={CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION}
                    checkableId={selected.id}
                    userId={selected.id}
                    title="M10 Statutory Clearances & Document Checklist"
                    description="Dynamic rules engine managing operational compliance, medical fitness, and legal verification"
                    onChanged={() => {
                      qc.invalidateQueries({ queryKey: ['employment'] })
                      qc.invalidateQueries({ queryKey: ['employment-gates', selected.id] })
                    }}
                  />
                </TabsContent>

                {/* ─── TAB 3: 8-GATE STATUTORY VETTING RULES ─── */}
                <TabsContent value="gates" className="space-y-4 focus-visible:outline-none">
                  <div className="rounded-xl border border-border bg-card p-5 space-y-4 shadow-xs">
                    <div className="flex items-center justify-between border-b border-border/60 pb-3">
                      <div>
                        <h4 className="text-sm font-bold text-foreground flex items-center gap-2">
                          <ShieldCheck className="h-5 w-5 text-emerald-600" />
                          Live 8-Gate Statutory Verification (`check_application_gates`)
                        </h4>
                        <p className="text-xs text-muted-foreground mt-0.5">
                          Every gate must PASS before the atomic appointment procedure unlocks.
                        </p>
                      </div>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => refetchGates()}
                        className="h-7 text-xs gap-1"
                      >
                        <Clock className="h-3 w-3" /> Re-evaluate
                      </Button>
                    </div>

                    {gatesLoading ? (
                      <div className="py-8 flex flex-col items-center justify-center gap-2">
                        <Loader2 className="h-6 w-6 animate-spin text-amber-600" />
                        <p className="text-xs text-muted-foreground">Evaluating 8 statutory gates in real-time...</p>
                      </div>
                    ) : (
                      <div className="space-y-2.5">
                        {gateData?.gates.map((g) => {
                          const isPassed = g.status === 'PASSED'
                          const isNA = g.status === 'NOT_APPLICABLE'
                          const isFailed = g.status === 'FAILED'

                          let icon = <Clock className="h-4 w-4 text-amber-600 shrink-0" />
                          let badgeClass = 'bg-amber-50 text-amber-700 border-amber-300 dark:bg-amber-950/40 dark:text-amber-300'

                          if (isPassed) {
                            icon = <CheckCircle className="h-4 w-4 text-emerald-600 shrink-0" />
                            badgeClass = 'bg-emerald-50 text-emerald-700 border-emerald-300 dark:bg-emerald-950/40 dark:text-emerald-300'
                          } else if (isNA) {
                            icon = <CheckCircle2 className="h-4 w-4 text-muted-foreground shrink-0" />
                            badgeClass = 'bg-muted text-muted-foreground border-border'
                          } else if (isFailed) {
                            icon = <XCircle className="h-4 w-4 text-rose-600 shrink-0" />
                            badgeClass = 'bg-rose-50 text-rose-700 border-rose-300 dark:bg-rose-950/40 dark:text-rose-300'
                          }

                          return (
                            <div
                              key={g.gate_no}
                              className="flex items-start justify-between gap-3 rounded-lg border border-border/60 bg-card p-3 transition hover:bg-muted/20"
                            >
                              <div className="flex items-start gap-2.5 min-w-0">
                                <div className="mt-0.5">{icon}</div>
                                <div>
                                  <div className="flex items-center gap-2">
                                    <span className="text-xs font-semibold text-foreground">
                                      Gate {g.gate_no}: {g.title}
                                    </span>
                                  </div>
                                  <p className="text-xs text-muted-foreground mt-0.5 leading-relaxed">{g.message}</p>
                                </div>
                              </div>
                              <span className={`shrink-0 rounded px-2 py-0.5 text-xs font-semibold border ${badgeClass}`}>
                                {g.status}
                              </span>
                            </div>
                          )
                        })}
                      </div>
                    )}
                  </div>
                </TabsContent>

                {/* ─── TAB 4: WORKFLOW AUDIT TIMELINE ─── */}
                <TabsContent value="timeline" className="focus-visible:outline-none">
                  <div className="rounded-xl border border-border bg-card p-5 space-y-4 shadow-xs">
                    <div>
                      <h4 className="text-sm font-bold text-foreground flex items-center gap-2">
                        <History className="h-5 w-5 text-amber-600" />
                        Workflow Audit Timeline &amp; Review Tier Transitions
                      </h4>
                      <p className="text-xs text-muted-foreground mt-0.5">
                        Immutable transaction log capturing officer reviews, stage advancements, returns, and remarks.
                      </p>
                    </div>

                    <UnifiedWorkflowTimeline
                      entityType={CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION}
                      entityId={selected.id}
                      moduleCode={MODULE_CODES.EMPLOYMENT_APP}
                      defaultOpen={true}
                    />
                  </div>
                </TabsContent>
              </Tabs>
            </div>
          )}
        </div>

        {/* ═══════════════════════════════════════════════════════════════════
            RIGHT COLUMN (cols 9-12): Review Tier Actions & Appointment Panel
           ═══════════════════════════════════════════════════════════════════ */}
        <div className="col-span-12 lg:col-span-3 space-y-6">
          {!selected ? (
            <SectionCard title={t('appointment_panel', 'Review & Action Center')} icon={Award}>
              <p className="py-12 text-center text-xs text-muted-foreground">
                {t('no_app_selected', 'Select an application to view workflow controls.')}
              </p>
            </SectionCard>
          ) : (
            <>
              {/* Review Tier Forward / Return Center */}
              <GenericWorkflowActionCenter
                entityType={CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION}
                entityId={selected.id}
                onActionSuccess={() => {
                  qc.invalidateQueries({ queryKey: ['employment'] })
                  qc.invalidateQueries({ queryKey: ['workflow-header'] })
                  qc.invalidateQueries({ queryKey: ['employment-gates', selected.id] })
                }}
              />

              {/* Permanent Serial Number Card */}
              <SectionCard
                title={t('permanent_serial_title', 'Permanent Job Serial Code')}
                icon={Award}
                description={t('permanent_serial_desc', 'Statutory employee identifier upon appointment')}
              >
                <div className="space-y-3">
                  {permanentSerial ? (
                    <div className="rounded-lg border border-emerald-300 bg-emerald-50/60 dark:bg-emerald-950/20 p-4 text-center space-y-1">
                      <p className="text-xs uppercase tracking-wider font-semibold text-emerald-800 dark:text-emerald-300">
                        {t('serial_allocated', 'Allocated Job Serial Code')}
                      </p>
                      <div className="flex items-center justify-center gap-2">
                        <p className="font-mono text-xl font-bold tracking-wide text-emerald-900 dark:text-emerald-200">
                          {permanentSerial}
                        </p>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-7 w-7 text-emerald-700"
                          onClick={() => {
                            navigator.clipboard.writeText(permanentSerial)
                            toast.success('Serial code copied to clipboard')
                          }}
                        >
                          <Copy className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                      <p className="text-[11px] text-emerald-700 dark:text-emerald-400">
                        {t('serial_permanent_notice', 'Immutable record in disbursement.entitlement_ledger')}
                      </p>
                    </div>
                  ) : (
                    <div className="rounded-lg border border-dashed border-border bg-muted/20 p-4 text-center space-y-1">
                      <Lock className="mx-auto h-5 w-5 text-muted-foreground/60 mb-1" />
                      <p className="text-xs font-semibold text-foreground">
                        {t('serial_pending', 'Serial Code Pending Allocation')}
                      </p>
                      <p className="text-xs text-muted-foreground font-mono">
                        JOB/{selected.project_id}/[NNNN]
                      </p>
                      <p className="text-[11px] text-muted-foreground/80">
                        Allocated atomically when all 8 gates pass and Appoint is clicked.
                      </p>
                    </div>
                  )}

                  {/* Quota Position */}
                  <div className="rounded-md border border-border/50 bg-muted/20 px-3 py-2 text-xs flex justify-between items-center">
                    <span className="text-muted-foreground">{t('quota_position', 'Quota Position')}:</span>
                    <span className="font-semibold text-foreground">
                      {isAppointed
                        ? `${selected.job_serial_no || 1} of ${totalSanctionedJobs}`
                        : `${remainingJobs} of ${totalSanctionedJobs} remaining`}
                    </span>
                  </div>
                </div>
              </SectionCard>

              {/* Appointment Execution Action */}
              <SectionCard
                title={t('appointment_execution', 'Appointment Execution')}
                icon={Briefcase}
              >
                <div className="space-y-4">
                  {isAppointed ? (
                    <Alert className="border-emerald-300 bg-emerald-50 dark:border-emerald-800 dark:bg-emerald-950/40">
                      <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                      <AlertDescription className="text-xs text-emerald-800 dark:text-emerald-300">
                        <strong>Nominee Appointed.</strong> This application has reached the terminal APPOINTED stage. Quota and land acreage have been consumed.
                      </AlertDescription>
                    </Alert>
                  ) : (
                    <>
                      {/* Live Gate Status Banner */}
                      {gateData?.all_gates_passed ? (
                        <Alert className="border-emerald-300 bg-emerald-50/60 dark:border-emerald-800 dark:bg-emerald-950/30">
                          <CheckCircle className="h-4 w-4 text-emerald-600" />
                          <AlertDescription className="text-xs text-emerald-800 dark:text-emerald-300">
                            <strong>All 8 Gates Cleared.</strong> The candidate is fully verified and ready for atomic appointment.
                          </AlertDescription>
                        </Alert>
                      ) : (
                        <Alert className="border-amber-300 bg-amber-50/60 dark:border-amber-800 dark:bg-amber-950/20">
                          <Lock className="h-4 w-4 text-amber-600" />
                          <AlertDescription className="text-xs text-amber-800 dark:text-amber-300">
                            <strong>Appointment Blocked.</strong> One or more statutory gates have not passed. Review 8-Gate tab.
                          </AlertDescription>
                        </Alert>
                      )}

                      {/* Appoint Nominee Guarded Dialog */}
                      <Dialog open={appointDialogOpen} onOpenChange={setAppointDialogOpen}>
                        <DialogTrigger asChild>
                          <Button
                            className="w-full bg-emerald-600 hover:bg-emerald-700 text-white gap-2 font-semibold shadow-xs"
                            disabled={!gateData?.can_appoint || appointMutation.isPending}
                          >
                            {appointMutation.isPending ? (
                              <Loader2 className="h-4 w-4 animate-spin" />
                            ) : (
                              <Award className="h-4 w-4" />
                            )}
                            {t('appoint_nominee_button', 'Appoint Nominee & Allocate Serial')}
                          </Button>
                        </DialogTrigger>
                        <DialogContent className="sm:max-w-[440px]">
                          <DialogHeader>
                            <DialogTitle className="flex items-center gap-2">
                              <Award className="h-5 w-5 text-emerald-600" />
                              {t('confirm_appointment_title', 'Confirm Statutory Appointment')}
                            </DialogTitle>
                            <DialogDescription className="text-xs">
                              This action is atomic and irreversible. It row-locks the project quota, writes to the permanent entitlement ledger, and allocates a permanent employee serial code.
                            </DialogDescription>
                          </DialogHeader>

                          <div className="space-y-3 py-3 text-xs">
                            <div className="space-y-1">
                              <Label className="text-xs">{t('post_title_label', 'Designation / Post Title')}</Label>
                              <Input
                                value={postTitle}
                                onChange={(e) => setPostTitle(e.target.value)}
                                placeholder="e.g. Cat-I Mining Sirdar"
                              />
                            </div>

                            <div className="space-y-1">
                              <Label className="text-xs">{t('unit_cd_label', 'Colliery Unit Code')}</Label>
                              <Input
                                value={unitCd}
                                onChange={(e) => setUnitCd(e.target.value)}
                                placeholder="e.g. UNIT-01"
                              />
                            </div>

                            <div className="space-y-1">
                              <Label className="text-xs">{t('joining_date_label', 'Joining Date (YYYY-MM-DD)')}</Label>
                              <Input
                                type="date"
                                value={joiningDate}
                                onChange={(e) => setJoiningDate(e.target.value)}
                              />
                            </div>
                          </div>

                          <DialogFooter className="gap-2 sm:gap-0">
                            <Button variant="outline" size="sm" onClick={() => setAppointDialogOpen(false)}>
                              Cancel
                            </Button>
                            <Button
                              size="sm"
                              className="bg-emerald-600 hover:bg-emerald-700 text-white font-semibold"
                              onClick={() => appointMutation.mutate()}
                              disabled={appointMutation.isPending}
                            >
                              {appointMutation.isPending ? (
                                <Loader2 className="h-4 w-4 animate-spin mr-1.5" />
                              ) : null}
                              Confirm &amp; Allocate
                            </Button>
                          </DialogFooter>
                        </DialogContent>
                      </Dialog>
                    </>
                  )}
                </div>
              </SectionCard>
            </>
          )}
        </div>
      </div>

      {/* Document Workspace Modal for Statutory Forms */}
      {selected && (
        <DocumentWorkspaceModal
          isOpen={docWorkspaceOpen}
          onOpenChange={setDocWorkspaceOpen}
          templateCode={selectedDocTemplate}
          businessId={selected.id}
        />
      )}
    </div>
  )
}
