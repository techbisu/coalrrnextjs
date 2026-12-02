'use client'

import * as React from 'react'
import { useState, useMemo } from 'react'
import { useRouter } from 'next/navigation'
import { useQuery } from '@tanstack/react-query'
import { DataTable, type Column } from '@/shared/components/coalrr/DataTable'
import { FilterBar } from '@/shared/components/coalrr/FilterBar'
import { StateBadge } from '@/shared/components/coalrr/StateBadge'
import { Can } from '@/core/authorization/components/Can'
import { Button } from '@/shared/components/ui/button'
import { Badge } from '@/shared/components/ui/badge'
import { Progress } from '@/shared/components/ui/progress'
import { DispatchWizardModal } from './DispatchWizardModal'
import { DirectPossessionModal } from './DirectPossessionModal'
import { CreateCbaPossessionProposalModal } from './CreateCbaPossessionProposalModal'
import { ACQ_MODE_ID } from '@/core/config/module-codes.config'
import {
  Plus,
  Stamp,
  ShieldCheck,
  ListChecks,
  ExternalLink,
  Layers,
  FileText,
  Clock,
  Sparkles,
  ChevronRight,
  Send,
} from 'lucide-react'
import { timeAgo } from '@/lib/utils/formatters'
import { useAppTranslation } from '@/localization/hooks/useAppTranslation'

export interface PossessionProposalRow {
  proposal_id: string
  proposal_code: string
  proposal_title: string
  proposal_type?: string
  acq_mode_id: number
  total_plots: number
  plots_possessed: number
  total_area_acres: number
  status: string
  last_action_ts: number | null
}

