'use client'

import * as React from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { SectionCard, DataTable, StateBadge } from '@/shared/components/coalrr'
import type { Column } from '@/shared/components/coalrr'
import { formatINR, timeAgo } from '@/lib/utils/formatters'
import { Button } from '@/shared/components/ui/button'
import { Input } from '@/shared/components/ui/input'
import { Label } from '@/shared/components/ui/label'
import { Badge } from '@/shared/components/ui/badge'
import { Alert, AlertDescription } from '@/shared/components/ui/alert'
import { toast } from 'sonner'
import {
  Lock, ShieldCheck, Plus, Loader2, Link2, Fingerprint, AlertCircle,
  ChevronLeft, ChevronRight, ShieldAlert, RefreshCw,
} from 'lucide-react'
import { useAppTranslation } from '@/localization/hooks/useAppTranslation'
import { disbursementConfig } from '@/core/config/disbursement.config'
import { formatPlotHumanReadable } from '@/shared/utils/plot.utils'
import { BackButton } from '@/shared/components/ui/back-button'

/* ─── Types ─────────────────────────────────────────────────────── */

interface LedgerEntry {
  id: string; plot_id: string; plot_number?: string; mouza?: string
  amount_land: string; amount_rnr: string
  payee_type: string; payee_name: string; rtgs_utr_reference: string | null
  row_hash: string | null; previous_hash: string | null
  state: string; paid_at: string; isImmutable: boolean
}

interface LedgerPage {
  data: LedgerEntry[]
  total: number
  limit: number
  offset: number
}

interface ChainVerification {
  valid: boolean
  total_entries: number
  verified_count: number
  broken_at_entry_id: string | null
  broken_at_index: number | null
}

/* ─── Fetchers ──────────────────────────────────────────────────── */

async function fetchLedgerPage(params: { offset: number; limit: number }): Promise<LedgerPage> {
  const qs = new URLSearchParams({ offset: String(params.offset), limit: String(params.limit) })
  const r = await fetch(`/api/ledger?${qs}`)
  if (!r.ok) throw new Error('Failed to load ledger')
  return r.json()
}

async function fetchChainVerification(): Promise<ChainVerification> {
  const r = await fetch('/api/ledger/verify')
  if (!r.ok) throw new Error('Failed to verify chain')
  return r.json()
}

async function fetchProjects(): Promise<Array<{ id: string; name: string; plots: Array<{ id: string; plot_number: string }> }>> {
  const r = await fetch('/api/projects')
  if (!r.ok) throw new Error('Failed to load projects')
  const json = await r.json()
  return json?.data || json
}

/* ─── Main Component ────────────────────────────────────────────── */

