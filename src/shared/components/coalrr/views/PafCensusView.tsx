'use client'

import * as React from 'react'
import { useRouter } from 'next/navigation'
import { useQuery } from '@tanstack/react-query'
import { SectionCard, DataTable } from '@/shared/components/coalrr'
import type { Column } from '@/shared/components/coalrr'
import { timeAgo } from '@/lib/utils/formatters'
import { Button } from '@/shared/components/ui/button'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/shared/components/ui/select'
import { Separator } from '@/shared/components/ui/separator'
import { Users, Plus, Loader2, AlertCircle } from 'lucide-react'

// --- Types ---
interface Proposal {
  id: string;
  project_id: string;
  proposal_title: string;
  schedule_code: string;
}

interface PafFamilyListItem {
  paf_id: string
  proposal_id: string
  proj_cd: string
  family_head_name: string
  pan_last4: string
  pan_verified: boolean
  category: string
  census_state: string
  entry_ts: number
  asset_count: number
  member_count: number
}

// --- Component ---
export function PafCensusView() {
  const router = useRouter()
  const [selectedProposal, setSelectedProposal] = React.useState<string | undefined>()

  // 1. Fetch Proposals
  const { data: proposalsRes, isLoading: loadingProposals } = useQuery<{ data: Proposal[] }>({
    queryKey: ['proposals'],
    queryFn: async () => {
      const r = await fetch('/api/proposals')
      if (!r.ok) throw new Error('Failed to load proposals')
      return r.json()
    }
  })
  const proposals = proposalsRes?.data || []

  // Auto-select first proposal if none selected
  React.useEffect(() => {
    if (!selectedProposal && proposals.length > 0) {
      setSelectedProposal(proposals[0].id)
    }
  }, [proposals, selectedProposal])

  // 2. Fetch PAF Families for selected proposal
  const { data: recordsRes, isLoading, isError, error } = useQuery<{ items: PafFamilyListItem[], total: number }>({
    queryKey: ['paf-census', selectedProposal],
    queryFn: async () => {
      const r = await fetch(`/api/paf/family?proposalId=${selectedProposal}`)
      if (!r.ok) {
        const text = await r.text()
        throw new Error(text || 'Failed to load PAF census records')
      }
      return r.json()
    },
    enabled: !!selectedProposal
  })

  const records = recordsRes?.items || []
  const totalRecords = recordsRes?.total || 0

  // --- Columns ---
  const columns: Column<PafFamilyListItem>[] = [
    {
      key: 'paf_id',
      header: 'PAF ID',
      className: 'w-[150px]',
      render: (r) => <span className="font-mono text-xs font-semibold text-amber-800">{r.paf_id}</span>,
    },
    {
      key: 'family_head_name',
      header: 'Family Head Name',
      render: (r) => <span className="font-medium">{r.family_head_name}</span>,
    },
    {
      key: 'pan',
      header: 'PAN (Last 4)',
      render: (r) => <span className="text-muted-foreground">{r.pan_last4 ? `****${r.pan_last4}` : '—'}</span>,
    },
    {
      key: 'category',
      header: 'Category',
      render: (r) => <span className="text-xs uppercase bg-muted px-2 py-1 rounded">{r.category}</span>,
    },
    {
      key: 'stats',
      header: 'Assets / Members',
      render: (r) => (
        <span className="text-xs text-muted-foreground">
          {r.asset_count} assets, {r.member_count} members
        </span>
      ),
    },
    {
      key: 'status',
      header: 'Status',
      render: (r) => {
        const variantMap: Record<string, string> = {
          INTAKE: 'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950 dark:text-blue-300',
          FIELDSURVEY: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950 dark:text-amber-300',
          VERIFICATION: 'bg-purple-50 text-purple-700 border-purple-200 dark:bg-purple-950 dark:text-purple-300',
          LOCKED: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950 dark:text-emerald-300',
        }
        return (
          <span className={`text-[10px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded border ${variantMap[r.census_state] || 'bg-muted text-muted-foreground'}`}>
            {r.census_state}
          </span>
        )
      },
    },
    {
      key: 'entry_ts',
      header: 'Created',
      render: (r) => <span className="text-xs text-muted-foreground">{timeAgo(r.entry_ts)}</span>,
    },
    {
      key: 'actions',
      header: 'Actions',
      align: 'right',
      render: (r) => (
        <Button variant="ghost" size="sm" onClick={() => router.push(`/paf-census/${selectedProposal}/families/${r.paf_id}`)}>
          View
        </Button>
      ),
    },
  ]

  const activeProposalObj = proposals.find(p => p.id === selectedProposal)

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-amber-100 dark:bg-amber-900/40">
            <Users className="h-5 w-5 text-amber-700 dark:text-amber-400" />
          </div>
          <div>
            <h2 className="text-xl font-bold tracking-tight">PAF Census Register</h2>
            <p className="text-sm text-muted-foreground">Manage Project Affected Families per proposal</p>
          </div>
        </div>

        {/* Proposal Selector */}
        <div className="flex items-center gap-3">
          {loadingProposals ? (
            <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
          ) : (
            <Select value={selectedProposal} onValueChange={setSelectedProposal}>
              <SelectTrigger className="w-[280px]">
                <SelectValue placeholder="Select Proposal" />
              </SelectTrigger>
              <SelectContent>
                {proposals.map((p) => (
                  <SelectItem key={p.id} value={p.id}>
                    {p.schedule_code || p.proposal_title || p.id}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}

          <Button
            onClick={() => router.push(`/paf-census/${selectedProposal}/new`)}
            disabled={!selectedProposal}
            className="gap-1.5 bg-amber-600 hover:bg-amber-700 text-white"
          >
            <Plus className="h-4 w-4" />
            Add PAF Record
          </Button>
        </div>
      </div>

      <Separator />

      {/* Data table */}
      {isError ? (
        <SectionCard title="PAF Overview">
          <div className="flex flex-col items-center gap-3 py-12 text-center">
            <AlertCircle className="h-6 w-6 text-red-600" />
            <div>
              <p className="font-semibold text-red-700">Failed to load census records</p>
              <p className="mt-1 text-sm text-muted-foreground">{(error as Error)?.message ?? 'Error'}</p>
            </div>
          </div>
        </SectionCard>
      ) : (
        <SectionCard title="Census Entries" description={activeProposalObj ? `Showing families for proposal ${activeProposalObj.schedule_code || activeProposalObj.proposal_title || selectedProposal}` : 'Select a proposal above'}>
          <DataTable<PafFamilyListItem>
            loading={isLoading}
            columns={columns}
            data={records}
            getRowId={(r) => r.paf_id}
            emptyMessage="No PAF census records found for this proposal."
            searchable={false}
            pageSize={10}
          />
        </SectionCard>
      )}
    </div>
  )
}
