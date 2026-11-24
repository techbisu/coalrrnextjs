'use client'

import * as React from 'react'
import { useRouter } from 'next/navigation'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { routes } from '@/lib/url/UrlService'
import { SectionCard, StateBadge, DataTable } from '@/shared/components/coalrr'
import { formatNumber } from '@/lib/utils/formatters'
import { formatPlotHumanReadable } from '@/shared/utils/plot.utils'
import { useAuth } from '@/authorization/providers/AuthProvider'
import { useRole, usePermission } from '@/core/authorization/hooks'
import { employmentConfig } from '@/core/config/employment.config'
import type { NomineePoolListItem } from '@/modules/employment/interfaces/INomineePoolRepository'
import { useUiState } from '@/providers/UiStateProvider'
import type { Column } from '@/shared/components/coalrr'
import { PoolHeaderSection } from '@/modules/employment/components/sections/PoolHeaderSection'
import { ContributionsTab } from '@/modules/employment/components/tabs/ContributionsTab'
import { FormADialog } from '@/modules/employment/components/dialogs/FormADialog'
import { RevokeContributionDialog } from '@/modules/employment/components/dialogs/RevokeContributionDialog'
import { Button } from '@/shared/components/ui/button'
import { BackButton } from '@/shared/components/ui/back-button'
import { Input } from '@/shared/components/ui/input'
import { Label } from '@/shared/components/ui/label'
import { Badge } from '@/shared/components/ui/badge'
import { Progress } from '@/shared/components/ui/progress'
import { Alert, AlertDescription } from '@/shared/components/ui/alert'
import { Separator } from '@/shared/components/ui/separator'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/shared/components/ui/select'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/shared/components/ui/dialog'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/shared/components/ui/table'
import { toast } from 'sonner'
import {
  UserPlus,
  Users,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Plus,
  TrendingUp,
  MapPin,
  Clock,
  ChevronRight,
  FileText,
  Briefcase,
  ExternalLink,
  Copy,
  Check,
  Search,
  X,
  Layers,
  Eye,
} from 'lucide-react'

// ─── Types ──────────────────────────────────────────────────────────────────

interface Claim {
  id: string
  claim_code: string
  plot_number: string
  own_share_acres: string
  state: string
  mouza: string | null
  nominated: boolean
}

export type NomineePoolSummary = NomineePoolListItem

interface PoolContribution {
  id: string
  claimant_name: string
  plot_number: string
  share_acres: string
  claim_code: string
}

interface NomineePoolDetail {
  id?: string
  pool_id?: string
  nominee_name: string
  nominee_aadhaar_hash?: string
  nominee_pan_hash?: string
  pooled_acreage: string
  threshold?: string
  hasCrossedThreshold?: boolean
  threshold_met?: boolean
  contributionCount?: number
  status: string
  contributions?: PoolContribution[]
  contributing_plots?: any[]
  application?: {
    application_id: string
    application_code?: string
    state?: string
    job_serial_code?: string | null
  } | null
  entry_ts: string | number
}

// ─── API helpers ────────────────────────────────────────────────────────────

async function fetchClaims(): Promise<Claim[]> {
  const r = await fetch('/api/claims')
  if (!r.ok) throw new Error('Failed to load land claims')
  return r.json()
}

async function fetchPools(filters?: {
  proj_cd?: string
  status?: string
  search?: string
}): Promise<NomineePoolListItem[]> {
  const sp = new URLSearchParams()
  if (filters?.proj_cd && filters.proj_cd !== 'all') sp.set('proj_cd', filters.proj_cd)
  if (filters?.status && filters.status !== 'all') sp.set('status', filters.status)
  if (filters?.search && filters.search.trim()) sp.set('search', filters.search.trim())
  const qs = sp.toString()
  const r = await fetch(`/api/nominee-pools${qs ? `?${qs}` : ''}`)
  if (!r.ok) throw new Error('Failed to load nominee pools')
  return r.json()
}

async function fetchPoolDetail(id: string): Promise<NomineePoolDetail> {
  const r = await fetch(`/api/nominee-pools/${id}`)
  if (!r.ok) throw new Error('Failed to load pool detail')
  return r.json()
}

// ─── Constants ──────────────────────────────────────────────────────────────

const THRESHOLD_ACRES = 2.0

const RELATIONSHIP_OPTIONS = [
  { value: 'Spouse', label: 'Spouse' },
  { value: 'Son', label: 'Son' },
  { value: 'Daughter', label: 'Daughter' },
  { value: 'Father', label: 'Father' },
  { value: 'Mother', label: 'Mother' },
  { value: 'Brother', label: 'Brother' },
  { value: 'Sister', label: 'Sister' },
  { value: 'Other', label: 'Other' },
] as const

