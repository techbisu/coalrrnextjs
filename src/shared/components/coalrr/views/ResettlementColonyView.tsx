'use client'

import * as React from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import {
  Home,
  Building2,
  CheckCircle2,
  UserCheck,
  AlertCircle,
  Plus,
  Search,
  MapPin,
  ShieldCheck,
  FileText,
  Loader2,
  Filter,
  Check,
  Users,
  Layers,
  ArrowRight,
  Maximize2,
} from 'lucide-react'
import { Button } from '@/shared/components/ui/button'
import { Input } from '@/shared/components/ui/input'
import { Badge } from '@/shared/components/ui/badge'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/shared/components/ui/dialog'
import { toast } from 'sonner'
import { cn } from '@/lib/utils'

interface ColonySummary {
  colony_id: string
  colony_code: string
  colony_name: string
  proj_cd: string | null
  mouza_lgd: string | null
  total_plots: number
  is_urban: boolean
  status: string
  entry_by: string | null
  entry_ts: string | null
  counts: {
    total: number
    vacant: number
    allotted: number
    reserved: number
  }
}

interface ColonyPlotItem {
  id: string
  colony_code: string
  plot_no: string
  area_sqm: number
  status: 'VACANT' | 'ALLOTTED' | 'RESERVED'
  allotted_paf_id?: string | null
  allotment_ref?: string | null
  allotted_at?: string | null
  paf_family?: {
    paf_id: string
    family_head_name: string
    category: string
    pan_last4?: string | null
    aadhaar_last4?: string | null
  } | null
}

interface EligiblePaf {
  paf_id: string
  family_head_name: string
  category: string
  sc_st_obc?: string | null
  is_bpl?: boolean | null
  members_count: number
  proj_cd?: string | null
}

