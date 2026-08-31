'use client'

import * as React from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import {
  UserCheck,
  Search,
  Filter,
  CheckCircle2,
  FileCheck,
  Users,
  ShieldCheck,
  Sparkles,
  Loader2,
  FileText,
  Clock,
  CheckSquare,
  ArrowRight,
  ArrowLeft,
  Save,
  AlertTriangle,
} from 'lucide-react'
import { Button } from '@/shared/components/ui/button'
import { Input } from '@/shared/components/ui/input'
import { Badge } from '@/shared/components/ui/badge'
import { Card, CardContent, CardHeader, CardTitle } from '@/shared/components/ui/card'
import { Alert, AlertDescription } from '@/shared/components/ui/alert'
import { toast } from 'sonner'
import { cn } from '@/lib/utils'

export interface NominationPlotRecord {
  plot_id: string
  claim_id: string
  claim_code: string
  claimant_name: string
  father_husband_name?: string
  plot_number: string
  mouza?: string
  khatian_no?: string
  own_share_acres: number
  can_handover_possession?: boolean
  opted_monetary_in_lieu_of_employment: boolean
  form3_generated: boolean
  nominee_info?: {
    id: string
    pool_id: string
    nominee_name: string
    pooled_acreage: number
    apply_button_unlocked: boolean
    share_acres: number
    status: string
  } | null
}

async function fetchNominationClaims(): Promise<{
  claims: any[]
  plots: NominationPlotRecord[]
  total_eligible_count: number
  nominated_count: number
  pending_nomination_count: number
}> {
  const r = await fetch('/api/claims/nomination-form-d')
  if (!r.ok) throw new Error('Failed to load nomination plot records')
  return r.json()
}