const POOL_STATUS_META: Record<string, { label: string; color: string }> = {
  FORMING: {
    label: 'Forming',
    color: 'bg-warning-soft text-warning-soft-foreground border-warning dark:bg-warning-soft dark:text-warning-soft-foreground',
  },
  THRESHOLD_MET: {
    label: 'Threshold Met',
    color: 'bg-success-soft text-success-soft-foreground border-success dark:bg-success-soft dark:text-success-soft-foreground',
  },
  APPLICATION_SUBMITTED: {
    label: 'Application Submitted',
    color: 'bg-success-soft text-success-soft-foreground border-success',
  },
  CONSUMED: {
    label: 'Consumed',
    color: 'bg-emerald-500/10 text-emerald-700 border-emerald-300',
  },
  Pooling: {
    label: 'Pooling',
    color: 'bg-warning-soft text-warning-soft-foreground border-warning dark:bg-warning-soft dark:text-warning-soft-foreground',
  },
  'Threshold Met': {
    label: 'Threshold Met',
    color: 'bg-success-soft text-success-soft-foreground border-success dark:bg-success-soft dark:text-success-soft-foreground',
  },
  'Application Submitted': {
    label: 'Application Submitted',
    color: 'bg-success-soft text-success-soft-foreground border-success',
  },
}

// ─── Skeleton helper ────────────────────────────────────────────────────────

function SectionSkeleton({ lines = 3 }: { lines?: number }) {
  return (
    <div className="space-y-3">
      <div className="h-6 w-48 animate-pulse rounded bg-muted" />
      {Array.from({ length: lines }).map((_, i) => (
        <div key={i} className="h-10 animate-pulse rounded bg-muted" />
      ))}
    </div>
  )
}

// ─── Pooling Gauge (hero element) ───────────────────────────────────────────

function PoolingGauge({
  pooled,
  threshold,
  label,
}: {
  pooled: number
  threshold: number
  label: string
}) {
  const pct = Math.min(100, (pooled / threshold) * 100)
  const met = pooled >= threshold
  const remaining = Math.max(0, threshold - pooled)

  return (
    <div className="rounded-xl border border-border/60 bg-card p-6">
      <div className="mb-2 flex items-center gap-2">
        <div
          className={`flex h-10 w-10 items-center justify-center rounded-lg ${met
            ? 'bg-success-soft text-success-soft-foreground dark:bg-success-soft dark:text-success-soft-foreground'
            : 'bg-warning-soft text-warning-soft-foreground dark:bg-warning-soft dark:text-brand-soft-foreground'
            }`}
        >
          <TrendingUp className="h-5 w-5" />
        </div>
        <div>
          <p className="text-sm font-medium text-muted-foreground">{label}</p>
          <p className="text-xs text-muted-foreground">2.00-acre employment eligibility threshold</p>
        </div>
      </div>

      <div className="mt-5 flex items-baseline justify-between">
        <div>
          <p className="text-4xl font-bold tabular-nums tracking-tight">
            {formatNumber(pooled, 4)}
          </p>
          <p className="mt-1 text-sm text-muted-foreground">acres pooled</p>
        </div>
        <div className="text-right">
          <p className="text-sm text-muted-foreground">threshold</p>
          <p className="text-2xl font-semibold tabular-nums">{formatNumber(threshold, 2)} ac</p>
        </div>
      </div>

      {/* Custom progress bar for full color control */}
      <div className="mt-4 h-4 w-full overflow-hidden rounded-full bg-muted">
        <div
          className={`h-full rounded-full transition-all duration-500 ${met ? 'bg-success/10' : 'bg-warning'
            }`}
          style={{ width: `${pct}%` }}
        />
      </div>

      <div className="mt-3 flex items-center justify-between text-xs">
        <span className="flex items-center gap-1.5">
          {met ? (
            <>
              <CheckCircle2 className="h-3.5 w-3.5 text-success" />
              <span className="font-medium text-success-soft-foreground">
                Threshold met — eligible for employment
              </span>
            </>
          ) : (
            <>
              <Clock className="h-3.5 w-3.5 text-warning" />
              <span className="font-medium text-brand-foreground-strong">
                {formatNumber(remaining, 4)} acres remaining to qualify
              </span>
            </>
          )}
        </span>
        <span className="font-mono font-medium tabular-nums text-muted-foreground">
          {pct.toFixed(1)}%
        </span>
      </div>
    </div>
  )
}

// ─── Public List View ───────────────────────────────────────────────────────