export function ResettlementColonyView() {
  const queryClient = useQueryClient()

  // Selected colony code
  const [selectedColonyCode, setSelectedColonyCode] = React.useState<string>('')
  const [plotFilter, setPlotFilter] = React.useState<'ALL' | 'VACANT' | 'ALLOTTED' | 'RESERVED'>('ALL')
  const [searchQuery, setSearchQuery] = React.useState<string>('')

  // Dialog States
  const [newColonyOpen, setNewColonyOpen] = React.useState<boolean>(false)
  const [pairingModalOpen, setPairingModalOpen] = React.useState<boolean>(false)
  const [selectedPlotForPairing, setSelectedPlotForPairing] = React.useState<ColonyPlotItem | null>(null)
  const [selectedPafId, setSelectedPafId] = React.useState<string>('')
  const [pafSearchQuery, setPafSearchQuery] = React.useState<string>('')

  // New Colony Form State
  const [colonyForm, setColonyForm] = React.useState({
    colony_code: '',
    colony_name: '',
    proj_cd: '',
    mouza_lgd: '',
    total_plots: 50,
    is_urban: false,
  })

  // 1. Fetch Colonies
  const { data: colonies = [], isLoading: coloniesLoading, refetch: refetchColonies } = useQuery<ColonySummary[]>({
    queryKey: ['resettlement-colonies'],
    queryFn: async () => {
      const res = await fetch('/api/rnr-payrolls/colonies')
      if (!res.ok) throw new Error('Failed to load colonies')
      const json = await res.json()
      return json.data || json
    },
  })

  // Auto-select first colony once loaded
  React.useEffect(() => {
    if (colonies.length > 0 && !selectedColonyCode) {
      setSelectedColonyCode(colonies[0].colony_code)
    }
  }, [colonies, selectedColonyCode])

  const activeColony = React.useMemo(() => {
    return colonies.find((c) => c.colony_code.toUpperCase() === selectedColonyCode.toUpperCase()) || colonies[0] || null
  }, [colonies, selectedColonyCode])

  // 2. Fetch Plots for Active Colony
  const { data: plots = [], isLoading: plotsLoading, refetch: refetchPlots } = useQuery<ColonyPlotItem[]>({
    queryKey: ['colony-plots', activeColony?.colony_code],
    enabled: Boolean(activeColony?.colony_code),
    queryFn: async () => {
      const res = await fetch(`/api/rnr-payrolls/colonies/${encodeURIComponent(activeColony!.colony_code)}/plots`)
      if (!res.ok) throw new Error('Failed to load colony plots')
      const json = await res.json()
      return json.data || json
    },
  })

  // 3. Fetch Displaced PAFs for Pairing
  const { data: eligiblePafs = [], isLoading: pafsLoading } = useQuery<EligiblePaf[]>({
    queryKey: ['eligible-displaced-pafs', activeColony?.colony_code],
    enabled: Boolean(pairingModalOpen && activeColony?.colony_code),
    queryFn: async () => {
      const res = await fetch(`/api/rnr-payrolls/colonies/${encodeURIComponent(activeColony!.colony_code)}/eligible-pafs`)
      if (!res.ok) throw new Error('Failed to load eligible displaced PAFs')
      const json = await res.json()
      return json.data || json
    },
  })

  // Aggregated Metrics
  const globalMetrics = React.useMemo(() => {
    const totalColonies = colonies.length
    let totalPlots = 0
    let allotted = 0
    let vacant = 0
    let reserved = 0

    for (const c of colonies) {
      totalPlots += c.counts?.total || c.total_plots || 0
      allotted += c.counts?.allotted || 0
      vacant += c.counts?.vacant || 0
      reserved += c.counts?.reserved || 0
    }

    return { totalColonies, totalPlots, allotted, vacant, reserved }
  }, [colonies])

  // Mutation: Create Colony
  const createColonyMutation = useMutation({
    mutationFn: async (payload: typeof colonyForm) => {
      const res = await fetch('/api/rnr-payrolls/colonies', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...payload,
          total_plots: Number(payload.total_plots),
          mouza_lgd: payload.mouza_lgd ? String(payload.mouza_lgd) : null,
          proj_cd: payload.proj_cd ? payload.proj_cd.trim() : null,
        }),
      })
      if (!res.ok) {
        const err = await res.json().catch(() => ({}))
        throw new Error(err.error || 'Failed to create colony')
      }
      return await res.json()
    },
    onSuccess: (data) => {
      toast.success('Resettlement Colony Created', {
        description: `Colony ${colonyForm.colony_code} established with ${colonyForm.total_plots} plots`,
      })
      setNewColonyOpen(false)
      setColonyForm({
        colony_code: '',
        colony_name: '',
        proj_cd: '',
        mouza_lgd: '',
        total_plots: 50,
        is_urban: false,
      })
      refetchColonies()
      if (data?.data?.colony_code) {
        setSelectedColonyCode(data.data.colony_code)
      }
    },
    onError: (err: Error) => {
      toast.error('Colony Creation Failed', { description: err.message })
    },
  })

  // Mutation: Allot Colony Plot to Displaced PAF
  const allotMutation = useMutation({
    mutationFn: async (payload: { colony_code: string; plot_no: string; paf_id: string; year: number }) => {
      const res = await fetch('/api/rnr-payrolls/colony-allotment', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
      if (!res.ok) {
        const err = await res.json().catch(() => ({}))
        throw new Error(err.error || 'Failed to allot plot')
      }
      return await res.json()
    },
    onSuccess: (res) => {
      const rec = res.data || res
      toast.success('Statutory Plot Allotted Successfully', {
        description: `Ref ${rec.allotment_ref} allotted to PAF ${rec.paf_id} on plot ${rec.plot_no}`,
      })
      setPairingModalOpen(false)
      setSelectedPlotForPairing(null)
      setSelectedPafId('')
      queryClient.invalidateQueries({ queryKey: ['colony-plots', activeColony?.colony_code] })
      queryClient.invalidateQueries({ queryKey: ['resettlement-colonies'] })
      queryClient.invalidateQueries({ queryKey: ['eligible-displaced-pafs'] })
    },
    onError: (err: Error) => {
      toast.error('Allotment Blocked by Statutory Invariant', { description: err.message })
    },
  })

  // Filtered Plots
  const filteredPlots = React.useMemo(() => {
    return plots.filter((p) => {
      if (plotFilter !== 'ALL' && p.status !== plotFilter) return false
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase()
        const matchesPlot = p.plot_no.toLowerCase().includes(q)
        const matchesPaf = p.allotted_paf_id?.toLowerCase().includes(q)
        const matchesRef = p.allotment_ref?.toLowerCase().includes(q)
        const matchesName = p.paf_family?.family_head_name?.toLowerCase().includes(q)
        return matchesPlot || matchesPaf || matchesRef || matchesName
      }
      return true
    })
  }, [plots, plotFilter, searchQuery])

  // Filtered Eligible PAFs in Modal
  const filteredPafs = React.useMemo(() => {
    if (!pafSearchQuery.trim()) return eligiblePafs
    const q = pafSearchQuery.toLowerCase()
    return eligiblePafs.filter(
      (p) =>
        p.paf_id.toLowerCase().includes(q) ||
        p.family_head_name.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q)
    )
  }, [eligiblePafs, pafSearchQuery])

  const handleOpenPairingModal = (plot: ColonyPlotItem) => {
    if (plot.status !== 'VACANT') return
    setSelectedPlotForPairing(plot)
    setSelectedPafId('')
    setPairingModalOpen(true)
  }

  const handleConfirmPairing = () => {
    if (!selectedPlotForPairing || !selectedPafId || !activeColony) {
      toast.error('Please select an eligible displaced PAF to allot this plot')
      return
    }

    allotMutation.mutate({
      colony_code: activeColony.colony_code,
      plot_no: selectedPlotForPairing.plot_no,
      paf_id: selectedPafId,
      year: new Date().getFullYear(),
    })
  }

  return (
    <div className="space-y-6 p-6">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <div className="h-9 w-9 rounded-lg bg-emerald-600/10 text-emerald-600 dark:bg-emerald-500/20 dark:text-emerald-400 flex items-center justify-center font-bold">
              <Home className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-xl font-bold tracking-tight text-foreground flex items-center gap-2">
                Resettlement Colony Management
                <Badge variant="outline" className="text-[10px] font-mono border-emerald-500/40 text-emerald-600 dark:text-emerald-400">
                  Module 10
                </Badge>
              </h1>
              <p className="text-xs text-muted-foreground">
                Statutory residential township planning, plot demarcation, and displaced PAF pairing under RFCTLARR Second Schedule & CIL Policy
              </p>
            </div>
          </div>
        </div>

        <Button
          onClick={() => setNewColonyOpen(true)}
          className="gap-2 bg-emerald-600 hover:bg-emerald-700 text-white shadow-xs"
        >
          <Plus className="h-4 w-4" />
          New Resettlement Colony
        </Button>
      </div>

      {/* Metrics Cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="rounded-xl border border-border/60 bg-card p-4 shadow-xs">
          <div className="flex items-center justify-between text-muted-foreground mb-1">
            <span className="text-xs font-medium">Total Colonies</span>
            <Building2 className="h-4 w-4 text-emerald-500" />
          </div>
          <div className="text-2xl font-bold tracking-tight text-foreground">
            {globalMetrics.totalColonies}
          </div>
          <p className="text-[11px] text-muted-foreground mt-1">Master township sites</p>
        </div>

        <div className="rounded-xl border border-border/60 bg-card p-4 shadow-xs">
          <div className="flex items-center justify-between text-muted-foreground mb-1">
            <span className="text-xs font-medium">Demarcated Plots</span>
            <Layers className="h-4 w-4 text-sky-500" />
          </div>
          <div className="text-2xl font-bold tracking-tight text-foreground">
            {globalMetrics.totalPlots}
          </div>
          <p className="text-[11px] text-muted-foreground mt-1">Total planned parcels</p>
        </div>

        <div className="rounded-xl border border-border/60 bg-card p-4 shadow-xs">
          <div className="flex items-center justify-between text-muted-foreground mb-1">
            <span className="text-xs font-medium">Allotted (Displaced PAFs)</span>
            <UserCheck className="h-4 w-4 text-blue-500" />
          </div>
          <div className="text-2xl font-bold tracking-tight text-blue-600 dark:text-blue-400">
            {globalMetrics.allotted}
          </div>
          <p className="text-[11px] text-muted-foreground mt-1">
            {globalMetrics.totalPlots > 0 ? `${Math.round((globalMetrics.allotted / globalMetrics.totalPlots) * 100)}% occupancy` : '0% occupancy'}
          </p>
        </div>

        <div className="rounded-xl border border-border/60 bg-card p-4 shadow-xs">
          <div className="flex items-center justify-between text-muted-foreground mb-1">
            <span className="text-xs font-medium">Available Vacant</span>
            <CheckCircle2 className="h-4 w-4 text-emerald-500" />
          </div>
          <div className="text-2xl font-bold tracking-tight text-emerald-600 dark:text-emerald-400">
            {globalMetrics.vacant}
          </div>
          <p className="text-[11px] text-muted-foreground mt-1">Ready for pairing (BR-46)</p>
        </div>
      </div>

      {/* Colony Selector & Active Summary Bar */}
      <div className="rounded-xl border border-border/60 bg-card p-5 space-y-4 shadow-xs">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-border/50 pb-4">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
              Select Colony:
            </span>
            {coloniesLoading ? (
              <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
            ) : colonies.length === 0 ? (
              <span className="text-xs text-muted-foreground italic">No colonies registered yet. Create one above.</span>
            ) : (
              <div className="flex flex-wrap gap-1.5">
                {colonies.map((colony) => (
                  <button
                    key={colony.colony_code}
                    onClick={() => {
                      setSelectedColonyCode(colony.colony_code)
                      setPlotFilter('ALL')
                    }}
                    className={cn(
                      'px-3 py-1.5 rounded-lg text-xs font-medium transition-all flex items-center gap-2 border',
                      selectedColonyCode.toUpperCase() === colony.colony_code.toUpperCase()
                        ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs'
                        : 'bg-muted/50 text-foreground border-border/60 hover:bg-muted'
                    )}
                  >
                    <span>{colony.colony_name}</span>
                    <Badge
                      variant="secondary"
                      className={cn(
                        'px-1.5 py-0 text-[10px] font-mono',
                        selectedColonyCode.toUpperCase() === colony.colony_code.toUpperCase()
                          ? 'bg-emerald-700 text-white'
                          : 'bg-muted text-muted-foreground'
                      )}
                    >
                      {colony.colony_code}
                    </Badge>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        {activeColony && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-xs pt-1">
            <div className="flex items-center gap-2 text-muted-foreground">
              <Building2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <div>
                <span className="font-semibold text-foreground">{activeColony.colony_name}</span>
                <p className="text-[11px] font-mono">{activeColony.colony_code}</p>
              </div>
            </div>

            <div className="flex items-center gap-2 text-muted-foreground">
              <MapPin className="h-4 w-4 text-sky-600 dark:text-sky-400 shrink-0" />
              <div>
                <span>Standard Plot Size:</span>
                <p className="font-semibold text-foreground">
                  {activeColony.is_urban ? '100.00 sqm (Urban / Peri-Urban)' : '150.00 – 200.00 sqm (Rural)'}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 text-muted-foreground">
              <Layers className="h-4 w-4 text-amber-600 dark:text-amber-400 shrink-0" />
              <div>
                <span>Layout Capacity:</span>
                <p className="font-semibold text-foreground">
                  {activeColony.counts?.total || activeColony.total_plots} Total Plots ({activeColony.counts?.allotted || 0} Allotted, {activeColony.counts?.vacant || 0} Vacant)
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 text-muted-foreground">
              <ShieldCheck className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <div>
                <span>Statutory Invariant:</span>
                <p className="font-semibold text-foreground">BR-46 / DEC-36 (Single Plot per Displaced PAF)</p>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Plot Matrix Section Header & Filters */}
      <div className="space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-foreground flex items-center gap-2">
              <span>Interactive Cadastral Plot Matrix</span>
              <Badge variant="outline" className="text-[10px] font-mono">
                {filteredPlots.length} Plots Shown
              </Badge>
            </h2>
            <p className="text-xs text-muted-foreground">
              Color-coded demarcation grid. Click any vacant green parcel to pair with an eligible displaced PAF.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Filter Tabs */}
            <div className="flex items-center rounded-lg border border-border/60 bg-muted/30 p-1 text-xs">
              <button
                onClick={() => setPlotFilter('ALL')}
                className={cn(
                  'px-2.5 py-1 rounded-md font-medium transition-all',
                  plotFilter === 'ALL' ? 'bg-card text-foreground shadow-xs font-semibold' : 'text-muted-foreground hover:text-foreground'
                )}
              >
                All ({plots.length})
              </button>
              <button
                onClick={() => setPlotFilter('VACANT')}
                className={cn(
                  'px-2.5 py-1 rounded-md font-medium transition-all flex items-center gap-1.5',
                  plotFilter === 'VACANT' ? 'bg-emerald-600 text-white shadow-xs font-semibold' : 'text-emerald-600 dark:text-emerald-400 hover:text-emerald-700'
                )}
              >
                <span className="h-2 w-2 rounded-full bg-emerald-500 inline-block" />
                Vacant
              </button>
              <button
                onClick={() => setPlotFilter('ALLOTTED')}
                className={cn(
                  'px-2.5 py-1 rounded-md font-medium transition-all flex items-center gap-1.5',
                  plotFilter === 'ALLOTTED' ? 'bg-blue-600 text-white shadow-xs font-semibold' : 'text-blue-600 dark:text-blue-400 hover:text-blue-700'
                )}
              >
                <span className="h-2 w-2 rounded-full bg-blue-500 inline-block" />
                Allotted
              </button>
              <button
                onClick={() => setPlotFilter('RESERVED')}
                className={cn(
                  'px-2.5 py-1 rounded-md font-medium transition-all flex items-center gap-1.5',
                  plotFilter === 'RESERVED' ? 'bg-amber-600 text-white shadow-xs font-semibold' : 'text-amber-600 dark:text-amber-400 hover:text-amber-700'
                )}
              >
                <span className="h-2 w-2 rounded-full bg-amber-500 inline-block" />
                Reserved
              </button>
            </div>

            {/* Search Input */}
            <div className="relative w-48 sm:w-64">
              <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
              <Input
                placeholder="Search plot or PAF ID..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="pl-8 h-8 text-xs bg-card"
              />
            </div>
          </div>
        </div>

        {/* Plot Matrix Grid */}
        {plotsLoading ? (
          <div className="flex flex-col items-center justify-center p-12 rounded-xl border border-border/50 bg-card">
            <Loader2 className="h-8 w-8 animate-spin text-emerald-600 mb-2" />
            <p className="text-xs text-muted-foreground">Demarcating colony plot grid...</p>
          </div>
        ) : filteredPlots.length === 0 ? (
          <div className="flex flex-col items-center justify-center p-12 rounded-xl border border-dashed border-border/60 bg-muted/10 text-center">
            <AlertCircle className="h-8 w-8 text-muted-foreground mb-2" />
            <p className="text-sm font-semibold text-foreground">No plots found matching filter</p>
            <p className="text-xs text-muted-foreground mt-1">Try resetting the status filter or search query</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3">
            {filteredPlots.map((plot) => {
              const isVacant = plot.status === 'VACANT'
              const isAllotted = plot.status === 'ALLOTTED'
              const isReserved = plot.status === 'RESERVED'

              return (
                <div
                  key={plot.id}
                  onClick={() => isVacant && handleOpenPairingModal(plot)}
                  className={cn(
                    'relative rounded-xl border p-3 transition-all flex flex-col justify-between text-xs',
                    isVacant &&
                      'border-emerald-500/40 bg-emerald-50/40 dark:bg-emerald-950/20 hover:border-emerald-600 hover:shadow-md cursor-pointer group',
                    isAllotted &&
                      'border-blue-500/40 bg-blue-50/40 dark:bg-blue-950/20',
                    isReserved &&
                      'border-amber-500/40 bg-amber-50/40 dark:bg-amber-950/20'
                  )}
                >
                  <div>
                    {/* Plot Header */}
                    <div className="flex items-center justify-between gap-1 mb-2">
                      <div className="font-bold text-sm tracking-tight text-foreground flex items-center gap-1.5">
                        <span>{plot.plot_no}</span>
                        <span className="text-[10px] text-muted-foreground font-normal">
                          ({plot.area_sqm} m²)
                        </span>
                      </div>

                      <Badge
                        variant="outline"
                        className={cn(
                          'text-[10px] font-semibold px-1.5 py-0',
                          isVacant && 'border-emerald-500 text-emerald-700 dark:text-emerald-300 bg-emerald-100/50 dark:bg-emerald-900/40',
                          isAllotted && 'border-blue-500 text-blue-700 dark:text-blue-300 bg-blue-100/50 dark:bg-blue-900/40',
                          isReserved && 'border-amber-500 text-amber-700 dark:text-amber-300 bg-amber-100/50 dark:bg-amber-900/40'
                        )}
                      >
                        {plot.status}
                      </Badge>
                    </div>

                    {/* Plot Body Information */}
                    {isVacant && (
                      <div className="space-y-1.5 text-emerald-800 dark:text-emerald-300 py-1">
                        <p className="text-[11px] leading-relaxed">
                          Demarcated & available for displaced family allotment.
                        </p>
                        <div className="flex items-center gap-1 text-[11px] font-semibold group-hover:underline text-emerald-700 dark:text-emerald-400 pt-1">
                          <span>Pair Displaced PAF</span>
                          <ArrowRight className="h-3 w-3 transition-transform group-hover:translate-x-0.5" />
                        </div>
                      </div>
                    )}

                    {isAllotted && (
                      <div className="space-y-1 text-muted-foreground py-0.5">
                        <div className="flex items-start justify-between gap-1">
                          <span className="text-[10px] uppercase font-semibold text-blue-800 dark:text-blue-300">
                            Occupant:
                          </span>
                          <span className="font-mono text-[10px] text-foreground font-semibold">
                            {plot.allotted_paf_id}
                          </span>
                        </div>

                        {plot.paf_family?.family_head_name && (
                          <div className="text-[11px] font-medium text-foreground truncate">
                            {plot.paf_family.family_head_name}
                          </div>
                        )}

                        {plot.allotment_ref && (
                          <div className="bg-blue-100/60 dark:bg-blue-900/40 text-blue-900 dark:text-blue-200 px-1.5 py-0.5 rounded font-mono text-[10px] truncate mt-1">
                            {plot.allotment_ref}
                          </div>
                        )}
                      </div>
                    )}

                    {isReserved && (
                      <div className="space-y-1 text-amber-800 dark:text-amber-300 py-1 text-[11px]">
                        <p>Earmarked for Civic Amenities / Primary School / Health Post.</p>
                      </div>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>

      {/* Dialog 1: Create Resettlement Colony */}
      <Dialog open={newColonyOpen} onOpenChange={setNewColonyOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Building2 className="h-5 w-5 text-emerald-600" />
              Register Resettlement Colony
            </DialogTitle>
            <DialogDescription className="text-xs">
              Establish a new statutory township master site and batch-generate demarcated vacant parcels.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-3.5 py-2 text-xs">
            <div>
              <label className="font-medium text-foreground block mb-1">
                Colony Code (Unique Alphanumeric) *
              </label>
              <Input
                placeholder="e.g. COL-SAL-01"
                value={colonyForm.colony_code}
                onChange={(e) => setColonyForm({ ...colonyForm, colony_code: e.target.value.toUpperCase() })}
                className="font-mono uppercase text-xs"
              />
            </div>

            <div>
              <label className="font-medium text-foreground block mb-1">
                Colony Township Name *
              </label>
              <Input
                placeholder="e.g. Dalmiya Model Resettlement Township"
                value={colonyForm.colony_name}
                onChange={(e) => setColonyForm({ ...colonyForm, colony_name: e.target.value })}
                className="text-xs"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="font-medium text-foreground block mb-1">
                  Parent Project Code
                </label>
                <Input
                  placeholder="e.g. PRJ001"
                  value={colonyForm.proj_cd}
                  onChange={(e) => setColonyForm({ ...colonyForm, proj_cd: e.target.value })}
                  className="font-mono text-xs"
                />
              </div>

              <div>
                <label className="font-medium text-foreground block mb-1">
                  Mouza LGD Code
                </label>
                <Input
                  placeholder="e.g. 340012"
                  value={colonyForm.mouza_lgd}
                  onChange={(e) => setColonyForm({ ...colonyForm, mouza_lgd: e.target.value })}
                  className="font-mono text-xs"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="font-medium text-foreground block mb-1">
                  Initial Plots Count *
                </label>
                <Input
                  type="number"
                  min="1"
                  max="1000"
                  value={colonyForm.total_plots}
                  onChange={(e) => setColonyForm({ ...colonyForm, total_plots: parseInt(e.target.value) || 0 })}
                  className="text-xs"
                />
              </div>

              <div>
                <label className="font-medium text-foreground block mb-1">
                  Zone Classification *
                </label>
                <select
                  value={colonyForm.is_urban ? 'urban' : 'rural'}
                  onChange={(e) => setColonyForm({ ...colonyForm, is_urban: e.target.value === 'urban' })}
                  className="w-full h-9 rounded-md border border-input bg-transparent px-3 py-1 text-xs shadow-xs focus:outline-hidden focus:ring-1 focus:ring-ring"
                >
                  <option value="rural">Rural (150 sqm plot standard)</option>
                  <option value="urban">Urban (100 sqm plot standard)</option>
                </select>
              </div>
            </div>

            <div className="rounded-lg bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-300/50 dark:border-emerald-900/50 p-2.5 text-[11px] text-emerald-900 dark:text-emerald-200 space-y-1">
              <span className="font-semibold flex items-center gap-1.5">
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                Automatic Cadastral Batch Generation
              </span>
              <p className="text-emerald-800/90 dark:text-emerald-300">
                The platform will automatically generate plots <code>P-001</code> through <code>P-{String(colonyForm.total_plots || 50).padStart(3, '0')}</code> in <code>VACANT</code> status ready for displaced PAF pairing.
              </p>
            </div>
          </div>

          <DialogFooter className="gap-2 sm:gap-0">
            <Button variant="outline" size="sm" onClick={() => setNewColonyOpen(false)}>
              Cancel
            </Button>
            <Button
              size="sm"
              disabled={createColonyMutation.isPending || !colonyForm.colony_code || !colonyForm.colony_name}
              onClick={() => createColonyMutation.mutate(colonyForm)}
              className="bg-emerald-600 hover:bg-emerald-700 text-white gap-2"
            >
              {createColonyMutation.isPending && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Create Colony & Generate Plots
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Dialog 2: Displaced PAF Pairing Modal (BR-46) */}
      <Dialog open={pairingModalOpen} onOpenChange={setPairingModalOpen}>
        <DialogContent className="max-w-2xl max-h-[85vh] flex flex-col">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <UserCheck className="h-5 w-5 text-emerald-600" />
              Pair Displaced Family with Plot {selectedPlotForPairing?.plot_no}
            </DialogTitle>
            <DialogDescription className="text-xs">
              Allot statutory residential plot in {activeColony?.colony_name} ({selectedPlotForPairing?.area_sqm} m²) under BR-46.
            </DialogDescription>
          </DialogHeader>

          {/* Statutory Verification Card */}
          <div className="rounded-xl border border-sky-300/80 bg-sky-50/80 p-3 text-xs text-sky-950 dark:border-sky-900/60 dark:bg-sky-950/40 dark:text-sky-200 flex items-start gap-2.5">
            <ShieldCheck className="h-4 w-4 text-sky-600 dark:text-sky-400 shrink-0 mt-0.5" />
            <div className="space-y-0.5 text-[11px] leading-relaxed">
              <span className="font-bold text-sky-900 dark:text-sky-100">
                Statutory Invariant Verification (BR-46 / DEC-36)
              </span>
              <p className="text-sky-800/90 dark:text-sky-300">
                Only verified Displaced PAFs (whose homestead structures were acquired and demolished) are listed below. Duplicate allotments are strictly barred by the platform kernel.
              </p>
            </div>
          </div>

          {/* PAF Search & Table */}
          <div className="space-y-2 flex-1 overflow-hidden flex flex-col pt-1">
            <div className="relative">
              <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
              <Input
                placeholder="Search eligible displaced families by name or PAF ID..."
                value={pafSearchQuery}
                onChange={(e) => setPafSearchQuery(e.target.value)}
                className="pl-8 h-8 text-xs"
              />
            </div>

            <div className="flex-1 overflow-y-auto border border-border/60 rounded-lg min-h-[200px] max-h-[320px]">
              {pafsLoading ? (
                <div className="flex flex-col items-center justify-center p-8 text-xs text-muted-foreground">
                  <Loader2 className="h-6 w-6 animate-spin text-emerald-600 mb-2" />
                  Resolving eligible displaced families (BR-46)...
                </div>
              ) : filteredPafs.length === 0 ? (
                <div className="flex flex-col items-center justify-center p-8 text-center text-xs text-muted-foreground">
                  <Users className="h-6 w-6 mb-2 text-muted-foreground" />
                  <p className="font-semibold text-foreground">No unallotted displaced families found</p>
                  <p className="text-[11px] mt-0.5">
                    All verified displaced PAFs in this area have either been allotted a plot or no candidate records match.
                  </p>
                </div>
              ) : (
                <div className="divide-y divide-border/50 text-xs">
                  {filteredPafs.map((paf) => {
                    const isSelected = selectedPafId === paf.paf_id

                    return (
                      <div
                        key={paf.paf_id}
                        onClick={() => setSelectedPafId(paf.paf_id)}
                        className={cn(
                          'p-3 flex items-center justify-between gap-3 cursor-pointer transition-colors',
                          isSelected
                            ? 'bg-emerald-50 dark:bg-emerald-950/40 border-l-4 border-l-emerald-600'
                            : 'hover:bg-muted/40'
                        )}
                      >
                        <div className="space-y-0.5">
                          <div className="flex items-center gap-2">
                            <span className="font-semibold text-foreground">{paf.family_head_name}</span>
                            <Badge variant="outline" className="text-[10px] font-mono px-1.5 py-0">
                              {paf.paf_id}
                            </Badge>
                            {paf.sc_st_obc && (
                              <Badge variant="secondary" className="text-[10px] px-1 py-0">
                                {paf.sc_st_obc}
                              </Badge>
                            )}
                            {paf.is_bpl && (
                              <Badge className="text-[10px] bg-amber-500/10 text-amber-600 dark:text-amber-400 border border-amber-500/20 px-1 py-0">
                                BPL
                              </Badge>
                            )}
                          </div>
                          <div className="text-[11px] text-muted-foreground flex items-center gap-3">
                            <span>Category: {paf.category}</span>
                            <span>•</span>
                            <span>{paf.members_count} Family Members</span>
                            {paf.proj_cd && (
                              <>
                                <span>•</span>
                                <span>Project: {paf.proj_cd}</span>
                              </>
                            )}
                          </div>
                        </div>

                        <div
                          className={cn(
                            'h-5 w-5 rounded-full border flex items-center justify-center shrink-0 transition-colors',
                            isSelected
                              ? 'border-emerald-600 bg-emerald-600 text-white'
                              : 'border-muted-foreground/40'
                          )}
                        >
                          {isSelected && <Check className="h-3 w-3" />}
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}
            </div>
          </div>

          <DialogFooter className="gap-2 sm:gap-0 pt-2 border-t border-border/50">
            <Button variant="outline" size="sm" onClick={() => setPairingModalOpen(false)}>
              Cancel
            </Button>
            <Button
              size="sm"
              disabled={allotMutation.isPending || !selectedPafId}
              onClick={handleConfirmPairing}
              className="bg-emerald-600 hover:bg-emerald-700 text-white gap-2"
            >
              {allotMutation.isPending && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Confirm Allotment & Generate Order
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