export function PossessionListView() {
  const router = useRouter()
  const t = useAppTranslation('possession')
  const [searchQuery, setSearchQuery] = useState('')
  const [statusFilter, setStatusFilter] = useState('ALL')
  const [modeFilter, setModeFilter] = useState('ALL')

  // Modals state
  const [dispatchModalOpen, setDispatchModalOpen] = useState(false)
  const [selectedProposalForDispatch, setSelectedProposalForDispatch] = useState<string | null>(null)

  const [directPossessionModalOpen, setDirectPossessionModalOpen] = useState(false)
  const [selectedProposalForDirect, setSelectedProposalForDirect] = useState<PossessionProposalRow | null>(null)

  const [createCbaModalOpen, setCreateCbaModalOpen] = useState(false)

  // Fetch Possession Proposals List
  const { data: res, isLoading, refetch } = useQuery<{ data: PossessionProposalRow[] }>({
    queryKey: ['possession_list'],
    queryFn: async () => {
      const r = await fetch('/api/possession')
      if (!r.ok) throw new Error('Failed to load possession list')
      return r.json()
    },
  })

  const rows = res?.data || []

  // Filtered rows
  const filteredData = useMemo(() => {
    return rows.filter((r) => {
      const matchSearch =
        !searchQuery ||
        r.proposal_code?.toLowerCase().includes(searchQuery.toLowerCase()) ||
        r.proposal_title?.toLowerCase().includes(searchQuery.toLowerCase())

      const matchStatus = statusFilter === 'ALL' || r.status === statusFilter

      const matchMode =
        modeFilter === 'ALL' ||
        (modeFilter === 'CBA' && r.acq_mode_id === ACQ_MODE_ID.CBA) ||
        (modeFilter === 'DIRECT_PURCHASE' && r.acq_mode_id === ACQ_MODE_ID.DIRECT_PURCHASE) ||
        (modeFilter === 'RFCTLARR' && r.acq_mode_id === ACQ_MODE_ID.RFCTLARR) ||
        (modeFilter === 'OTHER' && ![1, 2, 6].includes(r.acq_mode_id))

      return matchSearch && matchStatus && matchMode
    })
  }, [rows, searchQuery, statusFilter, modeFilter])

  const columns: Column<PossessionProposalRow>[] = [
    {
      key: 'proposal',
      header: t('ui.list.col_proposal'),
      render: (row) => {
        const isCbaPossessionProposal = row.proposal_type === 'POSSESSION'
        return (
          <div className="space-y-1">
            <div className="flex items-center gap-1.5">
              <span className="font-mono font-bold text-xs text-primary">{row.proposal_code}</span>
              {isCbaPossessionProposal && (
                <Badge variant="outline" className="text-xs font-mono bg-primary/10 text-primary border-primary/30">
                  CBA Possession
                </Badge>
              )}
            </div>
            <p className="text-xs text-muted-foreground line-clamp-1">{row.proposal_title}</p>
          </div>
        )
      },
    },
    {
      key: 'mode',
      header: 'Mode',
      render: (row) => {
        const mode = row.acq_mode_id
        if (mode === ACQ_MODE_ID.CBA) {
          return (
            <Badge variant="outline" className="text-xs bg-info-500/10 text-info-600 border-info-500/20">
              CBA (Mode 1)
            </Badge>
          )
        }
        if (mode === ACQ_MODE_ID.DIRECT_PURCHASE) {
          return (
            <Badge variant="outline" className="text-xs bg-success-500/10 text-success-600 border-success-500/20">
              Direct Purchase (Mode 6)
            </Badge>
          )
        }
        if (mode === ACQ_MODE_ID.RFCTLARR) {
          return (
            <Badge variant="outline" className="text-xs bg-info-500/10 text-info-600 border-info-500/20">
              RFCTLARR (Mode 2)
            </Badge>
          );
        }
        return (
          <Badge variant="outline" className="text-xs text-muted-foreground">
            Mode {mode}
          </Badge>
        )
      },
    },
    {
      key: 'plots',
      header: 'Plots',
      align: 'center',
      render: (row) => <span className="font-mono text-xs">{row.total_plots}</span>,
    },
    {
      key: 'possessed',
      header: t('ui.list.col_possession_progress'),
      render: (row) => {
        const percent = row.total_plots > 0 ? Math.round((row.plots_possessed / row.total_plots) * 100) : 0
        return (
          <div className="w-32 space-y-1">
            <div className="flex justify-between text-xs font-mono">
              <span>
                {row.plots_possessed} / {row.total_plots}
              </span>
              <span className="text-muted-foreground">{percent}%</span>
            </div>
            <Progress value={percent} className="h-1.5" />
          </div>
        )
      },
    },
    {
      key: 'area',
      header: 'Area (Acres)',
      align: 'right',
      render: (row) => (
        <span className="font-mono text-xs font-semibold">
          {Number(row.total_area_acres || 0).toFixed(2)} ac
        </span>
      ),
    },
    {
      key: 'status',
      header: t('ui.list.col_status'),
      align: 'center',
      render: (row) => <StateBadge state={row.status || 'AWAITING_DISPATCH'} size="sm" />,
    },
    {
      key: 'last_action',
      header: t('ui.list.col_last_updated'),
      align: 'right',
      render: (row) => (
        <span className="text-xs text-muted-foreground">
          {row.last_action_ts ? timeAgo(row.last_action_ts * 1000) : t('ui.list.pending_handover')}
        </span>
      ),
    },
    {
      key: 'actions',
      header: t('ui.list.col_actions'),
      align: 'right',
      render: (row) => {
        const isDpOrRfctlarr = row.acq_mode_id === ACQ_MODE_ID.DIRECT_PURCHASE || row.acq_mode_id === ACQ_MODE_ID.RFCTLARR
        const hasPendingPlots = row.plots_possessed < row.total_plots

        return (
          <div className="flex items-center justify-end gap-1.5" onClick={(e) => e.stopPropagation()}>
            {isDpOrRfctlarr && hasPendingPlots && (
              <Can permission="possession.dispatch">
                <Button
                  variant="outline"
                  size="sm"
                  className="h-7 text-xs gap-1 border-success/40 text-success hover:bg-success-soft hover:text-success"
                  onClick={() => {
                    setSelectedProposalForDirect(row)
                    setDirectPossessionModalOpen(true)
                  }}
                  title="Direct physical possession without extra proposal"
                >
                  <Stamp className="h-3 w-3" /> {t('ui.list.btn_direct')}
                </Button>
              </Can>
            )}

            {/* CBA formal dispatch — acts on THIS row only (never rows[0]). */}
            {row.acq_mode_id === ACQ_MODE_ID.CBA && hasPendingPlots && (
              <Can permission="possession.dispatch">
                <Button
                  variant="outline"
                  size="sm"
                  className="h-7 text-xs gap-1 border-primary/40 text-primary"
                  onClick={() => {
                    setSelectedProposalForDispatch(row.proposal_id)
                    setDispatchModalOpen(true)
                  }}
                  title="Dispatch field team for this CBA proposal"
                >
                  <Send className="h-3 w-3" /> Dispatch
                </Button>
              </Can>
            )}

            <Button
              variant="ghost"
              size="sm"
              className="h-7 text-xs gap-1"
              onClick={() => router.push(`/possession/${row.proposal_id}`)}
            >
              Open <ExternalLink className="h-3 w-3" />
            </Button>
          </div>
        )
      },
    },
  ]

  const totalPlotsOverall = rows.reduce((s, r) => s + r.total_plots, 0)
  const totalPossessedOverall = rows.reduce((s, r) => s + r.plots_possessed, 0)
  const totalAreaOverall = rows.reduce((s, r) => s + r.total_area_acres, 0)

  // Default proposal for direct possession modal button
  const firstDpOrRfctlarr = rows.find(
    (r) => (r.acq_mode_id === 6 || r.acq_mode_id === 2) && r.plots_possessed < r.total_plots
  )

  return (
    <div className="space-y-6">
      {/* Header Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-foreground flex items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-primary" />
            {t('ui.workspace.title')}
          </h1>
          <p className="text-xs text-muted-foreground">
            {t('ui.workspace.subtitle')}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Action 1: Direct Physical Possession for DP & RFCTLARR */}
          <Can permission="possession.dispatch">
            <Button
              size="sm"
              onClick={() => {
                if (firstDpOrRfctlarr) {
                  setSelectedProposalForDirect(firstDpOrRfctlarr)
                } else if (rows.length > 0) {
                  setSelectedProposalForDirect(rows[0])
                }
                setDirectPossessionModalOpen(true)
              }}
              className="gap-1.5 text-xs bg-success-600 hover:bg-success-700 text-white font-semibold"
            >
              <Stamp className="h-3.5 w-3.5" />
              {t('ui.list.btn_direct_possess')}
            </Button>
          </Can>

          {/* Action 2: Create CBA Possession Proposal with Schedule & Checklist */}
          <Can permission="possession.dispatch">
            <Button
              size="sm"
              onClick={() => setCreateCbaModalOpen(true)}
              className="gap-1.5 text-xs bg-primary hover:bg-primary/90 font-semibold"
            >
              <Plus className="h-3.5 w-3.5" />
              Create CBA Possession Proposal
            </Button>
          </Can>

        </div>
      </div>

      {/* Summary KPI Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-lg border bg-card p-4 shadow-sm">
          <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground block">
            {t('ui.list.kpi_total_proposals')}
          </span>
          <span className="text-2xl font-bold font-mono tracking-tight text-foreground">{rows.length}</span>
          <p className="text-xs text-muted-foreground mt-1">
            {t('ui.list.kpi_acres', { defaultValue: '{acres} acres across all project mines', acres: totalAreaOverall.toFixed(2) })}
          </p>
        </div>

        <div className="rounded-lg border bg-card p-4 shadow-sm">
          <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground block">
            {t('ui.list.kpi_possessed')}
          </span>
          <span className="text-2xl font-bold font-mono tracking-tight text-success">
            {t('ui.list.kpi_progress', { defaultValue: '{possessed} / {total}', possessed: totalPossessedOverall, total: totalPlotsOverall })}
          </span>
          <p className="text-xs text-muted-foreground mt-1">
            {t('ui.list.kpi_completion', { defaultValue: '{pct}% overall completion', pct: totalPlotsOverall > 0 ? Math.round((totalPossessedOverall / totalPlotsOverall) * 100) : 0 })}
          </p>
        </div>

        <div className="rounded-lg border bg-card p-4 shadow-sm">
          <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground block">
            {t('ui.list.kpi_pending')}
          </span>
          <span className="text-2xl font-bold font-mono tracking-tight text-warning">
            {totalPlotsOverall - totalPossessedOverall}
          </span>
          <p className="text-xs text-muted-foreground mt-1">{t('ui.list.kpi_pending_desc')}</p>
        </div>
      </div>

      {/* Filter Bar with Mode & Status Filters */}
      <FilterBar
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        searchPlaceholder="Search by proposal code or mine title..."
      >
        <select
          value={modeFilter}
          onChange={(e) => setModeFilter(e.target.value)}
          aria-label="Filter by statutory mode"
          className="h-9 rounded-md border border-border bg-background px-3 text-xs font-medium"
        >
          <option value="ALL">{t('ui.list.mode_all')}</option>
          <option value="CBA">{t('ui.list.mode_cba')}</option>
          <option value="DIRECT_PURCHASE">Direct Purchase (Mode 6)</option>
          <option value="RFCTLARR">{t('ui.list.mode_rfctlarr')}</option>
          <option value="OTHER">{t('ui.list.mode_other')}</option>
        </select>

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          aria-label="Filter by lifecycle status"
          className="h-9 rounded-md border border-border bg-background px-3 text-xs font-medium"
        >
          <option value="ALL">{t('ui.list.status_all')}</option>
          <option value="AWAITING_DISPATCH">{t('ui.list.status_awaiting')}</option>
          <option value="DISPATCHED">Dispatched</option>
          <option value="CAPTURED">{t('ui.list.status_captured')}</option>
          <option value="GEOTAG_VERIFIED">{t('ui.list.status_geotag')}</option>
          <option value="SIGNED_LOCKED">{t('ui.list.status_signed')}</option>
          <option value="INCOMPLETE">{t('ui.list.status_incomplete')}</option>
          <option value="REJECTED">{t('ui.list.status_rejected')}</option>
        </select>
      </FilterBar>

      {/* Data Table */}
      <DataTable
        columns={columns}
        data={filteredData}
        getRowId={(r) => r.proposal_id}
        loading={isLoading}
        emptyMessage="{t('ui.list.empty')}"
        onRowClick={(r) => router.push(`/possession/${r.proposal_id}`)}
        pageSize={10}
      />

      {/* Modal 1: Direct Physical Possession Modal */}
      {directPossessionModalOpen && selectedProposalForDirect && (
        <DirectPossessionModal
          open={directPossessionModalOpen}
          onOpenChange={setDirectPossessionModalOpen}
          proposalId={selectedProposalForDirect.proposal_id}
          proposalCode={selectedProposalForDirect.proposal_code}
          acqModeId={selectedProposalForDirect.acq_mode_id}
          onSuccess={() => refetch()}
        />
      )}

      {/* Modal 2: Create CBA Possession Proposal Modal */}
      {createCbaModalOpen && (
        <CreateCbaPossessionProposalModal
          open={createCbaModalOpen}
          onOpenChange={setCreateCbaModalOpen}
          onCreated={(newId) => {
            refetch()
            router.push(`/possession/${newId}`)
          }}
        />
      )}

      {/* Modal 3: Legacy Dispatch Field Team Modal */}
      {dispatchModalOpen && selectedProposalForDispatch && (
        <DispatchWizardModal
          open={dispatchModalOpen}
          onOpenChange={setDispatchModalOpen}
          proposalId={selectedProposalForDispatch}
          proposalCode={rows.find((r) => r.proposal_id === selectedProposalForDispatch)?.proposal_code}
          onDispatched={() => refetch()}
        />
      )}
    </div>
  )
}