export function PaymentLedgerView() {
  const t = useAppTranslation('payment_ledger')
  const qc = useQueryClient()

  const [page, setPage] = React.useState(0)
  const pageSize = disbursementConfig.limits.defaultPageSize

  const { data: ledgerPage, isLoading, error: ledgerError } = useQuery({
    queryKey: ['ledger', page, pageSize],
    queryFn: () => fetchLedgerPage({ offset: page * pageSize, limit: pageSize }),
    placeholderData: (prev) => prev,
  })

  const { data: chain, isLoading: chainLoading, error: chainError, refetch: refetchChain } = useQuery({
    queryKey: ['ledger-chain-verify'],
    queryFn: fetchChainVerification,
  })

  const { data: projects } = useQuery({ queryKey: ['projects'], queryFn: fetchProjects })

  const [selectedEntryId, setSelectedEntryId] = React.useState<string | null>(null)

  const entries = ledgerPage?.data ?? []
  const total = ledgerPage?.total ?? 0
  const totalPages = Math.ceil(total / pageSize)
  const selectedEntry = entries.find((e) => e.id === selectedEntryId)
  const project = projects?.[0]

  const totalDisbursed = entries.reduce((s, e) => s + Number(e.amount_land) + Number(e.amount_rnr), 0)
  const immutableCount = entries.filter((e) => e.isImmutable).length

  return (
    <div className="space-y-6">
      <div className="flex items-start gap-2">
        <BackButton iconOnly />
        <div>
          <h2 className="text-xl font-bold tracking-tight">{t('title')}</h2>
          <p className="text-sm text-muted-foreground">{t('subtitle')}</p>
        </div>
      </div>

      {/* ── Stats + Integrity + Add ────────────────────────── */}
      <div className="grid gap-4 lg:grid-cols-3">
        <SectionCard title={t('stats_title')} icon={Lock}>
          <dl className="space-y-2 text-sm">
            <div className="flex justify-between"><dt className="text-muted-foreground">{t('stat_total_entries')}</dt><dd className="font-semibold tabular-nums">{total}</dd></div>
            <div className="flex justify-between"><dt className="text-muted-foreground">{t('stat_immutable')}</dt><dd className="font-semibold tabular-nums text-success">{chain?.verified_count ?? 0}</dd></div>
            <div className="flex justify-between"><dt className="text-muted-foreground">{t('stat_disbursed')}</dt><dd className="font-semibold tabular-nums">{formatINR(String(totalDisbursed))}</dd></div>
          </dl>
        </SectionCard>

        <SectionCard title={t('integrity_title')} icon={Fingerprint}>
          <ChainIntegrityCard chain={chain} isLoading={chainLoading} error={chainError} onRetry={() => refetchChain()} t={t} />
        </SectionCard>

        <SectionCard title={t('add_title')} icon={Plus} description={t('add_desc')}>
          <AppendForm project={project} onDone={() => {
            qc.invalidateQueries({ queryKey: ['ledger'] })
            refetchChain()
          }} />
        </SectionCard>
      </div>

      {/* ── Entries Table + Detail ─────────────────────────── */}
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <SectionCard title={t('entries_title')} icon={Lock} description={t('entries_desc')}>
            {ledgerError ? (
              <Alert variant="destructive" className="my-4">
                <AlertCircle className="h-4 w-4" />
                <AlertDescription>{t('load_error')}</AlertDescription>
              </Alert>
            ) : (
              <>
                <DataTable
                  loading={isLoading}
                  columns={[
                    { key: 'payee_name', header: t('col_payee'), sortable: true, render: (r) => <span className="font-medium">{r.payee_name}</span> },
                    { key: 'plot_number', header: t('col_plot'), render: (r) => <span className="font-mono text-xs">{r.plot_number ? formatPlotHumanReadable({ plotNumber: r.plot_number }) : '—'}</span> },
                    { key: 'amount_land', header: t('col_land'), align: 'right', sortable: true, render: (r) => <span className="tabular-nums">{formatINR(r.amount_land)}</span> },
                    { key: 'amount_rnr', header: t('col_rnr'), align: 'right', render: (r) => <span className="tabular-nums">{formatINR(r.amount_rnr)}</span> },
                    { key: 'total', header: t('col_total'), align: 'right', sortable: true, render: (r) => <span className="font-semibold tabular-nums text-success-soft-foreground">{formatINR(String(Number(r.amount_land) + Number(r.amount_rnr)))}</span> },
                    { key: 'paid_at', header: t('col_paid'), render: (r) => <span className="text-xs text-muted-foreground">{timeAgo(r.paid_at)}</span> },
                    { key: 'isImmutable', header: t('col_status'), align: 'center', render: (r) => r.isImmutable ? (
                      <Badge className="gap-1 bg-success-soft text-success-soft-foreground hover:bg-success-soft"><Lock className="h-2.5 w-2.5" /> {t('sealed')}</Badge>
                    ) : (
                      <Badge variant="outline" className="text-xs">{t('pending')}</Badge>
                    ) },
                  ] as Column<LedgerEntry>[]}
                  data={entries}
                  getRowId={(r) => r.id}
                  onRowClick={(r) => setSelectedEntryId(r.id)}
                  pageSize={pageSize}
                />
                {/* Pagination controls */}
                {totalPages > 1 && (
                  <div className="flex items-center justify-between border-t border-border/40 px-2 py-3 text-sm text-muted-foreground">
                    <span>
                      {t('pagination_showing', { from: page * pageSize + 1, to: Math.min((page + 1) * pageSize, total), total })}
                    </span>
                    <div className="flex items-center gap-1">
                      <Button
                        variant="outline"
                        size="sm"
                        className="h-7 px-2"
                        disabled={page === 0}
                        onClick={() => setPage((p) => Math.max(0, p - 1))}
                      >
                        <ChevronLeft className="h-3.5 w-3.5" />
                      </Button>
                      <span className="px-2 text-xs tabular-nums">{page + 1} / {totalPages}</span>
                      <Button
                        variant="outline"
                        size="sm"
                        className="h-7 px-2"
                        disabled={page >= totalPages - 1}
                        onClick={() => setPage((p) => Math.min(totalPages - 1, p + 1))}
                      >
                        <ChevronRight className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </div>
                )}
              </>
            )}
          </SectionCard>
        </div>

        <SectionCard title={t('detail_title')} icon={Link2} description={selectedEntry ? selectedEntry.payee_name : t('select_row_hint')}>
          {selectedEntry ? (
            <div className="space-y-3 text-xs">
              <HashRow label="row_hash (current)" value={selectedEntry.row_hash} color="emerald" />
              <HashRow label="previous_hash" value={selectedEntry.previous_hash} color="slate" />
              <div className="rounded-md border border-border/60 bg-muted/30 p-2.5">
                <p className="text-xs uppercase tracking-wide text-muted-foreground">{t('canonical_input')}</p>
                <p className="mt-1 break-all font-mono text-xs text-muted-foreground">
                  {selectedEntry.plot_id}|{selectedEntry.amount_land}|{selectedEntry.amount_rnr}|{selectedEntry.payee_type}|{selectedEntry.payee_name}|{selectedEntry.rtgs_utr_reference ?? ''}|{selectedEntry.previous_hash ?? 'GENESIS'}
                </p>
              </div>
              {selectedEntry.rtgs_utr_reference && (
                <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                  <ShieldCheck className="h-3 w-3 text-success" /> RTGS UTR: <span className="font-mono">{selectedEntry.rtgs_utr_reference}</span>
                </div>
              )}
            </div>
          ) : (
            <p className="py-8 text-center text-sm text-muted-foreground">
              <Link2 className="mx-auto mb-2 h-6 w-6 opacity-40" />
              {t('click_row_hint')}
            </p>
          )}
        </SectionCard>
      </div>
    </div>
  )
}

