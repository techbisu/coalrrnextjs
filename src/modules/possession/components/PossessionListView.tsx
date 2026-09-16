'use client'

import * as React from 'react'
import { useState, useMemo } from 'react'
import { useRouter } from 'next/navigation'
import { useQuery } from '@tanstack/react-query'
import { DataTable, type Column } from '@/shared/components/coalrr/DataTable'
import { FilterBar } from '@/shared/components/coalrr/FilterBar'
import { StateBadge } from '@/shared/components/coalrr/StateBadge'
import { SectionCard } from '@/shared/components/coalrr/SectionCard'
import { Can } from '@/core/authorization/components/Can'
import { Button } from '@/shared/components/ui/button'
import { Badge } from '@/shared/components/ui/badge'
import { Progress } from '@/shared/components/ui/progress'
import { DispatchWizardModal } from './DispatchWizardModal'
import { Plus, Send, ShieldCheck, MapPin, Layers, ExternalLink, Loader2 } from 'lucide-react'
import { timeAgo } from '@/lib/utils/formatters'

export interface PossessionProposalRow {
  proposal_id: string
  proposal_code: string
  proposal_title: string
  acq_mode_id: number
  total_plots: number
  plots_possessed: number
  total_area_acres: number
  status: string
  last_action_ts: number | null
}

export function PossessionListView() {
  const router = useRouter()
  const [searchQuery, setSearchQuery] = useState('')
  const [statusFilter, setStatusFilter] = useState('ALL')
  const [dispatchModalOpen, setDispatchModalOpen] = useState(false)
  const [selectedProposalForDispatch, setSelectedProposalForDispatch] = useState<string | null>(null)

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

      return matchSearch && matchStatus
    })
  }, [rows, searchQuery, statusFilter])

  const columns: Column<PossessionProposalRow>[] = [
    {
      key: 'proposal',
      header: 'Proposal',
      render: (row) => (
        <div className="space-y-0.5">
          <span className="font-mono font-bold text-xs text-primary">{row.proposal_code}</span>
          <p className="text-[11px] text-muted-foreground line-clamp-1">{row.proposal_title}</p>
        </div>
      ),
    },
    {
      key: 'plots',
      header: 'Total Plots',
      align: 'center',
      render: (row) => <span className="font-mono text-xs">{row.total_plots}</span>,
    },
    {
      key: 'possessed',
      header: 'Possession Progress',
      render: (row) => {
        const percent = row.total_plots > 0 ? Math.round((row.plots_possessed / row.total_plots) * 100) : 0
        return (
          <div className="w-36 space-y-1">
            <div className="flex justify-between text-[11px] font-mono">
              <span>{row.plots_possessed} / {row.total_plots}</span>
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
      header: 'Status',
      align: 'center',
      render: (row) => <StateBadge state={row.status || 'AWAITING_DISPATCH'} size="sm" />,
    },
    {
      key: 'last_action',
      header: 'Last Updated',
      align: 'right',
      render: (row) => (
        <span className="text-[11px] text-muted-foreground">
          {row.last_action_ts ? timeAgo(row.last_action_ts * 1000) : 'Pending dispatch'}
        </span>
      ),
    },
    {
      key: 'actions',
      header: '',
      align: 'right',
      render: (row) => (
        <Button
          variant="ghost"
          size="sm"
          className="h-7 text-xs gap-1"
          onClick={(e) => {
            e.stopPropagation()
            router.push(`/possession/${row.proposal_id}`)
          }}
        >
          Open <ExternalLink className="h-3 w-3" />
        </Button>
      ),
    },
  ]

  const totalPlotsOverall = rows.reduce((s, r) => s + r.total_plots, 0)
  const totalPossessedOverall = rows.reduce((s, r) => s + r.plots_possessed, 0)
  const totalAreaOverall = rows.reduce((s, r) => s + r.total_area_acres, 0)

  return (
    <div className="space-y-6">
      {/* Header Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold tracking-tight text-foreground flex items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-primary" />
            Physical Possession Module
          </h1>
          <p className="text-xs text-muted-foreground">
            Track statutory ground-truth handover, geofenced perimeter surveys, PAF structure verification, and Form-IV legal locking.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <Can permission="possession.dispatch">
            <Button
              size="sm"
              onClick={() => {
                const firstProposal = rows[0]?.proposal_id
                setSelectedProposalForDispatch(firstProposal || null)
                setDispatchModalOpen(true)
              }}
              className="gap-1.5 text-xs bg-primary hover:bg-primary/90"
            >
              <Plus className="h-3.5 w-3.5" />
              Dispatch Team
            </Button>
          </Can>
        </div>
      </div>

      {/* Summary KPI Cards */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-lg border bg-card p-4 shadow-sm">
          <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground block">
            Total Acquisition Proposals
          </span>
          <span className="text-2xl font-bold font-mono tracking-tight text-foreground">
            {rows.length}
          </span>
          <p className="text-[11px] text-muted-foreground mt-1">
            Covering {totalAreaOverall.toFixed(2)} acres across all project mines
          </p>
        </div>

        <div className="rounded-lg border bg-card p-4 shadow-sm">
          <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground block">
            Plots Fully Possessed (TAKEN)
          </span>
          <span className="text-2xl font-bold font-mono tracking-tight text-emerald-600">
            {totalPossessedOverall} / {totalPlotsOverall}
          </span>
          <p className="text-[11px] text-muted-foreground mt-1">
            {totalPlotsOverall > 0 ? Math.round((totalPossessedOverall / totalPlotsOverall) * 100) : 0}% aggregate completion rate
          </p>
        </div>

        <div className="rounded-lg border bg-card p-4 shadow-sm">
          <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground block">
            Pending Physical Handover
          </span>
          <span className="text-2xl font-bold font-mono tracking-tight text-amber-600">
            {totalPlotsOverall - totalPossessedOverall}
          </span>
          <p className="text-[11px] text-muted-foreground mt-1">
            Awaiting field survey, 21-day window, or family vacation
          </p>
        </div>
      </div>

      {/* Filter Bar */}
      <FilterBar
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        searchPlaceholder="Search by proposal code, title..."
        hasActiveFilters={statusFilter !== 'ALL' || !!searchQuery}
        onClearFilters={() => {
          setSearchQuery('')
          setStatusFilter('ALL')
        }}
      >
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          aria-label="Filter by lifecycle status"
          className="h-9 rounded-md border border-border bg-background px-3 text-xs font-medium"
        >
          <option value="ALL">All Lifecycle States</option>
          <option value="AWAITING_DISPATCH">Awaiting Dispatch</option>
          <option value="DISPATCHED">Dispatched</option>
          <option value="CAPTURED">Captured</option>
          <option value="GEOTAG_VERIFIED">Geotag Verified</option>
          <option value="SIGNED_LOCKED">Signed & Locked</option>
          <option value="INCOMPLETE">Incomplete</option>
          <option value="REJECTED">Rejected</option>
        </select>
      </FilterBar>

      {/* Data Table */}
      <DataTable
        columns={columns}
        data={filteredData}
        getRowId={(r) => r.proposal_id}
        loading={isLoading}
        emptyMessage="No physical possession proposals found matching the filters."
        onRowClick={(r) => router.push(`/possession/${r.proposal_id}`)}
        pageSize={10}
      />

      {/* Dispatch Modal */}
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
