'use client'

import * as React from 'react'
import { useRouter } from 'next/navigation'
import { useQuery } from '@tanstack/react-query'
import { SectionCard, StateBadge } from '@/shared/components/coalrr'
import { formatNumber } from '@/lib/utils/formatters'
import {
  formatPlotHumanReadable,
  formatKhatianHumanReadable,
  formatMouzaWithJl,
} from '@/shared/utils/plot.utils'
import { cn } from '@/lib/utils'
import { Button } from '@/shared/components/ui/button'
import { BackButton } from '@/shared/components/ui/back-button'
import { Badge } from '@/shared/components/ui/badge'
import { Progress } from '@/shared/components/ui/progress'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/shared/components/ui/table'
import { toast } from 'sonner'
import { usePermission } from '@/core/authorization/hooks'
import type { NomineePoolDetailDto } from '@/modules/employment/interfaces/INomineePoolRepository'
import {
  Users,
  Layers,
  Briefcase,
  ShieldCheck,
  CheckCircle2,
  AlertCircle,
  Clock,
  Copy,
  Check,
  ExternalLink,
  Building2,
  RefreshCw,
  Loader2,
  Plus,
  Scale,
  Award,
} from 'lucide-react'

const POOL_STATUS_STYLES: Record<string, { label: string; className: string }> = {
  FORMING: {
    label: 'Forming (Accumulating)',
    className:
      'bg-warning-500/10 text-warning-700 border-warning-300 dark:bg-warning-950/40 dark:text-warning-300 dark:border-warning-800',
  },
  THRESHOLD_MET: {
    label: 'Threshold Met (>= 2.0 ac)',
    className:
      'bg-info-500/10 text-info-700 border-info-300 dark:bg-info-950/40 dark:text-info-300 dark:border-info-800',
  },
  APPLICATION_SUBMITTED: {
    label: 'Application Submitted',
    className:
      'bg-brand-soft/10 text-brand-foreground-strong border-brand-soft-ring dark:bg-brand-foreground-strong/40 dark:text-brand-soft dark:border-brand-foreground-strong',
  },
  CONSUMED: {
    label: 'Consumed (Appointed)',
    className:
      'bg-success/10 text-success-foreground border-success-300 dark:bg-success-950/40 dark:text-success-300 dark:border-success-800',
  },
}

function getPossessionBadge(status: string) {
  const norm = (status || '').toUpperCase()
  if (norm === 'SIGNED_LOCKED' || norm === 'COMPLETED' || norm === 'POSSESSION_TAKEN' || norm === 'TAKEN') {
    return (
      <Badge
        variant="outline"
        className="bg-success-50 text-success-700 border-success-300 dark:bg-success-950/40 dark:text-success-300 dark:border-success-800 text-xs gap-1"
      >
        <CheckCircle2 className="h-3 w-3 text-success-foreground" />
        {norm}
      </Badge>
    )
  }
  if (norm === 'PENDING' || norm === 'IN_PROGRESS' || norm === 'NOTICE_ISSUED') {
    return (
      <Badge
        variant="outline"
        className="bg-warning-50 text-warning-700 border-warning-300 dark:bg-warning-950/40 dark:text-warning-300 dark:border-warning-800 text-xs gap-1"
      >
        <Clock className="h-3 w-3 text-warning-foreground" />
        {norm}
      </Badge>
    )
  }
  return (
    <Badge variant="outline" className="bg-muted text-muted-foreground border-border text-xs">
      {norm || 'NOT_INITIATED'}
    </Badge>
  )
}

export interface NomineePoolDetailViewProps {
  poolId: string
}

