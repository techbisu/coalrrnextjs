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
  Home,
  MapPin,
  Download,
  FileDown,
  UploadCloud,
  Eye,
} from 'lucide-react'
import { Button } from '@/shared/components/ui/button'
import { Input } from '@/shared/components/ui/input'
import { Badge } from '@/shared/components/ui/badge'
import { Label } from '@/shared/components/ui/label'
import { Card, CardContent, CardHeader, CardTitle } from '@/shared/components/ui/card'
import { Alert, AlertDescription } from '@/shared/components/ui/alert'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/shared/components/ui/dialog'
import { CasteSelect } from '@/shared/components/coalrr/selects'
import { DocumentWorkspaceModal } from '@/shared/components/coalrr/DocumentWorkspaceModal'
import { DocumentUploader } from '@/shared/components/coalrr/DocumentUploader'
import { getDisplayPlotNo } from '@/shared/utils/plot.utils'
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

export interface SubmittedNominationRecord {
  id: string
  nominee_name: string
  relationship_with_landloser: string
  father_husband_name: string
  nominee_aadhaar_epic: string
  nominee_pan_no?: string
  signed_form_a_doc_id?: string | null
  date_of_birth: string
  gender: string
  caste_category: string
  educational_qualification: string
  pooled_acreage: number
  apply_button_unlocked: boolean
  claimant_name: string
  claim_code: string
  plot_numbers: string
  entry_ts: string
  updt_ts: string
  has_employment_application: boolean
  plots_count: number
}

async function fetchNominationClaims(): Promise<{
  claims: any[]
  plots: NominationPlotRecord[]
  submitted_nominations?: SubmittedNominationRecord[]
  total_eligible_count: number
  nominated_count: number
  pending_nomination_count: number
}> {
  const r = await fetch('/api/claims/nomination-form-a')
  if (!r.ok) throw new Error('Failed to load nomination plot records')
  return r.json()
}