/* ─── Chain Integrity Card ──────────────────────────────────────── */

function ChainIntegrityCard({
  chain, isLoading, error, onRetry, t,
}: {
  chain: ChainVerification | undefined
  isLoading: boolean
  error: Error | null
  onRetry: () => void
  t: (key: string, varsOrFallback?: any, fallback?: string) => string
}) {
  if (isLoading) {
    return (
      <div className="flex items-center gap-2 py-4 text-sm text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" /> {t('chain_verifying')}
      </div>
    )
  }

  if (error) {
    return (
      <Alert variant="destructive" className="border-destructive/20 bg-destructive/5">
        <ShieldAlert className="h-4 w-4 text-destructive" />
        <AlertDescription className="flex items-center justify-between text-destructive">
          <span>{t('chain_verify_error')}</span>
          <Button variant="ghost" size="sm" className="h-6 px-2" onClick={onRetry}>
            <RefreshCw className="h-3 w-3" />
          </Button>
        </AlertDescription>
      </Alert>
    )
  }

  if (chain?.valid) {
    return (
      <>
        <Alert className="border-success bg-success-soft dark:bg-success-soft/30">
          <ShieldCheck className="h-4 w-4 text-success" />
          <AlertDescription className="text-success-soft-foreground dark:text-success-soft-foreground">
            <strong>{t('chain_verified')}</strong> {t('chain_verified_detail', { count: chain.verified_count })}
          </AlertDescription>
        </Alert>
        <p className="mt-2 text-xs text-muted-foreground">
          {t('db_trigger_desc')}
        </p>
      </>
    )
  }

  // Chain is broken
  return (
    <Alert variant="destructive" className="border-destructive/20 bg-destructive/5">
      <ShieldAlert className="h-4 w-4 text-destructive" />
      <AlertDescription className="text-destructive">
        <strong>{t('chain_broken')}</strong>{' '}
        {t('chain_broken_detail', {
          verified: chain?.verified_count ?? 0,
          total: chain?.total_entries ?? 0,
        })}
        {chain?.broken_at_entry_id && (
          <span className="mt-1 block font-mono text-xs ">
            {t('chain_broken_at')}: {chain.broken_at_entry_id.slice(0, 8)}…
          </span>
        )}
      </AlertDescription>
    </Alert>
  )
}

/* ─── Hash Row ──────────────────────────────────────────────────── */

