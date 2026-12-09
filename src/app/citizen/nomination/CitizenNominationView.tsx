'use client'

import React, { useState, useMemo, useEffect } from 'react'
import Link from 'next/link'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import {
  Briefcase,
  Users,
  CheckCircle2,
  AlertCircle,
  Loader2,
  ArrowLeft,
  ArrowRight,
  ChevronRight,
  Download,
  UploadCloud,
  FileText,
  Check,
  Clock,
  ShieldCheck,
  FileCheck,
  Eye,
  Landmark,
  CheckSquare,
  Info,
  Lock,
  Plus,
  Phone,
  Sparkles,
  FileDown,
  Building2,
  MapPin,
  Calendar,
} from 'lucide-react'
import { Button } from '@/shared/components/ui/button'
import { Input } from '@/shared/components/ui/input'
import { Label } from '@/shared/components/ui/label'
import { Badge } from '@/shared/components/ui/badge'
import { Progress } from '@/shared/components/ui/progress'
import { Alert, AlertDescription } from '@/shared/components/ui/alert'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/shared/components/ui/dialog'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/shared/components/ui/tabs'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/shared/components/ui/select'
import { formatNumber } from '@/lib/utils/formatters'
import {
  getDisplayPlotNo,
  formatPlotHumanReadable,
  formatKhatianHumanReadable,
  formatMouzaWithJl,
} from '@/shared/utils/plot.utils'
import { citizenConfig } from '@/core/config/citizen.config'
import { CHECKABLE_ENTITY_TYPES } from '@/core/config/module-codes.config'
import { FileUploader } from '@/modules/file-management/components/FileUploader'
import { toast } from 'sonner'
import { cn } from '@/lib/utils'

export interface CitizenNominationViewProps {
  citizen: {
    id: string
    full_name: string
    pan_last4?: string | null
    pan_number?: string | null
    kyc_status?: string | null
  }
  initialFamilyMembers: any[]
}

interface PlotRecord {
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

export interface NomineePoolContributionDetail {
  id: string
  share_acres: number
  owner_name: string
  owner_id: string | null
  claim_code: string | null
  signed_form_a_doc_id: string | null
  is_my_contribution: boolean
}

export interface SubmittedNomination {
  id: string
  nominee_name: string
  relationship_with_landloser: string
  signed_form_a_doc_id?: string | null
  my_contribution_id?: string | null
  my_signed_form_a_doc_id?: string | null
  contributions?: NomineePoolContributionDetail[]
  pooled_acreage: number
  apply_button_unlocked: boolean
  claimant_name: string
  claim_code: string
  plot_numbers: string
  entry_ts: string
  updt_ts: string
  has_application: boolean
  plots_count: number
  role_in_pool?: 'LANDOWNER' | 'NOMINEE' | 'STAFF'
}

export function CitizenNominationView({
  citizen,
  initialFamilyMembers,
}: CitizenNominationViewProps) {
  const queryClient = useQueryClient()
  const [activeMainTab, setActiveMainTab] = useState<'wizard' | 'list'>('wizard')
  const [wizardStep, setWizardStep] = useState<1 | 2 | 3 | 4>(1)

  // Step 1: Selected Plots & custom shares
  const [selectedPlotIds, setSelectedPlotIds] = useState<Set<string>>(new Set())
  const [plotShareMap, setPlotShareMap] = useState<Record<string, string>>({})

  // Step 2: Nominee Particulars
  const [nomineeName, setNomineeName] = useState('')
  const [relationship, setRelationship] = useState('Son')
  const [fatherHusbandName, setFatherHusbandName] = useState('')
  const [nomineeAadhaarEpic, setNomineeAadhaarEpic] = useState('')
  const [nomineePan, setNomineePan] = useState('')
  const [dob, setDob] = useState('2000-01-01')
  const [gender, setGender] = useState('Male')
  const [casteCategory, setCasteCategory] = useState('General')
  const [education, setEducation] = useState('10th Pass (Matriculate)')
  const [presentAddress, setPresentAddress] = useState('')
  const [declarationAccepted, setDeclarationAccepted] = useState(false)

  // Step 3 & 4 Active Pool ID & Contribution ID
  const [activePoolId, setActivePoolId] = useState<string | null>(null)
  const [activeContributionId, setActiveContributionId] = useState<string | null>(null)
  const [activeNomineeName, setActiveNomineeName] = useState<string>('')

  // Quick upload modal for Submitted Nominations list
  const [uploadModalOpen, setUploadModalOpen] = useState(false)
  const [modalTargetPool, setModalTargetPool] = useState<SubmittedNomination | null>(null)
  const [modalTargetContributionId, setModalTargetContributionId] = useState<string | null>(null)
  const [isUploading, setIsUploading] = useState(false)

  // Fetch nomination claims & submitted pools
  const { data, isLoading, refetch } = useQuery<{
    claims: any[]
    plots: PlotRecord[]
    submitted_nominations: SubmittedNomination[]
    total_eligible_count: number
    nominated_count: number
    pending_nomination_count: number
    is_citizen: boolean
  }>({
    queryKey: ['citizen-nomination-data'],
    queryFn: async () => {
      const res = await fetch('/api/claims/nomination-form-a')
      if (!res.ok) throw new Error('Failed to load nomination data')
      return res.json()
    },
  })

  const plots = data?.plots || []
  const submittedNominations = data?.submitted_nominations || []

  // Calculate pooled acreage for selected plots in Step 1
  const selectedTotalAcres = useMemo(() => {
    let sum = 0
    for (const plotId of selectedPlotIds) {
      const p = plots.find((item) => item.plot_id === plotId)
      if (p) {
        const customShare = parseFloat(plotShareMap[plotId] || '')
        sum += !isNaN(customShare) && customShare > 0 ? customShare : p.own_share_acres
      }
    }
    return sum
  }, [plots, selectedPlotIds, plotShareMap])

  // Identify primary claim for Step 1 selection
  const selectedPrimaryClaimId = useMemo(() => {
    if (selectedPlotIds.size === 0) return null
    const firstPlotId = Array.from(selectedPlotIds)[0]
    const p = plots.find((item) => item.plot_id === firstPlotId)
    return p ? p.claim_id : null
  }, [plots, selectedPlotIds])

  // Toggle plot selection
  const handleTogglePlot = (plot: PlotRecord) => {
    const next = new Set(selectedPlotIds)
    if (next.has(plot.plot_id)) {
      next.delete(plot.plot_id)
    } else {
      next.add(plot.plot_id)
      if (!plotShareMap[plot.plot_id]) {
        setPlotShareMap((prev) => ({
          ...prev,
          [plot.plot_id]: plot.own_share_acres.toFixed(4),
        }))
      }
    }
    setSelectedPlotIds(next)
  }

  // Pre-fill from PAF Family census
  const handleSelectFamilyMember = (memberId: string) => {
    const m = initialFamilyMembers.find((item: any) => item.member_id === memberId || item.id === memberId)
    if (!m) return
    setNomineeName(m.member_name || m.name || '')
    setRelationship(m.relation || m.relationship || 'Son')
    if (m.gender) setGender(m.gender === 'F' || m.gender === 'Female' ? 'Female' : 'Male')
    if (m.pan_last4) {
      setNomineePan(`PAN••••${m.pan_last4}`)
    }
    if (m.aadhaar_last4) {
      setNomineeAadhaarEpic(`••••••••${m.aadhaar_last4}`)
    }
    toast.success(`Nominee particulars loaded from PAF Census for ${m.member_name || 'family member'}`)
  }

  // Handle relationship change with auto-fill for Self
  const handleRelationshipChange = async (val: string) => {
    setRelationship(val)
    if (val === 'Self' && citizen) {
      if (citizen.full_name) setNomineeName(citizen.full_name)
      if (citizen.pan_number) {
        setNomineePan(citizen.pan_number)
      } else {
        try {
          const res = await fetch('/api/citizen/auth/me')
          if (res.ok) {
            const json = await res.json()
            if (json?.citizen?.pan_number) {
              setNomineePan(json.citizen.pan_number)
            }
          }
        } catch {
          // User can enter PAN manually if lookup fails
        }
      }
      toast.success('Self particulars prefilled from verified Landowner profile')
    }
  }

  // Submit nomination (POST /api/claims/nomination-form-a)
  const submitNominationMutation = useMutation({
    mutationFn: async () => {
      if (!selectedPrimaryClaimId) {
        throw new Error('Please select at least one eligible plot')
      }
      if (!nomineeName.trim()) {
        throw new Error('Nominee full name is required')
      }
      const cleanPan = nomineePan.replace(/\s+/g, '').toUpperCase()
      if (!cleanPan) {
        throw new Error('Nominee PAN is required')
      }
      if (!/^[A-Z]{5}[0-9]{4}[A-Z]{1}$/.test(cleanPan)) {
        throw new Error('Nominee PAN must be a valid 10-character alphanumeric PAN (e.g. ABCDE1234F)')
      }
      if (!nomineeAadhaarEpic.trim()) {
        throw new Error('Aadhaar / EPIC identity is required')
      }
      if (!declarationAccepted) {
        throw new Error('Please accept the statutory declaration')
      }

      const payload = {
        claim_id: selectedPrimaryClaimId,
        nominee_name: nomineeName.trim(),
        relationship_with_landloser: relationship,
        nominee_pan_no: cleanPan,
        nominee_aadhaar_epic: nomineeAadhaarEpic.trim().replace(/[^a-zA-Z0-9]/g, ''),
        date_of_birth: dob,
        gender,
        caste_category: casteCategory,
        educational_qualification: education,
        present_address: presentAddress.trim(),
        nomination_share_percentage: 100,
        total_nominated_share_acres: selectedTotalAcres,
        nominated_share_acres: selectedTotalAcres,
        form_d_declaration: Boolean(declarationAccepted),
      }

      const res = await fetch('/api/claims/nomination-form-a', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })

      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Failed to submit nomination')
      return data
    },
    onSuccess: (data) => {
      toast.success('Form-A Nomination Act successfully recorded!')
      const poolId = data.pool?.pool_id || data.contribution?.pool_id
      const contribId = data.contribution?.id || null
      if (poolId) {
        setActivePoolId(poolId)
        setActiveContributionId(contribId)
        setActiveNomineeName(nomineeName)
        setWizardStep(3)
      }
      refetch()
    },
    onError: (err: any) => {
      toast.error(err.message || 'Failed to save nomination')
    },
  })