function PublicListView() {
  const { user } = useAuth();
  const router = useRouter()
  const { setNominationView, setSelectedClaimForNomination, setSelectedPoolId, } = useUiState()

  const claimsQuery = useQuery({
    queryKey: ['claims', 'nominatable'],
    queryFn: fetchClaims,
  })

  const poolsQuery = useQuery<NomineePoolListItem[]>({
    queryKey: ['nominee-pools', 'mine'],
    queryFn: () => fetchPools(),
  })

  const claims = claimsQuery.data ?? []
  const pools = poolsQuery.data ?? []
  const isLoading = claimsQuery.isLoading || poolsQuery.isLoading

  const handleNominate = (claim: Claim) => {
    setSelectedClaimForNomination(claim.id)
    setNominationView('form')
    router.push(routes.nomination.list())
  }

  const handleTrack = (pool_id: string) => {
    setSelectedPoolId(pool_id)
    setNominationView('tracking')
    router.push(routes.nomination.list())
  }

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold tracking-tight">Nominee Pooling</h2>
        <p className="text-sm text-muted-foreground">
          Module M9 · Form-A Nomination · Pool land shares toward 2.00-acre employment eligibility
        </p>
      </div>

      {isLoading ? (
        <div className="space-y-6">
          <SectionSkeleton lines={4} />
          <SectionSkeleton lines={2} />
        </div>
      ) : (
        <>
          {/* My Land Claims */}
          <SectionCard
            title="My Land Claims"
            icon={FileText}
            description="Your Form-I claims eligible for nomination. Each share can be contributed to one nominee pool."
          >
            {claims.length === 0 ? (
              <div className="flex flex-col items-center gap-2 py-8 text-muted-foreground">
                <FileText className="h-8 w-8 opacity-40" />
                <p className="text-sm">No land claims found. Submit a Form-I claim first.</p>
              </div>
            ) : (
              <div className="overflow-hidden rounded-lg border border-border/60">
                <Table>
                  <TableHeader>
                    <TableRow className="bg-muted/40 hover:bg-muted/40">
                      <TableHead className="h-10 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                        Claim Code
                      </TableHead>
                      <TableHead className="h-10 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                        Plot Number
                      </TableHead>
                      <TableHead className="h-10 text-xs font-semibold uppercase tracking-wide text-muted-foreground text-right tabular-nums">
                        Share Acres
                      </TableHead>
                      <TableHead className="h-10 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                        Status
                      </TableHead>
                      <TableHead className="h-10 text-xs font-semibold uppercase tracking-wide text-muted-foreground text-right">
                        Action
                      </TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {claims.map((claim, idx) => (
                      <TableRow
                        key={claim.id}
                        className={idx % 2 === 1 ? 'bg-muted/20' : undefined}
                      >
                        <TableCell className="font-mono text-sm font-medium">
                          {claim.claim_code}
                        </TableCell>
                        <TableCell className="text-sm font-mono font-semibold">
                          {formatPlotHumanReadable({ plotNumber: claim.plot_number })}
                        </TableCell>
                        <TableCell className="text-right font-mono text-sm tabular-nums">
                          {formatNumber(claim.own_share_acres, 4)}
                        </TableCell>
                        <TableCell>
                          <StateBadge state={claim.state} />
                        </TableCell>
                        <TableCell className="text-right">
                          {claim.nominated ? (
                            <Badge
                              variant="outline"
                              className="border-border bg-muted text-muted-foreground dark:border-border dark:bg-muted dark:text-muted-foreground"
                            >
                              Nominated
                            </Badge>
                          ) : (
                            <Button
                              size="sm"
                              onClick={() => handleNominate(claim)}
                              className="gap-1.5 bg-brand text-white hover:bg-brand/90"
                            >
                              <UserPlus className="h-3.5 w-3.5" />
                              Nominate
                            </Button>
                          )}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
          </SectionCard>

          {/* Nominee Pools */}
          <SectionCard
            title="Nominee Pools"
            icon={Users}
            description="Pools you have contributed to. Click a pool to track progress toward the 2.00-acre threshold."
          >
            {pools.length === 0 ? (
              <div className="flex flex-col items-center gap-2 py-8 text-muted-foreground">
                <Users className="h-8 w-8 opacity-40" />
                <p className="text-sm">No nominee pools yet. Nominate a claim to create one.</p>
              </div>
            ) : (
              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {pools.map((pool) => {
                  const pooled = Number(pool.pooled_acreage) || 0
                  const pct = Math.min(100, (pooled / THRESHOLD_ACRES) * 100)
                  const meta = POOL_STATUS_META[pool.status] ?? POOL_STATUS_META.Pooling

                  const poolId = pool.pool_id || (pool as any).id
                  const count = pool.contribution_count ?? (pool as any).contributionCount ?? 0

                  return (
                    <button
                      key={poolId}
                      type="button"
                      onClick={() => handleTrack(poolId)}
                      className="group flex flex-col gap-3 rounded-lg border border-border/60 bg-card p-4 text-left transition-colors hover:border-warning hover:bg-warning-soft/50 dark:hover:border-warning dark:hover:bg-warning-soft/30"
                    >
                      <div className="flex items-start justify-between">
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-semibold">{pool.nominee_name}</p>
                          <p className="mt-0.5 text-xs text-muted-foreground">
                            {count} contribution{count !== 1 ? 's' : ''}
                          </p>
                        </div>
                        <Badge variant="outline" className={`shrink-0 border font-medium ${meta.color}`}>
                          {meta.label}
                        </Badge>
                      </div>

                      <div className="space-y-1.5">
                        <div className="flex items-baseline justify-between text-xs">
                          <span className="font-mono tabular-nums font-semibold">
                            {formatNumber(pool.pooled_acreage, 4)} ac
                          </span>
                          <span className="text-muted-foreground">of {formatNumber(THRESHOLD_ACRES, 2)} ac</span>
                        </div>
                        <Progress
                          value={pct}
                          className="h-2"
                        />
                      </div>

                      <div className="flex items-center gap-1 text-xs text-muted-foreground">
                        <ChevronRight className="h-3 w-3 transition-transform group-hover:translate-x-0.5" />
                        <span>Track pool</span>
                      </div>
                    </button>
                  )
                })}
              </div>
            )}
          </SectionCard>
        </>
      )}
    </div>
  )
}

function CopyPanButton({ panLast4, panHash }: { panLast4?: string | null; panHash: string }) {
  const [copied, setCopied] = React.useState(false)
  const displayPan = `****${panLast4 || (panHash ? panHash.slice(-4) : '????')}`

  const handleCopy = (e: React.MouseEvent) => {
    e.stopPropagation()
    if (panHash) {
      navigator.clipboard.writeText(panHash)
      setCopied(true)
      toast.success('PAN identifier copied to clipboard')
      setTimeout(() => setCopied(false), 2000)
    }
  }

  return (
    <button
      type="button"
      onClick={handleCopy}
      title="Click to copy PAN identifier"
      className="inline-flex items-center gap-1 rounded bg-muted/60 px-1.5 py-0.5 font-mono text-[11px] text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
    >
      <span>{displayPan}</span>
      {copied ? <Check className="h-3 w-3 text-emerald-500" /> : <Copy className="h-3 w-3 opacity-60" />}
    </button>
  )
}

const POOL_STATUS_STYLES: Record<string, { label: string; className: string }> = {
  FORMING: {
    label: 'FORMING',
    className: 'bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-300 dark:border-amber-700',
  },
  THRESHOLD_MET: {
    label: 'THRESHOLD MET',
    className: 'bg-blue-500/10 text-blue-700 dark:text-blue-400 border-blue-300 dark:border-blue-700',
  },
  APPLICATION_SUBMITTED: {
    label: 'APPLICATION SUBMITTED',
    className: 'bg-purple-500/10 text-purple-700 dark:text-purple-400 border-purple-300 dark:border-purple-700',
  },
  CONSUMED: {
    label: 'CONSUMED',
    className: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-300 dark:border-emerald-700',
  },
}

function PoolStatusBadge({ status }: { status: string }) {
  const norm = (status || '').toUpperCase().replace(/\s+/g, '_')
  const conf = POOL_STATUS_STYLES[norm] ?? {
    label: status || 'UNKNOWN',
    className: 'bg-muted text-muted-foreground border-border',
  }
  return (
    <Badge variant="outline" className={`border font-semibold text-[11px] ${conf.className}`}>
      {conf.label}
    </Badge>
  )
}

// ─── ECL List View (ERP-M9-01) ─────────────────────────────────────────────

function EclListView() {
  const router = useRouter()
  const { setSelectedPoolId } = useUiState()
  const [search, setSearch] = React.useState('')
  const [statusFilter, setStatusFilter] = React.useState<string>('all')
  const [projectFilter, setProjectFilter] = React.useState<string>('all')

  const { data: pools = [], isLoading } = useQuery({
    queryKey: ['nominee-pools', 'ecl', { statusFilter, projectFilter, search }],
    queryFn: () =>
      fetchPools({
        status: statusFilter,
        proj_cd: projectFilter,
        search: search || undefined,
      }),
  })

  const { data: allProjects = [] } = useQuery({
    queryKey: ['projects', 'select-options'],
    queryFn: async () => {
      try {
        const r = await fetch('/api/projects?pageSize=100')
        if (!r.ok) return []
        const json = await r.json()
        if (Array.isArray(json)) return json
        if (json && Array.isArray(json.data)) return json.data
        return []
      } catch {
        return []
      }
    },
  })

  const projectOptions = React.useMemo(() => {
    const map = new Map<string, string>()
    for (const p of allProjects) {
      const code = p.proj_cd || p.ecl_proj_cd || p.projCd || p.id
      const name = p.name || p.projNm || code
      if (code) map.set(code, name)
    }
    for (const p of pools) {
      if (p.proj_cd && !map.has(p.proj_cd)) {
        map.set(p.proj_cd, p.project_name || p.proj_cd)
      }
    }
    return Array.from(map.entries()).map(([code, name]) => ({ code, name }))
  }, [allProjects, pools])

  const columns: Column<NomineePoolListItem>[] = [
    {
      key: 'nominee_name',
      header: 'Nominee',
      sortable: true,
      render: (row) => (
        <div className="space-y-1">
          <span className="font-semibold text-foreground">{row.nominee_name}</span>
          <div className="flex items-center gap-2">
            <CopyPanButton panLast4={row.nominee_pan_last4} panHash={row.nominee_pan_hash} />
          </div>
        </div>
      ),
    },
    {
      key: 'project_name',
      header: 'Project',
      sortable: true,
      render: (row) => (
        <div className="space-y-0.5">
          <div className="text-sm font-medium">{row.project_name || row.proj_cd}</div>
          <Badge variant="outline" className="font-mono text-[10px] text-muted-foreground">
            {row.proj_cd}
          </Badge>
        </div>
      ),
    },
    {
      key: 'pooled_acreage',
      header: 'Pooled Acreage Progress',
      sortable: true,
      render: (row) => {
        const pooled = Number(row.pooled_acreage) || 0
        const minAc = employmentConfig.minPoolAcreage
        const pct = Math.min(100, (pooled / minAc) * 100)
        const isMet = pooled >= minAc || row.threshold_met

        return (
          <div className="w-48 space-y-1.5">
            <div className="flex items-baseline justify-between text-xs">
              <span className="font-mono font-semibold tabular-nums text-foreground">
                {formatNumber(pooled, 4)} / {minAc.toFixed(4)} ac
              </span>
              <span className="font-mono text-[11px] text-muted-foreground">
                {pct.toFixed(0)}%
              </span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
              <div
                className={`h-full rounded-full transition-all duration-300 ${isMet ? 'bg-emerald-500' : 'bg-amber-500'
                  }`}
                style={{ width: `${pct}%` }}
              />
            </div>
          </div>
        )
      },
    },
    {
      key: 'contribution_count',
      header: 'Contributions',
      sortable: true,
      align: 'center',
      render: (row) => (
        <Badge variant="secondary" className="gap-1 font-mono text-xs">
          <Layers className="h-3 w-3 opacity-70" />
          {row.contribution_count}
        </Badge>
      ),
    },
    {
      key: 'status',
      header: 'Pool Status',
      sortable: true,
      render: (row) => <PoolStatusBadge status={row.status} />,
    },
    {
      key: 'm10_application',
      header: 'M10 Employment Link',
      render: (row) => {
        if (row.application) {
          const appId = row.application.application_id || (row.application as any).id
          const navUrl = `/employment?id=${appId}`
          return (
            <div className="flex flex-col items-start gap-1.5">
              <StateBadge state={row.application.state} />
              <Button
                size="sm"
                variant="outline"
                className="h-7.5 gap-1.5 px-2.5 text-xs font-medium border-brand/40 text-brand hover:bg-brand hover:text-white transition-colors shadow-2xs"
                onClick={(e) => {
                  e.stopPropagation()
                  router.push(navUrl)
                }}
              >
                <Briefcase className="h-3.5 w-3.5" />
                <span>Verify Application</span>
                <ExternalLink className="h-3 w-3 opacity-70" />
              </Button>
            </div>
          )
        }

        const isMet = row.threshold_met || Number(row.pooled_acreage) >= employmentConfig.minPoolAcreage
        return (
          <span
            className={`text-xs ${isMet ? 'font-medium text-blue-600 dark:text-blue-400' : 'text-muted-foreground'
              }`}
          >
            {isMet ? 'Eligible to Apply' : 'Not Applied'}
          </span>
        )
      },
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      render: (row) => (
        <Button
          size="sm"
          variant="outline"
          className="h-8 gap-1.5 text-xs font-medium"
          onClick={(e) => {
            e.stopPropagation()
            router.push(`/nomination/${row.pool_id}`)
          }}
        >
          <Eye className="h-3.5 w-3.5" />
          <span>Inspect Details</span>
        </Button>
      ),
    },
  ]

  return (
    <div className="space-y-6">
      {/* Directory Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <h2 className="text-xl font-bold tracking-tight">ERP-M9-01 Nominee Pool Directory</h2>
            <Badge variant="secondary" className="font-mono text-xs font-semibold">
              {pools.length} Pools
            </Badge>
          </div>
          <p className="mt-1 text-sm text-muted-foreground">
            Module M9 · Monitor PAN-wise nominee pools, live 2.0000-acre threshold progress, and M10 employment applications
          </p>
        </div>
      </div>

      {/* Filters Bar */}
      <div className="flex flex-wrap items-center gap-3 rounded-lg border border-border/60 bg-card p-3">
        {/* Search Input */}
        <div className="relative min-w-[220px] flex-1 sm:max-w-xs">
          <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Search nominee or PAN..."
            aria-label="Search nominee or PAN"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="h-9 pl-8 pr-8 text-xs"
          />
          {search && (
            <button
              type="button"
              onClick={() => setSearch('')}
              aria-label="Clear search"
              title="Clear search"
              className="absolute right-2.5 top-2.5 text-muted-foreground hover:text-foreground"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>

        {/* Status Dropdown */}
        <div className="flex items-center gap-2">
          <Label className="whitespace-nowrap text-xs text-muted-foreground">Status</Label>
          <Select value={statusFilter} onValueChange={setStatusFilter}>
            <SelectTrigger className="h-9 w-[180px] text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Statuses</SelectItem>
              <SelectItem value="FORMING">Forming</SelectItem>
              <SelectItem value="THRESHOLD_MET">Threshold Met</SelectItem>
              <SelectItem value="APPLICATION_SUBMITTED">Application Submitted</SelectItem>
              <SelectItem value="CONSUMED">Consumed</SelectItem>
            </SelectContent>
          </Select>
        </div>

        {/* Project Selector */}
        <div className="flex items-center gap-2">
          <Label className="whitespace-nowrap text-xs text-muted-foreground">Project</Label>
          <Select value={projectFilter} onValueChange={setProjectFilter}>
            <SelectTrigger className="h-9 w-[200px] text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Projects</SelectItem>
              {projectOptions.map((opt) => (
                <SelectItem key={opt.code} value={opt.code}>
                  {opt.name} ({opt.code})
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        {(statusFilter !== 'all' || projectFilter !== 'all' || search) && (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              setStatusFilter('all')
              setProjectFilter('all')
              setSearch('')
            }}
            className="h-9 gap-1 text-xs text-muted-foreground hover:text-foreground"
          >
            <X className="h-3.5 w-3.5" />
            Clear Filters
          </Button>
        )}
      </div>

      {/* Main Table Card */}
      <SectionCard
        title="All Nominee Pools"
        icon={Users}
        description="PAN-wise nominee pools aggregated across active projects with real-time acreage and application linkages"
      >
        <DataTable<NomineePoolListItem>
          columns={columns}
          data={pools}
          getRowId={(row) => row.pool_id}
          loading={isLoading}
          emptyMessage="No nominee pools match the selected filter criteria."
          onRowClick={(row) => {
            router.push(`/nomination/${row.pool_id}`)
          }}
          searchable={false}
          className="[&_td]:py-3"
        />
      </SectionCard>
    </div>
  )
}

// ─── Form View (PUB-M9-01) ──────────────────────────────────────────────────

function NominationFormView() {
  const router = useRouter()
  const { user } = useAuth();
  const {
    nominationView, setNominationView,
    selectedClaimForNomination: selectedClaimId, setSelectedClaimForNomination,
    setSelectedPoolId
  } = useUiState()
  const queryClient = useQueryClient()

  const { data: claims = [], isLoading: claimsLoading } = useQuery({
    queryKey: ['claims', 'nominatable'],
    queryFn: fetchClaims,
  })

  const selectedClaim = claims.find((c) => c.id === selectedClaimId) ?? null

  // Form state initializes from the selected claim; the `key` on the inner
  // component (below) remounts it when the claim changes, which resets all
  // local state — the React-recommended alternative to setState-in-effect.
  return <NominationFormFields key={selectedClaimId ?? 'none'}
    router={router} user={user}
    selectedClaimId={selectedClaimId} selectedClaim={selectedClaim}
    claims={claims} claimsLoading={claimsLoading}
    queryClient={queryClient}
    setNominationView={setNominationView}
    setSelectedClaimForNomination={setSelectedClaimForNomination}
    setSelectedPoolId={setSelectedPoolId}
  />
}

function NominationFormFields({
  router, user,
  selectedClaimId, selectedClaim,
  claims, claimsLoading,
  queryClient,
  setNominationView,
  setSelectedClaimForNomination,
  setSelectedPoolId,
}: {
  router: ReturnType<typeof useRouter>
  user: ReturnType<typeof useAuth>['user']
  selectedClaimId: string | null
  selectedClaim: Claim | null
  claims: Claim[]
  claimsLoading: boolean
  queryClient: ReturnType<typeof useQueryClient>
  setNominationView: (v: 'list' | 'form' | 'tracking') => void
  setSelectedClaimForNomination: (id: string | null) => void
  setSelectedPoolId: (id: string | null) => void
}) {
  const [nominee_aadhaar_hash, setNomineeAadhaarHash] = React.useState('')
  const [nominee_name, setNomineeName] = React.useState('')
  const [relationship, setRelationship] = React.useState('')
  const [formError, setFormError] = React.useState<string | null>(null)

  const nominateMutation = useMutation({
    mutationFn: async (payload: {
      nominee_aadhaar_hash: string
      nominee_name: string
      relationship: string
      claimId: string
      share_acres: string
    }) => {
      const r = await fetch('/api/nominate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
      const data = await r.json()
      if (!r.ok) {
        throw new Error(data.error ?? data.message ?? 'Nomination failed')
      }
      return data
    },
    onSuccess: (data) => {
      toast.success('Nomination submitted successfully', {
        description: `${nominee_name} now has ${selectedClaim?.own_share_acres ?? '0'} acres pooled.`,
      })
      queryClient.invalidateQueries({ queryKey: ['claims'] })
      queryClient.invalidateQueries({ queryKey: ['nominee-pools'] })
      if (data?.pool_id) {
        setSelectedPoolId(data.pool_id)
        setNominationView('tracking')
      } else {
        setSelectedClaimForNomination(null)
        setNominationView('list'); router.push(routes.nomination.list());
      }
    },
    onError: (err: Error) => {
      const msg = err.message.toLowerCase()
      if (msg.includes('already nominated') || msg.includes('already been nominated')) {
        setFormError('This land share has already been nominated. Each share can only be contributed to one nominee pool.')
      } else {
        setFormError(err.message)
      }
      toast.error('Nomination failed', {
        description: err.message,
      })
    },
  })

  const isSubmitting = nominateMutation.isPending
  const canSubmit =
    selectedClaim &&
    nominee_aadhaar_hash.trim().length >= 4 &&
    nominee_name.trim().length >= 2 &&
    relationship.length > 0 &&
    !isSubmitting

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!selectedClaim || !canSubmit) return

    setFormError(null)
    nominateMutation.mutate({
      nominee_aadhaar_hash: nominee_aadhaar_hash.trim(),
      nominee_name: nominee_name.trim(),
      relationship,
      claimId: selectedClaim.id,
      share_acres: selectedClaim.own_share_acres,
    })
  }

  return (
    <div className="space-y-6">
      {/* Back nav */}
      <BackButton
        onClick={() => {
          setSelectedClaimForNomination(null)
          setNominationView('list'); router.push(routes.nomination.list());
        }}
      >
        Back to Claims
      </BackButton>

      <div>
        <h2 className="text-xl font-bold tracking-tight">Form-A Nomination</h2>
        <p className="text-sm text-muted-foreground">
          PUB-M9-01 · Nominate a family member for employment eligibility pooling
        </p>
      </div>

      {claimsLoading ? (
        <SectionSkeleton lines={6} />
      ) : !selectedClaim ? (
        <Alert variant="destructive">
          <AlertCircle className="h-4 w-4" />
          <AlertDescription>
            No claim selected. Please go back and select a claim to nominate.
          </AlertDescription>
        </Alert>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-6">
          {/* Context card: selected claim restatement */}
          <SectionCard
            title="Selected Claim"
            icon={FileText}
            description="Read-only restatement of the land share you are contributing"
          >
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div>
                <p className="text-xs text-muted-foreground">Claim Code</p>
                <p className="mt-0.5 font-mono text-sm font-semibold">{selectedClaim.claim_code}</p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">Plot Number</p>
                <p className="mt-0.5 text-sm font-medium font-mono font-semibold">
                  {formatPlotHumanReadable({ plotNumber: selectedClaim.plot_number })}
                </p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">Your Share</p>
                <p className="mt-0.5 font-mono text-sm font-semibold tabular-nums">
                  {formatNumber(selectedClaim.own_share_acres, 4)} acres
                </p>
              </div>
              <div>
                <p className="text-xs text-muted-foreground">Status</p>
                <div className="mt-0.5">
                  <StateBadge state={selectedClaim.state} />
                </div>
              </div>
            </div>
          </SectionCard>

          {/* Nominee identity */}
          <SectionCard
            title="Nominee Identity"
            icon={UserPlus}
            description="Provide the nominee's Aadhaar hash and personal details"
          >
            <div className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="nominee-aadhaar">
                    Nominee Aadhaar Hash <span className="text-destructive">*</span>
                  </Label>
                  <Input
                    id="nominee-aadhaar"
                    type="text"
                    placeholder="Last 4+ digits of Aadhaar hash"
                    value={nominee_aadhaar_hash}
                    onChange={(e) => setNomineeAadhaarHash(e.target.value)}
                    className="font-mono"
                    disabled={isSubmitting}
                  />
                  <p className="text-xs text-muted-foreground">
                    Enter the hashed Aadhaar identifier linked to the nominee
                  </p>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="nominee-name">
                    Nominee Full Name <span className="text-destructive">*</span>
                  </Label>
                  <Input
                    id="nominee-name"
                    type="text"
                    placeholder="As on Aadhaar"
                    value={nominee_name}
                    onChange={(e) => setNomineeName(e.target.value)}
                    disabled={isSubmitting}
                  />
                </div>
              </div>

              <div className="max-w-xs space-y-2">
                <Label htmlFor="relationship">
                  Relationship to Claimant <span className="text-destructive">*</span>
                </Label>
                <Select value={relationship} onValueChange={setRelationship} disabled={isSubmitting}>
                  <SelectTrigger id="relationship" className="w-full">
                    <SelectValue placeholder="Select relationship" />
                  </SelectTrigger>
                  <SelectContent>
                    {RELATIONSHIP_OPTIONS.map((opt) => (
                      <SelectItem key={opt.value} value={opt.value}>
                        {opt.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
          </SectionCard>

          {/* Contribution confirmation */}
          <SectionCard
            title="Contribution Confirmation"
            icon={TrendingUp}
            description="Review before submitting — this action is irreversible"
          >
            <div className="rounded-lg border border-warning bg-warning-soft p-4 dark:border-warning dark:bg-warning-soft/40">
              <div className="flex items-start gap-3">
                <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-warning" />
                <div className="space-y-1.5 text-sm">
                  <p className="font-medium text-warning-soft-foreground dark:text-warning-soft-foreground">
                    You are contributing{' '}
                    <span className="font-mono font-bold tabular-nums">
                      {formatNumber(selectedClaim.own_share_acres, 4)} acres
                    </span>{' '}
                    toward{' '}
                    <span className="font-bold">
                      {nominee_name.trim() || '[nominee name]'}
                    </span>
                    {'\u2019'}s employment eligibility
                  </p>
                  <p className="text-warning-soft-foreground dark:text-warning-soft-foreground">
                    Once submitted, this land share cannot be nominated to another person or withdrawn.
                    The share will be pooled with other contributions until the 2.00-acre threshold is met.
                  </p>
                </div>
              </div>
            </div>

            {formError && (
              <Alert variant="destructive" className="mt-4">
                <AlertCircle className="h-4 w-4" />
                <AlertDescription>{formError}</AlertDescription>
              </Alert>
            )}
          </SectionCard>

          {/* Submit */}
          <div className="flex items-center gap-3">
            <Button
              type="submit"
              disabled={!canSubmit}
              className="gap-2 bg-brand px-6 text-white hover:bg-brand/90 disabled:opacity-50"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Submitting…
                </>
              ) : (
                <>
                  <CheckCircle2 className="h-4 w-4" />
                  Submit Nomination
                </>
              )}
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={() => {
                setSelectedClaimForNomination(null)
                setNominationView('list'); router.push(routes.nomination.list());
              }}
              disabled={isSubmitting}
            >
              Cancel
            </Button>
          </div>
        </form>
      )}
    </div>
  )
}

// ─── Tracking View (PUB-M9-02) ──────────────────────────────────────────────

function TrackingView() {
  const router = useRouter()
  const { nominationView, setNominationView, selectedPoolId, setSelectedPoolId } = useUiState()
  const queryClient = useQueryClient()
  const [isFormAOpen, setIsFormAOpen] = React.useState(false)
  const [revokeData, setRevokeData] = React.useState<{ open: boolean; id: string | null }>({ open: false, id: null })

  const { data: pool, isLoading, error } = useQuery({
    queryKey: ['nominee-pools', 'detail', selectedPoolId],
    queryFn: () => fetchPoolDetail(selectedPoolId!),
    enabled: !!selectedPoolId && nominationView === 'tracking',
  })

  if (nominationView !== 'tracking') return null

  const handleSuccess = () => {
    if (selectedPoolId) {
      queryClient.invalidateQueries({ queryKey: ['nominee-pools', 'detail', selectedPoolId] })
      queryClient.invalidateQueries({ queryKey: ['nominee-pools'] })
    }
  }

  const thresholdMet = pool?.threshold_met ?? pool?.hasCrossedThreshold ?? (Number(pool?.pooled_acreage) >= THRESHOLD_ACRES)
  const remaining = Math.max(0, THRESHOLD_ACRES - (pool ? Number(pool.pooled_acreage) || 0 : 0))
  const applicationId = pool?.application?.application_id
  const hasApplication = Boolean(applicationId)

  return (
    <div className="space-y-6">
      {/* Back nav */}
      <BackButton
        onClick={() => {
          setSelectedPoolId(null)
          setNominationView('list'); router.push(routes.nomination.list());
        }}
      >
        Back to Pools
      </BackButton>

      <div>
        <h2 className="text-xl font-bold tracking-tight">Nominee Tracking Dashboard</h2>
        <p className="text-sm text-muted-foreground">
          PUB-M9-02 · Pooling gauge and contribution breakdown for this nominee
        </p>
      </div>

      {isLoading ? (
        <div className="space-y-4">
          <div className="h-48 animate-pulse rounded-xl bg-muted" />
          <div className="h-32 animate-pulse rounded-lg bg-muted" />
        </div>
      ) : error || !pool ? (
        <Alert variant="destructive">
          <AlertCircle className="h-4 w-4" />
          <AlertDescription>
            {error
              ? 'Failed to load pool detail. Please try again.'
              : 'No pool selected. Please go back and select a pool to track.'}
          </AlertDescription>
        </Alert>
      ) : (
        <>
          <PoolHeaderSection
            pool={{
              ...pool,
              id: (pool.id || pool.pool_id || selectedPoolId || ''),
              status: (pool.status || '').toUpperCase().replace(' ', '_')
            }}
            onAddContribution={() => setIsFormAOpen(true)}
          />

          <SectionCard
            title="Contributing Shares"
            icon={Users}
            description="Each Form-A contribution traceable back to the constituent plot and claimant"
          >
            <ContributionsTab
              contributions={(pool.contributions || []).map(c => ({
                ...c,
                share_acres: c.share_acres
              }))}
              onRevoke={(id) => setRevokeData({ open: true, id })}
              canRevoke={pool.status !== 'Application Submitted'}
            />
          </SectionCard>

          <SectionCard
            title="Next Steps"
            icon={TrendingUp}
            description={thresholdMet
              ? (hasApplication
                ? 'Application submitted — pending staff verification in Module 10.'
                : 'Threshold cleared — candidate must submit application via Citizen Portal.')
              : 'More contributions are needed before the nominee can apply for employment.'}
          >
            {thresholdMet ? (
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="h-5 w-5 text-success" />
                  <span className="text-sm font-medium text-success-soft-foreground dark:text-success-soft-foreground">
                    {hasApplication
                      ? `${pool.nominee_name} has submitted an employment application (${pool.application?.application_code || applicationId}).`
                      : `${pool.nominee_name} has crossed the 2.00-acre threshold and is eligible for candidate application in the Citizen Portal.`}
                  </span>
                </div>
                {hasApplication ? (
                  <Button
                    className="gap-2 bg-brand px-6 text-white hover:bg-brand/90"
                    onClick={() => router.push(`/employment?id=${applicationId}`)}
                  >
                    <Briefcase className="h-4 w-4" />
                    Verify Application
                  </Button>
                ) : (
                  <Badge
                    variant="outline"
                    className="border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-400 py-1.5 px-3 text-xs font-medium"
                  >
                    Threshold Cleared (≥ 2.0000 Ac) — Awaiting Candidate Submission in Citizen Portal
                  </Badge>
                )}
              </div>
            ) : (
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-center gap-2">
                  <Clock className="h-5 w-5 text-warning" />
                  <span className="text-sm font-medium text-warning-soft-foreground dark:text-warning-soft-foreground">
                    {formatNumber(remaining, 4)} acres still needed before {pool.nominee_name} can apply.
                  </span>
                </div>
                <Badge variant="outline" className="border-border text-muted-foreground py-1.5 px-3 text-xs font-medium">
                  Awaiting Quota (Threshold Incomplete)
                </Badge>
              </div>
            )}
          </SectionCard>

          <FormADialog
            open={isFormAOpen}
            onOpenChange={setIsFormAOpen}
            poolId={(pool.id || pool.pool_id || selectedPoolId || '')}
            nomineeDefault={{ name: pool.nominee_name, panHash: pool.nominee_aadhaar_hash || pool.nominee_pan_hash || '' }}
            onSuccess={handleSuccess}
          />

          <RevokeContributionDialog
            open={revokeData.open}
            onOpenChange={(open) => setRevokeData(prev => ({ ...prev, open }))}
            poolId={(pool.id || pool.pool_id || selectedPoolId || '')}
            contributionId={revokeData.id}
            onSuccess={handleSuccess}
          />
        </>
      )}
    </div>
  )
}

// ─── Main Export ────────────────────────────────────────────────────────────

export function NominationView() {
  const { hasPermission } = usePermission()
  const { hasRole } = useRole()
  const { nominationView } = useUiState()
  const isEcl = hasPermission('pool.view') || !hasRole('citizen')

  // When ECL user is on the list sub-view, show ECL-specific list
  // When on form/tracking, share the same components (data is per-user anyway)
  if (nominationView === 'form') return <NominationFormView />
  if (nominationView === 'tracking') return <TrackingView />

  // nominationView === 'list'
  return isEcl ? <EclListView /> : <PublicListView />
}
export default NominationView