function HashRow({ label, value, color }: { label: string; value: string | null; color: 'emerald' | 'slate' }) {
  const t = useAppTranslation('payment_ledger')
  if (!value) {
    return (
      <div>
        <p className="text-xs uppercase tracking-wide text-muted-foreground">{label}</p>
        <p className="mt-1 text-xs text-muted-foreground/60">{t('genesis_pending')}</p>
      </div>
    )
  }
  const colors = {
    emerald: 'border-success bg-success-soft text-success-soft-foreground dark:bg-success-soft/30 dark:text-success-soft-foreground',
    slate: 'border-border bg-muted/30 text-muted-foreground',
  }
  return (
    <div className={`rounded-md border p-2.5 ${colors[color]}`}>
      <p className="text-xs uppercase tracking-wide opacity-70">{label}</p>
      <p className="mt-1 break-all font-mono text-xs ">{value}</p>
    </div>
  )
}

/* ─── Append Form ───────────────────────────────────────────────── */

function AppendForm({ project, onDone }: { project: { id: string; name: string; plots: Array<{ id: string; plot_number: string }> } | undefined; onDone: () => void }) {
  const t = useAppTranslation('payment_ledger')
  const [form, setForm] = React.useState({ plot_id: '', amount_land: '', amount_rnr: '', payee_name: '', rtgs_utr_reference: '' })
  const append = useMutation({
    mutationFn: async () => {
      const r = await fetch('/api/ledger', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...form, project_id: project?.id }),
      })
      const data = await r.json()
      if (!r.ok) throw new Error(data.error)
      return data
    },
    onSuccess: (data) => {
      toast.success(t('entry_sealed'), { description: `Hash: ${data.row_hash?.slice(0, 16)}…` })
      setForm({ plot_id: '', amount_land: '', amount_rnr: '', payee_name: '', rtgs_utr_reference: '' })
      onDone()
    },
    onError: (e: Error) => toast.error(e.message),
  })

  if (!project) return <p className="text-xs text-muted-foreground">{t('loading_projects')}</p>

  return (
    <div className="space-y-2">
      <div>
        <Label className="text-xs">{t('form_plot')}</Label>
        <select value={form.plot_id} onChange={(e) => setForm({ ...form, plot_id: e.target.value })} className="mt-0.5 h-8 w-full rounded-md border border-border bg-background px-2 text-xs">
          <option value="">{t('select_option')}</option>
          {project.plots.map((p) => (
            <option key={p.id} value={p.id}>
              {formatPlotHumanReadable({ plotNumber: p.plot_number })}
            </option>
          ))}
        </select>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <div>
          <Label className="text-xs">{t('form_land')}</Label>
          <Input type="number" value={form.amount_land} onChange={(e) => setForm({ ...form, amount_land: e.target.value })} className="h-8 text-xs" placeholder="0.00" />
        </div>
        <div>
          <Label className="text-xs">{t('form_rnr')}</Label>
          <Input type="number" value={form.amount_rnr} onChange={(e) => setForm({ ...form, amount_rnr: e.target.value })} className="h-8 text-xs" placeholder="0.00" />
        </div>
      </div>
      <div>
        <Label className="text-xs">{t('form_payee')}</Label>
        <Input value={form.payee_name} onChange={(e) => setForm({ ...form, payee_name: e.target.value })} className="h-8 text-xs" placeholder={t('payee_placeholder')} />
      </div>
      <div>
        <Label className="text-xs">RTGS UTR</Label>
        <Input value={form.rtgs_utr_reference} onChange={(e) => setForm({ ...form, rtgs_utr_reference: e.target.value.toUpperCase() })} className="h-8 text-xs font-mono" placeholder="UTRXXXXXXXXXX" />
      </div>
      <Button onClick={() => append.mutate()} disabled={append.isPending || !form.plot_id || !form.amount_land || !form.payee_name} className="w-full bg-brand hover:bg-brand/90" size="sm">
        {append.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Lock className="h-3.5 w-3.5" />}
        {t('seal_append')}
      </Button>
      <p className="flex items-center gap-1 text-xs text-brand-foreground-strong">
        <AlertCircle className="h-2.5 w-2.5" /> {t('once_sealed_note')}
      </p>
    </div>
  )
}

export default PaymentLedgerView
