'use client'

import * as React from 'react'
import { useRouter } from 'next/navigation'
import { useQuery } from '@tanstack/react-query'
import Link from 'next/link'
import { SectionCard, DataTable, StateBadge } from '@/shared/components/coalrr'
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
import { useTranslations } from 'next-intl'

interface Proposal {
  id: string
  project_id: string
  proposal_title: string
  schedule_code: string
}

export interface PafFamilyListItem {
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

export function PafCensusView() {
  const t = useTranslations('paf_census')
  const router = useRouter()
  const [selectedProposal, setSelectedProposal] = React.useState<string | undefined>()

  // 1. Fetch Proposals
  const { data: proposals = [], isLoading: loadingProposals } = useQuery<Proposal[]>({
    queryKey: ['proposals'],
    queryFn: async () => {
      const r = await fetch('/api/proposals')
      if (!r.ok) throw new Error('Failed to load proposals')
      const json = await r.json()
      return Array.isArray(json) ? json : json?.data || []
    },
  })

  // Auto-select first proposal if none selected
  React.useEffect(() => {
    if (!selectedProposal && proposals.length > 0) {
      setSelectedProposal(proposals[0].id)
    }
  }, [proposals, selectedProposal])

  // 2. Fetch PAF Families for selected proposal
  const { data: recordsRes, isLoading, isError, error } = useQuery<{ items: PafFamilyListItem[]; total: number }>({
    queryKey: ['paf-census', selectedProposal],
    queryFn: async () => {
      const r = await fetch(`/api/paf/family?proposal_id=${encodeURIComponent(selectedProposal!)}`)
      if (!r.ok) {
        const text = await r.text()
        throw new Error(text || 'Failed to load PAF census records')
      }
      return r.json()
    },
    enabled: !!selectedProposal,
  })

  const records = recordsRes?.items || []

  // --- Columns ---
  const columns: Column<PafFamilyListItem>[] = [
    {
      key: 'paf_id',
      header: t('registry.col_paf_id', { defaultMessage: 'PAF ID' }),
      className: 'w-[150px]',
      render: (f) => (
        <Link
          href={`/paf-census/${selectedProposal}/families/${encodeURIComponent(f.paf_id)}`}
          className="font-mono text-xs font-semibold text-warning dark:text-warning hover:underline"
        >
          {f.paf_id}
        </Link>
      ),
    },
    {
      key: 'family_head_name',
      header: t('registry.col_family_name', { defaultMessage: 'Family Head' }),
      render: (f) => <span className="font-medium">{f.family_head_name}</span>,
    },
    {
      key: 'pan',
      header: t('registry.col_pan', { defaultMessage: 'PAN' }),
      render: (f) => <span className="text-muted-foreground font-mono">{f.pan_last4 ? `••••••••${f.pan_last4}` : '—'}</span>,
    },
    {
      key: 'category',
      header: t('registry.col_category', { defaultMessage: 'Category' }),
      render: (f) => <span className="text-xs uppercase bg-muted px-2 py-1 rounded">{t(`categories.${f.category}`, { defaultMessage: f.category })}</span>,
    },
    {
      key: 'stats',
      header: t('registry.col_stats', { defaultMessage: 'Assets / Members' }),
      render: (f) => (
        <span className="text-xs text-muted-foreground">
          {f.asset_count} {t('registry.assets', { defaultMessage: 'Assets' })}, {f.member_count} {t('registry.members', { defaultMessage: 'Members' })}
        </span>
      ),
    },
    {
      key: 'status',
      header: t('registry.col_status', { defaultMessage: 'Status' }),
      render: (f) => <StateBadge state={f.census_state} size="sm" />,
    },
    {
      key: 'entry_ts',
      header: t('registry.col_created', { defaultMessage: 'Registered' }),
      render: (f) => <span className="text-xs text-muted-foreground">{timeAgo(f.entry_ts)}</span>,
    },
    {
      key: 'actions',
      header: t('registry.col_actions', { defaultMessage: 'Actions' }),
      align: 'right',
      render: (f) => (
        <Button
          variant="ghost"
          size="sm"
          onClick={() => router.push(`/paf-census/${selectedProposal}/families/${encodeURIComponent(f.paf_id)}`)}
        >
          {t('registry.view', { defaultMessage: 'View' })}
        </Button>
      ),
    },
  ]

  const activeProposalObj = proposals.find((p) => p.id === selectedProposal)

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-warning-soft dark:bg-warning-soft/40">
            <Users className="h-5 w-5 text-warning-soft-foreground dark:text-warning-soft-foreground" />
          </div>
          <div>
            <h2 className="text-xl font-bold tracking-tight">{t('registry.title', { defaultMessage: 'PAF Census Register' })}</h2>
            <p className="text-sm text-muted-foreground">{t('registry.desc', { defaultMessage: 'Statutory Project Affected Families census & verification roster' })}</p>
          </div>
        </div>

        {/* Proposal Selector */}
        <div className="flex items-center gap-3">
          {loadingProposals ? (
            <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
          ) : (
            <Select value={selectedProposal} onValueChange={setSelectedProposal}>
              <SelectTrigger className="w-[280px]">
                <SelectValue placeholder={t('registry.select_proposal', { defaultMessage: 'Select Proposal' })} />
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
            className="gap-1.5 bg-brand hover:bg-brand/90 text-white"
          >
            <Plus className="h-4 w-4" />
            {t('registry.add_record', { defaultMessage: 'Add Family' })}
          </Button>
        </div>
      </div>

      <Separator />

      {/* Data table */}
      {isError ? (
        <SectionCard title={t('registry.overview', { defaultMessage: 'Overview' })}>
          <div className="flex flex-col items-center gap-3 py-12 text-center">
            <AlertCircle className="h-6 w-6 text-destructive600" />
            <div>
              <p className="font-semibold text-destructive-soft-foreground">{t('registry.load_failed', { defaultMessage: 'Failed to load records' })}</p>
              <p className="mt-1 text-sm text-muted-foreground">{(error as Error)?.message ?? t('registry.error', { defaultMessage: 'Unknown error' })}</p>
            </div>
          </div>
        </SectionCard>
      ) : (
        <SectionCard
          title={t('registry.entries_title', { defaultMessage: 'PAF Census Records' })}
          description={
            activeProposalObj
              ? t('registry.entries_desc_active', {
                  code: activeProposalObj.schedule_code || activeProposalObj.proposal_title || selectedProposal || '',
                  defaultMessage: `Showing families for proposal: ${activeProposalObj.schedule_code || activeProposalObj.proposal_title || selectedProposal || ''}`,
                })
              : t('registry.entries_desc_inactive', { defaultMessage: 'Select a proposal above to view records' })
          }
        >
          <DataTable<PafFamilyListItem>
            loading={isLoading}
            columns={columns}
            data={records}
            getRowId={(f) => f.paf_id}
            emptyMessage={t('registry.no_records', { defaultMessage: 'No PAF records found for this proposal.' })}
            searchable={false}
            pageSize={10}
          />
        </SectionCard>
      )}
    </div>
  )
}