  // Attach physically signed Form-A
  const handleAttachSignedDoc = async (poolId: string, contributionId?: string, fileId?: string) => {
    if (!fileId) return
    setIsUploading(true)
    try {
      const patchRes = await fetch('/api/claims/nomination-form-a', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          pool_id: poolId,
          contribution_id: contributionId || undefined,
          signed_form_a_doc_id: fileId,
        }),
      })
      const patchData = await patchRes.json()
      if (!patchRes.ok) {
        throw new Error(patchData.error || 'Failed to attach signed Form-A')
      }

      toast.success('Physically signed Form-A successfully attached!')
      setUploadModalOpen(false)
      refetch()
    } catch (err: any) {
      toast.error(err.message || 'Attachment failed')
    } finally {
      setIsUploading(false)
    }
  }

  // Check if citizen is a nominee in any pool
  const candidatePools = submittedNominations.filter((n) => n.role_in_pool === 'NOMINEE')

  // Auto-switch to list tab if citizen is a pure nominee candidate without land holdings
  useEffect(() => {
    if (!isLoading && plots.length === 0 && candidatePools.length > 0) {
      setActiveMainTab('list')
    }
  }, [isLoading, plots.length, candidatePools.length])

  return (
    <div className="mx-auto max-w-7xl w-full px-4 py-6 sm:py-8 sm:px-6 lg:px-8 space-y-6 sm:space-y-8">
      {/* Breadcrumb Navigation */}
      <nav className="flex items-center gap-2 text-xs text-muted-foreground" aria-label="Breadcrumb">
        <Link href="/citizen" className="hover:text-foreground transition-colors flex items-center gap-1">
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>Citizen Portal</span>
        </Link>
        <ChevronRight className="h-3.5 w-3.5" />
        <span className="text-foreground font-medium">Employment Eligibility &amp; Form-A Nomination Act</span>
      </nav>

      {/* Header Banner */}
      <div className="relative overflow-hidden rounded-2xl border border-border bg-gradient-to-r from-card via-card to-muted/30 p-6 sm:p-8 shadow-xs">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-success-500/10 px-3 py-1 text-xs font-semibold text-success-600 dark:text-success-400">
                <ShieldCheck className="h-4 w-4" />
                Coal India R&amp;R Policy 2012
              </span>
              <span className="inline-flex items-center gap-1 rounded-full bg-brand-soft/10 px-2.5 py-0.5 text-xs font-medium text-brand-soft-foreground dark:text-brand-soft">
                M10 Employment Module
              </span>
              <span className="inline-flex items-center gap-1 rounded-full bg-warning-500/10 px-2.5 py-0.5 text-xs font-medium text-warning-700 dark:text-warning-300">
                2.00 Acres Requirement
              </span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-foreground">
              Form-A Nomination Act &amp; Plot Assignment
            </h1>
            <p className="max-w-2xl text-sm text-muted-foreground leading-relaxed">
              Exercise your statutory entitlement as an affected land loser to nominate a family member for permanent
              ECL employment, pool land holdings across acquired plots, and submit signed Form-A legal instruments.
            </p>
          </div>

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 shrink-0">
            <div className="rounded-xl border border-border/80 bg-background/80 p-3.5 backdrop-blur-xs text-xs space-y-1">
              <div className="flex justify-between items-center gap-4 text-muted-foreground">
                <span>
                  {plots.length > 0
                    ? 'Verified Landowner:'
                    : candidatePools.length > 0
                    ? 'Nominated Candidate:'
                    : 'Verified Citizen:'}
                </span>
                <span className="font-semibold text-foreground">{citizen.full_name}</span>
              </div>
              <div className="flex justify-between items-center gap-4 text-muted-foreground">
                <span>PAN Identity:</span>
                <span className="font-mono text-foreground font-semibold">•••• {citizen.pan_last4 || '—'}</span>
              </div>
            </div>
          </div>
        </div>

        {/* Nominee Candidate Notification Banner (Dual-Role Support) */}
        {candidatePools.length > 0 && (
          <div className="mt-6 rounded-xl border border-brand-soft-ring bg-brand-soft/80 p-4 dark:border-brand-foreground-strong dark:bg-brand-foreground-strong/40">
            <div className="flex items-start gap-3">
              <div className="rounded-lg bg-brand-soft p-2 dark:bg-brand-foreground-strong/60 shrink-0 text-brand-soft-foreground dark:text-brand-soft">
                <Briefcase className="h-5 w-5" />
              </div>
              <div className="flex-1 text-xs">
                <p className="font-bold text-brand-foreground-strong dark:text-brand-soft">
                  You are a Nominated Candidate in {candidatePools.length} Employment Application{candidatePools.length > 1 ? 's' : ''}!
                </p>
                <p className="text-xs font-medium text-brand-soft-foreground dark:text-brand mt-0.5">
                  A contributing landowner has designated your name under Statutory Form-A. You can review the details, download pre-filled Form-A, and upload your signed copy.
                </p>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => setActiveMainTab('list')}
                  className="mt-2.5 h-9 text-xs border-brand-soft-ring text-brand-soft-foreground hover:bg-brand-soft dark:hover:bg-brand-foreground-strong/50"
                >
                  <Eye className="h-3.5 w-3.5 mr-1" /> View My Candidate Nominations
                </Button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Main Tabs */}
      <Tabs value={activeMainTab} onValueChange={(val: any) => setActiveMainTab(val)} className="w-full space-y-6">
        <TabsList className="grid grid-cols-1 sm:grid-cols-2 w-full sm:w-auto lg:max-w-xl h-auto p-1.5 gap-1.5 bg-muted/60 border border-border/70 rounded-xl shadow-2xs">
          <TabsTrigger
            value="wizard"
            className="h-10 px-4 text-xs sm:text-sm font-semibold rounded-lg data-[state=active]:bg-card data-[state=active]:text-foreground data-[state=active]:shadow-xs"
          >
            <Plus className="h-4 w-4 mr-2 text-success-600 dark:text-success-400 shrink-0" />
            <span>Create Nomination Act</span>
          </TabsTrigger>
          <TabsTrigger
            value="list"
            className="h-10 px-4 text-xs sm:text-sm font-semibold rounded-lg data-[state=active]:bg-card data-[state=active]:text-foreground data-[state=active]:shadow-xs"
          >
            <FileText className="h-4 w-4 mr-2 text-info-600 dark:text-info-400 shrink-0" />
            <span>Nomination Records ({submittedNominations.length})</span>
          </TabsTrigger>
        </TabsList>

        {/* ─── TAB 1: 4-STEP WIZARD ─── */}
        <TabsContent value="wizard" className="space-y-6 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-ring">
          {/* Stepper Header */}
          <div className="rounded-2xl border border-border bg-card p-4 sm:p-6 shadow-xs">
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              {[
                { step: 1, title: 'Plot Selection', desc: 'Pool Acquired Land' },
                { step: 2, title: 'Nominee Details', desc: 'Select / Enter Candidate' },
                { step: 3, title: 'Form-A Generation', desc: 'Download Pre-filled PDF' },
                { step: 4, title: 'Physical Upload', desc: 'Signed Copy & Witnesses' },
              ].map((s) => {
                const isCurrent = wizardStep === s.step
                const isDone = wizardStep > s.step
                return (
                  <div
                    key={s.step}
                    onClick={() => {
                      if (s.step < wizardStep) setWizardStep(s.step as any)
                    }}
                    className={cn(
                      'flex items-center gap-3 rounded-xl border p-3.5 transition-all',
                      s.step < wizardStep && 'cursor-pointer hover:border-foreground/40',
                      isCurrent
                        ? 'border-success-600 bg-success-500/10 shadow-xs ring-1 ring-success'
                        : isDone
                        ? 'border-border bg-muted/30'
                        : 'border-border/60 bg-card opacity-60'
                    )}
                  >
                    <div
                      className={cn(
                        'flex h-9 w-8 items-center justify-center rounded-lg text-xs font-bold shrink-0',
                        isCurrent
                          ? 'bg-success-solid text-white'
                          : isDone
                          ? 'bg-success-500/20 text-success-600'
                          : 'bg-muted text-muted-foreground'
                      )}
                    >
                      {isDone ? <Check className="h-4 w-4" /> : s.step}
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs font-bold truncate text-foreground">{s.title}</p>
                      <p className="text-xs text-muted-foreground truncate">{s.desc}</p>
                    </div>
                  </div>
                )
              })}
            </div>
          </div>

          {/* ════ STEP 1: Plot & Acreage Selection ════ */}
          {wizardStep === 1 && (
            <div className="rounded-2xl border border-border bg-card p-6 shadow-xs space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-border">
                <div>
                  <h3 className="text-lg font-bold text-foreground flex items-center gap-2">
                    <Landmark className="h-5 w-5 text-success-600" />
                    Step 1: Select Eligible Plots &amp; Pool Acreage
                  </h3>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    Select your acquired land parcels where monetary compensation in-lieu was not opted.
                  </p>
                </div>

                {/* Acreage Meter */}
                <div className="rounded-xl border border-success-300/80 bg-success-50/60 p-3 dark:border-success-800/80 dark:bg-success-950/40 text-xs shrink-0 min-w-[240px]">
                  <div className="flex justify-between items-center mb-1">
                    <span className="text-muted-foreground font-medium">Selected Acreage:</span>
                    <span className="font-mono font-bold text-foreground">
                      {formatNumber(selectedTotalAcres, 4)} / 2.0000 Ac
                    </span>
                  </div>
                  <Progress
                    value={Math.min(100, (selectedTotalAcres / 2.0) * 100)}
                    className="h-2"
                  />
                  <div className="flex justify-between text-xs mt-1 text-muted-foreground">
                    <span>
                      {selectedTotalAcres >= 2.0 ? (
                        <span className="text-success-600 font-semibold flex items-center gap-1">
                          <CheckCircle2 className="h-3 w-3" /> 2.00-Acre Gate Met
                        </span>
                      ) : (
                        <span>Short by {formatNumber(Math.max(0, 2.0 - selectedTotalAcres), 4)} Ac</span>
                      )}
                    </span>
                    <span>{((selectedTotalAcres / 2.0) * 100).toFixed(0)}%</span>
                  </div>
                </div>
              </div>

              {isLoading ? (
                <div className="py-12 flex flex-col items-center justify-center gap-2">
                  <Loader2 className="h-9 w-8 animate-spin text-success-600" />
                  <p className="text-xs text-muted-foreground">Loading your eligible land acquisition plots...</p>
                </div>
              ) : plots.length === 0 ? (
                <div className="rounded-xl border border-dashed border-border p-8 text-center space-y-2">
                  <AlertCircle className="mx-auto h-9 w-8 text-warning-500" />
                  <p className="text-sm font-semibold text-foreground">No Eligible Plots Available for Nomination</p>
                  <p className="text-xs text-muted-foreground max-w-md mx-auto">
                    To be eligible for Form-A nomination, plots must have approved Form-I claims, completed possession,
                    generated Form-III certificates, and must NOT have opted for monetary cash in lieu.
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                    {plots.map((plot) => {
                      const isSelected = selectedPlotIds.has(plot.plot_id)
                      const isAlreadyNominated = !!plot.nominee_info

                      return (
                        <div
                          key={plot.plot_id}
                          onClick={() => !isAlreadyNominated && handleTogglePlot(plot)}
                          className={cn(
                            'relative rounded-xl border p-4 transition-all text-xs space-y-3',
                            isAlreadyNominated
                              ? 'border-border bg-muted/30 opacity-70 cursor-not-allowed'
                              : isSelected
                              ? 'border-success-600 bg-success-500/10 shadow-xs cursor-pointer'
                              : 'border-border bg-card hover:border-success-400 cursor-pointer'
                          )}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <span className="font-mono font-bold text-sm text-foreground">
                                {formatPlotHumanReadable({ plotNumber: plot.plot_number })}
                              </span>
                              <p className="text-muted-foreground text-xs mt-0.5">
                                {formatMouzaWithJl(plot.mouza, (plot as any).jl_no)} · {formatKhatianHumanReadable({ khatianNo: plot.khatian_no })}
                              </p>
                            </div>
                            <input
                              type="checkbox"
                              checked={isSelected}
                              disabled={isAlreadyNominated}
                              onChange={() => !isAlreadyNominated && handleTogglePlot(plot)}
                              className="h-4 w-4 rounded border-border text-success-600 focus:ring-success"
                            />
                          </div>

                          <div className="flex items-center justify-between text-xs pt-1 border-t border-border/50">
                            <span className="text-muted-foreground">Available Share:</span>
                            <span className="font-mono font-semibold text-foreground">
                              {formatNumber(plot.own_share_acres, 4)} Acres
                            </span>
                          </div>

                          {isAlreadyNominated ? (
                            <Badge variant="outline" className="w-full justify-center text-xs bg-warning-500/10 text-warning-700 border-warning-300">
                              Already Nominated: {plot.nominee_info?.nominee_name}
                            </Badge>
                          ) : isSelected ? (
                            <div className="space-y-1" onClick={(e) => e.stopPropagation()}>
                              <Label className="text-xs text-muted-foreground">Nominated Area Share (Acres):</Label>
                              <Input
                                type="number"
                                step="0.0001"
                                max={plot.own_share_acres}
                                min="0.0001"
                                value={plotShareMap[plot.plot_id] || plot.own_share_acres.toFixed(4)}
                                onChange={(e) => {
                                  setPlotShareMap({
                                    ...plotShareMap,
                                    [plot.plot_id]: e.target.value,
                                  })
                                }}
                                className="h-9 text-xs font-mono"
                              />
                            </div>
                          ) : null}
                        </div>
                      )
                    })}
                  </div>
                </div>
              )}

              {/* Step 1 Actions */}
              <div className="flex items-center justify-between pt-4 border-t border-border">
                <Button variant="ghost" size="sm" asChild>
                  <Link href="/citizen">
                    <ArrowLeft className="h-4 w-4 mr-1.5" /> Return to Dashboard
                  </Link>
                </Button>
                <Button
                  size="sm"
                  variant="success"
                  disabled={selectedPlotIds.size === 0}
                  onClick={() => setWizardStep(2)}
                  className="gap-1.5"
                >
                  Continue to Nominee Details <ArrowRight className="h-4 w-4" />
                </Button>
              </div>
            </div>
          )}

          {/* ════ STEP 2: Candidate / Nominee Selection ════ */}
          {wizardStep === 2 && (
            <div className="rounded-2xl border border-border bg-card p-6 shadow-xs space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-border">
                <div>
                  <h3 className="text-lg font-bold text-foreground flex items-center gap-2">
                    <Users className="h-5 w-5 text-success-600" />
                    Step 2: Candidate &amp; Nominee Particulars
                  </h3>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    Select a dependent from your verified PAF Census roster or enter details manually.
                  </p>
                </div>
                <div className="text-xs text-muted-foreground">
                  Selected Pooling: <strong className="font-mono text-foreground">{formatNumber(selectedTotalAcres, 4)} Ac</strong>
                </div>
              </div>

              {/* Fast selector from PAF Census */}
              {initialFamilyMembers.length > 0 && (
                <div className="rounded-xl border border-brand-soft bg-brand-soft/50 p-4 dark:border-brand-foreground-strong dark:bg-brand-foreground-strong/20 space-y-2">
                  <div className="flex items-center justify-between">
                    <p className="text-xs font-bold text-brand-foreground-strong dark:text-brand-soft flex items-center gap-1.5">
                      <Sparkles className="h-4 w-4 text-brand" />
                      Quick Fill from PAF Family Census ({initialFamilyMembers.length} Members Registered):
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2 pt-1">
                    {initialFamilyMembers.map((m: any) => (
                      <Button
                        key={m.member_id || m.id}
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => handleSelectFamilyMember(m.member_id || m.id)}
                        className="h-9 text-xs bg-background/80 hover:bg-brand-soft border-brand-soft-ring dark:border-brand-foreground-strong"
                      >
                        {m.member_name || m.name} ({m.relation || m.relationship || 'Dependent'})
                      </Button>
                    ))}
                  </div>
                </div>
              )}

              {/* Form fields */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 text-xs">
                <div className="space-y-1.5">
                  <Label className="text-xs font-medium">Nominee Full Name *</Label>
                  <Input
                    placeholder="Full legal name as per Aadhaar"
                    value={nomineeName}
                    onChange={(e) => setNomineeName(e.target.value)}
                    className="h-9"
                  />
                </div>

                <div className="space-y-1.5">
                  <Label className="text-xs font-medium">Relationship to Land Loser *</Label>
                  <Select value={relationship} onValueChange={handleRelationshipChange}>
                    <SelectTrigger className="h-9 text-xs">
                      <SelectValue placeholder="Select Relationship" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="Son">Son</SelectItem>
                      <SelectItem value="Daughter">Daughter</SelectItem>
                      <SelectItem value="Wife">Wife</SelectItem>
                      <SelectItem value="Husband">Husband</SelectItem>
                      <SelectItem value="Brother">Brother</SelectItem>
                      <SelectItem value="Grandson">Grandson</SelectItem>
                      <SelectItem value="Self">Self (Landowner)</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <Label className="text-xs font-medium">Nominee PAN *</Label>
                  <Input
                    placeholder="e.g. ABCDE1234F"
                    value={nomineePan}
                    maxLength={10}
                    onChange={(e) => setNomineePan(e.target.value.replace(/\s+/g, '').toUpperCase())}
                    className="h-9 font-mono uppercase"
                    required
                  />
                </div>

                <div className="space-y-1.5">
                  <Label className="text-xs font-medium">Nominee Aadhaar / EPIC Number *</Label>
                  <Input
                    placeholder="12-digit Aadhaar or Voter ID"
                    value={nomineeAadhaarEpic}
                    onChange={(e) => setNomineeAadhaarEpic(e.target.value)}
                    className="h-9"
                    required
                  />
                </div>

                <div className="space-y-1.5">
                  <Label className="text-xs font-medium">Date of Birth (Statutory Age: 18-35) *</Label>
                  <Input
                    type="date"
                    value={dob}
                    onChange={(e) => setDob(e.target.value)}
                    className="h-9"
                  />
                </div>

                <div className="space-y-1.5">
                  <Label className="text-xs font-medium">Gender *</Label>
                  <Select value={gender} onValueChange={setGender}>
                    <SelectTrigger className="h-9 text-xs">
                      <SelectValue placeholder="Select Gender" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="Male">Male</SelectItem>
                      <SelectItem value="Female">Female</SelectItem>
                      <SelectItem value="Transgender">Transgender</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <Label className="text-xs font-medium">Caste Category *</Label>
                  <Select value={casteCategory} onValueChange={setCasteCategory}>
                    <SelectTrigger className="h-9 text-xs">
                      <SelectValue placeholder="Select Caste" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="General">General</SelectItem>
                      <SelectItem value="SC">Scheduled Caste (SC)</SelectItem>
                      <SelectItem value="ST">Scheduled Tribe (ST)</SelectItem>
                      <SelectItem value="OBC">Other Backward Class (OBC)</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <Label className="text-xs font-medium">Educational Qualification *</Label>
                  <Select value={education} onValueChange={setEducation}>
                    <SelectTrigger className="h-9 text-xs">
                      <SelectValue placeholder="Select Education" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="Below 8th">Below 8th Pass</SelectItem>
                      <SelectItem value="8th Pass">8th Standard Pass</SelectItem>
                      <SelectItem value="10th Pass (Matriculate)">10th Pass (Matriculate)</SelectItem>
                      <SelectItem value="12th Pass (Higher Secondary)">12th Pass (Higher Secondary)</SelectItem>
                      <SelectItem value="ITI / Diploma">ITI / Diploma Holder</SelectItem>
                      <SelectItem value="Graduate / Higher">Graduate / Post-Graduate</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1.5 sm:col-span-2 lg:col-span-1">
                  <Label className="text-xs font-medium">Present Residential Address *</Label>
                  <Input
                    placeholder="Village, Post Office, Police Station, District"
                    value={presentAddress}
                    onChange={(e) => setPresentAddress(e.target.value)}
                    className="h-9"
                  />
                </div>
              </div>

              {/* Statutory Declaration Checkbox */}
              <div className="rounded-xl border border-border/80 bg-muted/20 p-4 space-y-2 text-xs">
                <div className="flex items-start gap-2.5">
                  <input
                    type="checkbox"
                    id="declaration"
                    checked={declarationAccepted}
                    onChange={(e) => setDeclarationAccepted(e.target.checked)}
                    className="h-4 w-4 mt-0.5 rounded border-border text-success-600 focus:ring-success-500"
                  />
                  <Label htmlFor="declaration" className="text-muted-foreground leading-relaxed cursor-pointer">
                    I, <strong>{citizen.full_name}</strong>, hereby solemnly declare that the land particulars
                    pooled ({formatNumber(selectedTotalAcres, 4)} Acres) have been acquired by Eastern Coalfields
                    Limited, and I freely designate <strong>{nomineeName || '[Nominee Name]'}</strong> as my official
                    nominee under Statutory Form-A. I confirm no other family member has obtained employment against
                    this specific pooled acreage.
                  </Label>
                </div>
              </div>

              {/* Step 2 Actions */}
              <div className="flex items-center justify-between pt-4 border-t border-border">
                <Button variant="ghost" size="sm" onClick={() => setWizardStep(1)}>
                  <ArrowLeft className="h-4 w-4 mr-1.5" /> Back to Plots
                </Button>
                <Button
                  size="sm"
                  variant="success"
                  disabled={
                    submitNominationMutation.isPending ||
                    !nomineeName.trim() ||
                    !nomineePan.trim() ||
                    !declarationAccepted
                  }
                  onClick={() => submitNominationMutation.mutate()}
                  className="gap-1.5"
                >
                  {submitNominationMutation.isPending ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <FileCheck className="h-4 w-4" />
                  )}
                  Save Nomination &amp; Generate Form-A
                </Button>
              </div>
            </div>
          )}

          {/* ════ STEP 3: Generate / Download Pre-filled Form-A ════ */}
          {wizardStep === 3 && (
            <div className="rounded-2xl border border-border bg-card p-6 shadow-xs space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-border">
                <div>
                  <h3 className="text-lg font-bold text-foreground flex items-center gap-2">
                    <FileDown className="h-5 w-5 text-success-600" />
                    Step 3: Download Pre-filled Statutory Form-A
                  </h3>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    Your nomination pool is registered. Download the official pre-filled document for physical signatures.
                  </p>
                </div>
                <Badge variant="outline" className="border-success-300 text-success-700 dark:border-success-700 dark:text-success-300">
                  Pool ID: {activePoolId?.slice(0, 8)}…
                </Badge>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                {/* Document Information Card */}
                <div className="rounded-xl border border-border/80 bg-muted/10 p-5 space-y-4 text-xs">
                  <h4 className="font-bold text-foreground flex items-center gap-2">
                    <FileText className="h-4 w-4 text-success-600" />
                    Pre-filled Document Particulars
                  </h4>

                  <div className="space-y-2 border-t border-border/50 pt-3">
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Colliery / Project:</span>
                      <span className="font-semibold text-foreground">Madhaipur OCP / Kunustoria Area</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Landowner (Contributor):</span>
                      <span className="font-semibold text-foreground">{citizen.full_name}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Nominated Candidate:</span>
                      <span className="font-semibold text-foreground">{activeNomineeName || nomineeName}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Relationship:</span>
                      <span className="font-semibold text-foreground">{relationship}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Total Pooled Acreage:</span>
                      <span className="font-mono font-bold text-success-600">
                        {formatNumber(selectedTotalAcres, 4)} Acres
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-muted-foreground">Threshold Status:</span>
                      <Badge variant="outline" className="text-xs bg-success-500/10 text-success-600 border-success-300">
                        {selectedTotalAcres >= 2.0 ? '2.00 Acres Met' : 'Pooling Under Threshold'}
                      </Badge>
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-3 pt-3">
                    <Button
                      asChild
                      variant="success"
                      size="sm"
                      className="gap-2 text-xs"
                    >
                      <a
                        href={`/api/claims/nomination-form-a/download?pool_id=${activePoolId}${activeContributionId ? `&contribution_id=${activeContributionId}` : ''}&format=pdf`}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        <Download className="h-4 w-4" /> Download Form-A (PDF)
                      </a>
                    </Button>
                  </div>
                </div>

                {/* Statutory Instructions */}
                <div className="rounded-xl border border-warning-200 bg-warning-50/60 p-5 dark:border-warning-800 dark:bg-warning-950/20 space-y-3 text-xs">
                  <h4 className="font-bold text-warning-900 dark:text-warning-200 flex items-center gap-2">
                    <Info className="h-4 w-4 text-warning-600" />
                    Statutory Physical Execution Instructions
                  </h4>
                  <ol className="list-decimal list-inside space-y-2 text-warning-800/90 dark:text-warning-300/90 leading-relaxed">
                    <li>Print the pre-filled Form-A on legal/A4 paper.</li>
                    <li>Affix a recent passport-sized photograph of the nominee in the designated box.</li>
                    <li>Obtain physical signature / left thumb impression (LTI) of the Landowner(s).</li>
                    <li>Obtain candidate signature / LTI.</li>
                    <li>Obtain signatures of two local village / colliery witnesses with address.</li>
                    <li>Scan or photograph the fully executed document and proceed to Step 4.</li>
                  </ol>
                </div>
              </div>

              {/* Step 3 Actions */}
              <div className="flex items-center justify-between pt-4 border-t border-border">
                <Button variant="ghost" size="sm" onClick={() => setWizardStep(2)}>
                  <ArrowLeft className="h-4 w-4 mr-1.5" /> Back to Edit Particulars
                </Button>
                <Button
                  size="sm"
                  variant="success"
                  onClick={() => setWizardStep(4)}
                  className="gap-1.5"
                >
                  Proceed to Upload Signed Copy <ArrowRight className="h-4 w-4" />
                </Button>
              </div>
            </div>
          )}

          {/* ════ STEP 4: Upload Physically Signed Form-A ════ */}
          {wizardStep === 4 && (
            <div className="rounded-2xl border border-border bg-card p-6 shadow-xs space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-border">
                <div>
                  <h3 className="text-lg font-bold text-foreground flex items-center gap-2">
                    <UploadCloud className="h-5 w-5 text-success-600" />
                    Step 4: Upload Physically Signed Form-A
                  </h3>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    Attach the scanned deed signed by Landowner, Nominee, and 2 Witnesses using the official uploader.
                  </p>
                </div>
                <Badge variant="outline" className="border-success-300 text-success-700 dark:border-success-700 dark:text-success-300">
                  Pool ID: {activePoolId?.slice(0, 8)}…
                </Badge>
              </div>

              {/* Enterprise FileUploader */}
              <div className="space-y-4">
                <FileUploader
                  module="EMPLOYMENT_APPLICATION"
                  entity_type={CHECKABLE_ENTITY_TYPES.NOMINEE_POOL}
                  entity_id={activePoolId || undefined}
                  tag="signed_form_a"
                  accept=".pdf,.png,.jpg,.jpeg"
                  maxSizeMb={10}
                  label="Statutory Signed Form-A Deed"
                  onUploadComplete={async (fileIds) => {
                    if (fileIds && fileIds.length > 0 && activePoolId) {
                      await handleAttachSignedDoc(activePoolId, activeContributionId || undefined, fileIds[0])
                    }
                  }}
                />
              </div>

              {/* Step 4 Actions */}
              <div className="flex items-center justify-between pt-4 border-t border-border">
                <Button variant="ghost" size="sm" onClick={() => setWizardStep(3)}>
                  <ArrowLeft className="h-4 w-4 mr-1.5" /> Back to Document Download
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => setActiveMainTab('list')}
                >
                  View All Nomination Records <ChevronRight className="h-4 w-4 ml-1" />
                </Button>
              </div>
            </div>
          )}
        </TabsContent>

        {/* ─── TAB 2: SUBMITTED NOMINATIONS LIST ─── */}
        <TabsContent value="list" className="space-y-6 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-ring">
          <div className="rounded-2xl border border-border bg-card p-6 shadow-xs space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-border">
              <div>
                <h3 className="text-lg font-bold text-foreground flex items-center gap-2">
                  <FileText className="h-5 w-5 text-success-600" />
                  Registered Form-A Nomination Acts ({submittedNominations.length})
                </h3>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Track status, download pre-filled copies, and attach physically signed instruments.
                </p>
              </div>
              <Button
                size="sm"
                variant="success"
                onClick={() => {
                  setActiveMainTab('wizard')
                  setWizardStep(1)
                }}
                className="gap-1.5 text-xs"
              >
                <Plus className="h-3.5 w-3.5" /> New Nomination Act
              </Button>
            </div>

            {submittedNominations.length === 0 ? (
              <div className="rounded-xl border border-dashed border-border p-12 text-center space-y-3">
                <Briefcase className="mx-auto h-10 w-10 text-muted-foreground/40" />
                <h4 className="text-base font-semibold text-foreground">No Form-A Nominations Registered Yet</h4>
                <p className="text-xs text-muted-foreground max-w-sm mx-auto">
                  Select eligible acquired plots in Step 1 to designate your first land loser employment nominee.
                </p>
                <Button
                  size="sm"
                  variant="success"
                  onClick={() => {
                    setActiveMainTab('wizard')
                    setWizardStep(1)
                  }}
                  className="text-xs mt-2"
                >
                  Start Form-A Nomination
                </Button>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {submittedNominations.map((nom) => {
                  const isNomineeRole = nom.role_in_pool === 'NOMINEE'
                  const myContribs = (nom.contributions ?? []).filter((c) => c.is_my_contribution)
                  const myContrib = myContribs[0]
                  const otherContribs = (nom.contributions ?? []).filter((c) => !c.is_my_contribution)
                  const myShareAcres = myContribs.reduce((sum, c) => sum + Number(c.share_acres || 0), 0)
                  const otherSharesTotal = otherContribs.reduce((sum, c) => sum + Number(c.share_acres || 0), 0)
                  const hasOtherSharers = otherContribs.length > 0

                  return (
                    <div
                      key={nom.id}
                      className="rounded-xl border border-border bg-card p-5 space-y-4 text-xs shadow-2xs hover:border-border/80 transition-all"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="font-bold text-sm text-foreground">{nom.nominee_name}</span>
                            <Badge variant="outline" className="text-xs">
                              {nom.relationship_with_landloser}
                            </Badge>
                            {isNomineeRole ? (
                              <Badge className="text-xs bg-brand text-white">
                                You are Nominee
                              </Badge>
                            ) : (
                              <Badge variant="outline" className="text-xs bg-success-500/10 text-success-700 border-success-300 dark:text-success-400">
                                Your Share: {formatNumber(myShareAcres > 0 ? myShareAcres : nom.pooled_acreage, 4)} Ac
                              </Badge>
                            )}
                          </div>
                          <p className="text-muted-foreground text-xs mt-0.5">
                            Landowner: {nom.claimant_name} · Claim: {nom.claim_code}
                          </p>
                        </div>

                        <Badge
                          variant="outline"
                          className={cn(
                            'text-xs font-semibold',
                            nom.apply_button_unlocked
                              ? 'bg-success-500/10 text-success-600 border-success-300'
                              : 'bg-warning-500/10 text-warning-700 border-warning-300'
                          )}
                        >
                          {formatNumber(nom.pooled_acreage, 4)} Ac
                        </Badge>
                      </div>

                      {/* Content Area: DPDP Privacy Partitioning */}
                      {isNomineeRole ? (
                        /* Candidate View: full breakdown of all contributing landowners with their names, acreages, and deeds */
                        nom.contributions && nom.contributions.length > 1 ? (
                          <div className="space-y-2 border-t border-b border-border/50 py-2.5">
                            <div className="flex items-center justify-between text-xs text-muted-foreground">
                              <span className="font-semibold text-foreground">Contributing Landowners ({nom.contributions.length}):</span>
                              <span>Total: {formatNumber(nom.pooled_acreage, 4)} Ac</span>
                            </div>
                            <div className="space-y-1.5">
                              {nom.contributions.map((c) => (
                                <div
                                  key={c.id}
                                  className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-2 rounded-lg bg-muted/30 border border-border/50 text-xs"
                                >
                                  <div className="flex items-center gap-1.5">
                                    <span className="font-semibold text-foreground">{c.owner_name}</span>
                                    <Badge variant="outline" className="text-xs py-0 px-1.5">
                                      {formatNumber(c.share_acres, 4)} Ac
                                    </Badge>
                                  </div>
                                  <div className="flex items-center gap-2">
                                    {c.signed_form_a_doc_id ? (
                                      <Badge variant="outline" className="text-xs text-success-600 border-success-300 bg-success-50/50 dark:bg-success-950/20 flex items-center gap-1">
                                        <CheckCircle2 className="h-3 w-3" /> Signed
                                      </Badge>
                                    ) : (
                                      <Badge variant="outline" className="text-xs text-warning-600 border-warning-300 bg-warning-50/50 dark:bg-warning-950/20 flex items-center gap-1">
                                        <Clock className="h-3 w-3" /> Pending
                                      </Badge>
                                    )}
                                    <Button
                                      asChild
                                      variant="ghost"
                                      size="sm"
                                      className="h-6 px-1.5 text-xs gap-1 hover:text-success-600"
                                    >
                                      <a
                                        href={`/api/claims/nomination-form-a/download?pool_id=${nom.id}&contribution_id=${c.id}&format=pdf`}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        title={`Download Form-A for ${c.owner_name}`}
                                      >
                                        <Download className="h-3 w-3" /> Deed
                                      </a>
                                    </Button>
                                    <Button
                                      variant="outline"
                                      size="sm"
                                      className="h-6 px-1.5 text-xs gap-1 border-success-500/50 text-success-600 hover:bg-success-50 dark:hover:bg-success-950/40"
                                      onClick={() => {
                                        setModalTargetPool(nom)
                                        setModalTargetContributionId(c.id)
                                        setUploadModalOpen(true)
                                      }}
                                    >
                                      <UploadCloud className="h-3 w-3" /> {c.signed_form_a_doc_id ? 'Replace' : 'Upload'}
                                    </Button>
                                  </div>
                                </div>
                              ))}
                            </div>
                          </div>
                        ) : (
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 border-t border-b border-border/50 py-2.5">
                            <div>
                              <p className="text-xs text-muted-foreground">Plots Included:</p>
                              <p className="font-semibold text-foreground truncate">{nom.plot_numbers || 'N/A'}</p>
                            </div>
                            <div>
                              <p className="text-xs text-muted-foreground">Signed Form-A Status:</p>
                              {nom.signed_form_a_doc_id ? (
                                <span className="text-success-600 font-semibold flex items-center gap-1">
                                  <CheckCircle2 className="h-3.5 w-3.5" /> Attached
                                </span>
                              ) : (
                                <span className="text-warning-600 font-semibold flex items-center gap-1">
                                  <Clock className="h-3.5 w-3.5" /> Pending Upload
                                </span>
                              )}
                            </div>
                          </div>
                        )
                      ) : (
                        /* Landowner View (nom.role_in_pool !== 'NOMINEE'): Only own share details and aggregated co-sharer summary */
                        hasOtherSharers ? (
                          <div className="space-y-2 border-t border-b border-border/50 py-2.5">
                            {/* Prominently show Landowner's own share */}
                            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 p-2.5 rounded-lg bg-success-50/60 dark:bg-success-950/30 border border-success-200/80 dark:border-success-800/80 text-xs">
                              <div className="space-y-0.5">
                                <div className="flex items-center gap-1.5">
                                  <span className="font-semibold text-foreground">Your Contributed Share:</span>
                                  <Badge className="text-xs font-mono bg-success-solid text-white font-bold py-0 px-1.5">
                                    {formatNumber(myShareAcres > 0 ? myShareAcres : nom.pooled_acreage, 4)} Ac
                                  </Badge>
                                </div>
                                <p className="text-xs text-muted-foreground">
                                  Owner: {myContrib?.owner_name || citizen.full_name} · Claim: {myContrib?.claim_code || nom.claim_code.split(' ')[0]}
                                </p>
                              </div>

                              <div className="flex items-center gap-2">
                                {nom.my_signed_form_a_doc_id || myContrib?.signed_form_a_doc_id ? (
                                  <Badge variant="outline" className="text-xs text-success-600 border-success-300 bg-success-50/50 dark:bg-success-950/20 flex items-center gap-1">
                                    <CheckCircle2 className="h-3 w-3" /> Signed
                                  </Badge>
                                ) : (
                                  <Badge variant="outline" className="text-xs text-warning-600 border-warning-300 bg-warning-50/50 dark:bg-warning-950/20 flex items-center gap-1">
                                    <Clock className="h-3 w-3" /> Pending
                                  </Badge>
                                )}
                                <Button
                                  asChild
                                  variant="ghost"
                                  size="sm"
                                  className="h-6 px-1.5 text-xs gap-1 hover:text-success-600"
                                >
                                  <a
                                    href={`/api/claims/nomination-form-a/download?pool_id=${nom.id}${nom.my_contribution_id ? `&contribution_id=${nom.my_contribution_id}` : ''}&format=pdf`}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    title="Download Your Form-A Deed"
                                  >
                                    <Download className="h-3 w-3" /> Deed
                                  </a>
                                </Button>
                                <Button
                                  variant="outline"
                                  size="sm"
                                  className="h-6 px-1.5 text-xs gap-1 border-success-500/50 text-success-600 hover:bg-success-50 dark:hover:bg-success-950/40"
                                  onClick={() => {
                                    setModalTargetPool(nom)
                                    setModalTargetContributionId(nom.my_contribution_id || myContrib?.id || null)
                                    setUploadModalOpen(true)
                                  }}
                                >
                                  <UploadCloud className="h-3 w-3" /> {(nom.my_signed_form_a_doc_id || myContrib?.signed_form_a_doc_id) ? 'Replace' : 'Upload'}
                                </Button>
                              </div>
                            </div>

                            {/* Aggregated Other Co-Sharers Summary without leaking private names or deeds */}
                            <div className="flex items-center justify-between p-2 rounded-lg bg-muted/40 border border-border/50 text-xs">
                              <span className="text-muted-foreground">
                                Other Co-Sharer Contributions:
                              </span>
                              <div className="flex items-center gap-1.5 font-medium">
                                <span className="font-mono font-semibold text-foreground">
                                  {formatNumber(otherSharesTotal, 4)} Ac
                                </span>
                                <span className="text-muted-foreground text-xs">
                                  ({otherContribs.length} co-sharer{otherContribs.length > 1 ? 's' : ''})
                                </span>
                              </div>
                            </div>
                          </div>
                        ) : (
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 border-t border-b border-border/50 py-2.5">
                            <div>
                              <p className="text-xs text-muted-foreground">Plots Included:</p>
                              <p className="font-semibold text-foreground truncate">{nom.plot_numbers || 'N/A'}</p>
                            </div>
                            <div>
                              <p className="text-xs text-muted-foreground">Signed Form-A Status:</p>
                              {nom.my_signed_form_a_doc_id || nom.signed_form_a_doc_id ? (
                                <span className="text-success-600 font-semibold flex items-center gap-1">
                                  <CheckCircle2 className="h-3.5 w-3.5" /> Attached
                                </span>
                              ) : (
                                <span className="text-warning-600 font-semibold flex items-center gap-1">
                                  <Clock className="h-3.5 w-3.5" /> Pending Upload
                                </span>
                              )}
                            </div>
                          </div>
                        )
                      )}

                      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                        <Button
                          asChild
                          variant="outline"
                          size="sm"
                          className="h-9 text-xs gap-1.5"
                        >
                          <a
                            href={`/api/claims/nomination-form-a/download?pool_id=${nom.id}${nom.my_contribution_id ? `&contribution_id=${nom.my_contribution_id}` : ''}&format=pdf`}
                            target="_blank"
                            rel="noopener noreferrer"
                          >
                            <Download className="h-3.5 w-3.5" /> {isNomineeRole ? 'Download Form-A (PDF)' : (hasOtherSharers && nom.my_contribution_id ? 'My Pre-filled Form-A' : 'Pre-filled Form-A')}
                          </a>
                        </Button>

                        <Button
                          size="sm"
                          onClick={() => {
                            setModalTargetPool(nom)
                            setModalTargetContributionId(
                              nom.my_contribution_id || (nom.contributions && nom.contributions.length === 1 ? nom.contributions[0].id : null)
                            )
                            setUploadModalOpen(true)
                          }}
                          className="h-9 text-xs gap-1.5"
                          variant="success"
                        >
                          <UploadCloud className="h-3.5 w-3.5" />
                          {(nom.my_signed_form_a_doc_id || nom.signed_form_a_doc_id) ? 'Replace Signed Copy' : 'Upload Signed Copy'}
                        </Button>
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        </TabsContent>
      </Tabs>

      {/* Quick Upload Modal for List View */}
      <Dialog open={uploadModalOpen} onOpenChange={setUploadModalOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <UploadCloud className="h-5 w-5 text-success-600" />
              Upload Physically Signed Form-A
            </DialogTitle>
            <DialogDescription className="text-xs">
              Attach the scanned copy signed by Landowner, Nominee ({modalTargetPool?.nominee_name}), and 2 Witnesses.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-3 text-xs">
            {modalTargetPool?.contributions && modalTargetPool.contributions.length > 1 && modalTargetPool.role_in_pool === 'NOMINEE' && (
              <div className="space-y-1.5">
                <Label className="text-xs text-muted-foreground font-medium">Select Contributing Share Deed:</Label>
                <Select
                  value={modalTargetContributionId || ''}
                  onValueChange={(val) => setModalTargetContributionId(val)}
                >
                  <SelectTrigger className="h-9 text-xs">
                    <SelectValue placeholder="Select contributing landowner share" />
                  </SelectTrigger>
                  <SelectContent>
                    {modalTargetPool.contributions.map((c) => (
                      <SelectItem key={c.id} value={c.id} className="text-xs">
                        {c.owner_name} ({formatNumber(c.share_acres, 4)} Ac)
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}

            {modalTargetPool && (
              <FileUploader
                key={`${modalTargetPool.id}-${modalTargetContributionId || 'pool'}`}
                module="EMPLOYMENT_APPLICATION"
                entity_type={CHECKABLE_ENTITY_TYPES.NOMINEE_POOL_CONTRIBUTION}
                entity_id={modalTargetContributionId || modalTargetPool.id}
                tag="signed_form_a"
                accept=".pdf,.png,.jpg,.jpeg"
                maxSizeMb={10}
                compact={true}
                label="Signed Form-A Document"
                onUploadComplete={async (fileIds) => {
                  if (fileIds && fileIds.length > 0 && modalTargetPool) {
                    await handleAttachSignedDoc(
                      modalTargetPool.id,
                      modalTargetContributionId || undefined,
                      fileIds[0]
                    )
                  }
                }}
              />
            )}
          </div>

          <DialogFooter className="gap-2 sm:gap-0">
            <Button variant="outline" size="sm" onClick={() => setUploadModalOpen(false)}>
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
