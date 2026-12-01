'use client'

import React, { useEffect, useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import {
  Landmark, FileText, ShieldCheck, Loader2, Sprout,
  Plus, ChevronRight, AlertCircle, CheckCircle2, Clock, HelpCircle,
  Briefcase, Users, BarChart3, ArrowRight, ArrowLeft, Info, User, MapPin,
  FilePlus2, BookOpen, Phone, RefreshCw, Star, Eye, Pencil, UploadCloud,
  PenTool, Search, X, Sparkles, ExternalLink
} from 'lucide-react'
import { Button } from '@/shared/components/ui/button'
import { Badge } from '@/shared/components/ui/badge'
import { Input } from '@/shared/components/ui/input'
import { Label } from '@/shared/components/ui/label'
import { Dialog, DialogContent, DialogTitle } from '@/shared/components/ui/dialog'
import { toast } from 'sonner'
import { cn } from '@/lib/utils'
import { useQuery } from '@tanstack/react-query'
import { FormIWizardView } from '@/shared/components/coalrr/views/FormIWizardView'
import {
  DataTable,
  SectionCard,
  DocumentWorkspaceModal,
} from '@/shared/components/coalrr'
import type { Column } from '@/shared/components/coalrr'
import type { Claim } from '@/shared/components/coalrr/claims/ClaimTypes'
import { fetchClaims } from '@/shared/components/coalrr/claims/ClaimTypes'
import { ClaimStatusBadge } from '@/shared/components/coalrr/claims/ClaimStatusBadge'
import { FormIUploadWorkspaceModal } from '@/shared/components/coalrr/claims/FormIUploadWorkspaceModal'
import { FormISubmissionSuccessDialog } from '@/shared/components/coalrr/claims/FormISubmissionSuccessDialog'
import {
  CitizenPaymentProgressDialog,
  PaymentStatusBadge,
  type CitizenPaymentStatus,
  type CitizenDisbursementStatus,
} from './components/CitizenPaymentProgressDialog'
import { useAppTranslation } from '@/localization/hooks/useAppTranslation'
import { citizenConfig } from '@/core/config/citizen.config'
import { WORKFLOW_STAGE, dbValueToWorkflowStage } from '@/core/config/workflow-stages'
import { NomineeDashboardView } from './components/NomineeDashboardView'
import { CitizenDocumentLockerCard } from './components/CitizenDocumentLockerCard'
import { CitizenPossessionStatusCard } from './components/CitizenPossessionStatusCard'

function formatNumber(value: string | number | undefined | null, decimals = 2): string {
  const num = typeof value === 'number' ? value : parseFloat(String(value || 0))
  return isNaN(num) ? '0.00' : num.toFixed(decimals)
}

function LandLoserAvatar({ photoDocId, name }: { photoDocId?: string | null; name: string }) {
  const [hasError, setHasError] = useState(false)
  const initial = (name?.[0] || 'U').toUpperCase()

  if (!photoDocId || hasError) {
    return (
      <div className="w-9 h-9 rounded-full bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-300 dark:border-emerald-800 flex items-center justify-center text-xs font-bold text-emerald-800 dark:text-emerald-200 shrink-0">
        {initial}
      </div>
    )
  }

  return (
    <img
      src={`/api/files/${photoDocId}/download`}
      alt={name || 'Applicant'}
      className="w-9 h-9 rounded-full object-cover border-2 border-emerald-500/40 shadow-xs shrink-0 bg-slate-100 dark:bg-slate-800"
      onError={() => setHasError(true)}
    />
  )
}

interface CapabilityClaim {
  id: string
  claim_code: string
  state: string
  submitted_at: string | null
  transparency_window_ends_at?: string | null
  daysRemaining?: number | null
  photo_doc_id?: string | null
  gender?: string | null
  claimant_name?: string
  father_husband_name?: string
  pan_number?: string | null
  pan_number_masked?: string | null
  signed_form_i_doc_id?: string | null
  form_v_eligible: boolean
  ecl_approval_status: string | null
  bank_name?: string | null
  bank_branch?: string | null
  bank_account_number?: string | null
  bank_ifsc?: string | null
  plots: {
    id: string
    plot_no: string | null
    khatian_no: string | null
    own_share_acres: string
    opted_monetary: boolean
    title_approval_status: string
  }[]
}

export type CitizenPersona = 'DUAL' | 'PURE_NOMINEE' | 'PURE_LANDOWNER' | 'PAF_MEMBER' | 'UNLINKED'

interface Capabilities {
  land_owner_id: string | null
  kyc_status: string
  claims: CapabilityClaim[]
  share_register_entries: { share_reg_id: string; share_status: string }[]
  paf_families?: any[]
  nominee_pools?: any[]
  employment_applications?: any[]
  already_employed: boolean
  persona?: CitizenPersona
  is_landowner_paf?: boolean
  is_paf_member?: boolean
  is_nominee?: boolean
  is_both?: boolean
}

const CLAIM_STATE_META: Record<string, { label: string; color: string; icon: React.ReactNode }> = {
  // UI display label, not a workflow stage comparison
  // eslint-disable-next-line no-restricted-syntax
  DRAFT:         { label: 'Draft',            color: 'bg-slate-100 text-slate-700 border-slate-200',       icon: <Clock className="h-3.5 w-3.5" /> },
  // UI display label, not a workflow stage comparison
  // eslint-disable-next-line no-restricted-syntax
  SUBMITTED:     { label: 'Submitted',        color: 'bg-blue-50 text-blue-700 border-blue-200',           icon: <CheckCircle2 className="h-3.5 w-3.5" /> },
  UNDER_REVIEW:  { label: 'Under Review',     color: 'bg-amber-50 text-amber-700 border-amber-200',        icon: <Clock className="h-3.5 w-3.5" /> },
  // UI display label, not a workflow stage comparison
  // eslint-disable-next-line no-restricted-syntax
  APPROVED:      { label: 'Approved',         color: 'bg-emerald-50 text-emerald-700 border-emerald-200',  icon: <CheckCircle2 className="h-3.5 w-3.5" /> },
  RELEASED:      { label: 'Payment Released', color: 'bg-indigo-50 text-indigo-700 border-indigo-200',     icon: <ArrowRight className="h-3.5 w-3.5" /> },
  SETTLED:       { label: 'Payment Settled',  color: 'bg-purple-50 text-purple-700 border-purple-200',     icon: <CheckCircle2 className="h-3.5 w-3.5" /> },
  PAID:          { label: 'Paid & Disbursed', color: 'bg-emerald-50 text-emerald-700 border-emerald-200',  icon: <Star className="h-3.5 w-3.5" /> },
  // UI display label, not a workflow stage comparison
  // eslint-disable-next-line no-restricted-syntax
  REJECTED:      { label: 'Rejected',         color: 'bg-red-50 text-red-700 border-red-200',              icon: <AlertCircle className="h-3.5 w-3.5" /> },
}

export type FormIClaimDTO = Claim

export interface CitizenDashboardProps {
  fullName: string
  panLast4: string
  kycStatus: string
  initialClaims?: FormIClaimDTO[]
  initialKycStatus?: string
  citizenProfile?: any
}

export function CitizenDashboard({
  fullName,
  panLast4,
  kycStatus,
  initialClaims,
  initialKycStatus,
  citizenProfile,
}: CitizenDashboardProps) {
  const currentKycStatus = initialKycStatus || kycStatus
  const t = useAppTranslation('citizen')
  const router = useRouter()
  const [caps, setCaps] = useState<Capabilities | null>(null)
  const [loading, setLoading] = useState(true)
  const [formIMode, setFormIMode] = useState<"wizard" | "view" | "ecl_view" | null>(null)
  const [selectedClaim, setSelectedClaim] = useState<any | null>(null)
  const [dualPersonaMode, setDualPersonaMode] = useState<'LANDOWNER' | 'NOMINEE'>('LANDOWNER')

  // Filter & Search states for Claims Table
  const [searchQuery, setSearchQuery] = useState('')
  const [statusFilter, setStatusFilter] = useState('ALL')
  const [uploadingClaim, setUploadingClaim] = useState<Claim | null>(null)
  const [submittedSuccessClaim, setSubmittedSuccessClaim] = useState<Claim | null>(null)
  const [isWorkspaceOpen, setIsWorkspaceOpen] = useState(false)
  const [workspaceTemplateCode, setWorkspaceTemplateCode] = useState('FORM_I')
  const [workspaceClaimId, setWorkspaceClaimId] = useState<string | null>(null)

  // Payment Tracking Modal State & Real-time Query
  const [isPaymentModalOpen, setIsPaymentModalOpen] = useState(false)
  const [selectedPaymentClaimId, setSelectedPaymentClaimId] = useState<string | null>(null)

  const {
    data: paymentStatusesData = [],
    isLoading: isPaymentStatusLoading,
    refetch: refetchPaymentStatus,
    isRefetching: isPaymentStatusRefetching,
  } = useQuery<CitizenPaymentStatus[]>({
    queryKey: ['citizen-payment-status'],
    queryFn: async () => {
      const res = await fetch('/api/citizen/payment-status')
      if (!res.ok) {
        if (res.status === 401 || res.status === 403) return []
        throw new Error('Failed to load payment status')
      }
      const data = await res.json()
      return Array.isArray(data) ? data : []
    },
    staleTime: 30000,
  })

  const paymentStatusByClaimId = React.useMemo(() => {
    const map = new Map<string, CitizenPaymentStatus>()
    for (const p of paymentStatusesData) {
      if (p.claim_id) {
        map.set(p.claim_id, p)
      }
    }
    return map
  }, [paymentStatusesData])

  const { data: claimsQueryData, isLoading: isClaimsLoading, refetch: refetchClaims } = useQuery({
    queryKey: ['citizen-claims'],
    queryFn: fetchClaims,
    initialData: initialClaims,
  })

  const loadCaps = () => {
    setLoading(true)
    fetch('/api/citizen/capabilities')
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error('Failed to load'))))
      .then((d) => setCaps(d.capabilities))
      .catch(() => toast.error('Failed to load your entitlements'))
      .finally(() => setLoading(false))
  }

  useEffect(() => { loadCaps() }, [])

  useEffect(() => {
    if (caps?.persona === 'PURE_NOMINEE') {
      setDualPersonaMode('NOMINEE')
    }
  }, [caps?.persona])

  const claims = caps?.claims ?? []
  const shareEntries = caps?.share_register_entries ?? []
  const pafFamily = (caps?.paf_families && caps.paf_families.length > 0) ? caps.paf_families[0] : null
  const isKycVerified = currentKycStatus === 'VERIFIED'
  const hasLandOwner = Boolean(caps?.land_owner_id)

  const claimsList: Claim[] = React.useMemo(() => {
    let list: Claim[] = []
    if (Array.isArray(claimsQueryData) && claimsQueryData.length > 0) {
      list = claimsQueryData
    } else if (Array.isArray(caps?.claims) && caps!.claims.length > 0) {
      list = caps!.claims.map((c: any) => ({
        id: c.id,
        claim_code: c.claim_code,
        claimant_name: c.claimant_name || fullName || 'Citizen',
        father_husband_name: c.father_husband_name || '',
        pan_number_masked: c.pan_number_masked || (panLast4 ? `•••• ${panLast4}` : ''),
        pan_number: c.pan_number || null,
        photo_doc_id: c.photo_doc_id || null,
        gender: c.gender || null,
        state: c.state,
        submitted_at: c.submitted_at,
        transparency_window_ends_at: c.transparency_window_ends_at || (c.submitted_at ? new Date(new Date(c.submitted_at).getTime() + 21 * 86400000).toISOString() : null),
        daysRemaining: c.daysRemaining !== null && c.daysRemaining !== undefined
          ? c.daysRemaining
          : (c.transparency_window_ends_at
              ? Math.ceil((new Date(c.transparency_window_ends_at).getTime() - Date.now()) / 86400000)
              : (c.submitted_at
                  ? Math.ceil((new Date(c.submitted_at).getTime() + 21 * 86400000 - Date.now()) / 86400000)
                  : null)),
        signed_form_i_doc_id: c.signed_form_i_doc_id || null,
        ecl_approval_status: c.ecl_approval_status,
        plots: c.plots || [],
        plot_count: c.plots?.length || 1,
        own_share_acres: c.plots?.reduce((acc: number, p: any) => acc + Number(p.own_share_acres || 0), 0) || 0,
        bank_name: c.bank_name,
        bank_branch: c.bank_branch,
        bank_account_number: c.bank_account_number,
        bank_ifsc: c.bank_ifsc,
        entry_ts: c.submitted_at || new Date().toISOString(),
        plot_id: '',
        plot_number: '',
        mouza: '',
        land_type: '',
        opted_monetary_in_lieu_of_employment: false,
      })) as Claim[]
    }

    // Citizen isolation guard: ensure claims strictly belong to this logged-in citizen
    if (caps?.claims && Array.isArray(caps.claims) && list.length > 0) {
      const allowedIds = new Set(caps.claims.map((c: any) => c.id))
      if (allowedIds.size > 0) {
        list = list.filter((c) => allowedIds.has(c.id))
      }
    }

    return list
  }, [claimsQueryData, caps?.claims, fullName, panLast4])

  const filteredClaims = React.useMemo(() => {
    return claimsList.filter((c: any) => {
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim()
        const matchCode = c.claim_code?.toLowerCase().includes(q)
        const matchName = c.claimant_name?.toLowerCase().includes(q)
        const matchEpic = c.epic_no?.toLowerCase().includes(q)
        const matchFather = c.father_husband_name?.toLowerCase().includes(q)
        const matchPan = c.pan_number?.toLowerCase().includes(q) || c.pan_number_masked?.toLowerCase().includes(q)
        if (!matchCode && !matchName && !matchEpic && !matchFather && !matchPan) return false
      }

      if (statusFilter !== 'ALL') {
        const isApproved = dbValueToWorkflowStage(c.ecl_approval_status) === WORKFLOW_STAGE.APPROVED || dbValueToWorkflowStage(c.state) === WORKFLOW_STAGE.APPROVED
        const isRejected = dbValueToWorkflowStage(c.state) === WORKFLOW_STAGE.REJECTED
        const hasSignedDoc = !!c.signed_form_i_doc_id
        const isSubmitted = c.submitted_at || dbValueToWorkflowStage(c.state) === WORKFLOW_STAGE.SUBMITTED

        if (statusFilter === 'APPROVED' && !isApproved) return false
        if (statusFilter === 'REJECTED' && !isRejected) return false
        if (statusFilter === 'SUBMITTED' && (!hasSignedDoc || isApproved || isRejected)) return false
        if (statusFilter === 'PENDING_UPLOAD' && (hasSignedDoc || isApproved || isRejected || !isSubmitted)) return false
        if (statusFilter === 'PAID') {
          const paySt = paymentStatusByClaimId.get(c.id)?.disbursement_status
          if (paySt !== 'PAID' && paySt !== 'SETTLED') return false
        }
        if (statusFilter === 'DRAFT' && (isSubmitted || isApproved || isRejected)) return false
      }

      return true
    })
  }, [claimsList, searchQuery, statusFilter, paymentStatusByClaimId])

  const stats = React.useMemo(() => {
    const total = claimsList.length
    const approved = claimsList.filter((c) => dbValueToWorkflowStage(c.ecl_approval_status) === WORKFLOW_STAGE.APPROVED || dbValueToWorkflowStage(c.state) === WORKFLOW_STAGE.APPROVED).length
    const pendingUpload = claimsList.filter((c) => !c.signed_form_i_doc_id && dbValueToWorkflowStage(c.state) !== WORKFLOW_STAGE.APPROVED && dbValueToWorkflowStage(c.state) !== WORKFLOW_STAGE.REJECTED && (c.submitted_at || dbValueToWorkflowStage(c.state) === WORKFLOW_STAGE.SUBMITTED)).length
    const underReview = claimsList.filter((c) => !!c.signed_form_i_doc_id && dbValueToWorkflowStage(c.state) !== WORKFLOW_STAGE.APPROVED && dbValueToWorkflowStage(c.state) !== WORKFLOW_STAGE.REJECTED).length
    const paid = claimsList.filter((c) => {
      const ps = paymentStatusByClaimId.get(c.id)?.disbursement_status
      return ps === 'PAID' || ps === 'SETTLED'
    }).length
    return { total, approved, pendingUpload, underReview, paid }
  }, [claimsList, paymentStatusByClaimId])

  if (formIMode) {
    return (
      <div className="mx-auto max-w-7xl w-full px-4 py-6 space-y-4">
        <div className="flex items-center justify-between pb-3 border-b border-border/60">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              setFormIMode(null)
              setSelectedClaim(null)
              loadCaps()
              refetchClaims()
            }}
            className="gap-1.5 text-xs text-foreground hover:bg-muted cursor-pointer"
          >
            <ArrowLeft className="h-4 w-4" /> {t('actions.back_to_overview', 'Back to Citizen Overview')}
          </Button>

          <Badge variant="outline" className="text-xs border-emerald-300 text-emerald-700 dark:border-emerald-700 dark:text-emerald-300">
            {formIMode === 'wizard' ? t('titles.claim_wizard', 'Form-I Claim Wizard') : formIMode === 'ecl_view' ? t('titles.ecl_view', 'ECL Statutory View') : t('titles.claim_details', 'Form-I Claim Details')}
          </Badge>
        </div>

        <FormIWizardView
          initialMode={formIMode}
          allowApply={true}
          initialClaim={selectedClaim}
          citizenProfile={citizenProfile}
          onBack={() => {
            setFormIMode(null)
            setSelectedClaim(null)
            loadCaps()
            refetchClaims()
          }}
          onClaimSubmitted={(newClaim) => {
            setFormIMode(null)
            setSelectedClaim(null)
            loadCaps()
            refetchClaims()
            router.refresh()
            setSubmittedSuccessClaim(newClaim)
          }}
        />
      </div>
    )
  }

  return (
    <div className="mx-auto max-w-7xl w-full space-y-6 px-4 py-6 sm:py-8">

      {/* Status bar */}
      <div className="flex flex-wrap items-center gap-2">
          <div className={cn(
            'flex items-center gap-2 rounded-lg border px-3 py-2 text-xs font-medium',
            isKycVerified
              ? 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950 dark:text-emerald-300'
              : 'border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-300'
          )}>
            <ShieldCheck className="h-4 w-4" />
            {t('status.kyc', 'KYC')}: <span className="font-bold">{currentKycStatus}</span>
          </div>

          {/* Persona Badge */}
          {caps?.persona === 'DUAL' && (
            <div className="flex items-center gap-1.5 rounded-lg border border-purple-300 bg-purple-50 px-3 py-2 text-xs text-purple-700 dark:border-purple-800 dark:bg-purple-950 dark:text-purple-300 font-semibold">
              <Sparkles className="h-4 w-4 text-purple-600" />
              Persona: <span className="font-bold">Dual Entitlement</span>
            </div>
          )}
          {caps?.persona === 'PURE_NOMINEE' && (
            <div className="flex items-center gap-1.5 rounded-lg border border-purple-300 bg-purple-50 px-3 py-2 text-xs text-purple-700 dark:border-purple-800 dark:bg-purple-950 dark:text-purple-300 font-semibold">
              <Briefcase className="h-4 w-4 text-purple-600" />
              Persona: <span className="font-bold">Employment Nominee Candidate</span>
            </div>
          )}
          {caps?.persona === 'PAF_MEMBER' && (
            <div className="flex items-center gap-1.5 rounded-lg border border-teal-300 bg-teal-50 px-3 py-2 text-xs text-teal-700 dark:border-teal-800 dark:bg-teal-950 dark:text-teal-300 font-semibold">
              <Users className="h-4 w-4 text-teal-600" />
              Persona: <span className="font-bold">PAF Family Member</span>
            </div>
          )}
          {caps?.persona === 'PURE_LANDOWNER' && (
            <div className="flex items-center gap-1.5 rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-2 text-xs text-emerald-700 dark:border-emerald-800 dark:bg-emerald-950 dark:text-emerald-300 font-semibold">
              <Landmark className="h-4 w-4 text-emerald-600" />
              Persona: <span className="font-bold">Registered Landowner</span>
            </div>
          )}

          <div className="flex items-center gap-2 rounded-lg border border-border bg-card px-3 py-2 text-xs">
            <Landmark className="h-4 w-4 text-muted-foreground" />
            {t('status.share_register_entries', 'Share register entries')}: <span className="font-semibold ml-1">{loading ? '…' : shareEntries.length}</span>
          </div>
          {hasLandOwner && (
            <div className="flex items-center gap-2 rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-xs text-blue-700 dark:border-blue-900 dark:bg-blue-950 dark:text-blue-300">
              <MapPin className="h-4 w-4" />
              {t('status.land_record_linked', 'Land record linked')}
            </div>
          )}
          {caps?.already_employed && (
            <div className="flex items-center gap-2 rounded-lg border border-purple-200 bg-purple-50 px-3 py-2 text-xs text-purple-700 dark:border-purple-900 dark:bg-purple-950 dark:text-purple-300">
              <Briefcase className="h-4 w-4" />
              {t('status.employment_active', 'Employment: Active')}
            </div>
          )}
        </div>

        {loading ? (
          <div className="flex flex-col items-center justify-center gap-3 py-24">
            <Loader2 className="h-8 w-8 animate-spin text-emerald-500" />
            <p className="text-sm text-muted-foreground">Loading your entitlements…</p>
          </div>
        ) : (caps?.persona === 'PURE_NOMINEE' && dualPersonaMode === 'NOMINEE') ? (
          <div className="space-y-4">
            {/* Nominee to Landowner Switcher Banner */}
            <div className="rounded-2xl border border-purple-200 bg-gradient-to-r from-purple-50/80 via-card to-card p-4 shadow-2xs dark:border-purple-900/50 dark:from-purple-950/20 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <Briefcase className="h-5 w-5 text-purple-600 shrink-0" />
                <div>
                  <h3 className="text-xs font-bold text-foreground">
                    Active Nominee Profile · Own Land Acquired by ECL?
                  </h3>
                  <p className="text-[11px] text-muted-foreground">
                    If you own land in an ECL acquisition project, you can submit Form-I without needing a pre-registered share.
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => setDualPersonaMode('LANDOWNER')}
                  className="h-8 text-xs font-semibold border-emerald-600 text-emerald-700 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 cursor-pointer"
                >
                  <Landmark className="h-3.5 w-3.5 mr-1 text-emerald-600" />
                  View Landowner Claims
                </Button>
                <Button
                  size="sm"
                  onClick={() => {
                    setSelectedClaim(null)
                    setFormIMode('wizard')
                  }}
                  className="h-8 text-xs font-semibold bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer"
                >
                  <FilePlus2 className="h-3.5 w-3.5 mr-1" />
                  + File Form-I Claim
                </Button>
              </div>
            </div>

            <NomineeDashboardView
              citizen={{
                id: fullName,
                full_name: fullName,
                pan_last4: panLast4,
                kyc_status: currentKycStatus,
              }}
              nomineePools={caps.nominee_pools || []}
              employmentApplications={caps.employment_applications || []}
              onOpenFormIClaim={() => {
                setSelectedClaim(null)
                setFormIMode('wizard')
              }}
              onRefresh={() => {
                loadCaps()
                refetchClaims()
              }}
            />
          </div>
        ) : caps?.persona === 'PAF_MEMBER' ? (
          <div className="space-y-6">
            {/* Member Hero Banner */}
            <div className="relative overflow-hidden rounded-2xl border border-teal-200/80 bg-gradient-to-br from-teal-50/70 via-card to-card p-6 shadow-xs dark:border-teal-900/50 dark:from-teal-950/20">
              <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
                <div className="space-y-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-teal-500/10 px-3 py-1 text-xs font-semibold text-teal-700 dark:text-teal-300">
                      <Users className="h-3.5 w-3.5" />
                      Project Affected Family (PAF) Member
                    </span>
                    {pafFamily?.paf_id && (
                      <Badge variant="outline" className="border-teal-300 text-teal-700 dark:border-teal-700 dark:text-teal-300 text-xs font-mono">
                        PAF ID: {pafFamily.paf_id}
                      </Badge>
                    )}
                  </div>

                  <h1 className="text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
                    {fullName}
                  </h1>
                  <p className="text-xs text-muted-foreground sm:text-sm">
                    Registered family member under Family Head{' '}
                    <span className="font-semibold text-foreground">
                      {pafFamily?.family_head_name || 'PAF Head'}
                    </span>
                    .
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <Button
                    asChild
                    variant="outline"
                    size="sm"
                    className="h-8 text-xs border-teal-300 text-teal-700 hover:bg-teal-50 dark:hover:bg-teal-950/40"
                  >
                    <Link href="/citizen/family">
                      <Users className="h-3.5 w-3.5 mr-1.5" /> View Digital PAF Card
                    </Link>
                  </Button>
                </div>
              </div>
            </div>

            {/* Nomination Eligibility Guidance Banner */}
            <div className="rounded-xl border border-teal-300/80 bg-gradient-to-r from-teal-50 to-emerald-50 p-5 dark:border-teal-800/80 dark:from-teal-950/40 dark:to-emerald-950/40">
              <div className="flex items-start gap-4">
                <div className="rounded-xl bg-teal-100 p-2.5 dark:bg-teal-900/40 shrink-0 text-teal-700 dark:text-teal-300">
                  <Sparkles className="h-6 w-6" />
                </div>
                <div className="flex-1 space-y-1.5">
                  <h3 className="text-sm font-bold text-teal-950 dark:text-teal-200">
                    Employment Nomination Eligibility (Coal India R&amp;R Policy 2012)
                  </h3>
                  <p className="text-xs text-teal-800/90 dark:text-teal-300 leading-relaxed">
                    As a registered member of this Project Affected Family, you are eligible to be nominated for permanent
                    ECL employment by your family head (<span className="font-semibold">{pafFamily?.family_head_name || 'Head of Family'}</span>)
                    once eligible acquired land holdings reach or exceed 2.0000 Acres under Statutory Form-A.
                  </p>
                  <div className="pt-2 flex flex-wrap gap-2 text-xs">
                    <span className="inline-flex items-center gap-1 rounded-md bg-white/80 dark:bg-teal-950/60 border border-teal-200 dark:border-teal-800 px-2.5 py-1 text-[11px] font-medium text-teal-800 dark:text-teal-200">
                      <CheckCircle2 className="h-3.5 w-3.5 text-teal-600" /> Minimum 2.00 Acres Pooling Rule
                    </span>
                    <span className="inline-flex items-center gap-1 rounded-md bg-white/80 dark:bg-teal-950/60 border border-teal-200 dark:border-teal-800 px-2.5 py-1 text-[11px] font-medium text-teal-800 dark:text-teal-200">
                      <CheckCircle2 className="h-3.5 w-3.5 text-teal-600" /> Form-A Deed Execution
                    </span>
                    <span className="inline-flex items-center gap-1 rounded-md bg-white/80 dark:bg-teal-950/60 border border-teal-200 dark:border-teal-800 px-2.5 py-1 text-[11px] font-medium text-teal-800 dark:text-teal-200">
                      <CheckCircle2 className="h-3.5 w-3.5 text-teal-600" /> Category A-1 Medical Fitness
                    </span>
                  </div>
                </div>
              </div>
            </div>

            {/* Family Census Cards Grid */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="rounded-xl border border-border bg-card p-4 space-y-1">
                <p className="text-xs text-muted-foreground">Family Head</p>
                <p className="text-base font-bold text-foreground truncate">{pafFamily?.family_head_name || '—'}</p>
                <p className="text-[11px] text-muted-foreground">Category: {pafFamily?.category || 'Land Loser'}</p>
              </div>

              <div className="rounded-xl border border-border bg-card p-4 space-y-1">
                <p className="text-xs text-muted-foreground">Registered Family Members</p>
                <p className="text-base font-bold text-foreground">
                  {pafFamily?.members?.length || 0} Members
                </p>
                <p className="text-[11px] text-muted-foreground">Digital PAF Census</p>
              </div>

              <div className="rounded-xl border border-border bg-card p-4 space-y-1">
                <p className="text-xs text-muted-foreground">Verified Assets</p>
                <p className="text-base font-bold text-foreground">
                  {pafFamily?.assets?.length || 0} Assets Recorded
                </p>
                <p className="text-[11px] text-muted-foreground">Houses, Trees &amp; Wells</p>
              </div>
            </div>

            {/* Family Member Roster List */}
            {pafFamily?.members && pafFamily.members.length > 0 && (
              <div className="rounded-2xl border border-border bg-card p-5 space-y-4">
                <div className="flex items-center justify-between border-b border-border/60 pb-3">
                  <h3 className="text-sm font-bold text-foreground flex items-center gap-2">
                    <Users className="h-4 w-4 text-teal-600" />
                    Registered Family Members Roster
                  </h3>
                  <Badge variant="outline" className="text-xs">
                    {pafFamily.members.length} Members
                  </Badge>
                </div>

                <div className="divide-y divide-border/60">
                  {pafFamily.members.map((m: any, idx: number) => {
                    const isCurrent =
                      m.member_name?.toLowerCase() === fullName.toLowerCase() ||
                      (m.pan_last4 && panLast4 && m.pan_last4 === panLast4)
                    return (
                      <div
                        key={m.member_id || idx}
                        className={cn(
                          'flex items-center justify-between py-2.5 px-3 rounded-lg',
                          isCurrent ? 'bg-teal-50/60 dark:bg-teal-950/30' : ''
                        )}
                      >
                        <div className="flex items-center gap-3">
                          <div
                            className={cn(
                              'flex h-7 w-7 items-center justify-center rounded-full text-xs font-bold',
                              isCurrent ? 'bg-teal-600 text-white' : 'bg-muted text-muted-foreground'
                            )}
                          >
                            {m.member_name?.[0] || 'M'}
                          </div>
                          <div>
                            <p className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                              {m.member_name}
                              {isCurrent && (
                                <Badge className="bg-teal-600 text-white text-[9px] px-1 py-0">You</Badge>
                              )}
                            </p>
                            <p className="text-[11px] text-muted-foreground">
                              {m.relation} • Age: {m.age || '—'} • Gender: {m.gender || '—'}
                            </p>
                          </div>
                        </div>

                        <div className="text-right text-xs">
                          <span className="font-mono text-muted-foreground">
                            {m.pan_last4
                              ? `PAN •••• ${m.pan_last4}`
                              : m.aadhaar_last4
                              ? `Aadhaar •••• ${m.aadhaar_last4}`
                              : '—'}
                          </span>
                        </div>
                      </div>
                    )
                  })}
                </div>
              </div>
            )}

            {/* Help & Helpline Section */}
            <div className="rounded-xl border border-blue-100 bg-gradient-to-r from-blue-50/80 to-indigo-50/50 p-5 dark:border-blue-900/40 dark:from-blue-950/20 dark:to-indigo-950/20">
              <div className="flex items-start gap-4">
                <div className="rounded-xl bg-blue-100 p-2.5 dark:bg-blue-900/40 shrink-0">
                  <Info className="h-5 w-5 text-blue-600" />
                </div>
                <div className="space-y-1">
                  <p className="text-sm font-bold text-blue-900 dark:text-blue-200">Questions about Nomination?</p>
                  <p className="text-xs text-blue-700/80 dark:text-blue-400 leading-relaxed">
                    For details on nomination criteria, affidavit templates, and pooling procedures, call our toll-free helpline {citizenConfig.contact.tollFreeHelpline} ({citizenConfig.contact.helplineTiming}) or visit your nearest ECL Colliery Land Office.
                  </p>
                </div>
              </div>
            </div>
          </div>
        ) : (
          <div className="space-y-6">
            {/* Dual Entitlement Banner & Persona Switcher */}
            {(caps?.persona === 'DUAL' || caps?.persona === 'PURE_NOMINEE') && (
              <div className="rounded-2xl border border-purple-300/80 bg-gradient-to-r from-purple-50 via-indigo-50/40 to-card p-5 dark:border-purple-900/60 dark:from-purple-950/40 dark:to-card shadow-xs">
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge className="bg-purple-600 text-white hover:bg-purple-700 text-xs py-0.5">
                        {caps?.persona === 'DUAL' ? 'Dual Entitlement' : 'Nominee & Landowner Access'}
                      </Badge>
                      <span className="text-xs font-semibold text-purple-900 dark:text-purple-200">
                        {caps?.persona === 'DUAL'
                          ? 'Dual Entitlement: Registered Landowner (PAF Head) & Active Employment Nominee'
                          : 'Switch View: Employment Nominee Portal & Landowner Form-I Claims'}
                      </span>
                    </div>
                    <p className="text-xs text-muted-foreground">
                      {caps?.persona === 'DUAL'
                        ? 'You hold dual statutory capacities: You are a verified Landowner & PAF family head with acquired land claims, and you are also an active designated nominee candidate for ECL employment.'
                        : 'You are registered as an employment nominee candidate. If you also own land acquired by ECL, you can switch to Landowner mode to file Form-I claims without needing a pre-registered share.'}
                    </p>
                  </div>

                  {/* Persona Switcher Buttons */}
                  <div className="flex items-center gap-1.5 rounded-xl border border-border/80 bg-background/90 p-1.5 shadow-2xs shrink-0 self-start md:self-auto">
                    <button
                      onClick={() => setDualPersonaMode('LANDOWNER')}
                      className={cn(
                        'flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition-all cursor-pointer',
                        dualPersonaMode === 'LANDOWNER'
                          ? 'bg-emerald-600 text-white shadow-xs'
                          : 'text-muted-foreground hover:bg-muted hover:text-foreground'
                      )}
                    >
                      <span>🏢</span> Landowner &amp; PAF Census
                    </button>

                    <button
                      onClick={() => setDualPersonaMode('NOMINEE')}
                      className={cn(
                        'flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-bold transition-all cursor-pointer',
                        dualPersonaMode === 'NOMINEE'
                          ? 'bg-purple-600 text-white shadow-xs'
                          : 'text-muted-foreground hover:bg-muted hover:text-foreground'
                      )}
                    >
                      <span>👤</span> Nominee Candidate
                    </button>
                  </div>
                </div>
              </div>
            )}

            {caps?.persona === 'DUAL' && dualPersonaMode === 'NOMINEE' ? (
              <NomineeDashboardView
                citizen={{
                  id: fullName,
                  full_name: fullName,
                  pan_last4: panLast4,
                  kyc_status: currentKycStatus,
                }}
                nomineePools={caps.nominee_pools || []}
                employmentApplications={caps.employment_applications || []}
                onOpenFormIClaim={() => {
                  setSelectedClaim(null)
                  setFormIMode('wizard')
                }}
                onRefresh={() => {
                  loadCaps()
                  refetchClaims()
                }}
              />
            ) : (
              <div className="space-y-6">
            {/* KYC Upgrade Banner */}
            {!isKycVerified && (
              <div className="rounded-xl border border-amber-300/60 bg-gradient-to-r from-amber-50 to-orange-50 p-5 dark:border-amber-800/60 dark:from-amber-950/40 dark:to-orange-950/40">
                <div className="flex items-start gap-4">
                  <div className="rounded-xl bg-amber-100 p-2.5 dark:bg-amber-900/40 shrink-0">
                    <AlertCircle className="h-6 w-6 text-amber-600" />
                  </div>
                  <div className="flex-1">
                    <h3 className="text-sm font-bold text-amber-900 dark:text-amber-200">Complete Your KYC Verification</h3>
                    <p className="mt-1 text-xs text-amber-700/90 dark:text-amber-400">
                      Your identity is not yet verified. Complete KYC with your PAN card details to unlock Form-I claim filing, employment eligibility checks, and compensation tracking.
                    </p>
                    <Button
                      size="sm"
                      className="mt-3 bg-amber-600 hover:bg-amber-700 text-white text-xs h-8"
                      onClick={() => window.location.href = '/citizen/profile'}
                    >
                      Complete KYC Now <ArrowRight className="ml-1.5 h-3.5 w-3.5" />
                    </Button>
                  </div>
                </div>
              </div>
            )}

            {/* Action Cards Grid */}
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">

              {/* File Form-I Claim */}
              <div className={cn(
                'group relative overflow-hidden rounded-xl border p-5 transition-all hover:shadow-md cursor-pointer',
                isKycVerified
                  ? 'border-emerald-200 bg-gradient-to-br from-emerald-50 to-teal-50 hover:border-emerald-300 dark:border-emerald-800 dark:from-emerald-950/40 dark:to-teal-950/40'
                  : 'border-border bg-muted/30 opacity-60 cursor-not-allowed'
              )} onClick={() => {
                if (!isKycVerified) { toast.error('Complete KYC first to file a claim'); return }
                setSelectedClaim(null)
                setFormIMode('wizard')
              }}>
                <div className="flex items-start gap-3">
                  <div className="rounded-lg bg-emerald-100 p-2.5 dark:bg-emerald-900/40 shrink-0">
                    <FilePlus2 className="h-6 w-6 text-emerald-600" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-bold text-foreground">File Form-I Claim</p>
                    <p className="mt-0.5 text-xs text-muted-foreground leading-relaxed">
                      Submit your land acquisition compensation claim under the Coal Bearing Areas Act.
                    </p>
                  </div>
                </div>
                <div className="mt-4 flex items-center justify-between">
                  <Badge variant="outline" className="text-[10px] border-emerald-300 text-emerald-700 dark:border-emerald-700 dark:text-emerald-300">
                    Form-I • M05
                  </Badge>
                  <ChevronRight className="h-4 w-4 text-muted-foreground group-hover:text-emerald-600 transition-colors" />
                </div>
              </div>

              {/* Track Existing Claims & Payment Progress */}
              <div
                className="group relative overflow-hidden rounded-xl border border-border bg-card p-5 transition-all hover:shadow-md hover:border-blue-300 dark:hover:border-blue-800 cursor-pointer"
                onClick={() => {
                  if (claimsList.length > 0) {
                    setSelectedPaymentClaimId(claimsList[0].id)
                    setIsPaymentModalOpen(true)
                  } else {
                    document.getElementById('claims-section')?.scrollIntoView({ behavior: 'smooth' })
                  }
                }}
              >
                <div className="flex items-start gap-3">
                  <div className="rounded-lg bg-blue-50 p-2.5 dark:bg-blue-950/40 shrink-0">
                    <BarChart3 className="h-6 w-6 text-blue-600" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <p className="text-sm font-bold text-foreground">Track My Claims &amp; Payment</p>
                      {isPaymentStatusLoading && (
                        <Loader2 className="h-3 w-3 animate-spin text-muted-foreground" />
                      )}
                    </div>
                    <p className="mt-0.5 text-xs text-muted-foreground leading-relaxed">
                      View live status, approval history, and real-time payment progress for your submitted claims.
                    </p>
                  </div>
                </div>
                <div className="mt-4 flex items-center justify-between">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <Badge variant="outline" className="text-[10px]">
                      {claimsList.length} claim{claimsList.length !== 1 ? 's' : ''}
                    </Badge>
                    {stats.paid > 0 && (
                      <Badge variant="outline" className="text-[10px] bg-emerald-50 text-emerald-700 border-emerald-300 dark:bg-emerald-950/40 dark:text-emerald-300">
                        {stats.paid} Disbursed
                      </Badge>
                    )}
                  </div>
                  <div className="flex items-center gap-1 text-xs font-semibold text-blue-600 dark:text-blue-400 group-hover:translate-x-0.5 transition-transform">
                    <span>View Payment Progress</span>
                    <ChevronRight className="h-4 w-4 text-muted-foreground group-hover:text-blue-600 transition-colors" />
                  </div>
                </div>
              </div>

              {/* Employment Status */}
              <div
                onClick={() => router.push('/citizen/nomination')}
                className="group relative overflow-hidden rounded-xl border border-border bg-card p-5 transition-all hover:shadow-md hover:border-purple-300 dark:hover:border-purple-800 cursor-pointer"
              >
                <div className="flex items-start gap-3">
                  <div className="rounded-lg bg-purple-50 p-2.5 dark:bg-purple-950/40 shrink-0">
                    <Briefcase className="h-6 w-6 text-purple-600" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-bold text-foreground">Employment Eligibility</p>
                    <p className="mt-0.5 text-xs text-muted-foreground leading-relaxed">
                      Check if you qualify for ECL employment as a land loser nominee (Form-A Nomination Act &amp; Plot Assignment).
                    </p>
                  </div>
                </div>
                <div className="mt-4 flex items-center justify-between">
                  <Badge variant="outline" className={cn('text-[10px]', caps?.already_employed ? 'border-purple-300 text-purple-700' : '')}>
                    {caps?.already_employed ? 'Employed' : 'Form-A Nomination'}
                  </Badge>
                  <ChevronRight className="h-4 w-4 text-muted-foreground group-hover:text-purple-600 transition-colors" />
                </div>
              </div>

              {/* Share Register */}
              {shareEntries.length > 0 && (
                <div className="group relative overflow-hidden rounded-xl border border-amber-200 bg-gradient-to-br from-amber-50 to-yellow-50 p-5 transition-all hover:shadow-md dark:border-amber-800 dark:from-amber-950/40 dark:to-yellow-950/40">
                  <div className="flex items-start gap-3">
                    <div className="rounded-lg bg-amber-100 p-2.5 dark:bg-amber-900/40 shrink-0">
                      <Landmark className="h-6 w-6 text-amber-600" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-bold text-foreground">Share Register</p>
                      <p className="mt-0.5 text-xs text-muted-foreground leading-relaxed">
                        {shareEntries.length} land acquisition share {shareEntries.length === 1 ? 'entry' : 'entries'} found in your name.
                      </p>
                    </div>
                  </div>
                  <div className="mt-4">
                    <Badge variant="outline" className="text-[10px] border-amber-300 text-amber-700 dark:border-amber-700 dark:text-amber-300">
                      {shareEntries.length} {shareEntries.length === 1 ? 'entry' : 'entries'}
                    </Badge>
                  </div>
                </div>
              )}

              {/* Nominee / Family Census */}
              <div
                onClick={() => router.push('/citizen/family')}
                className="group relative overflow-hidden rounded-xl border border-teal-200/80 bg-gradient-to-br from-teal-50/40 via-card to-card dark:border-teal-900/60 dark:from-teal-950/20 p-5 transition-all hover:shadow-md hover:border-teal-400 dark:hover:border-teal-700 cursor-pointer"
              >
                <div className="flex items-start gap-3">
                  <div className="rounded-lg bg-teal-100/70 p-2.5 dark:bg-teal-900/40 shrink-0">
                    <Users className="h-6 w-6 text-teal-600 dark:text-teal-400" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-bold text-foreground">Family &amp; Nominees</p>
                    <p className="mt-0.5 text-xs text-muted-foreground leading-relaxed">
                      View your registered family members, verified assets, and digital PAF identity card.
                    </p>
                  </div>
                </div>
                <div className="mt-4 flex items-center justify-between">
                  <Badge variant="outline" className="text-[10px] bg-teal-50/80 text-teal-700 border-teal-300 dark:bg-teal-950/60 dark:text-teal-300">
                    {pafFamily ? `${pafFamily.members?.length || 0} Members (PAF Card)` : 'PAF Census'}
                  </Badge>
                  <ChevronRight className="h-4 w-4 text-muted-foreground group-hover:text-teal-600 transition-colors" />
                </div>
              </div>

              {/* Help & Guides (Public Citizen User Manual) */}
              <Link
                href="/citizen/manual"
                target="_blank"
                rel="noopener noreferrer"
                className="group relative overflow-hidden rounded-xl border border-border bg-card p-5 transition-all hover:shadow-md hover:border-emerald-500/40 focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-emerald-500 block"
              >
                <div className="flex items-start gap-3">
                  <div className="rounded-lg bg-emerald-50 p-2.5 dark:bg-emerald-950/60 border border-emerald-500/20 text-emerald-600 dark:text-emerald-400 shrink-0 group-hover:scale-105 transition-transform">
                    <BookOpen className="h-6 w-6" />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-1.5">
                      <p className="text-sm font-bold text-foreground group-hover:text-emerald-600 dark:group-hover:text-emerald-400 transition-colors">
                        Help &amp; Guides
                      </p>
                      <ExternalLink className="h-3.5 w-3.5 text-muted-foreground opacity-60 group-hover:opacity-100 transition-opacity" />
                    </div>
                    <p className="mt-0.5 text-xs text-muted-foreground leading-relaxed">
                      Learn about the land acquisition process, your statutory rights, and the compensation framework.
                    </p>
                  </div>
                </div>
                <div className="mt-4 flex items-center justify-between">
                  <Badge
                    variant="outline"
                    className="text-[10px] bg-emerald-50/80 text-emerald-700 border-emerald-300 dark:bg-emerald-950/60 dark:text-emerald-300 flex items-center gap-1 font-semibold"
                  >
                    <span>Public Citizen Manual</span>
                    <ExternalLink className="h-2.5 w-2.5" />
                  </Badge>
                  <ChevronRight className="h-4 w-4 text-muted-foreground group-hover:text-emerald-600 dark:group-hover:text-emerald-400 transition-colors" />
                </div>
              </Link>
            </div>

            {/* Claims Section */}
            <div id="claims-section" className="space-y-4">
              {/* Statutory Document Locker */}
              {claimsList.length > 0 && (
                <CitizenDocumentLockerCard
                  claims={claimsList.map((c: any) => ({
                    id: c.id,
                    claim_code: c.claim_code,
                    state: c.status || c.state || 'Submitted',
                  }))}
                />
              )}

              {/* Cadastral Plot Possession Status */}
              {claimsList.length > 0 && (
                <CitizenPossessionStatusCard
                  claimId={claimsList[0].id}
                  claimCode={claimsList[0].claim_code}
                />
              )}

              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-border/60 pb-3">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <div className="p-1.5 rounded-lg bg-emerald-500/10 text-emerald-600 dark:bg-emerald-950/40 dark:text-emerald-400">
                      <FileText className="h-5 w-5" />
                    </div>
                    <div>
                      <h2 className="text-base font-bold text-foreground flex items-center gap-2">
                        {t('claims.my_claims', 'My Form-I Claims')}
                        <Badge variant="outline" className="text-xs font-semibold border-emerald-300 text-emerald-700 dark:border-emerald-700 dark:text-emerald-300">
                          {claimsList.length} {t('claims.filed', 'Filed')}
                        </Badge>
                      </h2>
                      <p className="text-xs text-muted-foreground">
                        {t('claims.subtitle', 'Track and manage your land acquisition compensation claims under CBA Act 1957')}
                      </p>
                    </div>
                  </div>
                </div>

                {isKycVerified && (
                  <Button
                    size="sm"
                    className="bg-emerald-600 hover:bg-emerald-700 text-white text-xs h-9 gap-1.5 cursor-pointer shadow-sm self-start sm:self-auto px-3.5"
                    onClick={() => {
                      setSelectedClaim(null)
                      setFormIMode('wizard')
                    }}
                  >
                    <Plus className="h-4 w-4" /> {t('actions.file_new_claim', 'File New Claim')}
                  </Button>
                )}
              </div>

              {/* Status Summary Cards / Pills */}
              {claimsList.length > 0 && (
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
                  <div className="rounded-lg border border-border/60 bg-card p-3 shadow-2xs">
                    <p className="text-[11px] font-medium text-muted-foreground">{t('stats.total_claims', 'Total Claims')}</p>
                    <p className="text-lg font-bold text-foreground mt-0.5">{stats.total}</p>
                  </div>
                  <div className="rounded-lg border border-emerald-200/80 bg-emerald-50/50 dark:border-emerald-900/60 dark:bg-emerald-950/20 p-3 shadow-2xs">
                    <p className="text-[11px] font-medium text-emerald-700 dark:text-emerald-400">{t('stats.approved', 'Approved')}</p>
                    <p className="text-lg font-bold text-emerald-800 dark:text-emerald-300 mt-0.5">{stats.approved}</p>
                  </div>
                  <div className="rounded-lg border border-blue-200/80 bg-blue-50/50 dark:border-blue-900/60 dark:bg-blue-950/20 p-3 shadow-2xs">
                    <p className="text-[11px] font-medium text-blue-700 dark:text-blue-400">{t('stats.under_review', 'Submitted / In Review')}</p>
                    <p className="text-lg font-bold text-blue-800 dark:text-blue-300 mt-0.5">{stats.underReview}</p>
                  </div>
                  <div className="rounded-lg border border-amber-200/80 bg-amber-50/50 dark:border-amber-900/60 dark:bg-amber-950/20 p-3 shadow-2xs">
                    <p className="text-[11px] font-medium text-amber-700 dark:text-amber-400">{t('stats.pending_upload', 'Pending Upload')}</p>
                    <p className="text-lg font-bold text-amber-800 dark:text-amber-300 mt-0.5">{stats.pendingUpload}</p>
                  </div>
                  <div
                    onClick={() => setStatusFilter(statusFilter === 'PAID' ? 'ALL' : 'PAID')}
                    className={cn(
                      'rounded-lg border p-3 shadow-2xs cursor-pointer transition-all',
                      statusFilter === 'PAID'
                        ? 'border-purple-500 bg-purple-100/70 dark:bg-purple-950/40 ring-1 ring-purple-500'
                        : 'border-purple-200/80 bg-purple-50/50 dark:border-purple-900/60 dark:bg-purple-950/20 hover:border-purple-400'
                    )}
                  >
                    <div className="flex items-center justify-between">
                      <p className="text-[11px] font-medium text-purple-700 dark:text-purple-400">{t('stats.paid', 'Paid & Settled')}</p>
                      <Star className="h-3 w-3 text-purple-600 dark:text-purple-400" />
                    </div>
                    <p className="text-lg font-bold text-purple-800 dark:text-purple-300 mt-0.5">{stats.paid}</p>
                  </div>
                </div>
              )}

              {/* Filter & Search Bar */}
              {claimsList.length > 0 && (
                <div className="flex flex-wrap items-center justify-between gap-2.5 p-3 rounded-lg border border-border/60 bg-muted/20">
                  <div className="flex flex-wrap items-center gap-2.5 flex-1 min-w-[280px]">
                    <div className="relative flex-1 min-w-[180px]">
                      <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
                      <Input
                        placeholder={t('search_placeholder', 'Search Claim Code, Land Loser, EPIC...')}
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        className="pl-8 text-xs h-8 bg-card border-border/80"
                      />
                      {searchQuery && (
                        <button
                          onClick={() => setSearchQuery('')}
                          className="absolute right-2.5 top-2.5 text-xs text-muted-foreground hover:text-foreground cursor-pointer"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>

                    <div className="w-[170px]">
                      <select
                        value={statusFilter}
                        onChange={(e) => setStatusFilter(e.target.value)}
                        className="w-full text-xs font-semibold p-1.5 h-8 rounded-md border border-border/80 bg-card text-foreground cursor-pointer"
                      >
                        <option value="ALL">{t('filter.all', 'All Statuses')}</option>
                        <option value="PENDING_UPLOAD">{t('filter.pending_upload', 'Pending Signed Upload')}</option>
                        <option value="SUBMITTED">{t('filter.submitted', 'Submitted Form 1')}</option>
                        <option value="APPROVED">{t('filter.approved', 'Form 1 Approved')}</option>
                        <option value="PAID">{t('filter.paid', 'Paid & Settled')}</option>
                        <option value="REJECTED">{t('filter.rejected', 'Rejected')}</option>
                        <option value="DRAFT">{t('filter.draft', 'Draft')}</option>
                      </select>
                    </div>

                    {(searchQuery || statusFilter !== 'ALL') && (
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => {
                          setSearchQuery('')
                          setStatusFilter('ALL')
                        }}
                        className="h-8 px-2 text-xs text-muted-foreground hover:text-rose-600 cursor-pointer"
                      >
                        {t('filter.reset', 'Reset')}
                      </Button>
                    )}
                  </div>
                </div>
              )}

              {/* Table / Empty State */}
              {claimsList.length === 0 ? (
                <div className="rounded-xl border border-dashed border-border/70 bg-card/50">
                  <div className="flex flex-col items-center py-14 text-center px-6">
                    <div className="rounded-2xl bg-muted/60 p-4 mb-4">
                      <Sprout className="h-10 w-10 text-muted-foreground/50" />
                    </div>
                    <p className="text-sm font-semibold">No Form-I Claims Filed Yet</p>
                    <p className="mt-1.5 text-xs text-muted-foreground max-w-sm">
                      {isKycVerified
                        ? 'Click "File New Claim" to start filing your Form-I land acquisition compensation claim.'
                        : 'Complete your KYC verification first to become eligible to file Form-I land compensation claims.'}
                    </p>
                    {isKycVerified ? (
                      <Button
                        size="sm"
                        variant="outline"
                        className="mt-5 gap-2 text-xs border-emerald-300 text-emerald-700 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 cursor-pointer"
                        onClick={() => {
                          setSelectedClaim(null)
                          setFormIMode('wizard')
                        }}
                      >
                        <FilePlus2 className="h-4 w-4" />
                        File Form-I Claim
                      </Button>
                    ) : (
                      <Button
                        size="sm"
                        className="mt-5 gap-2 text-xs bg-amber-600 hover:bg-amber-700 text-white"
                        onClick={() => window.location.href = '/'}
                      >
                        <ShieldCheck className="h-4 w-4" />
                        Complete KYC to Apply
                      </Button>
                    )}
                  </div>
                </div>
              ) : (
                <div className="rounded-xl border border-border/60 bg-card overflow-hidden shadow-2xs">
                  <DataTable
                    loading={isClaimsLoading}
                    searchable={false}
                    columns={
                      [
                        {
                          key: 'claim_code',
                          header: t('table.code', 'Code'),
                          sortable: true,
                          render: (r: Claim) => (
                            <span className="font-mono text-xs font-bold text-foreground">
                              {r.claim_code}
                            </span>
                          ),
                        },
                        {
                          key: 'claimant_name',
                          header: t('table.land_loser', 'Land Loser'),
                          sortable: true,
                          render: (r: Claim) => (
                            <div className="flex items-center gap-2.5">
                              <LandLoserAvatar
                                photoDocId={r.photo_doc_id}
                                name={r.claimant_name || fullName}
                              />
                              <div className="space-y-0.5 min-w-0">
                                <div className="font-bold text-xs text-foreground flex items-center gap-1.5 flex-wrap">
                                  <span>{r.claimant_name || fullName}</span>
                                  {r.gender && (
                                    <span className="text-[10px] text-muted-foreground font-normal">
                                      ({r.gender === 'M' ? 'Male' : r.gender === 'F' ? 'Female' : r.gender})
                                    </span>
                                  )}
                                </div>
                                {r.father_husband_name && (
                                  <div className="text-[10px] text-muted-foreground truncate max-w-[200px]">
                                    <span className="font-medium">S/o, D/o, W/o:</span> {r.father_husband_name}
                                  </div>
                                )}
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  {r.pan_number ? (
                                    <span className="text-[10px] font-mono font-semibold text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 px-1 py-0.2 rounded border border-emerald-200 dark:border-emerald-900">
                                      PAN: {r.pan_number}
                                    </span>
                                  ) : r.pan_number_masked ? (
                                    <span className="text-[10px] font-mono text-muted-foreground">
                                      PAN: {r.pan_number_masked}
                                    </span>
                                  ) : panLast4 ? (
                                    <span className="text-[10px] font-mono text-muted-foreground">
                                      PAN: •••• {panLast4}
                                    </span>
                                  ) : null}
                                  {r.date_of_birth && (
                                    <span className="text-[10px] text-muted-foreground">
                                      DOB: {r.date_of_birth}
                                    </span>
                                  )}
                                </div>
                                {r.epic_no && (
                                  <div className="text-[10px] text-muted-foreground font-mono">
                                    EPIC: {r.epic_no}
                                  </div>
                                )}
                              </div>
                            </div>
                          ),
                        },
                        {
                          key: 'plot_count',
                          header: t('table.plots', 'Plots'),
                          align: 'center',
                          sortable: true,
                          render: (r: Claim) => {
                            const count =
                              r.plot_count ||
                              (Array.isArray(r.plots) && r.plots.length > 0
                                ? r.plots.length
                                : Array.isArray(r.form_i_claim_plot) && r.form_i_claim_plot.length > 0
                                ? r.form_i_claim_plot.length
                                : 1)
                            return (
                              <Badge
                                variant="outline"
                                className="font-mono font-bold text-[10px] bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 border-slate-300 py-0 h-5"
                              >
                                {count} {t('table.plots_suffix', 'plot(s)')}
                              </Badge>
                            )
                          },
                        },
                        {
                          key: 'own_share_acres',
                          header: t('table.share', 'Share (ac)'),
                          align: 'right',
                          sortable: true,
                          render: (r: Claim) => (
                            <span className="tabular-nums font-semibold text-xs">
                              {formatNumber(r.own_share_acres, 4)} ac
                            </span>
                          ),
                        },
                        {
                          key: 'state',
                          header: t('table.status', 'Status'),
                          sortable: true,
                          render: (r: Claim) => (
                            <ClaimStatusBadge
                              claim={r}
                              paymentStatus={paymentStatusByClaimId.get(r.id)}
                            />
                          ),
                        },
                        {
                          key: 'payment_status',
                          header: t('table.payment_progress', 'Payment Progress'),
                          sortable: true,
                          render: (r: Claim) => {
                            const payStatus = paymentStatusByClaimId.get(r.id)
                            return (
                              <div className="flex flex-col gap-1 items-start">
                                <PaymentStatusBadge
                                  status={payStatus?.disbursement_status}
                                  totalAward={payStatus?.total_award}
                                  onClick={() => {
                                    setSelectedPaymentClaimId(r.id)
                                    setIsPaymentModalOpen(true)
                                  }}
                                />
                                {payStatus?.total_award ? (
                                  <span className="text-[10px] font-mono font-medium text-muted-foreground">
                                    ₹{Number(payStatus.total_award).toLocaleString('en-IN', { maximumFractionDigits: 2 })}
                                  </span>
                                ) : null}
                              </div>
                            )
                          },
                        },
                        {
                          key: 'sla',
                          header: t('table.sla', '21-day SLA'),
                          align: 'right',
                          render: (r: Claim) => {
                            const twEnds = r.transparency_window_ends_at
                              ? new Date(r.transparency_window_ends_at).getTime()
                              : (r.submitted_at ? new Date(r.submitted_at).getTime() + 21 * 86400000 : (r.entry_ts ? new Date(r.entry_ts).getTime() + 21 * 86400000 : null))
                            if (!twEnds)
                              return <span className="text-[10px] text-muted-foreground">—</span>
                            const days = r.daysRemaining !== null && r.daysRemaining !== undefined
                              ? r.daysRemaining
                              : Math.ceil((twEnds - Date.now()) / 86400000)
                            return (
                              <Badge
                                variant="outline"
                                className={
                                  days < 0
                                    ? 'border-rose-300 bg-rose-100 text-rose-700 text-[10px] py-0 h-5'
                                    : days < 5
                                    ? 'border-amber-300 bg-amber-100 text-amber-700 text-[10px] py-0 h-5'
                                    : 'border-emerald-300 bg-emerald-50 text-emerald-700 text-[10px] py-0 h-5'
                                }
                              >
                                <Clock className="mr-1 h-2.5 w-2.5" />
                                {days < 0 ? `expired ${-days}d ago` : `${days}d left`}
                              </Badge>
                            )
                          },
                        },
                        {
                          key: 'actions',
                          header: t('table.actions', 'Action'),
                          align: 'center',
                          render: (r: Claim) => {
                            const isSignedSubmitted = !!r.signed_form_i_doc_id
                            return (
                              <div className="flex items-center justify-center gap-1 flex-wrap">
                                {isSignedSubmitted && (
                                  <a
                                    href={`/api/files/download/${r.signed_form_i_doc_id}`}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="flex items-center gap-1.5 h-7 px-2 text-[11px] border border-emerald-600 text-emerald-700 hover:bg-emerald-50 dark:text-emerald-300 dark:border-emerald-700 dark:hover:bg-emerald-950/40 shadow-2xs font-semibold rounded-md cursor-pointer"
                                    title={t('actions.view_signed', 'View Signed Form 1')}
                                  >
                                    <Eye className="h-3 w-3" /> {t('actions.view_signed_copy', 'View Signed Form-I Copy')}
                                  </a>
                                )}
                                {!isSignedSubmitted && (
                                  <>
                                    <Button
                                      variant="outline"
                                      size="sm"
                                      onClick={() => {
                                        setSelectedClaim(r)
                                        setFormIMode('wizard')
                                      }}
                                      className="h-7 px-2 gap-1 text-[11px] border-amber-600 text-amber-700 hover:bg-amber-50 dark:text-amber-300 dark:border-amber-700 dark:hover:bg-amber-950/40 shadow-2xs font-semibold cursor-pointer"
                                      title={t('actions.edit_claim', 'Edit Claim')}
                                    >
                                      <Pencil className="h-3 w-3" /> {t('actions.edit', 'Edit')}
                                    </Button>

                                    <Button
                                      variant="outline"
                                      size="sm"
                                      onClick={() => setUploadingClaim(r)}
                                      className="h-7 px-2 gap-1 text-[11px] border-emerald-600 text-emerald-700 hover:bg-emerald-50 dark:text-emerald-300 dark:border-emerald-700 dark:hover:bg-emerald-950/40 shadow-2xs font-semibold cursor-pointer"
                                      title={t('actions.upload_signed', 'Upload Signed Form 1')}
                                    >
                                      <UploadCloud className="h-3 w-3" /> {t('actions.upload', 'Upload')}
                                    </Button>
                                  </>
                                )}

                                <Button
                                  variant="outline"
                                  size="sm"
                                  onClick={async () => {
                                    try {
                                      const res = await fetch(`/api/claims/${r.id}`)
                                      if (res.ok) {
                                        const fullClaim = await res.json()
                                        setSelectedClaim(fullClaim)
                                      } else {
                                        setSelectedClaim(r)
                                      }
                                    } catch {
                                      setSelectedClaim(r)
                                    }
                                    setFormIMode('view')
                                  }}
                                  className="h-7 px-2 gap-1 text-[11px] border-indigo-600 text-indigo-700 hover:bg-indigo-50 dark:text-indigo-300 dark:border-indigo-700 dark:hover:bg-indigo-950/40 shadow-2xs font-medium cursor-pointer"
                                  title={t('actions.normal_view', 'Normal View (Review & Certify Summary)')}
                                >
                                  <Eye className="h-3 w-3" /> {t('actions.view', 'View')}
                                </Button>

                                <Button
                                  variant="outline"
                                  size="sm"
                                  onClick={() => {
                                    setSelectedPaymentClaimId(r.id)
                                    setIsPaymentModalOpen(true)
                                  }}
                                  className="h-7 px-2 gap-1 text-[11px] border-blue-600 text-blue-700 hover:bg-blue-50 dark:text-blue-300 dark:border-blue-700 dark:hover:bg-blue-950/40 shadow-2xs font-semibold cursor-pointer"
                                  title={t('actions.track_payment', 'Track Payment Progress')}
                                >
                                  <Landmark className="h-3 w-3" /> {t('actions.payment_progress', 'Payment Progress')}
                                </Button>

                                <a
                                  href={`/api/claims/${encodeURIComponent(r.id)}/acknowledgment`}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="flex items-center gap-1 h-7 px-2 text-[11px] border border-emerald-600 text-emerald-700 hover:bg-emerald-50 dark:text-emerald-300 dark:border-emerald-700 dark:hover:bg-emerald-950/40 shadow-2xs font-semibold rounded-md cursor-pointer"
                                  title={t('actions.download_ack', 'Download Claim Acknowledgment Receipt')}
                                >
                                  <FileText className="h-3 w-3" /> {t('actions.ack_slip', 'Acknowledgment Slip')}
                                </a>
                              </div>
                            )
                          },
                        },
                      ] as Column<Claim>[]
                    }
                    data={filteredClaims}
                    getRowId={(r) => r.id}
                    pageSize={10}
                  />
                </div>
              )}
            </div>

            {/* Share Register Section */}
            {shareEntries.length > 0 && (
              <div>
                <h2 className="flex items-center gap-2 text-base font-bold mb-4">
                  <Landmark className="h-5 w-5 text-amber-600" />
                  Share Register Entries
                </h2>
                <div className="rounded-xl border border-border/60 bg-card overflow-hidden">
                  <div className="divide-y divide-border/50">
                    {shareEntries.map((s, i) => (
                      <div key={s.share_reg_id} className="flex items-center justify-between px-5 py-3">
                        <span className="font-mono text-xs text-muted-foreground">#{i + 1} — {s.share_reg_id}</span>
                        <Badge variant="outline" className="text-[10px]">{s.share_status}</Badge>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* Help Card */}
            <div className="rounded-xl border border-blue-100 bg-gradient-to-r from-blue-50/80 to-indigo-50/50 p-5 dark:border-blue-900/40 dark:from-blue-950/20 dark:to-indigo-950/20">
              <div className="flex items-start gap-4">
                <div className="rounded-xl bg-blue-100 p-2.5 dark:bg-blue-900/40 shrink-0">
                  <Info className="h-5 w-5 text-blue-600" />
                </div>
                <div>
                  <p className="text-sm font-bold text-blue-900 dark:text-blue-200">Need Help?</p>
                  <p className="mt-1 text-xs text-blue-700/80 dark:text-blue-400 leading-relaxed">
                    For assistance with your claim, contact your local ECL Unit Office or call the COALRR helpline.
                    Bring your PAN card, Aadhaar, and land documents for verification.
                  </p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <span className="flex items-center gap-1.5 rounded-md bg-white/70 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800 px-2.5 py-1 text-[11px] font-medium text-blue-700 dark:text-blue-300">
                      <Phone className="h-3 w-3" /> {citizenConfig.contact.tollFreeHelpline} ({citizenConfig.contact.helplineTiming})
                    </span>
                    <span className="flex items-center gap-1.5 rounded-md bg-white/70 dark:bg-blue-950/40 border border-blue-200 dark:border-blue-800 px-2.5 py-1 text-[11px] font-medium text-blue-700 dark:text-blue-300">
                      <MapPin className="h-3 w-3" /> Visit nearest ECL Unit Office
                    </span>
                  </div>
                </div>
              </div>
            </div>
              </div>
            )}
          </div>
        )}

      {/* Form-I Submission Success Dialog */}
      <FormISubmissionSuccessDialog
        claim={submittedSuccessClaim}
        onClose={() => setSubmittedSuccessClaim(null)}
        onProceedToUpload={(claim) => {
          setSubmittedSuccessClaim(null)
          setUploadingClaim(claim)
        }}
      />

      {/* Upload Workspace Dialog */}
      <Dialog
        open={!!uploadingClaim}
        onOpenChange={(open) => !open && setUploadingClaim(null)}
      >
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto p-4 bg-white dark:bg-slate-900 border-none">
          <DialogTitle className="sr-only">Form-I Document Upload Workspace</DialogTitle>
          {uploadingClaim && (
            <FormIUploadWorkspaceModal
              claim={uploadingClaim}
              onClose={() => {
                setUploadingClaim(null)
                loadCaps()
                refetchClaims()
                router.refresh()
              }}
            />
          )}
        </DialogContent>
      </Dialog>

      {/* Document Engine Workspace Modal */}
      <DocumentWorkspaceModal
        isOpen={isWorkspaceOpen}
        onOpenChange={setIsWorkspaceOpen}
        templateCode={workspaceTemplateCode}
        businessId={workspaceClaimId || ''}
      />

      {/* Citizen Payment Progress Tracking Dialog (§3.5 Payment Invisibility) */}
      <CitizenPaymentProgressDialog
        open={isPaymentModalOpen}
        onOpenChange={setIsPaymentModalOpen}
        claims={claimsList}
        initialClaimId={selectedPaymentClaimId}
        paymentStatuses={paymentStatusesData}
        onRefreshOverall={refetchPaymentStatus}
        isOverallLoading={isPaymentStatusRefetching}
      />
    </div>
  )
}
