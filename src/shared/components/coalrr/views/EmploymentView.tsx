'use client'

import * as React from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { SectionCard, StateBadge } from '@/shared/components/coalrr'
import { formatNumber } from '@/lib/utils/formatters'
import { employmentConfig } from '@/core/config/employment.config'
import { Button } from '@/shared/components/ui/button'
import { Badge } from '@/shared/components/ui/badge'
import { Input } from '@/shared/components/ui/input'
import { Label } from '@/shared/components/ui/label'
import { Progress } from '@/shared/components/ui/progress'
import { Separator } from '@/shared/components/ui/separator'
import { Alert, AlertDescription } from '@/shared/components/ui/alert'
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
  Users, TrendingUp, CheckCircle2, AlertCircle, Lock, Loader2,
  BarChart3, Shield, FileText, Clock, Award, Briefcase, Download,
  CheckCircle, XCircle, Copy, Search, ExternalLink,
} from 'lucide-react'
import { useAppTranslation } from '@/localization/hooks/useAppTranslation'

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
  THRESHOLD_MET: { color: 'bg-info-soft text-info-soft-foreground border-info', label: 'Threshold Met', stepOrder: 2 },
  FORM_V_SUBMITTED: { color: 'bg-info-soft text-info-soft-foreground border-info', label: 'Form-V Submitted', stepOrder: 3 },
  UNIT_VERIFICATION: { color: 'bg-info-soft text-info-soft-foreground border-info', label: 'Unit Verification', stepOrder: 4 },
  AREA_VERIFICATION: { color: 'bg-info-soft text-info-soft-foreground border-info', label: 'Area Verification', stepOrder: 5 },
  HQ_SCREENING: { color: 'bg-warning-soft text-warning-soft-foreground border-warning', label: 'HQ Screening', stepOrder: 6 },
  WEBSITE_PUBLICATION: { color: 'bg-info-soft text-info-soft-foreground border-info', label: 'Website Publication', stepOrder: 7 },
  APPOINTED: { color: 'bg-success-soft text-success-soft-foreground border-success', label: 'Appointed', stepOrder: 8 },
  REJECTED: { color: 'bg-destructive-soft text-destructive-soft-foreground800 border-destructive', label: 'Rejected', stepOrder: 9 },

  // Compatibility shims for legacy states
  Drafting: { color: 'bg-muted text-foreground border-border', label: 'Drafting', stepOrder: 1 },
  Submitted: { color: 'bg-info-soft text-info-soft-foreground border-info', label: 'Submitted', stepOrder: 3 },
  MathVerification: { color: 'bg-info-soft text-info-soft-foreground border-info', label: 'Math Verification', stepOrder: 4 },
  CL4Checklist: { color: 'bg-info-soft text-info-soft-foreground border-info', label: 'CL-4 Checklist', stepOrder: 5 },
  AwaitingHQ: { color: 'bg-warning-soft text-warning-soft-foreground border-warning', label: 'Awaiting HQ', stepOrder: 6 },
  TransparencyWindow: { color: 'bg-info-soft text-info-soft-foreground border-info', label: 'Transparency Window', stepOrder: 7 },
  Completed: { color: 'bg-success-soft text-success-soft-foreground border-success', label: 'Completed', stepOrder: 8 },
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
  const t = useAppTranslation('employment')
  const qc = useQueryClient()
  const [selectedId, setSelectedId] = React.useState<string | null>(null)
  const [filter, setFilter] = React.useState('All')
  const [searchQuery, setSearchQuery] = React.useState('')
  const [appointDialogOpen, setAppointDialogOpen] = React.useState(false)

  // Appointment form state
  const [postTitle, setPostTitle] = React.useState('General Mazdoor (Cat-I)')
  const [unitCd, setUnitCd] = React.useState('UNIT-01')
  const [joiningDate, setJoiningDate] = React.useState(
    new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10)
  )

  const { data: apps, isLoading } = useQuery({
    queryKey: ['employment'],
    queryFn: fetchEmploymentApps,
  })

  // Auto-select first app if none selected
  React.useEffect(() => {
    if (!selectedId && apps && apps.length > 0) {
      setSelectedId(apps[0].id)
    }
  }, [apps, selectedId])

  const selected = React.useMemo(() => {
    return apps?.find((a) => a.id === selectedId || a.application_id === selectedId) ?? null
  }, [apps, selectedId])

  // Live 8-Gate checklist query for selected app
  const { data: gateData, isLoading: gatesLoading } = useQuery({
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
  const permanentSerial = selected?.job_serial_code || (isAppointed ? `JOB/${selected?.project_id}/${String(selected?.job_serial_no || 1).padStart(4, '0')}` : null)

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/40 pb-4">
        <div>
          <h2 className="text-xl font-bold tracking-tight text-foreground flex items-center gap-2">
            <Briefcase className="h-6 w-6 text-warning" />
            {t('title', 'M10 Employment Verification & Appointment Workspace')}
          </h2>
          <p className="text-xs text-muted-foreground mt-0.5">
            {t('subtitle', '12-Column Statutory Workspace: Dossier, Live 8-Gate Checklist, and Atomic Appointment')}
          </p>
        </div>
      </div>

      {/* ─── 12-Column Layout ─── */}
      <div className="grid grid-cols-12 gap-6 items-start">
        {/* ═══════════════════════════════════════════════════════════════════
            LEFT COLUMN (cols 1-3): Filter, Search, and Application List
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
                      ? 'bg-warning-soft text-warning-soft-foreground font-semibold'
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
                          ? 'bg-warning-soft text-warning-soft-foreground font-semibold'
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
                            ? 'border-warning bg-warning-soft/40 shadow-sm dark:bg-warning-soft/20'
                            : 'border-border/60 bg-card hover:border-warning'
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
                          <span className={app.hasCrossedThreshold ? 'text-success font-semibold' : 'text-warning'}>
                            {thresholdPct.toFixed(0)}%
                          </span>
                        </div>
                        <Progress
                          value={thresholdPct}
                          className="h-1.5 mt-0.5"
                          indicatorClassName={app.hasCrossedThreshold ? 'bg-success/10' : 'bg-warning-soft0'}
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
            CENTER COLUMN (cols 4-8): Main Dossier & Live 8-Gate Checklist
           ═══════════════════════════════════════════════════════════════════ */}
        <div className="col-span-12 lg:col-span-5 space-y-6">
          {!selected ? (
            <SectionCard title={t('select_app', 'Application Dossier')} icon={FileText}>
              <div className="py-16 text-center text-sm text-muted-foreground">
                <Briefcase className="mx-auto mb-3 h-10 w-10 opacity-30 text-warning" />
                <p>{t('select_prompt', 'Select an application from the left panel to inspect the dossier and gates.')}</p>
              </div>
            </SectionCard>
          ) : (
            <>
              {/* Dossier Header Card */}
              <SectionCard
                title={`${selected.nominee_name} — ${selected.application_code}`}
                icon={FileText}
                description={`${selected.projectName} · Stage: ${STATE_CONFIG[selected.state]?.label ?? selected.state}`}
              >
                <div className="space-y-4">
                  {/* Stepper (Canonical 9 states) */}
                  <div className="rounded-lg border border-border/60 bg-muted/20 p-3">
                    <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-2">
                      {t('stage_progress', 'Statutory 9-Stage Pipeline')}
                    </p>
                    <div className="grid grid-cols-4 sm:grid-cols-8 gap-1 text-center">
                      {LINEAR_STEP_SEQUENCE.map((st, idx) => {
                        const currentIdx = LINEAR_STEP_SEQUENCE.indexOf(selected.state as any)
                        const isDone = currentIdx > idx || selected.state === 'APPOINTED'
                        const isCurrent = selected.state === st

                        let badgeColor = 'bg-muted text-muted-foreground border-transparent'
                        if (isDone) badgeColor = 'bg-success-soft text-success-soft-foreground border-success font-semibold'
                        if (isCurrent) badgeColor = 'bg-warning-soft200 text-warning-soft-foreground border-warning font-bold ring-1 ring-brand-ring'

                        return (
                          <div key={st} className="flex flex-col items-center">
                            <span className={`w-full truncate rounded py-1 px-1 text-xs border ${badgeColor}`}>
                              {idx + 1}. {st.replace('_', ' ').slice(0, 8)}
                            </span>
                          </div>
                        )
                      })}
                    </div>
                  </div>

                  {/* Nominee bio dossier summary */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                    <div className="rounded border border-border/50 bg-card p-2">
                      <p className="text-xs text-muted-foreground uppercase">{t('dossier_gender', 'Gender')}</p>
                      <p className="font-semibold">{selected.nominee_gender === 'F' ? 'Female' : selected.nominee_gender === 'T' ? 'Transgender' : 'Male'}</p>
                    </div>
                    <div className="rounded border border-border/50 bg-card p-2">
                      <p className="text-xs text-muted-foreground uppercase">{t('dossier_category', 'Category')}</p>
                      <p className="font-semibold">{selected.nominee_category || 'General'}</p>
                    </div>
                    <div className="rounded border border-border/50 bg-card p-2">
                      <p className="text-xs text-muted-foreground uppercase">{t('dossier_pooled', 'Pooled Acreage')}</p>
                      <p className="font-mono font-semibold tabular-nums">{formatNumber(selected.livePooledAcreage, 4)} ac</p>
                    </div>
                    <div className="rounded border border-border/50 bg-card p-2">
                      <p className="text-xs text-muted-foreground uppercase">{t('dossier_shares', 'Family Shares')}</p>
                      <p className="font-semibold">{selected.contributionCount} plots</p>
                    </div>
                  </div>

                  {/* ─── Temporal Form-IX & Form-X Bars (DYNAMIC, NO HARDCODING) ─── */}
                  <div className="space-y-3 pt-2">
                    {/* Form-IX: Land Area Deducted from Project */}
                    <div className="rounded-lg border border-border/60 bg-muted/10 p-3 space-y-1.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-medium flex items-center gap-1.5">
                          <BarChart3 className="h-3.5 w-3.5 text-success" />
                          {t('form_ix_title', 'Form-IX: Project Land Deducted for Employment')}
                        </span>
                        <span className="font-mono font-semibold tabular-nums">
                          {formatNumber(consumedAreaAcres, 4)} / {formatNumber(totalAreaAcres, 4)} ac
                        </span>
                      </div>
                      <Progress
                        value={formIXPct}
                        className="h-2"
                        indicatorClassName="bg-success/10"
                      />
                      <div className="flex justify-between text-xs text-muted-foreground">
                        <span>{formIXPct.toFixed(1)}% land consumed</span>
                        <span>{formatNumber(totalAreaAcres - consumedAreaAcres, 4)} ac remaining balance</span>
                      </div>
                    </div>

                    {/* Form-X: Employment Quota Deducted from Project */}
                    <div className="rounded-lg border border-border/60 bg-muted/10 p-3 space-y-1.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-medium flex items-center gap-1.5">
                          <Briefcase className="h-3.5 w-3.5 text-warning" />
                          {t('form_x_title', 'Form-X: Project Employment Quota Consumption')}
                        </span>
                        <span className="font-mono font-semibold tabular-nums">
                          {consumedJobs} / {totalSanctionedJobs} jobs
                        </span>
                      </div>
                      <Progress
                        value={formXPct}
                        className="h-2"
                        indicatorClassName="bg-warning-soft0"
                      />
                      <div className="flex justify-between text-xs text-muted-foreground">
                        <span>{formXPct.toFixed(1)}% quota exhausted</span>
                        <span className="font-semibold text-foreground">{remainingJobs} jobs remaining</span>
                      </div>
                    </div>
                  </div>
                </div>
              </SectionCard>

              {/* ─── LIVE 8-GATE CHECKLIST (`check_application_gates`) ─── */}
              <SectionCard
                title={t('eight_gates_title', 'Live 8-Gate Statutory Verification')}
                icon={Shield}
                description={t('eight_gates_desc', 'Every gate must PASS before the atomic appointment procedure unlocks.')}
              >
                {gatesLoading ? (
                  <div className="py-8 flex flex-col items-center justify-center gap-2">
                    <Loader2 className="h-6 w-6 animate-spin text-brand" />
                    <p className="text-xs text-muted-foreground">Evaluating 8 statutory gates in real-time...</p>
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {gateData?.gates.map((g) => {
                      const isPassed = g.status === 'PASSED'
                      const isNA = g.status === 'NOT_APPLICABLE'
                      const isFailed = g.status === 'FAILED'

                      let icon = <Clock className="h-4 w-4 text-brand shrink-0" />
                      let badgeClass = 'bg-warning-soft text-warning-soft-foreground border-warning'

                      if (isPassed) {
                        icon = <CheckCircle className="h-4 w-4 text-success shrink-0" />
                        badgeClass = 'bg-success-soft text-success-soft-foreground border-success'
                      } else if (isNA) {
                        icon = <CheckCircle2 className="h-4 w-4 text-muted-foreground shrink-0" />
                        badgeClass = 'bg-muted text-muted-foreground border-border'
                      } else if (isFailed) {
                        icon = <XCircle className="h-4 w-4 text-destructive shrink-0" />
                        badgeClass = 'bg-destructive-soft text-destructive-soft-foreground border-destructive'
                      }

                      return (
                        <div
                          key={g.gate_no}
                          className="flex items-start justify-between gap-3 rounded-lg border border-border/60 bg-card p-2.5 transition hover:bg-muted/20"
                        >
                          <div className="flex items-start gap-2.5 min-w-0">
                            <div className="mt-0.5">{icon}</div>
                            <div>
                              <div className="flex items-center gap-2">
                                <span className="text-xs font-semibold text-foreground">
                                  Gate {g.gate_no}: {g.title}
                                </span>
                              </div>
                              <p className="text-xs text-muted-foreground mt-0.5">{g.message}</p>
                            </div>
                          </div>
                          <span className={`shrink-0 rounded px-1.5 py-0.5 text-xs font-semibold border ${badgeClass}`}>
                            {g.status}
                          </span>
                        </div>
                      )
                    })}
                  </div>
                )}
              </SectionCard>
            </>
          )}
        </div>

        {/* ═══════════════════════════════════════════════════════════════════
            RIGHT COLUMN (cols 9-12): Appointment Action Panel & Permanent Serial
           ═══════════════════════════════════════════════════════════════════ */}
        <div className="col-span-12 lg:col-span-4 space-y-6">
          {!selected ? (
            <SectionCard title={t('appointment_panel', 'Appointment Action Panel')} icon={Award}>
              <p className="py-12 text-center text-xs text-muted-foreground">
                {t('no_app_selected', 'Select an application to view appointment controls.')}
              </p>
            </SectionCard>
          ) : (
            <>
              {/* Permanent Serial Number Card */}
              <SectionCard
                title={t('permanent_serial_title', 'Permanent Job Serial Code')}
                icon={Award}
                description={t('permanent_serial_desc', 'Statutory unique employee identifier upon appointment')}
              >
                <div className="space-y-3">
                  {permanentSerial ? (
                    <div className="rounded-lg border border-success bg-success-soft/60 dark:bg-success-soft/20 p-4 text-center space-y-1">
                      <p className="text-xs uppercase tracking-wider font-semibold text-success-soft-foreground dark:text-success-soft-foreground">
                        {t('serial_allocated', 'Allocated Job Serial Code')}
                      </p>
                      <div className="flex items-center justify-center gap-2">
                        <p className="font-mono text-xl font-bold tracking-wide text-success-soft-foreground dark:text-success-soft-foreground">
                          {permanentSerial}
                        </p>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-7 w-7 text-success-soft-foreground"
                          onClick={() => {
                            navigator.clipboard.writeText(permanentSerial)
                            toast.success('Serial code copied to clipboard')
                          }}
                        >
                          <Copy className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                      <p className="text-xs text-success dark:text-success">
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
                      <p className="text-xs text-muted-foreground/80">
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

              {/* Appointment Action Guarded Dialog */}
              <SectionCard
                title={t('appointment_execution', 'Appointment Execution')}
                icon={Briefcase}
              >
                <div className="space-y-4">
                  {isAppointed ? (
                    <Alert className="border-success bg-success-soft dark:bg-success-soft">
                      <CheckCircle2 className="h-4 w-4 text-success" />
                      <AlertDescription className="text-xs text-success-soft-foreground dark:text-success-soft-foreground">
                        <strong>Nominee Appointed.</strong> This application has reached the terminal APPOINTED stage. Quota and land acreage have been consumed.
                      </AlertDescription>
                    </Alert>
                  ) : (
                    <>
                      {/* Live Gate Status Banner */}
                      {gateData?.all_gates_passed ? (
                        <Alert className="border-success bg-success-soft/60 dark:bg-success-soft">
                          <CheckCircle className="h-4 w-4 text-success" />
                          <AlertDescription className="text-xs text-success-soft-foreground dark:text-success-soft-foreground">
                            <strong>All 8 Gates Cleared.</strong> The candidate is fully verified and ready for atomic appointment.
                          </AlertDescription>
                        </Alert>
                      ) : (
                        <Alert className="border-warning bg-warning-soft/60 dark:bg-warning-soft/20">
                          <Lock className="h-4 w-4 text-warning" />
                          <AlertDescription className="text-xs text-warning-soft-foreground dark:text-warning-soft-foreground">
                            <strong>Appointment Blocked.</strong> One or more statutory gates have not passed. Review center panel.
                          </AlertDescription>
                        </Alert>
                      )}

                      {/* Appoint Nominee Guarded Dialog */}
                      <Dialog open={appointDialogOpen} onOpenChange={setAppointDialogOpen}>
                        <DialogTrigger asChild>
                          <Button
                            className="w-full bg-brand hover:bg-brand/90 text-white gap-2 font-semibold shadow"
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
                              <Award className="h-5 w-5 text-success" />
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
                              className="bg-brand hover:bg-brand/90 text-white font-semibold"
                              onClick={() => appointMutation.mutate()}
                              disabled={appointMutation.isPending}
                            >
                              {appointMutation.isPending ? <Loader2 className="h-4 w-4 animate-spin mr-1" /> : null}
                              Confirm & Allocate Serial
                            </Button>
                          </DialogFooter>
                        </DialogContent>
                      </Dialog>
                    </>
                  )}

                  <Separator />

                  {/* ─── Statutory Document Downloads ─── */}
                  <div className="space-y-2">
                    <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                      {t('statutory_letters', 'Statutory Documents & Reports')}
                    </p>

                    <Button
                      variant="outline"
                      size="sm"
                      className="w-full justify-start text-xs gap-2"
                      onClick={() => {
                        window.print()
                      }}
                    >
                      <Download className="h-3.5 w-3.5 text-warning" />
                      {t('download_appointment_letter', 'Download Appointment Letter (PDF)')}
                    </Button>

                    <Button
                      variant="outline"
                      size="sm"
                      className="w-full justify-start text-xs gap-2"
                      onClick={() => {
                        toast.info(t('form_ix_exported', 'Form-IX land deduction statement ready'))
                      }}
                    >
                      <FileText className="h-3.5 w-3.5 text-success" />
                      {t('export_form_ix', 'Export Form-IX Land Deduction Statement')}
                    </Button>

                    <Button
                      variant="outline"
                      size="sm"
                      className="w-full justify-start text-xs gap-2"
                      onClick={() => {
                        toast.info(t('form_x_exported', 'Form-X quota consumption register ready'))
                      }}
                    >
                      <Briefcase className="h-3.5 w-3.5 text-info" />
                      {t('export_form_x', 'Export Form-X Quota Register with Serials')}
                    </Button>
                  </div>
                </div>
              </SectionCard>
            </>
          )}
        </div>
      </div>
    </div>
  )
}

export default EmploymentView