export function NominationClaimFormAView() {
  const qc = useQueryClient()
  const [step, setStep] = React.useState<1 | 2 | 3>(1) // Step 1 (Plots), Step 2 (Nominee Form-A), Step 3 (Submitted Form-A List)
  const [searchQuery, setSearchQuery] = React.useState('')
  const [statusFilter, setStatusFilter] = React.useState<'ALL' | 'PENDING' | 'NOMINATED' | 'SUBMITTED'>('ALL')
  
  // Document Workspace Modal state
  const [workspaceModalOpen, setWorkspaceModalOpen] = React.useState(false)
  const [workspaceBusinessId, setWorkspaceBusinessId] = React.useState('')

  // Upload Physically Signed Form-A Modal state
  const [uploadModalOpen, setUploadModalOpen] = React.useState(false)
  const [uploadTargetPool, setUploadTargetPool] = React.useState<SubmittedNominationRecord | null>(null)
  const [selectedSignedDocId, setSelectedSignedDocId] = React.useState<string | null>(null)
  const [selectedSignedDocName, setSelectedSignedDocName] = React.useState<string | null>(null)
  
  // Plot Checkbox Selection & Nominee Share Area State
  const [selectedPlotIds, setSelectedPlotIds] = React.useState<Set<string>>(new Set())
  const [nomineeShareMap, setNomineeShareMap] = React.useState<Record<string, string>>({})

  // Form inputs for Form-A Nominee Capture (Step 2)
  const [nomineeName, setNomineeName] = React.useState('')
  const [relationship, setRelationship] = React.useState('Son')
  const [fatherHusbandName, setFatherHusbandName] = React.useState('')
  const [aadhaarEpic, setAadhaarEpic] = React.useState('')
  const [nomineePanNo, setNomineePanNo] = React.useState('')
  const [dob, setDob] = React.useState('2000-01-01')
  const [gender, setGender] = React.useState('Male')
  const [casteCategory, setCasteCategory] = React.useState('')
  const [education, setEducation] = React.useState('10th Pass (Matriculate)')
  const [presentAddress, setPresentAddress] = React.useState('')
  const [permanentAddress, setPermanentAddress] = React.useState('')
  const [sameAddress, setSameAddress] = React.useState(true)
  const [reasonForNomination, setReasonForNomination] = React.useState('')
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

  // Sync address if "sameAddress" is checked
  React.useEffect(() => {
    if (sameAddress) {
      setPermanentAddress(presentAddress)
    }
  }, [presentAddress, sameAddress])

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

    // Pre-populate nominee info if available
    const firstNominated = selectedPlots.find((p) => p.nominee_info)
    if (firstNominated?.nominee_info) {
      setNomineeName(firstNominated.nominee_info.nominee_name)
    }

    setStep(2)
  }

  const saveNominationMutation = useMutation({
    mutationFn: async (payload: any) => {
      const r = await fetch('/api/claims/nomination-form-a', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
      const res = await r.json()
      if (!r.ok) throw new Error(res.error || 'Failed to save Form-A Nomination')
      return res
    },
    onSuccess: (res) => {
      toast.success(res.message || 'Nomination Form-A recorded successfully! Opening Form-A Document Workspace...')
      qc.invalidateQueries({ queryKey: ['nomination_claims_form_d'] })
      qc.invalidateQueries({ queryKey: ['nomination_claims_form_a'] })
      qc.invalidateQueries({ queryKey: ['claims'] })
      setSelectedPlotIds(new Set())
      setNomineeShareMap({})
      resetForm()

      const poolId = res.pool?.id || res.contribution?.pool_id
      if (poolId) {
        setWorkspaceBusinessId(poolId)
        setWorkspaceModalOpen(true)
      }
      setStep(3)
    },
    onError: (err: Error) => {
      toast.error('Nomination Failed: ' + err.message)
    },
    onSettled: () => setIsSubmitting(false),
  })

  const uploadSignedFormAMutation = useMutation({
    mutationFn: async ({ pool_id, signed_form_a_doc_id }: { pool_id: string; signed_form_a_doc_id: string }) => {
      const res = await fetch('/api/claims/nomination-form-a', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pool_id, signed_form_a_doc_id }),
      })
      if (!res.ok) {
        const err = await res.json()
        throw new Error(err.error || 'Failed to save signed Form-A document')
      }
      return res.json()
    },
    onSuccess: () => {
      toast.success('Signed Form-A document uploaded and attached successfully!')
      setUploadModalOpen(false)
      setUploadTargetPool(null)
      qc.invalidateQueries({ queryKey: ['nomination_claims_form_d'] })
    },
    onError: (err: any) => {
      toast.error(err.message || 'Failed to attach signed Form-A')
    },
  })

  const resetForm = () => {
    setNomineeName('')
    setRelationship('Son')
    setFatherHusbandName('')
    setAadhaarEpic('')
    setNomineePanNo('')
    setDob('2000-01-01')
    setGender('Male')
    setCasteCategory('')
    setEducation('10th Pass (Matriculate)')
    setPresentAddress('')
    setPermanentAddress('')
    setSameAddress(true)
    setReasonForNomination('')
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

    const plotAllocations = selectedPlots.map((plot) => {
      const rawVal = nomineeShareMap[plot.plot_id]
      const numVal = Number(rawVal)
      return {
        plot_id: plot.plot_id,
        claim_id: plot.claim_id,
        plot_number: plot.plot_number,
        allocated_share_acres: !isNaN(numVal) && numVal > 0 ? numVal : plot.own_share_acres,
      }
    })

    saveNominationMutation.mutate({
      claim_id: targetClaimId,
      plot_id: targetPlotId,
      nominated_share_acres: totalNominatedShareAcres,
      selected_plot_ids: Array.from(selectedPlotIds),
      plot_allocations: plotAllocations,
      nominee_name: nomineeName.trim(),
      relationship_with_landloser: relationship.trim(),
      father_husband_name: fatherHusbandName.trim(),
      date_of_birth: dob,
      present_address: presentAddress.trim(),
      permanent_address: sameAddress ? presentAddress.trim() : permanentAddress.trim(),
      gender,
      caste_category: casteCategory,
      reason_for_nomination: reasonForNomination.trim(),
      nominee_aadhaar_epic: aadhaarEpic.trim(),
      nominee_pan_no: nomineePanNo.trim().toUpperCase(),
      educational_qualification: education,
      nomination_share_percentage: 100,
      form_d_declaration: true,
    })
  }

  return (
    <div className="space-y-4 p-1 sm:p-2">
      {/* Header Banner */}
      <div className="rounded-xl border border-warning-200/80 bg-gradient-to-r from-amber-50 via-orange-50/40 to-amber-50/60 p-4 shadow-xs dark:border-warning-900/40 dark:from-amber-950/30 dark:to-orange-950/20">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Badge className="bg-warning-600 hover:bg-warning-700 text-white font-mono text-xs gap-1">
                <FileCheck className="h-3 w-3" /> Module 3
              </Badge>
              <h2 className="text-lg font-bold tracking-tight text-muted-900 dark:text-muted-100 flex items-center gap-2">
                <UserCheck className="h-4 w-4 text-warning-600" />
                Nomination Register (Form-A Nomination)
              </h2>
            </div>
            <p className="text-xs text-muted-600 dark:text-muted-400">
              Statutory nomination of family members for R&R Employment quota for peaceful possession land plots.
            </p>
          </div>
          <div className="shrink-0 flex items-center gap-2">
            <Badge variant="outline" className="bg-white/80 border-warning-300 text-warning-900 text-xs px-2.5 py-0.5 font-medium shadow-2xs">
              <ShieldCheck className="h-3.5 w-3.5 mr-1 text-success-600" />
              R&R CIL Policy 2.00-Acre Gate
            </Badge>
          </div>
        </div>
      </div>

      {/* Step Indicator Tabs */}
      <div className="flex items-center gap-2 border-b border-muted-200 dark:border-muted-800 pb-2.5 text-xs">
        <button
          type="button"
          onClick={() => setStep(1)}
          className={cn(
            'flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer',
            step === 1
              ? 'bg-warning-600 text-white shadow-2xs'
              : 'bg-muted-100 dark:bg-muted-800 text-muted-700 dark:text-muted-300 hover:bg-muted-200'
          )}
        >
          <span className="flex h-4 w-4 items-center justify-center rounded-full bg-white/20 text-xs">1</span>
          Step 1: Select Plots & Nominee Share Area
        </button>

        <ArrowRight className="h-3.5 w-3.5 text-muted-400 shrink-0" />

        <button
          type="button"
          disabled={selectedPlots.length === 0}
          onClick={() => selectedPlots.length > 0 && handleProceedToStep2()}
          className={cn(
            'flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all',
            step === 2
              ? 'bg-success-600 text-white shadow-2xs'
              : selectedPlots.length > 0
              ? 'bg-muted-100 dark:bg-muted-800 text-muted-700 dark:text-muted-300 hover:bg-muted-200 cursor-pointer'
              : 'bg-muted-100 text-muted-400 opacity-60 cursor-not-allowed'
          )}
        >
          <span className="flex h-4 w-4 items-center justify-center rounded-full bg-white/20 text-xs">2</span>
          Step 2: Family Member Nomination (Form-A)
        </button>

        <ArrowRight className="h-3.5 w-3.5 text-muted-400 shrink-0" />

        <button
          type="button"
          onClick={() => setStep(3)}
          className={cn(
            'flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all cursor-pointer',
            step === 3
              ? 'bg-info-600 text-white shadow-2xs'
              : 'bg-muted-100 dark:bg-muted-800 text-muted-700 dark:text-muted-300 hover:bg-muted-200'
          )}
        >
          <span className="flex h-4 w-4 items-center justify-center rounded-full bg-white/20 text-xs">3</span>
          Submitted Form-A Nominations ({data?.submitted_nominations?.length || 0})
        </button>
      </div>

      {/* STEP 1: PLOT SELECTION & NOMINEE SHARE AREA IN-PAGE VIEW */}
      {step === 1 && (
        <div className="space-y-4">
         

          {/* KPI Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <Card className="shadow-2xs border-muted-200/80">
              <CardContent className="p-3.5 flex items-center justify-between">
                <div>
                  <p className="text-xs text-muted-foreground font-medium">Eligible Plots</p>
                  <h3 className="text-xl font-bold text-muted-900 dark:text-muted-100 mt-0.5">
                    {data?.total_eligible_count ?? 0}
                  </h3>
                </div>
                <div className="p-2.5 bg-warning-100 dark:bg-warning-950/60 text-warning-700 rounded-lg">
                  <FileText className="h-4 w-4" />
                </div>
              </CardContent>
            </Card>

            <Card className="shadow-2xs border-muted-200/80">
              <CardContent className="p-3.5 flex items-center justify-between">
                <div>
                  <p className="text-xs text-muted-foreground font-medium font-mono">Form-A Nominated Plots</p>
                  <h3 className="text-xl font-bold text-success-700 dark:text-success-400 mt-0.5">
                    {data?.nominated_count ?? 0}
                  </h3>
                </div>
                <div className="p-2.5 bg-success-100 dark:bg-success-950/60 text-success-700 rounded-lg">
                  <CheckCircle2 className="h-4 w-4" />
                </div>
              </CardContent>
            </Card>

            <Card className="shadow-2xs border-muted-200/80">
              <CardContent className="p-3.5 flex items-center justify-between">
                <div>
                  <p className="text-xs text-muted-foreground font-medium">Selected Plots</p>
                  <h3 className="text-xl font-bold text-destructive-600 dark:text-destructive-400 mt-0.5 font-mono">
                    {selectedPlotIds.size}
                  </h3>
                </div>
                <div className="p-2.5 bg-destructive-100 dark:bg-destructive-950/60 text-destructive-700 rounded-lg">
                  <Clock className="h-4 w-4" />
                </div>
              </CardContent>
            </Card>

            <Card className="shadow-2xs border-muted-200/80">
              <CardContent className="p-3.5 flex items-center justify-between">
                <div>
                  <p className="text-xs text-muted-foreground font-medium">Nominated Area Sum</p>
                  <h3 className="text-xl font-bold text-info-700 dark:text-info-400 mt-0.5 font-mono">
                    {totalNominatedShareAcres.toFixed(4)} Acres
                  </h3>
                </div>
                <div className="p-2.5 bg-info-100 dark:bg-info-950/60 text-info-700 rounded-lg">
                  <Users className="h-4 w-4" />
                </div>
              </CardContent>
            </Card>
          </div>

          {/* Filter & Search Bar */}
          <Card className="shadow-2xs border-muted-200/80">
            <CardContent className="p-3 space-y-3">
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
                <div className="relative flex-1">
                  <Search className="absolute left-3 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
                  <Input
                    placeholder="Search by Plot No, Mouza, Claim Code, Claimant Name..."
                    aria-label="Search by Plot No, Mouza, Claim Code, Claimant Name"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="pl-8 h-9 text-xs border-muted-300"
                  />
                </div>

                <div className="flex items-center gap-2">
                  <Filter className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                  <div className="flex rounded-lg border bg-muted/30 p-0.5 text-xs">
                    <button
                      type="button"
                      onClick={() => setStatusFilter('ALL')}
                      className={cn(
                        'px-2.5 py-1 font-medium rounded-md transition-colors',
                        statusFilter === 'ALL'
                          ? 'bg-white dark:bg-muted-900 text-foreground shadow-2xs'
                          : 'text-muted-foreground hover:text-foreground'
                      )}
                    >
                      All Plots ({plotsList.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setStatusFilter('PENDING')}
                      className={cn(
                        'px-2.5 py-1 font-medium rounded-md transition-colors',
                        statusFilter === 'PENDING'
                          ? 'bg-white dark:bg-muted-900 text-foreground shadow-2xs'
                          : 'text-muted-foreground hover:text-foreground'
                      )}
                    >
                      Pending ({data?.pending_nomination_count ?? 0})
                    </button>
                    <button
                      type="button"
                      onClick={() => setStatusFilter('NOMINATED')}
                      className={cn(
                        'px-2.5 py-1 font-medium rounded-md transition-colors',
                        statusFilter === 'NOMINATED'
                          ? 'bg-white dark:bg-muted-900 text-foreground shadow-2xs'
                          : 'text-muted-foreground hover:text-foreground'
                      )}
                    >
                      Nominated ({data?.nominated_count ?? 0})
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setStatusFilter('SUBMITTED')
                        setStep(3)
                      }}
                      className={cn(
                        'px-2.5 py-1 font-medium rounded-md transition-colors',
                        // UI filter tab value, not a workflow stage comparison
                        // eslint-disable-next-line no-restricted-syntax
                        statusFilter === 'SUBMITTED'
                          ? 'bg-info-600 text-white font-semibold shadow-2xs'
                          : 'text-muted-foreground hover:text-foreground'
                      )}
                    >
                      Submitted Form-A ({data?.submitted_nominations?.length ?? 0})
                    </button>
                  </div>
                </div>
              </div>

              {/* Selection Bar */}
              {selectedPlotIds.size > 0 && (
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between bg-success-50 dark:bg-success-950/40 border border-success-300 dark:border-success-800 rounded-lg p-2.5 text-xs gap-2.5">
                  <div className="flex items-center gap-2 text-success-950 dark:text-success-200">
                    <CheckSquare className="h-4 w-4 text-success-600 shrink-0" />
                    <span>
                      <strong>{selectedPlotIds.size} Plot(s) Selected</strong> — Total Nominated Area:{' '}
                      <strong className="font-mono text-success-700 text-xs">
                        {totalNominatedShareAcres.toFixed(4)} Acres
                      </strong>
                    </span>
                  </div>
                  <Button
                    size="sm"
                    onClick={handleProceedToStep2}
                    className="bg-success-600 hover:bg-success-700 text-white font-semibold text-xs h-7 px-3 gap-1 cursor-pointer shadow-2xs"
                  >
                    Save & Next: Enter Nominee Details <ArrowRight className="h-3 w-3" />
                  </Button>
                </div>
              )}

              {/* Plot Table */}
              <div className="rounded-lg border border-muted-200 overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="bg-muted-50 dark:bg-muted-900/60 border-b border-muted-200 uppercase text-[10.5px] font-bold text-muted-700 dark:text-muted-300 tracking-wider">
                    <tr>
                      <th className="p-2.5 w-9 text-center">
                        <input
                          type="checkbox"
                          checked={isAllSelected}
                          onChange={handleToggleSelectAll}
                          className="h-3.5 w-3.5 rounded accent-emerald-600 cursor-pointer"
                        />
                      </th>
                      <th className="p-2.5">Plot Schedule & Mouza</th>
                      <th className="p-2.5 text-right">Total Plot Share</th>
                      <th className="p-2.5 bg-warning-100/60 dark:bg-warning-950/40 text-warning-950 dark:text-warning-200 border-x border-warning-200/80 font-extrabold text-center">
                        Nominee Share Area (Acres) *
                      </th>
                      <th className="p-2.5">Claim Code & Claimant</th>
                      <th className="p-2.5">Nomination Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {isLoading ? (
                      <tr>
                        <td colSpan={6} className="p-6 text-center text-muted-foreground">
                          <Loader2 className="h-5 w-5 animate-spin mx-auto mb-1.5 text-warning-600" />
                          Loading Form-A eligible plot records…
                        </td>
                      </tr>
                    ) : filteredPlots.length === 0 ? (
                      <tr>
                        <td colSpan={6} className="p-6 text-center text-muted-foreground">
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
                                  ? 'bg-destructive-50/70 dark:bg-destructive-950/30'
                                  : 'bg-success-50/50 dark:bg-success-950/20 font-medium'
                                : 'hover:bg-muted-50/60 dark:hover:bg-muted-900/30'
                            )}
                          >
                            <td className="p-2.5 text-center">
                              <input
                                type="checkbox"
                                checked={isSelected}
                                onChange={() => handleTogglePlotSelect(plot)}
                                className="h-3.5 w-3.5 rounded accent-emerald-600 cursor-pointer"
                              />
                            </td>
                            <td className="p-2.5">
                              <div className="font-bold text-muted-900 dark:text-muted-100 flex items-center gap-1">
                                <span className="text-warning-700 dark:text-warning-400">Plot {plot.plot_number}</span>
                              </div>
                              <div className="text-xs text-muted-foreground">
                                Mouza: {plot.mouza || 'N/A'} · Khatian: {plot.khatian_no || 'N/A'}
                              </div>
                            </td>
                            <td className="p-2.5 text-right font-mono font-bold text-muted-900 dark:text-muted-100">
                              {Number(plot.own_share_acres || 0).toFixed(4)} Acres
                            </td>

                            {/* MANDATORY NOMINEE SHARE AREA INPUT COLUMN */}
                            <td className="p-2 bg-warning-50/40 dark:bg-warning-950/20 border-x border-warning-200/60 text-center">
                              {isSelected ? (
                                <div className="space-y-0.5 max-w-[130px] mx-auto">
                                  <Input
                                    type="number"
                                    step="0.0001"
                                    min="0.0001"
                                    max={plot.own_share_acres}
                                    value={currentShareVal}
                                    onChange={(e) => handleShareChange(plot, e.target.value)}
                                    placeholder="Acres"
                                    className={cn(
                                      'h-8 text-xs font-mono text-center font-bold bg-white dark:bg-muted-900 p-1',
                                      isExceeded
                                        ? 'border-destructive-600 focus:border-destructive-600 focus:ring-1 focus:ring-rose-600 text-destructive-700'
                                        : 'border-warning-500 focus:border-warning-600 focus:ring-1 focus:ring-amber-500'
                                    )}
                                    required
                                  />
                                  {isExceeded ? (
                                    <p className="text-xs text-destructive-600 font-bold flex items-center justify-center gap-0.5">
                                      <AlertTriangle className="h-2.5 w-2.5 shrink-0" /> Exceeds ({plot.own_share_acres} Ac)
                                    </p>
                                  ) : (
                                    <p className="text-[8.5px] text-warning-800 dark:text-warning-300 font-sans">
                                      Max: {plot.own_share_acres} Ac
                                    </p>
                                  )}
                                </div>
                              ) : (
                                <span className="text-muted-400 text-xs italic font-normal">— Check box —</span>
                              )}
                            </td>

                            <td className="p-2.5">
                              <div className="font-mono text-[10.5px] font-bold text-muted-800 dark:text-muted-200">
                                {plot.claim_code}
                              </div>
                              <div className="text-[10.5px] font-semibold text-muted-900 dark:text-muted-100">
                                {plot.claimant_name}
                              </div>
                            </td>

                            <td className="p-2.5">
                              {isNominated ? (
                                <div className="space-y-0.5">
                                  <Badge className="bg-success-600 text-white text-[9.5px] p-0.5 px-1.5 gap-1 font-semibold">
                                    <UserCheck className="h-2.5 w-2.5" /> Form-A Nominated
                                  </Badge>
                                  <div className="text-[10.5px] font-medium text-muted-900 dark:text-muted-100 truncate">
                                    {plot.nominee_info?.nominee_name}
                                  </div>
                                </div>
                              ) : (
                                <Badge variant="outline" className="border-warning-300 bg-warning-50 text-warning-900 dark:bg-warning-950/40 dark:text-warning-200 text-[9.5px] p-0.5 px-1.5 gap-1">
                                  <Clock className="h-2.5 w-2.5 text-warning-600" /> Pending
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
                <div className="flex justify-end pt-1">
                  <Button
                    size="sm"
                    onClick={handleProceedToStep2}
                    className="bg-success-600 hover:bg-success-700 text-white font-semibold text-xs h-8 px-5 gap-1.5 cursor-pointer shadow-xs"
                  >
                    Save Selected Shares & Proceed to Step 2 <ArrowRight className="h-3.5 w-3.5" />
                  </Button>
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      )}

      {/* STEP 2: FAMILY MEMBER NOMINATION (FORM-A) UNIFORM H-9 HEIGHT ENTERPRISE FORM */}
      {step === 2 && (
        <form onSubmit={handleNominateSubmit} className="space-y-4 text-xs">
          {/* Top Form Header Card */}
          <Card className="shadow-xs border-muted-200/80">
            <CardHeader className="bg-muted-50 dark:bg-muted-900 border-b p-3.5">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                <div className="space-y-0.5">
                  <CardTitle className="text-sm font-bold flex items-center gap-2 text-muted-900 dark:text-muted-100">
                    <UserCheck className="h-4 w-4 text-success-600" />
                    Step 2 of 2: Family Member Nomination (Form-A)
                  </CardTitle>
                  <p className="text-xs text-muted-foreground">
                    Record statutory family member bio-data & land share pooling per CIL R&R policy rules.
                  </p>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setStep(1)}
                  className="h-8 text-xs px-3 gap-1 cursor-pointer shrink-0"
                >
                  <ArrowLeft className="h-3 w-3" /> Back to Plot Selection
                </Button>
              </div>
            </CardHeader>
          </Card>

          {/* Section 1: Selected Plots & Land Share Summary Card */}
          <Card className="shadow-2xs border-success-200/80 bg-success-50/40 dark:bg-success-950/20">
            <CardHeader className="p-3 border-b border-success-200/60 bg-success-100/40 dark:bg-success-950/40">
              <div className="flex items-center justify-between">
                <CardTitle className="text-xs font-bold text-success-950 dark:text-success-200 flex items-center gap-1.5">
                  <MapPin className="h-3.5 w-3.5 text-success-600" />
                  Section 1: Selected Plots & Land Share Summary
                </CardTitle>
                <Badge className="bg-success-600 text-white font-mono text-[10.5px] py-0.5 px-2">
                  Total Nominated: {totalNominatedShareAcres.toFixed(4)} Acres
                </Badge>
              </div>
            </CardHeader>
            <CardContent className="p-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-2">
                {selectedPlots.map((plot) => (
                  <div
                    key={plot.plot_id}
                    className="flex items-center justify-between p-2 rounded bg-white dark:bg-muted-900 border border-success-200/80 shadow-2xs"
                  >
                    <div>
                      <div className="font-bold text-warning-700 dark:text-warning-400 text-xs">Plot {plot.plot_number}</div>
                      <div className="text-[9.5px] text-muted-foreground truncate max-w-[120px]">
                        {plot.claimant_name}
                      </div>
                    </div>
                    <div className="text-right font-mono font-bold text-success-700 dark:text-success-400 text-xs">
                      {Number(nomineeShareMap[plot.plot_id] || plot.own_share_acres).toFixed(4)} Ac
                    </div>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>

          {/* Section 2: Nominee Bio-Data & Personal Particulars (UNIFORM H-9 HEIGHT MATCHING FIELD #7) */}
          <Card className="shadow-2xs border-muted-200/80">
            <CardHeader className="p-3 border-b bg-muted-50/80 dark:bg-muted-900/60">
              <CardTitle className="text-xs font-bold text-muted-900 dark:text-muted-100 flex items-center gap-1.5">
                <Users className="h-3.5 w-3.5 text-warning-600" />
                Section 2: Nominee Identity & Bio-Data Particulars
              </CardTitle>
            </CardHeader>
            <CardContent className="p-3.5 space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3">
                {/* 1. Name of Nominee */}
                <div className="space-y-1 lg:col-span-3">
                  <Label className="text-xs font-semibold text-muted-800 dark:text-muted-200">
                    1. Name of Nominee <span className="text-destructive-600 font-bold ml-0.5">*</span>
                  </Label>
                  <Input
                    value={nomineeName}
                    onChange={(e) => setNomineeName(e.target.value.replace(/[0-9]/g, ''))}
                    placeholder="e.g. Ramesh Ghosh"
                    className="h-9 text-xs border-muted-300 dark:border-muted-700 focus:border-success-600"
                    required
                  />
                </div>

                {/* 2. Relation with Nominee / Land Loser */}
                <div className="space-y-1 lg:col-span-3">
                  <Label className="text-xs font-semibold text-muted-800 dark:text-muted-200">
                    2. Relation with Nominee <span className="text-destructive-600 font-bold ml-0.5">*</span>
                  </Label>
                  <Input
                    value={relationship}
                    onChange={(e) => setRelationship(e.target.value)}
                    placeholder="e.g. Son / Daughter / Wife"
                    className="h-9 text-xs border-muted-300 dark:border-muted-700 focus:border-success-600"
                    required
                  />
                </div>

                {/* 3. Father's/Husband's Name */}
                <div className="space-y-1 lg:col-span-4">
                  <Label className="text-xs font-semibold text-muted-800 dark:text-muted-200">
                    3. Father's / Husband's Name
                  </Label>
                  <Input
                    value={fatherHusbandName}
                    onChange={(e) => setFatherHusbandName(e.target.value)}
                    placeholder="e.g. Late Raman Ghosh"
                    className="h-9 text-xs border-muted-300 dark:border-muted-700"
                  />
                </div>

                {/* 4. Gender */}
                <div className="space-y-1 lg:col-span-2">
                  <Label className="text-xs font-semibold text-muted-800 dark:text-muted-200">
                    4. Gender <span className="text-destructive-600 font-bold ml-0.5">*</span>
                  </Label>
                  <select
                    value={gender}
                    onChange={(e) => setGender(e.target.value)}
                    className="w-full h-9 rounded-md border border-muted-300 dark:border-muted-700 bg-background px-2.5 text-xs focus:outline-none focus:border-success-600"
                  >
                    <option value="Male">Male</option>
                    <option value="Female">Female</option>
                    <option value="Other">Other</option>
                  </select>
                </div>

                {/* 5. Nominee PAN Card Number (lg:col-span-3) */}
                <div className="space-y-1 lg:col-span-3">
                  <Label className="text-xs font-semibold text-muted-800 dark:text-muted-200">
                    5. Nominee PAN Card Number (Item g) <span className="text-destructive-600 font-bold ml-0.5">*</span>
                  </Label>
                  <Input
                    value={nomineePanNo}
                    onChange={(e) => setNomineePanNo(e.target.value.replace(/\s+/g, '').toUpperCase())}
                    placeholder="e.g. ABCDE1234F"
                    maxLength={10}
                    className="h-9 text-xs font-mono uppercase border-muted-300 dark:border-muted-700"
                    required
                  />
                </div>

                {/* 6. Nominee Aadhaar/EPIC (lg:col-span-3) */}
                <div className="space-y-1 lg:col-span-3">
                  <Label className="text-xs font-semibold text-muted-800 dark:text-muted-200">
                    6. Nominee Aadhaar / EPIC Number <span className="text-destructive-600 font-bold ml-0.5">*</span>
                  </Label>
                  <Input
                    value={aadhaarEpic}
                    onChange={(e) => setAadhaarEpic(e.target.value.toUpperCase())}
                    placeholder="e.g. WBD1234567 or 12-digit Aadhaar Number"
                    className="h-9 text-xs font-mono uppercase border-muted-300 dark:border-muted-700"
                    required
                  />
                </div>

                {/* 7. Date of Birth (COMPACT: lg:col-span-2) */}
                <div className="space-y-1 lg:col-span-2">
                  <Label className="text-xs font-semibold text-muted-800 dark:text-muted-200">
                    7. Date of Birth <span className="text-destructive-600 font-bold ml-0.5">*</span>
                  </Label>
                  <Input
                    type="date"
                    value={dob}
                    onChange={(e) => setDob(e.target.value)}
                    className="h-9 text-xs border-muted-300 dark:border-muted-700 w-full"
                    required
                  />
                </div>

                {/* 8. Community (SC/ST/OBC) FROM MASTER LOOKUP (lg:col-span-2) */}
                <div className="space-y-1 lg:col-span-2">
                  <Label className="text-xs font-semibold text-muted-800 dark:text-muted-200">
                    8. Community (SC/ST/OBC)
                  </Label>
                  <CasteSelect
                    value={casteCategory}
                    onChange={(val) => setCasteCategory(Array.isArray(val) ? val[0] || '' : val || '')}
                    placeholder="— Select Caste —"
                    className="h-9 text-xs"
                  />
                </div>

                {/* 9. Educational Qualification (lg:col-span-2) */}
                <div className="space-y-1 lg:col-span-2">
                  <Label className="text-xs font-semibold text-muted-800 dark:text-muted-200">
                    9. Education Qualification
                  </Label>
                  <select
                    value={education}
                    onChange={(e) => setEducation(e.target.value)}
                    className="w-full h-9 rounded-md border border-muted-300 dark:border-muted-700 bg-background px-2.5 text-xs focus:outline-none"
                  >
                    <option value="10th Pass (Matriculate)">10th Pass (Matriculate)</option>
                    <option value="12th Pass (Higher Secondary)">12th Pass (Higher Secondary)</option>
                    <option value="Graduate (BA/BSc/BCom)">Graduate (BA/BSc/BCom)</option>
                    <option value="ITI / Diploma Technical">ITI / Diploma Technical</option>
                    <option value="Below 10th">Below 10th</option>
                  </select>
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Section 3: Residential Address (EXACT FORM 1 DESIGN: 2-COLUMN TEXTAREAS + CHECKBOX) */}
          <Card className="shadow-2xs border-muted-200/80">
            <CardHeader className="p-3 border-b bg-muted-50/80 dark:bg-muted-900/60">
              <CardTitle className="text-xs font-bold text-muted-900 dark:text-muted-100 flex items-center gap-1.5">
                <Home className="h-3.5 w-3.5 text-success-600" />
                Section 3: Residential Address Particulars (Form-1 Pattern)
              </CardTitle>
            </CardHeader>
            <CardContent className="p-3.5 space-y-3">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {/* 9. Present Address (Textarea matching Form 1) */}
                <div className="space-y-1">
                  <Label className="text-xs font-semibold text-muted-800 dark:text-muted-200">
                    9. Present Address <span className="text-destructive-600 font-bold ml-0.5">*</span>
                  </Label>
                  <textarea
                    rows={2}
                    value={presentAddress}
                    onChange={(e) => {
                      const val = e.target.value
                      setPresentAddress(val)
                      if (sameAddress) setPermanentAddress(val)
                    }}
                    placeholder="Enter full present address (Vill, PO, PS, District, State, Pincode)"
                    className="w-full min-h-[60px] rounded-md border border-muted-300 dark:border-muted-700 bg-background p-2 text-xs focus:outline-none focus:border-success-600 resize-none"
                  />
                </div>

                {/* 10. Permanent Address (Textarea matching Form 1) */}
                <div className="space-y-1">
                  <Label className="text-xs font-semibold text-muted-800 dark:text-muted-200">
                    10. Permanent Address <span className="text-destructive-600 font-bold ml-0.5">*</span>
                  </Label>
                  <textarea
                    rows={2}
                    value={permanentAddress}
                    disabled={sameAddress}
                    onChange={(e) => setPermanentAddress(e.target.value)}
                    placeholder="Enter full permanent address"
                    className="w-full min-h-[60px] rounded-md border border-muted-300 dark:border-muted-700 bg-background p-2 text-xs focus:outline-none focus:border-success-600 disabled:opacity-60 resize-none"
                  />
                </div>
              </div>

              {/* Same Address Checkbox (Form 1 style) */}
              <Label className="flex items-center gap-2 text-xs font-medium cursor-pointer py-0.5 text-muted-800 dark:text-muted-200">
                <input
                  type="checkbox"
                  checked={sameAddress}
                  onChange={(e) => {
                    const checked = e.target.checked
                    setSameAddress(checked)
                    if (checked) setPermanentAddress(presentAddress)
                  }}
                  className="h-4 w-4 rounded accent-emerald-600 cursor-pointer"
                />
                <span>Permanent address same as present address</span>
              </Label>

              {/* 11. Reason for Nomination */}
              <div className="space-y-1 pt-1 border-t">
                <Label className="text-xs font-semibold text-muted-800 dark:text-muted-200">
                  11. Reason for Nomination to Nominee
                </Label>
                <Input
                  value={reasonForNomination}
                  onChange={(e) => setReasonForNomination(e.target.value)}
                  placeholder="e.g. Nominated family member for CIL R&R policy employment pooling against acquired land"
                  className="h-9 text-xs border-muted-300 dark:border-muted-700"
                />
              </div>
            </CardContent>
          </Card>

          {/* Section 4: Statutory Declaration Checkbox Card */}
          <Card className="shadow-2xs border-muted-200/80">
            <CardContent className="p-3.5">
              <div className="rounded-lg border-2 border-success-600/40 bg-success-50/50 dark:bg-success-950/30 p-3">
                <Label className="flex items-start gap-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={declarationChecked}
                    onChange={(e) => setDeclarationChecked(e.target.checked)}
                    className="mt-0.5 h-3.5 w-3.5 rounded accent-emerald-600 shrink-0"
                  />
                  <span className="text-[11.5px] text-muted-800 dark:text-muted-200 font-medium leading-relaxed">
                    <strong>Form-A Statutory Undertaking:</strong> I hereby declare that this Form-A nomination is executed voluntarily with consent for R&R policy employment pooling for total area of <strong>{totalNominatedShareAcres.toFixed(4)} Acres</strong>. All particulars supplied above are true to the best of my knowledge.
                  </span>
                </Label>
              </div>
            </CardContent>
          </Card>

          {/* Action Footer */}
          <div className="pt-1 flex items-center justify-end gap-2.5">
            <Button
              type="button"
              variant="outline"
              onClick={() => setStep(1)}
              className="h-9 text-xs px-4 cursor-pointer"
            >
              <ArrowLeft className="h-3.5 w-3.5 mr-1" /> Back to Plot Selection
            </Button>
            <Button
              type="submit"
              disabled={isSubmitting || !declarationChecked}
              className="h-9 text-xs bg-success-600 hover:bg-success-700 text-white font-semibold px-5 gap-1.5 cursor-pointer shadow-xs"
            >
              {isSubmitting ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Save className="h-3.5 w-3.5" />
              )}
              Save & Submit Nomination (Form-A)
            </Button>
          </div>
        </form>
      )}

      {/* STEP 3: SUBMITTED FORM-A NOMINATIONS LIST & DOCUMENT ENGINE */}
      {step === 3 && (
        <div className="space-y-4">
          <Card className="shadow-2xs border-info-200/80 bg-info-50/20 dark:bg-info-950/10">
            <CardHeader className="p-3.5 border-b border-info-100 dark:border-info-900/40 bg-info-50/50 dark:bg-info-950/30">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <CardTitle className="text-sm font-bold flex items-center gap-2 text-muted-900 dark:text-muted-100">
                    <FileCheck className="h-4 w-4 text-info-600" />
                    Submitted Form-A Nominations Register ({data?.submitted_nominations?.length || 0})
                  </CardTitle>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    View submitted statutory Form-A family nominations and generate/download official Form-A documents (PDF).
                  </p>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setStep(1)}
                  className="h-8 text-xs px-3 gap-1 cursor-pointer shrink-0"
                >
                  <ArrowLeft className="h-3 w-3" /> Back to Plot Selection
                </Button>
              </div>
            </CardHeader>
            <CardContent className="p-3.5 space-y-3">
              {/* Search Bar for Submitted Nominations */}
              <div className="relative max-w-md">
                <Search className="absolute left-3 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
                <Input
                  placeholder="Search by Nominee Name, Aadhaar/EPIC, Claimant, Plot No, Claim Code..."
                  aria-label="Search by Nominee Name, Aadhaar/EPIC, Claimant, Plot No, Claim Code"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="pl-8 h-9 text-xs border-muted-300"
                />
              </div>

              {/* Submitted Nominations Enterprise Data Table */}
              <div className="rounded-lg border border-muted-200 overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="bg-muted-50 dark:bg-muted-900/60 border-b border-muted-200 uppercase text-[10.5px] font-bold text-muted-700 dark:text-muted-300 tracking-wider">
                    <tr>
                      <th className="p-2.5">Nominee Bio-Data</th>
                      <th className="p-2.5">Aadhaar / EPIC</th>
                      <th className="p-2.5">Landloser & Claim Code</th>
                      <th className="p-2.5">Nominated Plots</th>
                      <th className="p-2.5 text-right">Pooled Acreage</th>
                      <th className="p-2.5">R&R Employment Status</th>
                      <th className="p-2.5 text-center">Form-A Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {isLoading ? (
                      <tr>
                        <td colSpan={7} className="p-6 text-center text-muted-foreground">
                          <Loader2 className="h-5 w-5 animate-spin mx-auto mb-1.5 text-info-600" />
                          Loading submitted Form-A nomination records…
                        </td>
                      </tr>
                    ) : !data?.submitted_nominations || data.submitted_nominations.length === 0 ? (
                      <tr>
                        <td colSpan={7} className="p-6 text-center text-muted-foreground">
                          No submitted Form-A nominations recorded yet.
                        </td>
                      </tr>
                    ) : (
                      data.submitted_nominations
                        .filter((item) => {
                          if (!searchQuery.trim()) return true
                          const q = searchQuery.toLowerCase().trim()
                          return (
                            (item.nominee_name || '').toLowerCase().includes(q) ||
                            (item.claimant_name || '').toLowerCase().includes(q) ||
                            (item.claim_code || '').toLowerCase().includes(q) ||
                            (item.plot_numbers || '').toLowerCase().includes(q) ||
                            (item.nominee_aadhaar_epic || '').toLowerCase().includes(q)
                          )
                        })
                        .map((item) => {
                          const isEligible = item.apply_button_unlocked || item.pooled_acreage >= 2.0
                          return (
                            <tr key={item.id} className="hover:bg-muted-50/60 dark:hover:bg-muted-900/30 transition-colors">
                              <td className="p-2.5">
                                <div className="font-bold text-muted-900 dark:text-muted-100">
                                  {item.nominee_name}
                                </div>
                                <div className="text-xs text-muted-foreground">
                                  {item.relationship_with_landloser} of {item.father_husband_name} · {item.educational_qualification}
                                </div>
                              </td>

                              <td className="p-2.5 font-mono text-xs">
                                {item.nominee_aadhaar_epic && item.nominee_aadhaar_epic.length >= 4
                                  ? `XXXX-XXXX-${item.nominee_aadhaar_epic.slice(-4).toUpperCase()}`
                                  : item.nominee_aadhaar_epic || 'N/A'}
                              </td>

                              <td className="p-2.5">
                                <div className="font-semibold text-muted-900 dark:text-muted-100">
                                  {item.claimant_name}
                                </div>
                                <div className="text-xs font-mono text-muted-foreground">
                                  {item.claim_code}
                                </div>
                              </td>

                              <td className="p-2.5">
                                <div className="font-medium text-muted-800 dark:text-muted-200">
                                  Plots: {item.plot_numbers ? item.plot_numbers.split(',').map((p: string) => getDisplayPlotNo(p.trim())).filter(Boolean).join(', ') : 'N/A'}
                                </div>
                                <div className="text-xs text-muted-foreground">
                                  ({item.plots_count} plot parcel{item.plots_count === 1 ? '' : 's'})
                                </div>
                              </td>

                              <td className="p-2.5 text-right font-mono font-bold text-muted-900 dark:text-muted-100">
                                {Number(item.pooled_acreage || 0).toFixed(4)} Ac
                              </td>

                              <td className="p-2.5">
                                {isEligible ? (
                                  <Badge className="bg-success-600 text-white text-[9.5px] p-0.5 px-2 gap-1 font-semibold">
                                    <ShieldCheck className="h-3 w-3" /> Unlocked (≥ 2.0 Ac)
                                  </Badge>
                                ) : (
                                  <Badge variant="outline" className="border-warning-300 bg-warning-50 text-warning-900 dark:bg-warning-950/40 dark:text-warning-200 text-[9.5px] p-0.5 px-2 gap-1">
                                    <Clock className="h-3 w-3 text-warning-600" /> Pooled ({'<'} 2.0 Ac)
                                  </Badge>
                                )}
                              </td>

                              <td className="p-2.5 text-center">
                                <div className="flex items-center justify-center gap-1.5">
                                  <Button
                                    type="button"
                                    size="sm"
                                    onClick={() => {
                                      setWorkspaceBusinessId(item.id)
                                      setWorkspaceModalOpen(true)
                                    }}
                                    className="h-7 text-xs px-2.5 gap-1 bg-warning-600 hover:bg-warning-700 text-white font-semibold cursor-pointer shadow-2xs"
                                    title="Open Form-A Document Workspace (Generate, Fill & Preview)"
                                  >
                                    <FileText className="h-3 w-3" /> Form-A
                                  </Button>

                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="outline"
                                    onClick={() => {
                                      setUploadTargetPool(item)
                                      setSelectedSignedDocId(item.signed_form_a_doc_id || null)
                                      setSelectedSignedDocName(null)
                                      setUploadModalOpen(true)
                                    }}
                                    className={cn(
                                      "h-7 text-xs px-2.5 gap-1 font-semibold cursor-pointer shadow-2xs",
                                      item.signed_form_a_doc_id
                                        ? "border-success-500 bg-success-50 hover:bg-success-100 text-success-700 dark:bg-success-950/40 dark:text-success-300"
                                        : "border-muted-300 bg-white hover:bg-muted-50 text-muted-700"
                                    )}
                                    title="Upload Physically Signed Form-A Document"
                                  >
                                    {item.signed_form_a_doc_id ? (
                                      <>
                                        <CheckCircle2 className="h-3 w-3 text-success-600" /> Signed (Re-upload)
                                      </>
                                    ) : (
                                      <>
                                        <UploadCloud className="h-3 w-3 text-info-600" /> Upload
                                      </>
                                    )}
                                  </Button>

                                  {item.signed_form_a_doc_id && (
                                    <Button
                                      type="button"
                                      size="sm"
                                      variant="ghost"
                                      onClick={() => window.open(`/api/files/download?id=${item.signed_form_a_doc_id}`, '_blank')}
                                      className="h-7 w-7 p-0 text-muted-600 hover:text-success-700"
                                      title="View / Download Uploaded Signed Form-A Document"
                                    >
                                      <Eye className="h-3.5 w-3.5" />
                                    </Button>
                                  )}
                                </div>
                              </td>
                            </tr>
                          )
                        })
                    )}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {/* Upload Physically Signed Form-A Modal */}
      <Dialog
        open={uploadModalOpen}
        onOpenChange={(open) => {
          setUploadModalOpen(open)
          if (!open) {
            setUploadTargetPool(null)
            setSelectedSignedDocId(null)
            setSelectedSignedDocName(null)
          }
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="text-sm font-bold flex items-center gap-1.5 text-muted-900 dark:text-muted-100">
              <UploadCloud className="h-4 w-4 text-success-600" />
              Upload Physically Signed Form-A
            </DialogTitle>
            <DialogDescription className="text-xs text-muted-foreground">
              Attach the scanned copy (PDF/JPG/PNG) of the physically signed Form-A document for Nominee <strong>{uploadTargetPool?.nominee_name}</strong> (PAF: {uploadTargetPool?.claimant_name}).
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2">
            <DocumentUploader
              checklist_item_key="signed_form_a"
              label="Scanned Signed Form-A Document (PDF/JPG/PNG)"
              entity_type="nominee_pool"
              entity_id={uploadTargetPool?.id}
              module="claims"
              onChange={(doc) => {
                const d = Array.isArray(doc) ? doc[0] : doc
                if (d?.id) {
                  setSelectedSignedDocId(d.id)
                  setSelectedSignedDocName(d.file_name || 'Uploaded Document')
                }
              }}
            />

            {selectedSignedDocName && (
              <div className="flex items-center gap-2 p-2.5 rounded-lg border border-info-200 bg-info-50/60 dark:bg-info-950/30 text-xs">
                <FileCheck className="h-4 w-4 text-info-600 shrink-0" />
                <div className="flex-1 min-w-0">
                  <div className="font-semibold text-info-950 dark:text-info-200 truncate">{selectedSignedDocName}</div>
                  <div className="text-xs text-info-700 dark:text-info-300">File uploaded successfully. Click &quot;Submit Signed Form-A&quot; below to save.</div>
                </div>
              </div>
            )}

            {uploadTargetPool?.signed_form_a_doc_id && !selectedSignedDocName && (
              <div className="flex items-center justify-between p-2.5 rounded-lg border border-success-200 bg-success-50/50 dark:bg-success-950/30 text-xs">
                <span className="flex items-center gap-1.5 font-medium text-success-800 dark:text-success-200">
                  <CheckCircle2 className="h-4 w-4 text-success-600 shrink-0" />
                  Currently attached document
                </span>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => window.open(`/api/files/download?id=${uploadTargetPool.signed_form_a_doc_id}`, '_blank')}
                  className="h-6 text-xs px-2 gap-1 cursor-pointer"
                >
                  <Eye className="h-3 w-3" /> View File
                </Button>
              </div>
            )}
          </div>

          <div className="pt-2 border-t flex items-center justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setUploadModalOpen(false)}
              className="h-8 text-xs px-3 cursor-pointer"
            >
              Cancel
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={!selectedSignedDocId || uploadSignedFormAMutation.isPending}
              onClick={() => {
                if (selectedSignedDocId && uploadTargetPool?.id) {
                  uploadSignedFormAMutation.mutate({
                    pool_id: uploadTargetPool.id,
                    signed_form_a_doc_id: selectedSignedDocId,
                  })
                }
              }}
              className="h-8 text-xs bg-success-600 hover:bg-success-700 text-white font-semibold px-4 gap-1.5 cursor-pointer shadow-xs"
            >
              {uploadSignedFormAMutation.isPending ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Save className="h-3.5 w-3.5" />
              )}
              Submit Signed Form-A
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* Interactive Form-A Statutory Document Workspace Modal */}
      {workspaceBusinessId && (
        <DocumentWorkspaceModal
          isOpen={workspaceModalOpen}
          onOpenChange={setWorkspaceModalOpen}
          templateCode="FORM_A"
          businessId={workspaceBusinessId}
        />
      )}
    </div>
  )
}

export const NominationClaimFormDView = NominationClaimFormAView
export default NominationClaimFormAView