export function NomineePoolDetailView({ poolId }: NomineePoolDetailViewProps) {
  const router = useRouter()
  const { hasPermission } = usePermission()
  const [copiedHash, setCopiedHash] = React.useState(false)

  const { data, isLoading, error, refetch, isFetching } = useQuery<NomineePoolDetailDto>({
    queryKey: ['nominee-pools', 'detail', poolId],
    queryFn: async () => {
      const res = await fetch(`/api/nominee-pools/${poolId}`)
      if (!res.ok) {
        const err = await res.json().catch(() => ({}))
        throw new Error(err.error || 'Failed to load nominee pool detail')
      }
      return res.json()
    },
    enabled: !!poolId,
  })

  const copyToClipboard = (text: string) => {
    navigator.clipboard.writeText(text)
    setCopiedHash(true)
    toast.success('PAN Hash copied to clipboard')
    setTimeout(() => setCopiedHash(false), 2000)
  }

  if (isLoading) {
    return (
      <div className="space-y-6 p-6">
        <div className="flex items-center gap-3">
          <BackButton onClick={() => router.push('/nomination')}>
            Back to Nominee Directory
          </BackButton>
        </div>
        <div className="flex h-64 items-center justify-center rounded-xl border border-border/60 bg-card">
          <div className="flex flex-col items-center gap-3 text-muted-foreground">
            <Loader2 className="h-8 w-8 animate-spin text-brand" />
            <p className="text-sm font-medium">Loading nominee pooling inspection dossier...</p>
          </div>
        </div>
      </div>
    )
  }

  if (error || !data) {
    return (
      <div className="space-y-6 p-6">
        <div className="flex items-center gap-3">
          <BackButton onClick={() => router.push('/nomination')}>
            Back to Nominee Directory
          </BackButton>
        </div>
        <div className="rounded-xl border border-destructive/40 bg-destructive/10 p-6 text-center">
          <AlertCircle className="mx-auto mb-3 h-10 w-10 text-destructive" />
          <h2 className="text-base font-bold text-destructive">Failed to Load Nominee Pool</h2>
          <p className="mt-1 text-xs text-muted-foreground">
            {error instanceof Error ? error.message : 'Nominee pool not found'}
          </p>
          <div className="mt-4 flex items-center justify-center gap-2">
            <Button variant="outline" size="sm" onClick={() => router.push('/nomination')}>
              Back to Directory
            </Button>
            <Button size="sm" onClick={() => refetch()} className="gap-1.5">
              <RefreshCw className="h-3.5 w-3.5" />
              Retry
            </Button>
          </div>
        </div>
      </div>
    )
  }

  const pooledNumber = Number(data.pooled_acreage) || 0
  const thresholdPct = Math.min(100, (pooledNumber / 2.0) * 100)
  const statusMeta = POOL_STATUS_STYLES[data.status] ?? {
    label: data.status,
    className: 'bg-muted text-muted-foreground border-border',
  }
  const maskedPan = data.nominee_pan_last4
    ? `****${data.nominee_pan_last4}`
    : `****${data.nominee_pan_hash.slice(-4)}`

  return (
    <div className="space-y-6 p-6">
      {/* Top Navigation Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <BackButton onClick={() => router.push('/nomination')}>
            Back to Nominee Directory
          </BackButton>
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => refetch()}
            disabled={isFetching}
            className="gap-1.5 text-xs"
          >
            <RefreshCw className={cn('h-3.5 w-3.5', isFetching && 'animate-spin')} />
            Refresh
          </Button>
        </div>
      </div>

      {/* ═══════════════════════════════════════════════════════════════════
          SECTION 1: Nominee Header & Eligibility Card
         ═══════════════════════════════════════════════════════════════════ */}
      <div className="rounded-xl border border-border bg-card p-6 shadow-xs space-y-6">
        <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4">
          {/* Identity & Project Info */}
          <div className="space-y-2">
            <div className="flex items-center gap-3 flex-wrap">
              <h1 className="text-2xl font-bold tracking-tight text-foreground">
                {data.nominee_name}
              </h1>
              <Badge variant="outline" className={cn('text-xs font-semibold border', statusMeta.className)}>
                {statusMeta.label}
              </Badge>
              {data.active_contribution_count !== undefined && data.signed_form_a_count !== undefined && (
                <Badge
                  variant="outline"
                  className={cn(
                    'text-xs font-semibold border',
                    data.all_form_a_uploaded
                      ? 'border-success-300 bg-success-50 text-success-800 dark:bg-success-950/40 dark:text-success-300'
                      : 'border-warning-300 bg-warning-50 text-warning-700 dark:bg-warning-950/40 dark:text-warning-300'
                  )}
                >
                  {data.all_form_a_uploaded
                    ? `Form-A Complete (${data.signed_form_a_count}/${data.active_contribution_count})`
                    : `Form-A Pending (${data.signed_form_a_count}/${data.active_contribution_count})`}
                </Badge>
              )}
            </div>

            <div className="flex items-center gap-4 text-xs text-muted-foreground flex-wrap">
              <div className="flex items-center gap-1.5">
                <Building2 className="h-4 w-4 text-brand shrink-0" />
                <span className="font-semibold text-foreground">{data.proj_cd}</span>
                <span>— {data.project_name}</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="font-semibold text-foreground">Masked PAN:</span>
                <span className="font-mono bg-muted/70 px-2 py-0.5 rounded border border-border/70 text-foreground">
                  {maskedPan}
                </span>
              </div>
            </div>

            <div className="flex items-center gap-2 pt-1 text-xs">
              <span className="text-muted-foreground font-semibold">PAN Hash:</span>
              <span className="font-mono text-xs text-muted-foreground bg-muted/40 px-2 py-0.5 rounded border border-border/60 max-w-xs sm:max-w-md truncate">
                {data.nominee_pan_hash}
              </span>
              <Button
                variant="ghost"
                size="icon"
                className="h-6 w-6 text-muted-foreground hover:text-foreground shrink-0"
                onClick={() => copyToClipboard(data.nominee_pan_hash)}
                title="Copy SHA-256 PAN Hash"
              >
                {copiedHash ? (
                  <Check className="h-3.5 w-3.5 text-success-foreground" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
              </Button>
            </div>
          </div>

          {/* Acreage Visual Gauge Card */}
          <div className="w-full lg:w-80 rounded-xl border border-border/80 bg-muted/20 p-4 space-y-2.5">
            <div className="flex items-center justify-between text-xs">
              <span className="font-bold text-foreground flex items-center gap-1.5">
                <Scale className="h-4 w-4 text-brand" />
                Pooled Land Acreage
              </span>
              <span className="font-mono font-bold tabular-nums text-sm text-foreground">
                {formatNumber(data.pooled_acreage, 4)} / 2.0000 ac
              </span>
            </div>

            <Progress value={thresholdPct} className="h-2.5" />

            <div className="flex items-center justify-between text-xs text-muted-foreground">
              <span>{thresholdPct.toFixed(1)}% statutory gate</span>
              <span
                className={cn(
                  'font-semibold',
                  data.threshold_met ? 'text-success-foreground dark:text-success-400' : 'text-warning-foreground dark:text-warning-400'
                )}
              >
                {data.threshold_met
                  ? 'Gate Cleared (>= 2.0000 ac)'
                  : `${formatNumber(Math.max(0, 2.0 - pooledNumber), 4)} ac needed`}
              </span>
            </div>
          </div>
        </div>

        {/* Statutory Invariant Badges */}
        <div className="pt-2 border-t border-border/60">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <p className="text-xs font-bold text-foreground uppercase tracking-wider">
                Statutory Invariant Verification (BR-1 / BR-2)
              </p>
              <p className="text-xs text-muted-foreground mt-0.5">
                Automated continuous verification across colliery employment and monetary compensation ledgers.
              </p>
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              {/* BR-1 Badge */}
              {data.eligibility?.br1_clear ? (
                <Badge
                  variant="outline"
                  className="bg-success-50 text-success-700 border-success-300 dark:bg-success-950/40 dark:text-success-300 dark:border-success-800 gap-1.5 text-xs font-medium"
                >
                  <CheckCircle2 className="h-3.5 w-3.5 text-success-foreground dark:text-success-400" />
                  BR-1 Verified (0 Jobs Consumed)
                </Badge>
              ) : (
                <Badge variant="destructive" className="gap-1.5 text-xs font-semibold">
                  <AlertCircle className="h-3.5 w-3.5" />
                  BR-1 Violation (Job Already Consumed)
                </Badge>
              )}

              {/* BR-2 Badge */}
              {data.eligibility?.br2_clear ? (
                <Badge
                  variant="outline"
                  className="bg-success-50 text-success-700 border-success-300 dark:bg-success-950/40 dark:text-success-300 dark:border-success-800 gap-1.5 text-xs font-medium"
                >
                  <CheckCircle2 className="h-3.5 w-3.5 text-success-foreground dark:text-success-400" />
                  BR-2 Verified (No Monetary Burn)
                </Badge>
              ) : (
                <Badge variant="destructive" className="gap-1.5 text-xs font-semibold">
                  <AlertCircle className="h-3.5 w-3.5" />
                  BR-2 Conflict (Monetary In Lieu Opted)
                </Badge>
              )}

              {/* Threshold Gate Badge */}
              {data.threshold_met ? (
                <Badge
                  variant="outline"
                  className="bg-info-50 text-info-700 border-info-300 dark:bg-info-950/40 dark:text-info-300 dark:border-info-800 gap-1.5 text-xs font-medium"
                >
                  <CheckCircle2 className="h-3.5 w-3.5 text-info-600 dark:text-info-400" />
                  Statutory Threshold Met (&gt;= 2.0000 ac)
                </Badge>
              ) : (
                <Badge
                  variant="outline"
                  className="bg-warning-50 text-warning-700 border-warning-300 dark:bg-warning-950/40 dark:text-warning-300 dark:border-warning-800 gap-1.5 text-xs font-medium"
                >
                  <Clock className="h-3.5 w-3.5 text-warning-foreground dark:text-warning-400" />
                  Under Threshold (&lt; 2.0000 ac)
                </Badge>
              )}
            </div>
          </div>

          {/* Statutory Explanatory Messages */}
          {(data.eligibility?.br1_message || data.eligibility?.br2_message) && (
            <div className="mt-3 grid grid-cols-1 md:grid-cols-2 gap-2 text-xs text-muted-foreground">
              {data.eligibility?.br1_message && (
                <div className="rounded-lg bg-muted/40 p-2.5 border border-border/50 flex items-start gap-2">
                  <ShieldCheck className="h-4 w-4 text-success-foreground shrink-0 mt-0.5" />
                  <span>{data.eligibility.br1_message}</span>
                </div>
              )}
              {data.eligibility?.br2_message && (
                <div className="rounded-lg bg-muted/40 p-2.5 border border-border/50 flex items-start gap-2">
                  <ShieldCheck className="h-4 w-4 text-success-foreground shrink-0 mt-0.5" />
                  <span>{data.eligibility.br2_message}</span>
                </div>
              )}
            </div>
          )}
        </div>
      </div>

      {/* ═══════════════════════════════════════════════════════════════════
          SECTION 2: Contributing Plots Breakdown Table
         ═══════════════════════════════════════════════════════════════════ */}
      <SectionCard
        title="Contributing Plots Breakdown"
        description="Statutory land plots surrendered by land-loser co-sharers towards this nominee pool package deal."
        icon={Layers}
      >
        {(!data.contributing_plots || data.contributing_plots.length === 0) ? (
          <div className="py-8 text-center text-xs text-muted-foreground">
            No land plot shares have been contributed to this nominee pool yet.
          </div>
        ) : (
          <div className="rounded-lg border border-border/70 overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow className="bg-muted/30">
                  <TableHead className="font-semibold text-xs">Plot No</TableHead>
                  <TableHead className="font-semibold text-xs">Khata No</TableHead>
                  <TableHead className="font-semibold text-xs">Mouza / Village</TableHead>
                  <TableHead className="font-semibold text-xs text-right">Share Acres</TableHead>
                  <TableHead className="font-semibold text-xs">Possession Status</TableHead>
                  <TableHead className="font-semibold text-xs">XOR Entitlement Ledger</TableHead>
                  <TableHead className="font-semibold text-xs">Contribution Status</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {data.contributing_plots.map((c) => (
                  <TableRow key={c.contribution_id}>
                    <TableCell className="font-mono font-bold text-xs text-foreground">
                      {formatPlotHumanReadable({ plotNumber: c.plot_no })}
                    </TableCell>
                    <TableCell className="font-mono text-xs text-muted-foreground">
                      {formatKhatianHumanReadable({ khatianNo: c.khata_no })}
                    </TableCell>
                    <TableCell className="text-xs">
                      <span className="font-medium text-foreground">
                        {formatMouzaWithJl(c.mouza_name, (c as any).jl_no)}
                      </span>
                      {c.village_name && (
                        <span className="text-muted-foreground"> / {c.village_name}</span>
                      )}
                    </TableCell>
                    <TableCell className="font-mono tabular-nums font-semibold text-xs text-right text-foreground">
                      {formatNumber(c.share_acres, 4)} ac
                    </TableCell>
                    <TableCell>{getPossessionBadge(c.poss_status)}</TableCell>
                    <TableCell>
                      {c.xor_exhausted ? (
                        <Badge variant="destructive" className="gap-1 text-xs font-semibold">
                          <AlertCircle className="h-3 w-3" />
                          MONETARY_EXHAUSTED
                        </Badge>
                      ) : (
                        <Badge
                          variant="outline"
                          className="bg-success-50 text-success-700 border-success-300 dark:bg-success-950/40 dark:text-success-300 dark:border-success-800 gap-1 text-xs"
                        >
                          <CheckCircle2 className="h-3 w-3 text-success-foreground" />
                          CLEAR
                        </Badge>
                      )}
                    </TableCell>
                    <TableCell>
                      <StateBadge state={c.status || 'ACTIVE'} />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </SectionCard>

      {/* ═══════════════════════════════════════════════════════════════════
          SECTION 3: Nominating PAF & Landowner Profiles
         ═══════════════════════════════════════════════════════════════════ */}
      <SectionCard
        title="Nominating PAF & Landowner Profiles"
        description="Project Affected Families and land loser co-sharers executing nomination deeds in favor of this candidate."
        icon={Users}
      >
        {(!data.nominating_pafs || data.nominating_pafs.length === 0) ? (
          <div className="rounded-xl border border-border/70 bg-muted/20 p-5 space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <p className="font-semibold text-sm text-foreground">Direct Family Nomination</p>
                <p className="text-xs text-muted-foreground">
                  Nominee registered with direct land loser lineage for project {data.proj_cd}.
                </p>
              </div>
              <Badge variant="outline" className="text-xs">
                Relationship: {data.relationship_with_landloser || 'Self / Primary Displaced Person'}
              </Badge>
            </div>
            <p className="text-xs text-muted-foreground leading-relaxed">
              Family head and Form-I claim references are automatically linked upon submission of Form-A or Form-D nomination deeds.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {data.nominating_pafs.map((paf, idx) => (
              <div
                key={`${paf.paf_id}-${paf.claim_code}-${idx}`}
                className="rounded-xl border border-border bg-card p-4 space-y-3 shadow-2xs hover:border-border/80 transition-all"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-xs font-bold bg-muted px-2 py-0.5 rounded border border-border/70">
                    PAF: {paf.paf_id}
                  </span>
                  <Badge variant="outline" className="text-xs font-medium text-brand border-brand/30">
                    {paf.relationship || data.relationship_with_landloser || 'Relative'}
                  </Badge>
                </div>

                <div className="space-y-1 text-xs">
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Family Head:</span>
                    <span className="font-semibold text-foreground">{paf.family_head_name}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Village:</span>
                    <span className="text-foreground">{paf.village_name || '—'}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Form-I Claim:</span>
                    <span className="font-mono text-brand font-semibold">{paf.claim_code || '—'}</span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Claimant:</span>
                    <span className="font-medium text-foreground">{paf.claimant_name || '—'}</span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </SectionCard>

      {/* ═══════════════════════════════════════════════════════════════════
          SECTION 4: Associated M10 Employment Application Card
         ═══════════════════════════════════════════════════════════════════ */}
      <SectionCard
        title="Associated M10 Employment Application"
        description="Formal statutory candidate application tracking, Colliery Screening Committee vetting, and appointment allocation."
        icon={Briefcase}
      >
        {data.application ? (
          <div className="rounded-xl border border-border bg-card p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-1">
                <div className="flex items-center gap-3">
                  <span className="font-mono font-bold text-base text-foreground">
                    {data.application.application_code}
                  </span>
                  <StateBadge state={data.application.state} />
                  {data.application.job_serial_code && (
                    <Badge className="bg-success text-white gap-1 text-xs">
                      <Award className="h-3.5 w-3.5" />
                      Job Serial: {data.application.job_serial_code}
                    </Badge>
                  )}
                </div>
                <p className="text-xs text-muted-foreground">
                  Live statutory gate checklist and appointment dossier in Module 10.
                </p>
              </div>

              <Button
                size="default"
                className="gap-2 bg-brand text-white hover:bg-brand/90 self-start sm:self-auto"
                onClick={() => router.push(`/employment?id=${data.application?.application_id}`)}
              >
                <Briefcase className="h-4 w-4" />
                Open M10 Employment Verification Console
                <ExternalLink className="h-3.5 w-3.5 opacity-70" />
              </Button>
            </div>
          </div>
        ) : (
          <div className="rounded-xl border border-dashed border-border/80 bg-muted/10 p-6 text-center space-y-3">
            <Briefcase className="mx-auto h-8 w-8 text-muted-foreground/60" />
            <div className="space-y-1">
              <p className="text-sm font-semibold text-foreground">
                No employment application has been submitted yet for this nominee pool.
              </p>
              <p className="text-xs text-muted-foreground max-w-md mx-auto">
                {data.threshold_met
                  ? 'The statutory threshold (2.0000 acres) has been reached. An employment application may now be initiated in Module 10.'
                  : 'Additional land plot contributions are required to reach the 2.0000-acre threshold before an employment application can be generated.'}
              </p>
            </div>

            {data.threshold_met && (
              <Button
                className="gap-2 bg-brand text-white hover:bg-brand/90 mt-2"
                onClick={() => router.push('/employment')}
              >
                <Plus className="h-4 w-4" />
                Go to Employment Console to Apply
              </Button>
            )}
          </div>
        )}
      </SectionCard>
    </div>
  )
}
