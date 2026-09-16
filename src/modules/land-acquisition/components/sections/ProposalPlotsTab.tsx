'use client'

import * as React from 'react'
import { useQueryClient, useMutation } from '@tanstack/react-query'
import { Layers, Lock, MapPin, Pencil, Trash2 } from 'lucide-react'
import { useAuth } from '@/authorization/providers/AuthProvider'
import {
  DataTable, PartialAreaInputDialog,
} from '@/shared/components/coalrr'
import { Button } from '@/shared/components/ui/button'
import { Badge } from '@/shared/components/ui/badge'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/shared/components/ui/alert-dialog'
import { toast } from 'sonner'
import { formatNumber } from '@/lib/utils/formatters'
import { ANNEXURE_META, ScheduleDetail, ScheduleItem } from '../../types'
import type { Column } from '@/shared/components/coalrr'
// eslint-disable-next-line boundaries/element-types -- sanctioned cross-module composition (docs/land-acquisition.md): LA module embeds proposal sections
import { PlotScheduleManager } from '@/modules/proposal/components/PlotScheduleManager'
// eslint-disable-next-line boundaries/element-types -- sanctioned cross-module composition (docs/land-acquisition.md): LA module embeds proposal sections
import { MouzaAbstractSection } from '@/modules/proposal/components/MouzaAbstractSection'
// eslint-disable-next-line boundaries/element-types -- sanctioned cross-module composition (docs/land-acquisition.md): LA module embeds proposal sections
import { ProposalCostSheetSection } from '@/modules/proposal/components/ProposalCostSheetSection'

// Normalize raw db state (e.g. DRAFTING -> Drafting, SUBMITTED -> UnitSubmitted)
function getNormalizedState(stateStr: string) {
  if (!stateStr) return 'Drafting'
  if (stateStr === 'DRAFT' || stateStr === 'DRAFTING') return 'Drafting'
  if (stateStr === 'SUBMITTED') return 'UnitSubmitted'
  return stateStr
}