export function NominationClaimFormDView() {
  const qc = useQueryClient()
  const [step, setStep] = React.useState<1 | 2>(1) // In-page step 1 (Plots) or Step 2 (Nominee Details)
  const [searchQuery, setSearchQuery] = React.useState('')
  const [statusFilter, setStatusFilter] = React.useState<'ALL' | 'PENDING' | 'NOMINATED'>('ALL')
  
  // Plot Checkbox Selection & Nominee Share Area State
  const [selectedPlotIds, setSelectedPlotIds] = React.useState<Set<string>>(new Set())
  const [nomineeShareMap, setNomineeShareMap] = React.useState<Record<string, string>>({})

  // Form inputs for Nominee Form-D (Step 2)
  const [nomineeName, setNomineeName] = React.useState('')
  const [relationship, setRelationship] = React.useState('Son')
  const [aadhaarEpic, setAadhaarEpic] = React.useState('')
  const [dob, setDob] = React.useState('2000-01-01')
  const [education, setEducation] = React.useState('10th Pass (Matriculate)')
  const [declarationChecked, setDeclarationChecked] = React.useState(false)
  const [isSubmitting, setIsSubmitting] = React.useState(false)

  const { data, isLoading } = useQuery({
    queryKey: ['nomination_claims_form_d'],
    queryFn: fetchNominationClaims,
  })

  const plotsList = data?.plots || []

  const filteredPlots = React.useMemo(() => {
    return plotsList.filter((p) => {
      // Search
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim()
        const matchCode = (p.claim_code || '').toLowerCase().includes(q)
        const matchName = (p.claimant_name || '').toLowerCase().includes(q)
        const matchPlot = (p.plot_number || '').toLowerCase().includes(q)
        const matchMouza = (p.mouza || '').toLowerCase().includes(q)
        if (!matchCode && !matchName && !matchPlot && !matchMouza) return false
      }
      // Status Filter
      if (statusFilter === 'NOMINATED') {
        if (!p.nominee_info) return false
      } else if (statusFilter === 'PENDING') {
        if (p.nominee_info) return false
      }
      return true
    })
  }, [plotsList, searchQuery, statusFilter])

  // Select all checkbox state
  const isAllSelected = filteredPlots.length > 0 && filteredPlots.every((p) => selectedPlotIds.has(p.plot_id))

  const handleToggleSelectAll = () => {
    if (isAllSelected) {
      setSelectedPlotIds(new Set())
      setNomineeShareMap({})
    } else {
      const nextSet = new Set<string>()
      const nextShares: Record<string, string> = {}
      filteredPlots.forEach((p) => {
        nextSet.add(p.plot_id)
        nextShares[p.plot_id] = String(p.own_share_acres)
      })
      setSelectedPlotIds(nextSet)
      setNomineeShareMap(nextShares)
    }
  }

  const handleTogglePlotSelect = (plot: NominationPlotRecord) => {
    const plotId = plot.plot_id
    setSelectedPlotIds((prev) => {
      const next = new Set(prev)
      if (next.has(plotId)) {
        next.delete(plotId)
        setNomineeShareMap((sm) => {
          const copy = { ...sm }
          delete copy[plotId]
          return copy
        })
      } else {
        next.add(plotId)
        setNomineeShareMap((sm) => ({
          ...sm,
          [plotId]: String(plot.own_share_acres), // Pre-fill with plot share
        }))
      }
      return next
    })
  }

  const handleShareChange = (plot: NominationPlotRecord, val: string) => {
    const plotId = plot.plot_id
    const numVal = Number(val)
    if (!isNaN(numVal) && numVal > plot.own_share_acres) {
      toast.error(
        `Nominee Share Area (${numVal} Acres) cannot be greater than Total Plot Share Area (${plot.own_share_acres} Acres) for Plot ${plot.plot_number}`
      )
    }
    setNomineeShareMap((prev) => ({
      ...prev,
      [plotId]: val,
    }))
  }

  // Selected plots calculation
  const selectedPlots = React.useMemo(() => {
    return plotsList.filter((p) => selectedPlotIds.has(p.plot_id))
  }, [plotsList, selectedPlotIds])

  const totalNominatedShareAcres = React.useMemo(() => {
    return selectedPlots.reduce((sum, p) => {
      const shareVal = Number(nomineeShareMap[p.plot_id])
      return sum + (isNaN(shareVal) ? 0 : shareVal)
    }, 0)
  }, [selectedPlots, nomineeShareMap])

  // Validate Step 1 and Proceed to Step 2 on Page
  const handleProceedToStep2 = () => {
    if (selectedPlots.length === 0) {
      toast.error('Please select at least one plot via checkbox first')
      return
    }

    // Validate that each selected plot has a mandatory valid nominee share area <= plot.own_share_acres
    for (const plot of selectedPlots) {
      const rawVal = nomineeShareMap[plot.plot_id]
      const numVal = Number(rawVal)
      if (!rawVal || isNaN(numVal) || numVal <= 0) {
        toast.error(`Mandatory: Please enter a valid Nominee Share Area (> 0) for Plot ${plot.plot_number}`)
        return
      }
      if (numVal > plot.own_share_acres) {
        toast.error(
          `Nominee Share Area (${numVal} Acres) cannot be greater than Total Plot Share Area (${plot.own_share_acres} Acres) for Plot ${plot.plot_number}`
        )
        return
      }
    }

    // If pre-filled nominee info exists on selected plot, pre-populate nominee form
    const firstNominated = selectedPlots.find((p) => p.nominee_info)
    if (firstNominated?.nominee_info) {
      setNomineeName(firstNominated.nominee_info.nominee_name)
    }

    setStep(2)
  }

  const saveNominationMutation = useMutation({
    mutationFn: async (payload: any) => {
      const r = await fetch('/api/claims/nomination-form-d', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
      const res = await r.json()
      if (!r.ok) throw new Error(res.error || 'Failed to save Form-D Nomination')
      return res
    },
    onSuccess: (res) => {
      toast.success(res.message || 'Nomination Form-D recorded successfully!')
      qc.invalidateQueries({ queryKey: ['nomination_claims_form_d'] })
      qc.invalidateQueries({ queryKey: ['claims'] })
      setStep(1)
      setSelectedPlotIds(new Set())
      setNomineeShareMap({})
      resetForm()
    },
    onError: (err: Error) => {
      toast.error('Nomination Failed: ' + err.message)
    },
    onSettled: () => setIsSubmitting(false),
  })

  const resetForm = () => {
    setNomineeName('')
    setRelationship('Son')
    setAadhaarEpic('')
    setDob('2000-01-01')
    setEducation('10th Pass (Matriculate)')
    setDeclarationChecked(false)
  }

  const handleNominateSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    if (selectedPlots.length === 0) return

    // Final Frontend Re-validation before submit
    for (const plot of selectedPlots) {
      const rawVal = nomineeShareMap[plot.plot_id]
      const numVal = Number(rawVal)
      if (numVal > plot.own_share_acres) {
        toast.error(
          `Nominee Share Area (${numVal} Acres) cannot be greater than Total Plot Share Area (${plot.own_share_acres} Acres) for Plot ${plot.plot_number}`
        )
        return
      }
    }

    if (!nomineeName.trim()) {
      toast.error('Please enter nominee name')
      return
    }
    if (/\d/.test(nomineeName)) {
      toast.error('Nominee name cannot contain numbers')
      return
    }
    if (!aadhaarEpic.trim()) {
      toast.error('Please enter Nominee Aadhaar or EPIC number')
      return
    }
    if (!declarationChecked) {
      toast.error('Please check the statutory declaration box before submitting')
      return
    }

    setIsSubmitting(true)
    const targetClaimId = selectedPlots[0].claim_id
    const targetPlotId = selectedPlots[0].plot_id

    saveNominationMutation.mutate({
      claim_id: targetClaimId,
      plot_id: targetPlotId,
      nominated_share_acres: totalNominatedShareAcres,
      selected_plot_ids: Array.from(selectedPlotIds),
      nominee_name: nomineeName.trim(),
      relationship_with_landloser: relationship,
      nominee_aadhaar_epic: aadhaarEpic.trim(),
      date_of_birth: dob,
      educational_qualification: education,
      nomination_share_percentage: 100,
      form_d_declaration: true,
    })
  }

  return (
    <div className="space-y-6 p-1 sm:p-2">
      {/* Header Banner */}
      <div className="rounded-xl border border-amber-200/80 bg-gradient-to-r from-amber-50 via-orange-50/40 to-amber-50/60 p-5 shadow-xs dark:border-amber-900/40 dark:from-amber-950/30 dark:to-orange-950/20">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Badge className="bg-amber-600 hover:bg-amber-700 text-white font-mono text-[11px] gap-1">
                <FileCheck className="h-3 w-3" /> Module 3
              </Badge>
              <h2 className="text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100 flex items-center gap-2">
                <UserCheck className="h-5 w-5 text-amber-600" />
                Nomination Form D (Form-A / Form-D Register)
              </h2>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              Statutory nomination of family members for R&R Employment quota for peaceful possession land plots (Excludes one-time monetary cash opt-outs).
            </p>
          </div>
          <div className="shrink-0 flex items-center gap-2">
            <Badge variant="outline" className="bg-white/80 border-amber-300 text-amber-900 text-xs px-3 py-1 font-medium shadow-2xs">
              <ShieldCheck className="h-3.5 w-3.5 mr-1 text-emerald-600" />
              R&R CIL Policy 2.00-Acre Gate
            </Badge>
          </div>
        </div>
      </div>

      {/* Step Indicator Tabs */}
      <div className="flex items-center gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
        <button
          type="button"
          onClick={() => setStep(1)}
          className={cn(
            'flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold transition-all cursor-pointer',
            step === 1
              ? 'bg-amber-600 text-white shadow-2xs'
              : 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200'
          )}
        >
          <span className="flex h-5 w-5 items-center justify-center rounded-full bg-white/20 text-[11px]">1</span>
          Step 1: Select Plots & Nominee Share Area
        </button>

        <ArrowRight className="h-4 w-4 text-slate-400 shrink-0" />

        <button
          type="button"
          disabled={selectedPlots.length === 0}
          onClick={() => selectedPlots.length > 0 && handleProceedToStep2()}
          className={cn(
            'flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-semibold transition-all',
            step === 2
              ? 'bg-emerald-600 text-white shadow-2xs'
              : selectedPlots.length > 0
              ? 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-200 cursor-pointer'
              : 'bg-slate-100 text-slate-400 opacity-60 cursor-not-allowed'
          )}
        >
          <span className="flex h-5 w-5 items-center justify-center rounded-full bg-white/20 text-[11px]">2</span>
          Step 2: Enter Family Nominee Details
        </button>
      </div>

      {/* STEP 1: PLOT SELECTION & NOMINEE SHARE AREA IN-PAGE VIEW */}
      {step === 1 && (
        <div className="space-y-4">
          {/* Rules Eligibility Alert */}
          <Alert className="border-blue-200 bg-blue-50/80 text-blue-950 dark:bg-blue-950/40 dark:border-blue-900/50 shadow-2xs">
            <Sparkles className="h-4 w-4 text-blue-600 shrink-0" />
            <AlertDescription className="text-xs leading-relaxed">
              <strong>Form-D Plot Selection & Share Instructions:</strong> Tick the checkbox for each plot you want to nominate. Enter the <strong>Nominee Share Area (Acres)</strong> (must be $\le$ Total Plot Share Area). Then click <strong>"Save & Next: Enter Nominee Details"</strong>.
            </AlertDescription>
          </Alert>

          {/* KPI Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
            <Card className="shadow-2xs border-slate-200/80">
              <CardContent className="p-4 flex items-center justify-between">
                <div>
                  <p className="text-xs text-muted-foreground font-medium">Eligible Plots</p>
                  <h3 className="text-2xl font-bold text-slate-900 dark:text-slate-100 mt-1">
                    {data?.total_eligible_count ?? 0}
                  </h3>
                </div>
                <div className="p-3 bg-amber-100 dark:bg-amber-950/60 text-amber-700 rounded-lg">
                  <FileText className="h-5 w-5" />
                </div>
              </CardContent>
            </Card>

            <Card className="shadow-2xs border-slate-200/80">
              <CardContent className="p-4 flex items-center justify-between">
                <div>
                  <p className="text-xs text-muted-foreground font-medium font-mono">Form-D Nominated Plots</p>
                  <h3 className="text-2xl font-bold text-emerald-700 dark:text-emerald-400 mt-1">
                    {data?.nominated_count ?? 0}
                  </h3>
                </div>
                <div className="p-3 bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 rounded-lg">
                  <CheckCircle2 className="h-5 w-5" />
                </div>
              </CardContent>
            </Card>

            <Card className="shadow-2xs border-slate-200/80">
              <CardContent className="p-4 flex items-center justify-between">
                <div>
                  <p className="text-xs text-muted-foreground font-medium">Selected Plots</p>
                  <h3 className="text-2xl font-bold text-rose-600 dark:text-rose-400 mt-1 font-mono">
                    {selectedPlotIds.size}
                  </h3>
                </div>
                <div className="p-3 bg-rose-100 dark:bg-rose-950/60 text-rose-700 rounded-lg">
                  <Clock className="h-5 w-5" />
                </div>
              </CardContent>
            </Card>

            <Card className="shadow-2xs border-slate-200/80">
              <CardContent className="p-4 flex items-center justify-between">
                <div>
                  <p className="text-xs text-muted-foreground font-medium">Nominated Area Sum</p>
                  <h3 className="text-2xl font-bold text-blue-700 dark:text-blue-400 mt-1 font-mono">
                    {totalNominatedShareAcres.toFixed(4)} Acres
                  </h3>
                </div>
                <div className="p-3 bg-blue-100 dark:bg-blue-950/60 text-blue-700 rounded-lg">
                  <Users className="h-5 w-5" />
                </div>
              </CardContent>
            </Card>
          </div>

          {/* Filter & Search Bar */}
          <Card className="shadow-2xs border-slate-200/80">
            <CardContent className="p-4 space-y-4">
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
                <div className="relative flex-1">
                  <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
                  <Input
                    placeholder="Search by Plot No, Mouza, Claim Code, Claimant Name..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="pl-9 h-9 text-xs"
                  />
                </div>

                <div className="flex items-center gap-2">
                  <Filter className="h-4 w-4 text-muted-foreground shrink-0" />
                  <div className="flex rounded-lg border bg-muted/30 p-0.5 text-xs">
                    <button
                      type="button"
                      onClick={() => setStatusFilter('ALL')}
                      className={cn(
                        'px-3 py-1 font-medium rounded-md transition-colors',
                        statusFilter === 'ALL'
                          ? 'bg-white dark:bg-slate-900 text-foreground shadow-2xs'
                          : 'text-muted-foreground hover:text-foreground'
                      )}
                    >
                      All Plots ({plotsList.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setStatusFilter('PENDING')}
                      className={cn(
                        'px-3 py-1 font-medium rounded-md transition-colors',
                        statusFilter === 'PENDING'
                          ? 'bg-white dark:bg-slate-900 text-foreground shadow-2xs'
                          : 'text-muted-foreground hover:text-foreground'
                      )}
                    >
                      Pending ({data?.pending_nomination_count ?? 0})
                    </button>
                    <button
                      type="button"
                      onClick={() => setStatusFilter('NOMINATED')}
                      className={cn(
                        'px-3 py-1 font-medium rounded-md transition-colors',
                        statusFilter === 'NOMINATED'
                          ? 'bg-white dark:bg-slate-900 text-foreground shadow-2xs'
                          : 'text-muted-foreground hover:text-foreground'
                      )}
                    >
                      Nominated ({data?.nominated_count ?? 0})
                    </button>
                  </div>
                </div>
              </div>

              {/* Selection Bar */}
              {selectedPlotIds.size > 0 && (
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-300 dark:border-emerald-800 rounded-lg p-3 text-xs gap-3">
                  <div className="flex items-center gap-2 text-emerald-950 dark:text-emerald-200">
                    <CheckSquare className="h-4 w-4 text-emerald-600 shrink-0" />
                    <span>
                      <strong>{selectedPlotIds.size} Plot(s) Selected</strong> — Total Nominated Area:{' '}
                      <strong className="font-mono text-emerald-700 text-sm">
                        {totalNominatedShareAcres.toFixed(4)} Acres
                      </strong>
                    </span>
                  </div>
                  <Button
                    size="sm"
                    onClick={handleProceedToStep2}
                    className="bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-xs h-8 px-4 gap-1 cursor-pointer shadow-2xs"
                  >
                    Save & Next: Enter Nominee Details <ArrowRight className="h-3.5 w-3.5" />
                  </Button>
                </div>
              )}

              {/* Plot Table (Cleaned: Workflow Status & Lieu Cash Status Removed) */}
              <div className="rounded-lg border border-slate-200 overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="bg-slate-50 dark:bg-slate-900/60 border-b border-slate-200 uppercase text-[11px] font-bold text-slate-700 dark:text-slate-300 tracking-wider">
                    <tr>
                      <th className="p-3 w-10 text-center">
                        <input
                          type="checkbox"
                          checked={isAllSelected}
                          onChange={handleToggleSelectAll}
                          className="h-4 w-4 rounded accent-emerald-600 cursor-pointer"
                        />
                      </th>
                      <th className="p-3">Plot Schedule & Mouza</th>
                      <th className="p-3 text-right">Total Plot Share</th>
                      <th className="p-3 bg-amber-100/60 dark:bg-amber-950/40 text-amber-950 dark:text-amber-200 border-x border-amber-200/80 font-extrabold text-center">
                        Nominee Share Area (Acres) *
                      </th>
                      <th className="p-3">Claim Code & Claimant</th>
                      <th className="p-3">Nomination Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {isLoading ? (
                      <tr>
                        <td colSpan={6} className="p-8 text-center text-muted-foreground">
                          <Loader2 className="h-6 w-6 animate-spin mx-auto mb-2 text-amber-600" />
                          Loading Form-D eligible plot records…
                        </td>
                      </tr>
                    ) : filteredPlots.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="p-8 text-center text-muted-foreground">
                          No plots found matching the search or filtering criteria.
                        </td>
                      </tr>
                    ) : (
                      filteredPlots.map((plot) => {
                        const isNominated = !!plot.nominee_info
                        const isSelected = selectedPlotIds.has(plot.plot_id)
                        const currentShareVal = nomineeShareMap[plot.plot_id] ?? ''
                        const isExceeded = Number(currentShareVal) > plot.own_share_acres

                        return (
                          <tr
                            key={plot.plot_id}
                            className={cn(
                              'transition-colors',
                              isSelected
                                ? isExceeded
                                  ? 'bg-rose-50/70 dark:bg-rose-950/30'
                                  : 'bg-emerald-50/50 dark:bg-emerald-950/20 font-medium'
                                : 'hover:bg-slate-50/60 dark:hover:bg-slate-900/30'
                            )}
                          >
                            <td className="p-3 text-center">
                              <input
                                type="checkbox"
                                checked={isSelected}
                                onChange={() => handleTogglePlotSelect(plot)}
                                className="h-4 w-4 rounded accent-emerald-600 cursor-pointer"
                              />
                            </td>
                            <td className="p-3">
                              <div className="font-bold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                                <span className="text-amber-700 dark:text-amber-400">Plot {plot.plot_number}</span>
                              </div>
                              <div className="text-[10px] text-muted-foreground">
                                Mouza: {plot.mouza || 'MADHAIPUR'} · Khatian: {plot.khatian_no || 'N/A'}
                              </div>
                            </td>
                            <td className="p-3 text-right font-mono font-bold text-slate-900 dark:text-slate-100">
                              {Number(plot.own_share_acres || 0).toFixed(4)} Acres
                            </td>

                            {/* MANDATORY NOMINEE SHARE AREA INPUT COLUMN WITH STRICT VALIDATION */}
                            <td className="p-2.5 bg-amber-50/40 dark:bg-amber-950/20 border-x border-amber-200/60 text-center">
                              {isSelected ? (
                                <div className="space-y-1 max-w-[150px] mx-auto">
                                  <Input
                                    type="number"
                                    step="0.0001"
                                    min="0.0001"
                                    max={plot.own_share_acres}
                                    value={currentShareVal}
                                    onChange={(e) => handleShareChange(plot, e.target.value)}
                                    placeholder="Enter Acres"
                                    className={cn(
                                      'h-8 text-xs font-mono text-center font-bold bg-white dark:bg-slate-900',
                                      isExceeded
                                        ? 'border-rose-600 focus:border-rose-600 focus:ring-1 focus:ring-rose-600 text-rose-700'
                                        : 'border-amber-500 focus:border-amber-600 focus:ring-1 focus:ring-amber-500'
                                    )}
                                    required
                                  />
                                  {isExceeded ? (
                                    <p className="text-[9.5px] text-rose-600 font-bold flex items-center justify-center gap-0.5">
                                      <AlertTriangle className="h-3 w-3 shrink-0" /> Exceeds Total ({plot.own_share_acres} Ac)
                                    </p>
                                  ) : (
                                    <p className="text-[9px] text-amber-800 dark:text-amber-300 font-sans">
                                      Max: {plot.own_share_acres} Ac
                                    </p>
                                  )}
                                </div>
                              ) : (
                                <span className="text-slate-400 text-xs italic font-normal">— Check box to enter —</span>
                              )}
                            </td>

                            <td className="p-3">
                              <div className="font-mono text-[11px] font-bold text-slate-800 dark:text-slate-200">
                                {plot.claim_code}
                              </div>
                              <div className="text-[11px] font-semibold text-slate-900 dark:text-slate-100">
                                {plot.claimant_name}
                              </div>
                            </td>

                            <td className="p-3">
                              {isNominated ? (
                                <div className="space-y-0.5">
                                  <Badge className="bg-emerald-600 text-white text-[10px] gap-1 font-semibold">
                                    <UserCheck className="h-3 w-3" /> Form-D Nominated
                                  </Badge>
                                  <div className="text-[11px] font-medium text-slate-900 dark:text-slate-100 truncate">
                                    {plot.nominee_info?.nominee_name}
                                  </div>
                                </div>
                              ) : (
                                <Badge variant="outline" className="border-amber-300 bg-amber-50 text-amber-900 dark:bg-amber-950/40 dark:text-amber-200 text-[10px] gap-1">
                                  <Clock className="h-3 w-3 text-amber-600" /> Form-D Nomination Pending
                                </Badge>
                              )}
                            </td>
                          </tr>
                        )
                      })
                    )}
                  </tbody>
                </table>
              </div>

              {/* Bottom Action Button */}
              {selectedPlotIds.size > 0 && (
                <div className="flex justify-end pt-2">
                  <Button
                    size="lg"
                    onClick={handleProceedToStep2}
                    className="bg-emerald-600 hover:bg-emerald-700 text-white font-semibold text-xs h-10 px-6 gap-2 cursor-pointer shadow-md"
                  >
                    Save Selected Shares & Proceed to Step 2 <ArrowRight className="h-4 w-4" />
                  </Button>
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      )}

      {/* STEP 2: FAMILY NOMINEE DETAILS IN-PAGE FORM (NOT A MODAL DIALOG) */}
      {step === 2 && (
        <Card className="shadow-sm border-slate-200/80">
          <CardHeader className="bg-slate-50 dark:bg-slate-900 border-b p-4">
            <div className="flex items-center justify-between">
              <div className="space-y-1">
                <CardTitle className="text-base font-bold flex items-center gap-2 text-slate-900 dark:text-slate-100">
                  <UserCheck className="h-5 w-5 text-emerald-600" />
                  Step 2 of 2: Family Member Nominee Details (Form-D / Form-A)
                </CardTitle>
                <p className="text-xs text-muted-foreground">
                  Record family member details for R&R Employment pooling for selected plot(s).
                </p>
              </div>
              <Button
                variant="outline"
                size="sm"
                onClick={() => setStep(1)}
                className="h-8 text-xs gap-1 cursor-pointer"
              >
                <ArrowLeft className="h-3.5 w-3.5" /> Back to Plot Selection
              </Button>
            </div>
          </CardHeader>

          <CardContent className="p-6">
            <form onSubmit={handleNominateSubmit} className="max-w-2xl space-y-5 text-xs">
              {/* Selected Plots Summary Card */}
              <div className="rounded-lg bg-emerald-50/70 dark:bg-emerald-950/30 p-4 border border-emerald-200/80 space-y-2">
                <div className="text-[11px] uppercase font-bold text-emerald-900 dark:text-emerald-300 tracking-wider flex items-center justify-between">
                  <span>Selected Plots Summary</span>
                  <span className="font-mono text-sm font-extrabold text-emerald-700">
                    Total Nominated Area: {totalNominatedShareAcres.toFixed(4)} Acres
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs text-slate-800 dark:text-slate-200 pt-1">
                  {selectedPlots.map((plot) => (
                    <div
                      key={plot.plot_id}
                      className="flex items-center justify-between p-2 rounded bg-white dark:bg-slate-900 border border-emerald-200/60 shadow-2xs"
                    >
                      <div>
                        <span className="font-bold text-amber-700">Plot {plot.plot_number}</span> (Claimant:{' '}
                        {plot.claimant_name})
                      </div>
                      <span className="font-mono font-bold text-emerald-700">
                        {Number(nomineeShareMap[plot.plot_id] || plot.own_share_acres).toFixed(4)} Ac
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Nominee Full Name */}
              <div className="space-y-1.5">
                <label className="font-semibold text-slate-800 dark:text-slate-200 flex items-center justify-between text-xs">
                  <span>Nominee Full Name (Family Member)</span>
                  <span className="text-rose-600 font-bold">*</span>
                </label>
                <Input
                  value={nomineeName}
                  onChange={(e) => setNomineeName(e.target.value.replace(/[0-9]/g, ''))}
                  placeholder="e.g. Ramesh Ghosh"
                  className="h-10 text-xs border-rose-500/50 focus:border-rose-500 focus-visible:ring-0"
                  required
                />
                <p className="text-[10px] text-muted-foreground">Numbers not allowed in name.</p>
              </div>

              {/* Relationship Dropdown */}
              <div className="space-y-1.5">
                <label className="font-semibold text-slate-800 dark:text-slate-200 text-xs">
                  Relationship with Land Loser <span className="text-rose-600 font-bold">*</span>
                </label>
                <select
                  value={relationship}
                  onChange={(e) => setRelationship(e.target.value)}
                  className="w-full h-10 rounded-md border border-input bg-background px-3 text-xs focus:outline-none focus:border-amber-500"
                >
                  <option value="Son">Son</option>
                  <option value="Daughter">Daughter</option>
                  <option value="Wife">Wife</option>
                  <option value="Husband">Husband</option>
                  <option value="Dependent Brother">Dependent Brother</option>
                  <option value="Unmarried Sister">Unmarried Sister</option>
                </select>
              </div>

              {/* Nominee Aadhaar / EPIC */}
              <div className="space-y-1.5">
                <label className="font-semibold text-slate-800 dark:text-slate-200 text-xs">
                  Nominee Aadhaar / Voter EPIC Number <span className="text-rose-600 font-bold">*</span>
                </label>
                <Input
                  value={aadhaarEpic}
                  onChange={(e) => setAadhaarEpic(e.target.value.toUpperCase())}
                  placeholder="e.g. WBD1234567 or 12-digit Aadhaar"
                  className="h-10 text-xs font-mono uppercase"
                  required
                />
              </div>

              {/* DOB & Educational Qualification in 2 columns */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="font-semibold text-slate-800 dark:text-slate-200 text-xs">Date of Birth</label>
                  <Input
                    type="date"
                    value={dob}
                    onChange={(e) => setDob(e.target.value)}
                    className="h-10 text-xs"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="font-semibold text-slate-800 dark:text-slate-200 text-xs">Educational Qualification</label>
                  <select
                    value={education}
                    onChange={(e) => setEducation(e.target.value)}
                    className="w-full h-10 rounded-md border border-input bg-background px-3 text-xs focus:outline-none"
                  >
                    <option value="10th Pass (Matriculate)">10th Pass (Matriculate)</option>
                    <option value="12th Pass (Higher Secondary)">12th Pass (Higher Secondary)</option>
                    <option value="Graduate (BA/BSc/BCom)">Graduate (BA/BSc/BCom)</option>
                    <option value="ITI / Diploma Technical">ITI / Diploma Technical</option>
                    <option value="Below 10th">Below 10th</option>
                  </select>
                </div>
              </div>

              {/* Statutory Declaration Checkbox */}
              <div className="rounded-lg border-2 border-emerald-600/40 bg-emerald-50/40 p-4">
                <label className="flex items-start gap-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={declarationChecked}
                    onChange={(e) => setDeclarationChecked(e.target.checked)}
                    className="mt-0.5 h-4 w-4 rounded accent-emerald-600 shrink-0"
                  />
                  <span className="text-xs text-slate-800 font-medium leading-relaxed">
                    <strong>Form-D Statutory Declaration:</strong> I hereby declare that this Form-D nomination is executed voluntarily with consent for R&R policy employment pooling for total area of <strong>{totalNominatedShareAcres.toFixed(4)} Acres</strong>.
                  </span>
                </label>
              </div>

              {/* Action Buttons */}
              <div className="pt-4 flex items-center justify-end gap-3 border-t">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setStep(1)}
                  className="h-10 text-xs px-5 cursor-pointer"
                >
                  <ArrowLeft className="h-4 w-4 mr-1" /> Back to Plot Selection
                </Button>
                <Button
                  type="submit"
                  disabled={isSubmitting || !declarationChecked}
                  className="h-10 text-xs bg-emerald-600 hover:bg-emerald-700 text-white font-semibold px-6 gap-2 cursor-pointer shadow-md"
                >
                  {isSubmitting ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Save className="h-4 w-4" />
                  )}
                  Save & Submit Form-D Nomination
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}
    </div>
  )
}

export default NominationClaimFormDView
