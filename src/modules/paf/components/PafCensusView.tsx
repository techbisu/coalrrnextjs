'use client'

import * as React from 'react'
import { useRouter } from 'next/navigation'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import Link from 'next/link'
import { SectionCard, DataTable, StateBadge, StatTile } from '@/shared/components/coalrr'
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
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/shared/components/ui/dialog'
import { Textarea } from '@/shared/components/ui/textarea'
import { Input } from '@/shared/components/ui/input'
import { Label } from '@/shared/components/ui/label'
import { Separator } from '@/shared/components/ui/separator'
import { Users, Plus, Loader2, AlertCircle, CheckCircle2, Lock, UploadCloud, Printer } from 'lucide-react'
import { PafCardModal } from '@/modules/paf/components/card'
import { DocumentUploader } from '@/shared/components/coalrr/DocumentUploader'
import { PAF_CENSUS_DOC_TYPES } from '@/core/config/paf-census-doc-types'
import { useTranslations } from 'next-intl'
import { toast } from 'sonner'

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

interface PafFamilyApiResponse {
  items: PafFamilyListItem[]
  total: number
  stats?: {
    total: number
    verified: number
    locked: number
    pending: number
  }
}

export function PafCensusView() {
  const t = useTranslations('paf_census')
  const router = useRouter()
  const queryClient = useQueryClient()
  const [selectedProposal, setSelectedProposal] = React.useState<string | undefined>()
  const [stateFilter, setStateFilter] = React.useState<string>('all')

  // Agency bulk import modal state
  const [importModalOpen, setImportModalOpen] = React.useState(false)
  const [importFileId, setImportFileId] = React.useState('')
  const [importRawData, setImportRawData] = React.useState('')
  const [isSubmittingImport, setIsSubmittingImport] = React.useState(false)

  // PAF Card preview & print modal state
  const [selectedCardFamily, setSelectedCardFamily] = React.useState<PafFamilyListItem | null>(null)
  const [cardModalOpen, setCardModalOpen] = React.useState(false)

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

  // 2. Fetch PAF Families & stats for selected proposal
  const { data: recordsRes, isLoading, isError, error, refetch } = useQuery<PafFamilyApiResponse>({
    queryKey: ['paf-census', selectedProposal, stateFilter],
    queryFn: async () => {
      const url = new URL('/api/paf/family', window.location.origin)
      url.searchParams.set('proposal_id', selectedProposal!)
      if (stateFilter && stateFilter !== 'all') {
        url.searchParams.set('census_state', stateFilter)
      }
      const r = await fetch(url.toString())
      if (!r.ok) {
        const text = await r.text()
        throw new Error(text || 'Failed to load PAF census records')
      }
      return r.json()
    },
    enabled: !!selectedProposal,
  })

  const records = recordsRes?.items || []
  const stats = recordsRes?.stats ?? {
    total: records.length,
    verified: records.filter((r) => r.census_state === 'VERIFIED' || r.census_state === 'VERIFICATION').length,
    locked: records.filter((r) => r.census_state === 'LOCKED').length,
    pending: records.filter((r) => r.census_state === 'INTAKE' || r.census_state === 'FIELDSURVEY' || r.census_state === 'AWAITING_CENSUS').length,
  }

  // Handle Bulk Agency Import
  const handleAgencyImport = async () => {
    if (!selectedProposal) return
    if (!importFileId.trim() && !importRawData.trim()) {
      toast.error(t('messages.import_input_required', { defaultMessage: 'Please enter a File ID or paste CSV/JSON survey data.' }))
      return
    }

    setIsSubmittingImport(true)
    try {
      const payload: Record<string, unknown> = {
        proposal_id: selectedProposal,
      }
      if (importFileId.trim()) payload.file_id = importFileId.trim()
      if (importRawData.trim()) payload.raw_data = importRawData.trim()

      const res = await fetch('/api/paf/agency-import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })

      const data = await res.json()
      if (!res.ok) {
        throw new Error(data.error || 'Import failed')
      }

      toast.success(t('messages.import_success', { defaultMessage: 'Agency census import initiated successfully' }))
      setImportModalOpen(false)
      setImportRawData('')
      setImportFileId('')
      queryClient.invalidateQueries({ queryKey: ['paf-census'] })
      refetch()
    } catch (err: any) {
      toast.error(err.message || t('errors.import_failed', { defaultMessage: 'Failed to dispatch agency import' }))
    } finally {
      setIsSubmittingImport(false)
    }
  }

  // --- Columns ---
  const columns: Column<PafFamilyListItem>[] = [
    {
      key: 'paf_id',
      header: t('registry.col_paf_id', { defaultMessage: 'PAF ID' }),
      className: 'w-[150px]',
      render: (f) => (
        <Link
          href={`/paf-census/${selectedProposal}/families/${f.paf_id}`}
          className="font-mono text-xs font-semibold text-warning hover:underline"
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

        {/* Action Controls */}
        <div className="flex items-center gap-2.5 flex-wrap">
          {loadingProposals ? (
            <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
          ) : (
            <Select value={selectedProposal} onValueChange={setSelectedProposal}>
              <SelectTrigger className="w-[260px]">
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

          {/* Bulk Agency Import Dialog */}
          <Dialog open={importModalOpen} onOpenChange={setImportModalOpen}>
            <DialogTrigger asChild>
              <Button
                variant="outline"
                disabled={!selectedProposal}
                className="gap-1.5"
              >
                <UploadCloud className="h-4 w-4" />
                {t('registry.import_agency', { defaultMessage: 'Bulk Agency Import' })}
              </Button>
            </DialogTrigger>
            <DialogContent className="sm:max-w-lg">
              <DialogHeader>
                <DialogTitle>{t('registry.import_agency', { defaultMessage: 'Bulk Agency Import' })}</DialogTitle>
                <DialogDescription>
                  {t('registry.import_agency_desc', {
                    defaultMessage: 'Import field agency census CSV/JSON data into this proposal',
                  })}
                </DialogDescription>
              </DialogHeader>

              <div className="space-y-4 py-2">
                <div className="space-y-2">
                  <Label className="text-xs font-semibold text-foreground">
                    {t('import.upload_file_label', { defaultMessage: 'Upload Agency Survey File (CSV / JSON)' })}
                  </Label>
                  <DocumentUploader
                    checklist_item_key="paf_agency_survey_data"
                    label={t('import.upload_file_label', { defaultMessage: 'Upload Agency Survey File (CSV / JSON)' })}
                    mode="single"
                    fileId={importFileId || undefined}
                    entity_type="agency_import"
                    entity_id={selectedProposal}
                    module="paf"
                    tag={PAF_CENSUS_DOC_TYPES.AGENCY_SURVEY_DATA}
                    accept=".csv,.json,text/csv,application/json"
                    maxSizeMb={25}
                    onChange={(doc) => {
                      const d = Array.isArray(doc) ? doc[0] : doc
                      if (d?.id) {
                        setImportFileId(d.id)
                        toast.success(t('messages.file_uploaded_ready', { defaultMessage: 'File uploaded. Ready for agency import.' }))
                      }
                    }}
                    onRemove={() => {
                      setImportFileId('')
                    }}
                  />
                </div>

                <div className="space-y-1.5">
                  <Label className="text-xs font-medium text-foreground">{t('import.file_id_label', { defaultMessage: 'Or Enter File ID Directly' })}</Label>
                  <Input
                    placeholder={t('import.file_id_placeholder', { defaultMessage: 'Enter uploaded file UUID (optional)' })}
                    value={importFileId}
                    onChange={(e) => setImportFileId(e.target.value)}
                    className="text-xs font-mono"
                  />
                </div>

                <div className="space-y-1.5">
                  <Label className="text-xs font-medium text-foreground">{t('import.raw_data_label', { defaultMessage: 'Or Paste CSV / JSON Data' })}</Label>
                  <Textarea
                    placeholder="head_name,pan,category,gender&#10;Ram Kumar,ABCDE1234F,LANDOWNER,M"
                    value={importRawData}
                    onChange={(e) => setImportRawData(e.target.value)}
                    rows={5}
                    className="text-xs font-mono"
                  />
                  <p className="text-xs text-muted-foreground">
                    {t('import.raw_data_desc', {
                      defaultMessage: 'Accepts standard CSV with headers (head_name/family_head_name, pan, category) or JSON family objects.',
                    })}
                  </p>
                </div>
              </div>

              <DialogFooter>
                <Button variant="outline" size="sm" onClick={() => setImportModalOpen(false)}>
                  {t('actions.cancel', { defaultMessage: 'Cancel' })}
                </Button>
                <Button
                  size="sm"
                  disabled={isSubmittingImport || (!importFileId.trim() && !importRawData.trim())}
                  onClick={handleAgencyImport}
                  className="bg-brand hover:bg-brand/90 text-white"
                >
                  {isSubmittingImport ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin mr-1.5" />
                      {t('actions.dispatching', { defaultMessage: 'Dispatching…' })}
                    </>
                  ) : (
                    t('actions.import', { defaultMessage: 'Import' })
                  )}
                </Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>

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

      {/* KPI Stats Strip matching loading skeleton */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <StatTile
          label={t('registry.stats_total', { defaultMessage: 'Total Families' })}
          value={stats.total}
          icon={Users}
          accent="slate"
        />
        <StatTile
          label={t('registry.stats_verified', { defaultMessage: 'Verified Families' })}
          value={stats.verified}
          icon={CheckCircle2}
          accent="emerald"
        />
        <StatTile
          label={t('registry.stats_locked', { defaultMessage: 'Locked Records' })}
          value={stats.locked}
          icon={Lock}
          accent="amber"
        />
      </div>

      <Separator />

      {/* Data table */}
      {isError ? (
        <SectionCard title={t('registry.overview', { defaultMessage: 'Overview' })}>
          <div className="flex flex-col items-center gap-3 py-12 text-center">
            <AlertCircle className="h-6 w-6 text-destructive" />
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
          {/* Filter Bar */}
          <div className="mb-4 flex items-center justify-between gap-4">
            <div className="flex items-center gap-2">
              <span className="text-xs text-muted-foreground font-medium">{t('registry.filter_state', { defaultMessage: 'Filter by State' })}:</span>
              <Select value={stateFilter} onValueChange={setStateFilter}>
                <SelectTrigger className="w-[180px] h-8 text-xs">
                  <SelectValue placeholder={t('registry.filter_all_states', { defaultMessage: 'All States' })} />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">{t('registry.filter_all_states', { defaultMessage: 'All States' })}</SelectItem>
                  <SelectItem value="INTAKE">{t('states.intake', { defaultMessage: 'INTAKE (Draft)' })}</SelectItem>
                  <SelectItem value="FIELDSURVEY">{t('states.fieldsurvey', { defaultMessage: 'FIELDSURVEY' })}</SelectItem>
                  <SelectItem value="VERIFICATION">{t('states.verification', { defaultMessage: 'VERIFICATION' })}</SelectItem>
                  <SelectItem value="LOCKED">{t('states.locked', { defaultMessage: 'LOCKED (Final)' })}</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          <DataTable<PafFamilyListItem>
            loading={isLoading}
            columns={columns}
            data={records}
            getRowId={(f) => f.paf_id}
            emptyMessage={t('registry.no_records', { defaultMessage: 'No PAF records found for this proposal.' })}
            searchable={true}
            pageSize={10}
            actions={(f) => (
              <div className="flex items-center justify-end gap-1.5">
                {f.census_state === 'LOCKED' && (
                  <Button
                    variant="outline"
                    size="sm"
                    className="h-7 text-xs gap-1 px-2.5 border-primary/30 text-primary hover:bg-primary/10"
                    onClick={(e) => {
                      e.stopPropagation()
                      setSelectedCardFamily(f)
                      setCardModalOpen(true)
                    }}
                    title={t('card.print_tooltip', { defaultMessage: 'Print / Download PAF Identity Card' })}
                  >
                    <Printer className="h-3.5 w-3.5" />
                    <span className="hidden sm:inline">{t('card.action_card', { defaultMessage: 'Card' })}</span>
                  </Button>
                )}
                <Button
                  variant="ghost"
                  size="sm"
                  className="h-7 text-xs px-2"
                  onClick={() => router.push(`/paf-census/${f.proposal_id || selectedProposal}/families/${f.paf_id}`)}
                >
                  {t('registry.view', { defaultMessage: 'View' })}
                </Button>
              </div>
            )}
          />
        </SectionCard>
      )}

      {/* 1-Click PAF Card Modal */}
      {selectedCardFamily && (
        <PafCardModal
          open={cardModalOpen}
          onOpenChange={setCardModalOpen}
          family={selectedCardFamily}
        />
      )}
    </div>
  )
}