// ─── Tab 1: Plots & Annexures ────────────────────────────────────────────
export function ProposalPlotsTab({
  schedule, onChanged,
}: {
  schedule: ScheduleDetail
  onChanged: () => void
}) {
  const qc = useQueryClient()
  const { user } = useAuth()
  const normalizedState = getNormalizedState(schedule.state)
  const isDrafting = normalizedState === 'Drafting'
  const isLocked = schedule.plots_locked
  
  // Logic: Users cannot edit while verification is running.
  // Exception: Area GM can edit/delete disputed plots when the workflow is frozen by a grievance/overlap.
  // For this prototype, we'll assume the presence of grievances means frozen.
  const hasGrievances = (schedule as any).grievances?.some((g: any) => !g.resolution)
  const isAGM = user?.roles.includes('area_gm')
  const canEdit = (isDrafting && !isLocked) || (hasGrievances && isAGM)

  const [editPlotId, setEditPlotId] = React.useState<string | null>(null)
  const [activeTab, setActiveTab] = React.useState<'A' | 'B' | 'C'>('A')
  const [partialPlot, setPartialPlot] = React.useState<ScheduleItem | null>(null)

  const deleteItem = useMutation({
    mutationFn: async (plot_id: string) => {
      const r = await fetch(`/api/proposals/${schedule.id}/plots/${plot_id}`, { method: 'DELETE' })
      const data = await r.json()
      if (!r.ok) throw new Error(data.error ?? 'Failed to remove plot')
      return data
    },
    onSuccess: () => {
      toast.success('Plot removed from schedule')
      onChanged()
    },
    onError: (e: Error) => toast.error(e.message),
  })

  const lockSchedule = useMutation({
    mutationFn: async () => {
      const r = await fetch(`/api/proposals/${schedule.id}/plots/lock`, { method: 'POST' })
      const data = await r.json()
      if (!r.ok) throw new Error(data.error ?? 'Failed to lock schedule')
      return data
    },
    onSuccess: () => {
      toast.success('Plot schedule locked', {
        description: 'The plot schedule has been finalised and is now part of the workflow record.',
      })
      onChanged()
    },
    onError: (e: Error) => toast.error('Lock failed', { description: e.message }),
  })

  const updateStatus = useMutation({
    mutationFn: async ({
      plot_no,
      status,
      total_poss_area,
      to_be_acquired_area,
      remarks,
      landTypeAdjustments,
    }: {
      plot_no: string
      status: string
      total_poss_area?: number
      to_be_acquired_area?: number
      remarks?: string
      landTypeAdjustments?: Array<{ land_type_name: string; area_to_acquire: number }>
    }) => {
      const r = await fetch(`/api/proposals/${schedule.id}/plots/${plot_no}/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          acq_status: status,
          total_poss_area,
          to_be_acquired_area,
          remarks,
          landTypeAdjustments,
        }),
      })
      const data = await r.json()
      if (!r.ok) throw new Error(data.error ?? 'Failed to update status')
      return data
    },
    onSuccess: () => {
      toast.success('Adjacent colliery status updated')
      setPartialPlot(null)
      qc.invalidateQueries({ queryKey: ['mouza-abstract', schedule.id] })
      onChanged()
    },
    onError: (e: Error) => toast.error(e.message),
  })

  // Summary counts (live from items)
  const counts = React.useMemo(() => {
    const c = { A: 0, B: 0, C: 0 }
    for (const it of schedule.items) {
      if (it.is_active) c[it.annexure_tag] += 1
    }
    return c
  }, [schedule.items])

  const baseColumns: Column<ScheduleItem>[] = [
    { key: 'plot_number', header: 'Plot & Mouza Specs', sortable: true, render: (r) => {
      const cleanPlot = (r.plot_number || '').replace(/^(LR\s+LR\s*)/i, 'LR ')
      return (
      <div className="flex flex-col gap-0.5 py-1 min-w-[140px]">
        <div className="flex items-center gap-1.5">
          <span className="font-mono text-xs font-bold text-foreground">{cleanPlot}</span>
          {r.opt_plot_number && (
            <Badge variant="outline" className="font-mono text-[10px] text-muted-foreground">
              Prev: {r.opt_plot_number}
            </Badge>
          )}
        </div>
        <p className="text-[11px] text-muted-foreground flex items-center gap-1 truncate font-medium">
          <MapPin className="h-3 w-3 text-amber-600 shrink-0" />
          <span>{r.mouza}{r.jl_no ? ` (JL: ${r.jl_no})` : ''}</span>
        </p>
      </div>
      )
    } },
    { key: 'total_area', header: 'Acreage (ROR / Acq)', align: 'right', sortable: true, render: (r) => (
      <div className="flex flex-col items-end gap-1 py-1 font-mono text-xs">
        <span className="font-bold text-foreground">{formatNumber(r.total_ror_area || Number(r.area_acres || 0), 4)} Ac</span>
        <span className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
          Acq: {formatNumber(r.to_be_acquired_area || Number(r.area_acres || 0), 4)} Ac
        </span>
      </div>
    ) },
    { key: 'land_type', header: 'Land Category & Purpose', render: (r) => {
      if (r.land_types_breakdown && r.land_types_breakdown.length > 0) {
        return (
          <div className="flex flex-col gap-2 py-1 min-w-[200px]">
            {r.land_types_breakdown.map((bt, idx) => (
              <div key={idx} className="flex flex-col gap-0.5">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-foreground">{bt.primary_name}</span>
                  <span className="font-mono text-[11px] font-bold text-foreground">{formatNumber(bt.primary_area, 4)} Ac</span>
                </div>
                {bt.use_purpose && (
                  <span className="text-[10px] uppercase font-bold tracking-wider text-muted-foreground/90">
                    PURPOSE: {bt.use_purpose}
                  </span>
                )}
                {bt.sub_types && bt.sub_types.length > 0 && (
                  <div className="mt-0.5 space-y-0.5 pl-2">
                    {bt.sub_types.map((st, sIdx) => (
                      <div key={sIdx} className="flex items-center justify-between text-[10px] text-muted-foreground">
                        <span>{st.sub_name}</span>
                        <span className="font-mono font-semibold text-foreground">{formatNumber(st.area_to_acquire, 4)} Ac</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        )
      }
      return (
        <span className="text-xs font-semibold text-foreground">
          {r.land_type}
        </span>
      )
    } },
    { key: 'annexure_tag', header: 'Annexure Clearance', align: 'center', render: (r) => {
      const meta = ANNEXURE_META[r.annexure_tag]
      const currentStatus = r.annexure_tag === 'B' ? 'PURCHASED' : r.annexure_tag === 'C' ? 'PARTIALLY_PURCHASED' : 'PROPOSED';
      
      const isAnnexureEditable = canEdit || normalizedState === 'UnitSubmitted' || !!schedule.adjacent_colliery;

      if (isAnnexureEditable) {
        return (
          <select
            value={currentStatus}
            disabled={updateStatus.isPending}
            onChange={(e) => {
              const newStatus = e.target.value
              if (newStatus === 'PARTIALLY_PURCHASED') {
                setPartialPlot(r)
              } else {
                updateStatus.mutate({ plot_no: r.plot_id || r.plot_number, status: newStatus })
              }
            }}
            className="h-8 text-xs font-semibold rounded-md border border-input bg-background px-2 py-1 cursor-pointer focus:outline-none focus:ring-1 focus:ring-ring"
          >
            <option value="PROPOSED">ANX A</option>
            <option value="PURCHASED">ANX B</option>
            <option value="PARTIALLY_PURCHASED">ANX C</option>
          </select>
        )
      }

      return (
        <span className="text-xs font-mono font-semibold text-foreground">
          ANX {r.annexure_tag}
        </span>
      )
    } },
    ...(canEdit ? [{
      key: 'actions' as keyof ScheduleItem,
      header: 'Actions',
      align: 'right' as const,
      render: (r: ScheduleItem) => (
        <div className="flex items-center justify-end gap-1">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => setEditPlotId(r.plot_id || r.id)}
            className="h-8 w-8 p-0 text-sky-600 hover:bg-sky-50 dark:hover:bg-sky-950/40"
            title="Edit Plot Parameters"
          >
            <Pencil className="h-3.5 w-3.5" />
          </Button>
          <AlertDialog>
            <AlertDialogTrigger asChild>
              <Button
                variant="ghost"
                size="sm"
                className="h-8 w-8 p-0 text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40"
                title="Remove Plot"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </Button>
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>Remove Plot {r.plot_number}?</AlertDialogTitle>
                <AlertDialogDescription>
                  This action removes plot {r.plot_number} from proposal schedule {schedule.schedule_code}.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel>Cancel</AlertDialogCancel>
                <AlertDialogAction
                  onClick={() => deleteItem.mutate(r.plot_id || r.id)}
                  className="bg-rose-600 hover:bg-rose-700 text-white"
                >
                  Confirm Delete
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        </div>
      )
    }] : [])
  ]

  const columns = baseColumns

  return (
    <div className="space-y-4">
      {/* Summary cards */}
      <div className="grid gap-3 sm:grid-cols-3">
        {(['A', 'B', 'C'] as const).map((tag) => {
          const meta = ANNEXURE_META[tag]
          return (
            <div key={tag} className={`rounded-lg border p-4 ${meta.color}`}>
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-[10px] font-semibold uppercase tracking-wide">Annexure {meta.label}</p>
                  <p className="text-xs opacity-80">{meta.desc}</p>
                </div>
                <span className="text-3xl font-bold tabular-nums">{counts[tag]}</span>
              </div>
            </div>
          )
        })}
      </div>

      {/* Mouza-Wise Land Abstract Section */}
      <MouzaAbstractSection proposalId={schedule.id} />

      {/* Proposal Financial Cost Calculation Sheet Section */}
      <ProposalCostSheetSection proposalId={schedule.id} />

      <div className="space-y-4">
        <div className="flex items-center justify-between pb-2 border-b border-border/40">
          <div>
            <h3 className="text-sm font-semibold flex items-center gap-2"><Layers className="h-4 w-4 text-sky-600 dark:text-sky-400" /> Schedule Items (Plots)</h3>
            <p className="text-xs text-muted-foreground mt-1">
              {isDrafting && !isLocked
                ? `${schedule.items.length} plot(s) · total ${formatNumber(schedule.total_area_acres, 4)} acres · automatically locked on workflow transition`
                : isLocked
                ? `Schedule locked — ${schedule.items.length} plot(s) · ${formatNumber(schedule.total_area_acres, 4)} acres`
                : `Schedule locked in ${schedule.state} — plots cannot be added or removed`}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <PlotScheduleManager 
              proposalId={schedule.id} 
              isDrafting={isDrafting && !isLocked} 
              projectStateLgd={schedule.project_state_lgd}
              projectMouzas={schedule.projectMouzas}
              editPlotId={editPlotId}
              setEditPlotId={setEditPlotId}
              onChanged={onChanged} 
            />
          </div>
        </div>

        {/* Locked banner */}
        {isLocked && (
          <div className="flex items-center gap-2.5 p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs dark:bg-emerald-950/30 dark:border-emerald-800 dark:text-emerald-300">
            <Lock className="h-4 w-4 shrink-0 text-emerald-600" />
            <div>
              <span className="font-semibold">Plot Schedule Locked</span>
              <span className="ml-1 text-muted-foreground">— {schedule.items.length} plot(s) · {formatNumber(schedule.total_area_acres, 4)} acres. This step is marked complete in the workflow timeline.</span>
            </div>
          </div>
        )}

        <DataTable
          columns={columns}
          data={schedule.items.filter(it => it.annexure_tag === activeTab)}
          getRowId={(r) => r.id}
          pageSize={5}
          showRecordCount={false}
          emptyMessage={`No plots in Annexure ${ANNEXURE_META[activeTab].label}.`}
          headerAction={
            <div className="flex gap-1 bg-muted/50 p-1 rounded-md w-fit">
              {(['A', 'B', 'C'] as const).map((tag) => (
                <button
                  key={tag}
                  onClick={() => setActiveTab(tag)}
                  className={`flex items-center gap-2 px-3 py-1.5 text-sm font-medium rounded-sm transition-all ${
                    activeTab === tag
                      ? 'bg-background text-foreground shadow-sm'
                      : 'text-muted-foreground hover:bg-muted/80'
                  }`}
                >
                  <span>Annexure {tag}</span>
                  <Badge variant="secondary" className="px-1.5 py-0 min-w-[20px] text-[10px]">
                    {schedule.items.filter(it => it.annexure_tag === tag).length}
                  </Badge>
                </button>
              ))}
            </div>
          }
        />
      </div>

      <PartialAreaInputDialog
        isOpen={!!partialPlot}
        onClose={() => setPartialPlot(null)}
        plotNumber={partialPlot?.plot_number || ''}
        totalArea={Number(partialPlot?.area_acres || 0)}
        landTypesBreakdown={
          partialPlot?.land_types_breakdown?.map(lt => ({
            land_type_name: lt.primary_name,
            total_area: lt.primary_area
          })) || (partialPlot ? [{ land_type_name: partialPlot.land_type || 'Tenancy', total_area: Number(partialPlot.area_acres || 0) }] : [])
        }
        onSubmit={async ({ totalPossArea, toBeAcquiredArea, remarks, landTypeAdjustments }) => {
          if (partialPlot) {
            await updateStatus.mutateAsync({
              plot_no: partialPlot.plot_id || partialPlot.plot_number,
              status: 'PARTIALLY_PURCHASED',
              total_poss_area: totalPossArea,
              to_be_acquired_area: toBeAcquiredArea,
              remarks,
              landTypeAdjustments,
            })
          }
        }}
      />
    </div>
  )
}
