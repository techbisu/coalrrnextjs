'use client'

import * as React from 'react'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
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
  Check,
  Users,
  Layers,
  ArrowRight,
  ExternalLink,
  Award,
  ClipboardCheck,
  Lock,
  Undo2,
  XCircle,
} from 'lucide-react'
import { Button } from '@/shared/components/ui/button'
import { Input } from '@/shared/components/ui/input'
import { Textarea } from '@/shared/components/ui/textarea'
import { Badge } from '@/shared/components/ui/badge'
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
} from '@/shared/components/ui/card'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/shared/components/ui/dialog'
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/shared/components/ui/form'
import { toast } from 'sonner'
import { cn } from '@/lib/utils'
import { CreateColonyDialog } from '@/shared/components/coalrr/colonies/CreateColonyDialog'
import { ManualMilestonePanel, type Milestone } from '@/shared/components/coalrr/ManualMilestonePanel'
import { GenericChecklistWorkspace } from '@/core/checklist/components/GenericChecklistWorkspace'
import { usePermission } from '@/core/authorization/hooks'
import { useAppTranslation } from '@/localization/hooks/useAppTranslation'
import { CHECKABLE_ENTITY_TYPES, MODULE_CODES } from '@/core/config/module-codes.config'
import { RNR_COLONY_STATES } from '@/core/workflow/flows/rnr.flow'
import {
  AdvanceColonyWorkflowSchema,
  type AdvanceColonyWorkflowInput,
} from '@/shared/schemas/colony.schema'

interface ColonySummary {
  colony_id: string
  colony_code: string
  colony_name: string
  proj_cd: string | null
  mouza_lgd: string | null
  total_plots: number
  is_urban: boolean
  status: string
  civic_amenities_certified?: boolean
  civic_amenities_certified_at?: string | null
  civic_amenities_certified_by?: string | null
  entry_by: string | null
  entry_ts: string | null
  counts: {
    total: number
    vacant: number
    allotted: number
    reserved: number
    handed_over?: number
  }
}

interface ColonyPlotItem {
  id: string
  colony_code: string
  plot_no: string
  area_sqm: number
  status: 'VACANT' | 'RESERVED' | 'ALLOTTED' | 'HANDED_OVER'
  allotted_paf_id?: string | null
  allotment_ref?: string | null
  allotted_at?: string | null
  possession_status?: string | null
  paf_family?: {
    paf_id: string
    family_head_name: string
    category: string
    pan_last4?: string | null
    aadhaar_last4?: string | null
  } | null
}

interface ColonyAllotmentDocketItem {
  allotment_id: string
  allotment_ref: string
  paf_id: string
  paf_head_name: string | null
  colony_code: string
  plot_no: string
  plot_area_sqm: number
  status: string
  possession_status: string | null
  deed_reg_no: string | null
  deed_reg_date: string | null
  created_at: string
}

interface ColonyTransitionOption {
  action: string
  from: string
  to: string
  targetStateLabel: string
  allowed: boolean
  blockedReason?: string
  metadata?: {
    label?: string
    variant?: string
  }
}

interface ColonyDetailPayload extends ColonySummary {
  plots: ColonyPlotItem[]
  allotment_dockets: ColonyAllotmentDocketItem[]
  workflow?: {
    process: {
      id: string
      state: string
      claimedBy: number | null
    } | null
    availableTransitions: ColonyTransitionOption[]
    claim: {
      isClaimed: boolean
      claimedBy: number | null
      isClaimedByMe: boolean
    } | null
  }
}

interface EligiblePaf {
  paf_id: string
  family_head_name: string
  category: string
  sc_st_obc?: string | null
  is_bpl?: boolean | null
  members_count: number
  proj_cd?: string | null
  award_no?: string | null
}

type PlotFilterStatus = 'ALL' | 'VACANT' | 'RESERVED' | 'ALLOTTED' | 'HANDED_OVER'

const VALIDATION_FALLBACKS: Record<string, string> = {
  'validation.required': 'This field is required',
  'validation.min_20_chars': 'Justification must be at least 20 characters',
  'validation.justification_min_20_chars': 'Justification must be at least 20 characters',
}

function getColonyStatusBadgeClass(status: string): string {
  const st = status.toUpperCase()
  if (st === RNR_COLONY_STATES.ACTIVE) {
    return 'border-success-500/40 bg-success-500/10 text-success-700 dark:text-success-300'
  }
  if (st === RNR_COLONY_STATES.REJECTED) {
    return 'border-destructive/40 bg-destructive/10 text-destructive'
  }
  if (st === RNR_COLONY_STATES.HQ_VETTING) {
    return 'border-brand-600/40 bg-brand-soft/10 text-brand-foreground-strong dark:text-brand-soft'
  }
  if (st === RNR_COLONY_STATES.AREA_VETTING) {
    return 'border-info-500/40 bg-info-500/10 text-info-700 dark:text-info-300'
  }
  return 'border-warning-500/40 bg-warning-500/10 text-warning-700 dark:text-warning-300'
}

function getDocketStatusBadgeClass(status: string): string {
  const st = status.toUpperCase()
  if (st === 'CLOSED') {
    return 'border-success-600/40 bg-success-500/10 text-success-700 dark:text-success-300'
  }
  if (st === 'CANCELLED') {
    return 'border-destructive/40 bg-destructive/10 text-destructive'
  }
  if (st === 'POSSESSION_GIVEN' || st === 'SANCTIONED') {
    return 'border-info-500/40 bg-info-500/10 text-info-700 dark:text-info-300'
  }
  if (st === 'PLOT_SELECTED' || st === 'ALLOTMENT_ORDER_DRAFTED') {
    return 'border-warning-500/40 bg-warning-500/10 text-warning-700 dark:text-warning-300'
  }
  return 'border-muted-400/50 bg-slate-500/10 text-slate-700 dark:text-slate-300'
}

export function ResettlementColonyView() {
  const queryClient = useQueryClient()
  const searchParams = useSearchParams()
  const colonyQueryParam = searchParams?.get('colony')?.trim() || ''
  const t = useAppTranslation('rnr')
  const tWorkflow = useAppTranslation('workflow')
  const { hasAnyPermission } = usePermission()
  const canCreateColony = hasAnyPermission(['rnr.create', 'colony.create', 'admin', '*'])
  const canCertifyAmenities = hasAnyPermission([
    'rnr.area_vet',
    'rnr.hq_vet',
    'rnr.assemble',
    'rnr.create',
    'workflow.approve',
    'admin',
    '*',
  ])

  const [selectedColonyCode, setSelectedColonyCode] = React.useState<string>('')
  const lastAppliedQueryParamRef = React.useRef<string>('')
  const [plotFilter, setPlotFilter] = React.useState<PlotFilterStatus>('ALL')
  const [searchQuery, setSearchQuery] = React.useState<string>('')

  // Dialog states
  const [newColonyOpen, setNewColonyOpen] = React.useState<boolean>(false)
  const [pairingModalOpen, setPairingModalOpen] = React.useState<boolean>(false)
  const [selectedPlotForPairing, setSelectedPlotForPairing] =
    React.useState<ColonyPlotItem | null>(null)
  const [selectedPafId, setSelectedPafId] = React.useState<string>('')
  const [pafSearchQuery, setPafSearchQuery] = React.useState<string>('')
  const [createdDraftDocket, setCreatedDraftDocket] = React.useState<{
    allotment_id?: string
    allotment_ref: string
    paf_id: string
    plot_no: string
  } | null>(null)

  // Colony workflow transition dialog state
  const [pendingTransition, setPendingTransition] =
    React.useState<ColonyTransitionOption | null>(null)

  const transitionForm = useForm<AdvanceColonyWorkflowInput>({
    resolver: zodResolver(AdvanceColonyWorkflowSchema) as any,
    mode: 'onTouched',
    reValidateMode: 'onChange',
    defaultValues: {
      action: '',
      toState: '',
      justification: '',
      recommendation: '',
    },
  })

  // 1. Fetch Colonies
  const {
    data: colonies = [],
    isLoading: coloniesLoading,
    refetch: refetchColonies,
  } = useQuery<ColonySummary[]>({
    queryKey: ['resettlement-colonies'],
    queryFn: async () => {
      const res = await fetch('/api/rnr-payrolls/colonies')
      if (!res.ok) throw new Error('Failed to load colonies')
      const json = await res.json()
      return json.data || json
    },
  })

  React.useEffect(() => {
    if (colonies.length === 0) return

    if (colonyQueryParam && lastAppliedQueryParamRef.current !== colonyQueryParam) {
      const targetUpper = colonyQueryParam.toUpperCase()
      const matched = colonies.find(
        (c) =>
          c.colony_code === colonyQueryParam ||
          c.colony_id === colonyQueryParam ||
          c.colony_code.toUpperCase() === targetUpper ||
          c.colony_id.toUpperCase() === targetUpper
      )
      if (matched) {
        lastAppliedQueryParamRef.current = colonyQueryParam
        setSelectedColonyCode(matched.colony_code)
        setPlotFilter('ALL')
        return
      }
    }

    if (!selectedColonyCode) {
      setSelectedColonyCode(colonies[0].colony_code)
    }
  }, [colonies, colonyQueryParam, selectedColonyCode])

  const selectedListColony = React.useMemo(() => {
    return (
      colonies.find((c) => c.colony_code.toUpperCase() === selectedColonyCode.toUpperCase()) ||
      colonies[0] ||
      null
    )
  }, [colonies, selectedColonyCode])

  // 2. Fetch Colony Detail (includes workflow status, plots, allotment dockets, transitions)
  const {
    data: colonyDetail,
    isLoading: detailLoading,
  } = useQuery<ColonyDetailPayload | null>({
    queryKey: ['colony-detail', selectedListColony?.colony_code],
    enabled: Boolean(selectedListColony?.colony_code),
    queryFn: async () => {
      const code = selectedListColony!.colony_code
      const res = await fetch(`/api/rnr-payrolls/colonies/${encodeURIComponent(code)}`)
      if (!res.ok) return null
      const json = await res.json()
      return json.data || json
    },
  })

  const activeColony: ColonySummary | null = colonyDetail || selectedListColony

  // 3. Fallback Plots query if detail endpoint did not return plots
  const { data: fallbackPlots = [], isLoading: plotsFallbackLoading } = useQuery<ColonyPlotItem[]>({
    queryKey: ['colony-plots', activeColony?.colony_code],
    enabled: Boolean(activeColony?.colony_code && !colonyDetail?.plots),
    queryFn: async () => {
      const res = await fetch(
        `/api/rnr-payrolls/colonies/${encodeURIComponent(activeColony!.colony_code)}/plots`
      )
      if (!res.ok) throw new Error('Failed to load colony plots')
      const json = await res.json()
      return json.data || json
    },
  })

  const plots = colonyDetail?.plots ?? fallbackPlots
  const plotsLoading = (detailLoading && !colonyDetail) || plotsFallbackLoading
  const allotmentDockets = colonyDetail?.allotment_dockets ?? []

  // 4. Milestones for Colony when in HQ_VETTING
  const isHqVetting =
    (activeColony?.status || '').toUpperCase() === RNR_COLONY_STATES.HQ_VETTING

  const { data: colonyMilestones = [] } = useQuery<Milestone[]>({
    queryKey: ['colony-milestones', activeColony?.colony_id],
    enabled: Boolean(activeColony?.colony_id && isHqVetting),
    queryFn: async () => {
      const res = await fetch(
        `/api/milestones/${CHECKABLE_ENTITY_TYPES.RNR_COLONY}/${encodeURIComponent(
          activeColony!.colony_id
        )}`
      )
      if (!res.ok) return []
      const data = await res.json()
      return data.milestones || []
    },
  })

  // 5. Fetch Eligible Displaced PAFs for Pairing (backed by rnr.resettlement_candidate)
  const { data: eligiblePafs = [], isLoading: pafsLoading } = useQuery<EligiblePaf[]>({
    queryKey: ['eligible-displaced-pafs', activeColony?.colony_code],
    enabled: Boolean(
      pairingModalOpen &&
        activeColony?.colony_code &&
        (activeColony.status || '').toUpperCase() === RNR_COLONY_STATES.ACTIVE
    ),
    queryFn: async () => {
      const res = await fetch(
        `/api/rnr-payrolls/colonies/${encodeURIComponent(activeColony!.colony_code)}/eligible-pafs`
      )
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
      allotted += (c.counts?.allotted || 0) + (c.counts?.handed_over || 0)
      vacant += c.counts?.vacant || 0
      reserved += c.counts?.reserved || 0
    }

    return { totalColonies, totalPlots, allotted, vacant, reserved }
  }, [colonies])

  // Mutations
  const invalidateColonyQueries = React.useCallback(() => {
    queryClient.invalidateQueries({ queryKey: ['resettlement-colonies'] })
    queryClient.invalidateQueries({ queryKey: ['colony-detail', activeColony?.colony_code] })
    queryClient.invalidateQueries({ queryKey: ['colony-plots', activeColony?.colony_code] })
    queryClient.invalidateQueries({ queryKey: ['eligible-displaced-pafs'] })
    queryClient.invalidateQueries({ queryKey: ['colony-milestones', activeColony?.colony_id] })
    queryClient.invalidateQueries({ queryKey: ['workflow-header'] })
    queryClient.invalidateQueries({ queryKey: ['workflow-inbox'] })
    queryClient.invalidateQueries({ queryKey: ['workflow-spine-inbox'] })
  }, [queryClient, activeColony?.colony_code, activeColony?.colony_id])

  const advanceColonyMutation = useMutation({
    mutationFn: async (payload: AdvanceColonyWorkflowInput) => {
      if (!activeColony) throw new Error('No active colony selected')
      const res = await fetch(
        `/api/rnr-payrolls/colonies/${encodeURIComponent(activeColony.colony_code)}/advance`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        }
      )
      const json = await res.json().catch(() => ({}))
      if (!res.ok) {
        throw new Error(json.error || 'Failed to advance colony workflow')
      }
      return json.data || json
    },
    onSuccess: (data) => {
      toast.success(
        t('colony.workflow_advanced', 'Colony workflow updated'),
        {
          description: `${data.fromState} → ${data.toState}`,
        }
      )
      setPendingTransition(null)
      transitionForm.reset()
      invalidateColonyQueries()
    },
    onError: (err: Error) => {
      toast.error(t('colony.workflow_advance_failed', 'Workflow transition blocked'), {
        description: err.message,
      })
    },
  })

  const claimColonyMutation = useMutation({
    mutationFn: async (processId: string) => {
      const res = await fetch('/api/workflow/spine/claim', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ processId, action: 'CLAIM' }),
      })
      const json = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(json.error || 'Failed to claim colony workflow')
      return json
    },
    onSuccess: () => {
      toast.success(t('colony.claimed_to_desk', 'Colony workflow claimed to your desk'))
      invalidateColonyQueries()
    },
    onError: (err: Error) => {
      toast.error(t('colony.claim_failed', 'Failed to claim workflow'), {
        description: err.message,
      })
    },
  })

  const certifyAmenitiesMutation = useMutation({
    mutationFn: async (colonyCode: string) => {
      const res = await fetch(
        `/api/rnr-payrolls/colonies/${encodeURIComponent(colonyCode)}/certify-amenities`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({}),
        }
      )
      const json = await res.json().catch(() => ({}))
      if (!res.ok) {
        throw new Error(json.error || 'Failed to certify civic amenities')
      }
      return json.data || json
    },
    onSuccess: () => {
      toast.success(
        t('colony.amenities_certified_success', 'Civic Amenities Certified'),
        {
          description: t(
            'colony.amenities_certified_desc',
            'Plot possession handover is now unlocked for this colony.'
          ),
        }
      )
      invalidateColonyQueries()
    },
    onError: (err: Error) => {
      toast.error(t('colony.amenities_certify_failed', 'Certification Failed'), {
        description: err.message,
      })
    },
  })

  const addColonyMilestoneMutation = useMutation({
    mutationFn: async (milestone: {
      milestone_type: string
      authority: string
      reference_no?: string
      outcome: string
      remarks?: string
      document_id?: string | null
    }) => {
      if (!activeColony) throw new Error('No active colony selected')
      const res = await fetch(
        `/api/milestones/${CHECKABLE_ENTITY_TYPES.RNR_COLONY}/${encodeURIComponent(
          activeColony.colony_id
        )}`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(milestone),
        }
      )
      const json = await res.json().catch(() => ({}))
      if (!res.ok) {
        throw new Error(json.message || json.error || 'Failed to record milestone')
      }
      return json
    },
    onSuccess: () => {
      invalidateColonyQueries()
    },
  })

  // Mutation: Initiate DRAFT Colony Plot Allotment Docket
  const allotMutation = useMutation({
    mutationFn: async (payload: {
      colony_code: string
      plot_no: string
      paf_id: string
      year: number
    }) => {
      const res = await fetch('/api/rnr-payrolls/colony-allotment', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
      if (!res.ok) {
        const err = await res.json().catch(() => ({}))
        throw new Error(err.error || 'Failed to initiate allotment docket')
      }
      return await res.json()
    },
    onSuccess: (res) => {
      const rec = res.data || res
      toast.success(
        t('colony.draft_docket_created', 'Draft Allotment Docket Created'),
        {
          description: `Ref ${rec.allotment_ref} initiated for PAF ${rec.paf_id} on plot ${rec.plot_no}`,
        }
      )
      setCreatedDraftDocket({
        allotment_id: rec.allotment_id,
        allotment_ref: rec.allotment_ref,
        paf_id: rec.paf_id,
        plot_no: rec.plot_no,
      })
      setPairingModalOpen(false)
      setSelectedPlotForPairing(null)
      setSelectedPafId('')
      invalidateColonyQueries()
    },
    onError: (err: Error) => {
      toast.error(t('colony.allotment_blocked', 'Allotment Blocked by Statutory Invariant'), {
        description: err.message,
      })
    },
  })

  // Deduplicate FORWARD alias when a named transition already points to the same target state
  const colonyTransitions = React.useMemo(() => {
    const raw = colonyDetail?.workflow?.availableTransitions ?? []
    const byTarget = new Map<string, ColonyTransitionOption>()
    for (const tr of raw) {
      const existing = byTarget.get(tr.to)
      if (!existing || existing.action === 'FORWARD') {
        byTarget.set(tr.to, tr)
      }
    }
    return Array.from(byTarget.values())
  }, [colonyDetail?.workflow?.availableTransitions])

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

  const isColonyActive =
    (activeColony?.status || '').toUpperCase() === RNR_COLONY_STATES.ACTIVE
  const isColonyRejected =
    (activeColony?.status || '').toUpperCase() === RNR_COLONY_STATES.REJECTED

  const handleOpenPairingModal = (plot: ColonyPlotItem) => {
    if (plot.status !== 'VACANT' || !isColonyActive) return
    setSelectedPlotForPairing(plot)
    setSelectedPafId('')
    setPairingModalOpen(true)
  }

  const handleConfirmPairing = () => {
    if (!selectedPlotForPairing || !selectedPafId || !activeColony) {
      toast.error(
        t('colony.select_paf_required', 'Please select an eligible displaced PAF to initiate a docket')
      )
      return
    }

    allotMutation.mutate({
      colony_code: activeColony.colony_code,
      plot_no: selectedPlotForPairing.plot_no,
      paf_id: selectedPafId,
      year: new Date().getFullYear(),
    })
  }

  const openColonyTransitionDialog = (tr: ColonyTransitionOption) => {
    setPendingTransition(tr)
    transitionForm.reset({
      action: tr.action,
      toState: tr.to,
      justification: '',
      recommendation: '',
    })
  }

  const translateValidation = React.useCallback(
    (key: string) => t(key, VALIDATION_FALLBACKS[key] ?? key),
    [t]
  )

  return (
    <div className="space-y-6 p-6">
      {/* Top Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <div className="h-9 w-9 rounded-lg bg-success-600/10 text-success-600 dark:bg-success-500/20 dark:text-success-400 flex items-center justify-center font-bold">
              <Home className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-xl font-bold tracking-tight text-foreground flex items-center gap-2">
                {t('colony.page_title', 'Resettlement Colony Management')}
                <Badge
                  variant="outline"
                  className="text-xs font-mono border-success-500/40 text-success-600 dark:text-success-400"
                >
                  {t('colony.module_badge', 'Module 10')}
                </Badge>
              </h1>
              <p className="text-xs text-muted-foreground">
                {t(
                  'colony.page_subtitle',
                  'Statutory residential township planning, approval workflow, civic amenities certification, and displaced PAF allotment dockets'
                )}
              </p>
            </div>
          </div>
        </div>

        {canCreateColony && (
          <Button
            onClick={() => setNewColonyOpen(true)}
            className="gap-2 bg-success-600 hover:bg-success-700 text-white shadow-xs"
          >
            <Plus className="h-4 w-4" />
            {t('colony.new_colony_btn', 'New Resettlement Colony')}
          </Button>
        )}
      </div>

      {/* Metrics Cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="rounded-xl border border-border/60 bg-card p-4 shadow-xs">
          <div className="flex items-center justify-between text-muted-foreground mb-1">
            <span className="text-xs font-medium">
              {t('colony.metric_total_colonies', 'Total Colonies')}
            </span>
            <Building2 className="h-4 w-4 text-success-500" />
          </div>
          <div className="text-2xl font-bold tracking-tight text-foreground">
            {globalMetrics.totalColonies}
          </div>
          <p className="text-xs text-muted-foreground mt-1">
            {t('colony.metric_total_colonies_sub', 'Master township sites')}
          </p>
        </div>

        <div className="rounded-xl border border-border/60 bg-card p-4 shadow-xs">
          <div className="flex items-center justify-between text-muted-foreground mb-1">
            <span className="text-xs font-medium">
              {t('colony.metric_demarcated_plots', 'Demarcated Plots')}
            </span>
            <Layers className="h-4 w-4 text-info-500" />
          </div>
          <div className="text-2xl font-bold tracking-tight text-foreground">
            {globalMetrics.totalPlots}
          </div>
          <p className="text-xs text-muted-foreground mt-1">
            {t('colony.metric_demarcated_plots_sub', 'Total planned parcels')}
          </p>
        </div>

        <div className="rounded-xl border border-border/60 bg-card p-4 shadow-xs">
          <div className="flex items-center justify-between text-muted-foreground mb-1">
            <span className="text-xs font-medium">
              {t('colony.metric_allotted', 'Allotted / Handed Over')}
            </span>
            <UserCheck className="h-4 w-4 text-info-500" />
          </div>
          <div className="text-2xl font-bold tracking-tight text-info-600 dark:text-info-400">
            {globalMetrics.allotted}
          </div>
          <p className="text-xs text-muted-foreground mt-1">
            {globalMetrics.totalPlots > 0
              ? `${Math.round((globalMetrics.allotted / globalMetrics.totalPlots) * 100)}% occupancy`
              : '0% occupancy'}
          </p>
        </div>

        <div className="rounded-xl border border-border/60 bg-card p-4 shadow-xs">
          <div className="flex items-center justify-between text-muted-foreground mb-1">
            <span className="text-xs font-medium">
              {t('colony.metric_vacant', 'Available Vacant')}
            </span>
            <CheckCircle2 className="h-4 w-4 text-success-500" />
          </div>
          <div className="text-2xl font-bold tracking-tight text-success-600 dark:text-success-400">
            {globalMetrics.vacant}
          </div>
          <p className="text-xs text-muted-foreground mt-1">
            {t('colony.metric_vacant_sub', 'Ready for pairing (BR-46)')}
          </p>
        </div>
      </div>

      {/* Created Draft Docket Quick Banner */}
      {createdDraftDocket && (
        <div className="rounded-xl border border-success-500/40 bg-success-50/70 dark:bg-success-950/30 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
          <div className="flex items-start gap-2.5">
            <CheckCircle2 className="h-4 w-4 text-success-600 shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold text-success-900 dark:text-success-200">
                {t('colony.draft_docket_banner_title', 'Draft Allotment Docket Initiated')} —{' '}
                <span className="font-mono">{createdDraftDocket.allotment_ref}</span>
              </p>
              <p className="text-success-800/90 dark:text-success-300">
                {t(
                  'colony.draft_docket_banner_desc',
                  {
                    paf_id: createdDraftDocket.paf_id,
                    plot_no: createdDraftDocket.plot_no,
                  },
                  'PAF {paf_id} / Plot {plot_no} is in DRAFT. Open the docket to advance verification, earmark the plot, sanction, and hand over possession.'
                )}
              </p>
            </div>
          </div>
          {createdDraftDocket.allotment_id && (
            <Button asChild size="sm" className="bg-success-600 hover:bg-success-700 text-white shrink-0">
              <Link href={`/resettlement-colony/dockets/${createdDraftDocket.allotment_id}`}>
                {t('colony.open_docket_btn', 'Open Docket')}
                <ExternalLink className="h-3.5 w-3.5 ml-1.5" />
              </Link>
            </Button>
          )}
        </div>
      )}

      {/* Colony Selector & Active Summary + Approval Banner */}
      <div className="rounded-xl border border-border/60 bg-card p-5 space-y-4 shadow-xs">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-border/50 pb-4">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
              {t('colony.select_colony_label', 'Select Colony:')}
            </span>
            {coloniesLoading ? (
              <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
            ) : colonies.length === 0 ? (
              <span className="text-xs text-muted-foreground italic">
                {t('colony.no_colonies_yet', 'No colonies registered yet. Create one above.')}
              </span>
            ) : (
              <div className="flex flex-wrap gap-1.5">
                {colonies.map((colony) => (
                  <button
                    key={colony.colony_code}
                    type="button"
                    onClick={() => {
                      setSelectedColonyCode(colony.colony_code)
                      setPlotFilter('ALL')
                    }}
                    className={cn(
                      'px-3 py-1.5 rounded-lg text-xs font-medium transition-all flex items-center gap-2 border',
                      selectedColonyCode.toUpperCase() === colony.colony_code.toUpperCase()
                        ? 'bg-success-600 text-white border-success-600 shadow-xs'
                        : 'bg-muted/50 text-foreground border-border/60 hover:bg-muted'
                    )}
                  >
                    <span>{colony.colony_name}</span>
                    <Badge
                      variant="secondary"
                      className={cn(
                        'px-1.5 py-0 text-xs font-mono',
                        selectedColonyCode.toUpperCase() === colony.colony_code.toUpperCase()
                          ? 'bg-success-700 text-white'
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
          <>
            {/* Colony Metadata Strip */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-xs pt-1">
              <div className="flex items-center gap-2 text-muted-foreground">
                <Building2 className="h-4 w-4 text-success-600 dark:text-success-400 shrink-0" />
                <div>
                  <span className="font-semibold text-foreground">{activeColony.colony_name}</span>
                  <p className="text-xs font-mono">{activeColony.colony_code}</p>
                </div>
              </div>

              <div className="flex items-center gap-2 text-muted-foreground">
                <MapPin className="h-4 w-4 text-info-600 dark:text-info-400 shrink-0" />
                <div>
                  <span>{t('colony.standard_plot_size', 'Standard Plot Size:')}</span>
                  <p className="font-semibold text-foreground">
                    {activeColony.is_urban
                      ? '100.00 sqm (Urban / Peri-Urban)'
                      : '150.00 – 200.00 sqm (Rural)'}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 text-muted-foreground">
                <Layers className="h-4 w-4 text-warning-600 dark:text-warning-400 shrink-0" />
                <div>
                  <span>{t('colony.layout_capacity', 'Layout Capacity:')}</span>
                  <p className="font-semibold text-foreground">
                    {activeColony.counts?.total || activeColony.total_plots} Total Plots (
                    {activeColony.counts?.allotted || 0} Allotted, {activeColony.counts?.vacant || 0}{' '}
                    Vacant)
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 text-muted-foreground">
                <ShieldCheck className="h-4 w-4 text-success-600 dark:text-success-400 shrink-0" />
                <div>
                  <span>{t('colony.statutory_invariant', 'Statutory Invariant:')}</span>
                  <p className="font-semibold text-foreground">
                    BR-46 / DEC-36 (Single Plot per Displaced PAF)
                  </p>
                </div>
              </div>
            </div>

            {/* Colony Approval Banner & Controls */}
            <div
              data-testid="colony-approval-banner"
              className="rounded-xl border border-border/70 bg-muted/20 p-4 space-y-3"
            >
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                <div className="flex flex-wrap items-center gap-2.5 text-xs">
                  <span className="font-semibold text-foreground">
                    {t('colony.approval_status_label', 'Colony Approval Status:')}
                  </span>
                  <Badge
                    variant="outline"
                    data-testid="colony-status-badge"
                    className={cn(
                      'font-mono text-xs font-semibold px-2.5 py-0.5',
                      getColonyStatusBadgeClass(activeColony.status)
                    )}
                  >
                    {activeColony.status}
                  </Badge>

                  {isColonyActive && (
                    <Badge
                      variant="outline"
                      data-testid="civic-amenities-badge"
                      className={cn(
                        'text-xs font-medium px-2.5 py-0.5',
                        activeColony.civic_amenities_certified
                          ? 'border-success-500/40 bg-success-500/10 text-success-700 dark:text-success-300'
                          : 'border-warning-500/40 bg-warning-500/10 text-warning-700 dark:text-warning-300'
                      )}
                    >
                      {activeColony.civic_amenities_certified
                        ? t('colony.amenities_certified_badge', 'Civic Amenities Certified')
                        : t(
                            'colony.amenities_pending_badge',
                            'Civic Amenities Certification Pending'
                          )}
                    </Badge>
                  )}
                </div>

                {/* Action buttons */}
                <div className="flex flex-wrap items-center gap-2">
                  {!isColonyActive &&
                    !isColonyRejected &&
                    colonyDetail?.workflow?.process &&
                    !colonyDetail?.workflow?.claim?.isClaimed && (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={claimColonyMutation.isPending}
                        onClick={() => claimColonyMutation.mutate(colonyDetail.workflow!.process!.id)}
                        className="h-8 text-xs gap-1.5"
                      >
                        {claimColonyMutation.isPending && (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        )}
                        {t('colony.claim_to_desk', 'Claim to My Desk')}
                      </Button>
                    )}

                  {!isColonyActive &&
                    !isColonyRejected &&
                    colonyTransitions.map((tr) => {
                      const isReturn = tr.action === 'RETURN'
                      const isReject = tr.action === 'REJECT'
                      return (
                        <Button
                          key={`${tr.action}-${tr.to}`}
                          type="button"
                          size="sm"
                          variant={isReject ? 'destructive' : isReturn ? 'outline' : 'default'}
                          disabled={!tr.allowed}
                          title={tr.blockedReason || undefined}
                          onClick={() => openColonyTransitionDialog(tr)}
                          className={cn(
                            'h-8 text-xs gap-1.5',
                            !isReject &&
                              !isReturn &&
                              'bg-success-600 hover:bg-success-700 text-white'
                          )}
                        >
                          {isReject ? (
                            <XCircle className="h-3.5 w-3.5" />
                          ) : isReturn ? (
                            <Undo2 className="h-3.5 w-3.5" />
                          ) : (
                            <ArrowRight className="h-3.5 w-3.5" />
                          )}
                          {tr.metadata?.label || tr.action}
                        </Button>
                      )
                    })}

                  {isColonyActive &&
                    !activeColony.civic_amenities_certified &&
                    canCertifyAmenities && (
                      <Button
                        type="button"
                        size="sm"
                        disabled={certifyAmenitiesMutation.isPending}
                        onClick={() => certifyAmenitiesMutation.mutate(activeColony.colony_code)}
                        className="h-8 text-xs gap-1.5 bg-info-600 hover:bg-info-700 text-white"
                      >
                        {certifyAmenitiesMutation.isPending ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <ClipboardCheck className="h-3.5 w-3.5" />
                        )}
                        {t('colony.certify_amenities_btn', 'Certify Civic Amenities')}
                      </Button>
                    )}
                </div>
              </div>

              {/* Disabled plot allotment notice when colony is not ACTIVE */}
              {!isColonyActive && (
                <div
                  role="status"
                  className="rounded-lg border border-warning-500/40 bg-warning-50/70 dark:bg-warning-950/30 p-3 text-xs text-warning-900 dark:text-warning-200 flex items-start gap-2"
                >
                  <Lock className="h-4 w-4 text-warning-600 dark:text-warning-400 shrink-0 mt-0.5" />
                  <div>
                    <p className="font-semibold">
                      {t(
                        'colony.allotment_locked_notice_title',
                        'Plot Allotment Disabled Until Colony is ACTIVE'
                      )}
                    </p>
                    <p className="text-xs opacity-90">
                      {t(
                        'colony.allotment_locked_notice_desc',
                        'Complete Unit, Area, and HQ L&RE approval (with offline CMD Sanction milestone) to activate this colony before initiating PAF plot allotment dockets.'
                      )}
                    </p>
                  </div>
                </div>
              )}

              {/* Offline Milestones Panel during HQ_VETTING */}
              {isHqVetting && (
                <Card className="border-brand-soft-ring/30 bg-card shadow-none">
                  <CardHeader className="pb-2">
                    <CardTitle className="text-sm flex items-center gap-2">
                      <Award className="h-4 w-4 text-brand" />
                      {t(
                        'colony.hq_milestones_title',
                        'Offline Apex Sanctions (CMD Sanction / Corporate Board)'
                      )}
                    </CardTitle>
                    <CardDescription className="text-xs">
                      {t(
                        'colony.hq_milestones_desc',
                        'Record RNR_CMD_SANCTION (and RNR_BOARD_APPROVAL if policy relaxation applies) to activate this colony.'
                      )}
                    </CardDescription>
                  </CardHeader>
                  <CardContent>
                    <ManualMilestonePanel
                      entityType={CHECKABLE_ENTITY_TYPES.RNR_COLONY}
                      entityId={activeColony.colony_id}
                      milestones={colonyMilestones}
                      readOnly={false}
                      onAddSubmit={async (m) => {
                        await addColonyMilestoneMutation.mutateAsync(m)
                      }}
                    />
                  </CardContent>
                </Card>
              )}

              {/* Statutory Checklist Workspace (RNR_COLONY — enforces UNIT_SUBMITTED -> AREA_VETTING guard) */}
              <GenericChecklistWorkspace
                moduleCode={MODULE_CODES.RNR_COLONY}
                checkableType={CHECKABLE_ENTITY_TYPES.RNR_COLONY}
                checkableId={activeColony.colony_id}
                title={tWorkflow('checklist_rules', 'Statutory Checklist Requirements')}
                description={t(
                  'colony.checklist_desc',
                  'Complete statutory site verification, census entitlement, and valuation checklist items before Area Vetting.'
                )}
                readonly={isColonyActive || isColonyRejected}
                onChanged={() => {
                  queryClient.invalidateQueries({
                    queryKey: ['colony-detail', activeColony.colony_code],
                  })
                  queryClient.invalidateQueries({
                    queryKey: ['resettlement-colonies'],
                  })
                }}
              />
            </div>
          </>
        )}
      </div>

      {/* Plot Matrix Section Header & Filters */}
      <div className="space-y-4">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-foreground flex items-center gap-2">
              <span>{t('colony.plot_matrix_title', 'Interactive Cadastral Plot Matrix')}</span>
              <Badge variant="outline" className="text-xs font-mono">
                {filteredPlots.length} Plots Shown
              </Badge>
            </h2>
            <p className="text-xs text-muted-foreground">
              {isColonyActive
                ? t(
                    'colony.plot_matrix_desc_active',
                    'Color-coded demarcation grid. Click any vacant green parcel to initiate a DRAFT allotment docket for an eligible displaced PAF.'
                  )
                : t(
                    'colony.plot_matrix_desc_locked',
                    'Preview mode — plot pairing is locked until this resettlement colony reaches ACTIVE status.'
                  )}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Filter Tabs */}
            <div className="flex flex-wrap items-center rounded-lg border border-border/60 bg-muted/30 p-1 text-xs">
              <button
                type="button"
                onClick={() => setPlotFilter('ALL')}
                className={cn(
                  'px-2.5 py-1 rounded-md font-medium transition-all',
                  plotFilter === 'ALL'
                    ? 'bg-card text-foreground shadow-xs font-semibold'
                    : 'text-muted-foreground hover:text-foreground'
                )}
              >
                {t('colony.filter_all', 'All')} ({plots.length})
              </button>
              <button
                type="button"
                onClick={() => setPlotFilter('VACANT')}
                className={cn(
                  'px-2.5 py-1 rounded-md font-medium transition-all flex items-center gap-1.5',
                  plotFilter === 'VACANT'
                    ? 'bg-success-600 text-white shadow-xs font-semibold'
                    : 'text-success-600 dark:text-success-400 hover:text-success-700'
                )}
              >
                <span className="h-2 w-2 rounded-full bg-success-500 inline-block" />
                {t('colony.status_vacant', 'Vacant')}
              </button>
              <button
                type="button"
                onClick={() => setPlotFilter('RESERVED')}
                className={cn(
                  'px-2.5 py-1 rounded-md font-medium transition-all flex items-center gap-1.5',
                  plotFilter === 'RESERVED'
                    ? 'bg-warning-600 text-white shadow-xs font-semibold'
                    : 'text-warning-600 dark:text-warning-400 hover:text-warning-700'
                )}
              >
                <span className="h-2 w-2 rounded-full bg-warning-500 inline-block" />
                {t('colony.status_reserved', 'Reserved')}
              </button>
              <button
                type="button"
                onClick={() => setPlotFilter('ALLOTTED')}
                className={cn(
                  'px-2.5 py-1 rounded-md font-medium transition-all flex items-center gap-1.5',
                  plotFilter === 'ALLOTTED'
                    ? 'bg-info-600 text-white shadow-xs font-semibold'
                    : 'text-info-600 dark:text-info-400 hover:text-info-700'
                )}
              >
                <span className="h-2 w-2 rounded-full bg-info-500 inline-block" />
                {t('colony.status_allotted', 'Allotted')}
              </button>
              <button
                type="button"
                onClick={() => setPlotFilter('HANDED_OVER')}
                className={cn(
                  'px-2.5 py-1 rounded-md font-medium transition-all flex items-center gap-1.5',
                  plotFilter === 'HANDED_OVER'
                    ? 'bg-brand text-white shadow-xs font-semibold'
                    : 'text-brand dark:text-brand-foreground-strong hover:text-brand-foreground-strong'
                )}
              >
                <span className="h-2 w-2 rounded-full bg-brand-600 inline-block" />
                {t('colony.status_handed_over', 'Handed Over')}
              </button>
            </div>

            {/* Search Input */}
            <div className="relative w-48 sm:w-64">
              <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
              <Input
                placeholder={t('colony.search_plots_ph', 'Search plot or PAF ID...')}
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
            <Loader2 className="h-8 w-8 animate-spin text-success-600 mb-2" />
            <p className="text-xs text-muted-foreground">
              {t('colony.loading_plots', 'Demarcating colony plot grid...')}
            </p>
          </div>
        ) : filteredPlots.length === 0 ? (
          <div className="flex flex-col items-center justify-center p-12 rounded-xl border border-dashed border-border/60 bg-muted/10 text-center">
            <AlertCircle className="h-8 w-8 text-muted-foreground mb-2" />
            <p className="text-sm font-semibold text-foreground">
              {t('colony.no_plots_found', 'No plots found matching filter')}
            </p>
            <p className="text-xs text-muted-foreground mt-1">
              {t('colony.no_plots_hint', 'Try resetting the status filter or search query')}
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3">
            {filteredPlots.map((plot) => {
              const isVacant = plot.status === 'VACANT'
              const isReserved = plot.status === 'RESERVED'
              const isAllotted = plot.status === 'ALLOTTED'
              const isHandedOver = plot.status === 'HANDED_OVER'
              const canClickVacant = isVacant && isColonyActive

              return (
                <div
                  key={plot.id}
                  role={canClickVacant ? 'button' : undefined}
                  tabIndex={canClickVacant ? 0 : undefined}
                  aria-disabled={isVacant && !isColonyActive ? 'true' : undefined}
                  onClick={() => canClickVacant && handleOpenPairingModal(plot)}
                  onKeyDown={(e) => {
                    if (canClickVacant && (e.key === 'Enter' || e.key === ' ')) {
                      e.preventDefault()
                      handleOpenPairingModal(plot)
                    }
                  }}
                  className={cn(
                    'relative rounded-xl border p-3 transition-all flex flex-col justify-between text-xs',
                    isVacant &&
                      isColonyActive &&
                      'border-success-500/40 bg-success-50/40 dark:bg-success-950/20 hover:border-success-600 hover:shadow-md cursor-pointer group',
                    isVacant &&
                      !isColonyActive &&
                      'border-success-500/20 bg-success-50/20 dark:bg-success-950/10 opacity-75 cursor-not-allowed',
                    isReserved && 'border-warning-500/40 bg-warning-50/40 dark:bg-warning-950/20',
                    isAllotted && 'border-info-500/40 bg-info-50/40 dark:bg-info-950/20',
                    isHandedOver && 'border-brand-soft-ring/40 bg-brand-soft/40 dark:bg-brand-foreground-strong/20'
                  )}
                >
                  <div>
                    {/* Plot Header */}
                    <div className="flex items-center justify-between gap-1 mb-2">
                      <div className="font-bold text-sm tracking-tight text-foreground flex items-center gap-1.5">
                        <span>{plot.plot_no}</span>
                        <span className="text-xs text-muted-foreground font-normal">
                          ({plot.area_sqm} m²)
                        </span>
                      </div>

                      <Badge
                        variant="outline"
                        className={cn(
                          'text-xs font-semibold px-1.5 py-0',
                          isVacant &&
                            'border-success-500 text-success-700 dark:text-success-300 bg-success-100/50 dark:bg-success-900/40',
                          isReserved &&
                            'border-warning-500 text-warning-700 dark:text-warning-300 bg-warning-100/50 dark:bg-warning-900/40',
                          isAllotted &&
                            'border-info-500 text-info-700 dark:text-info-300 bg-info-100/50 dark:bg-info-900/40',
                          isHandedOver &&
                            'border-brand-soft-ring text-brand-foreground-strong dark:text-brand-soft bg-brand-soft/50 dark:bg-brand-foreground-strong/40'
                        )}
                      >
                        {plot.status}
                      </Badge>
                    </div>

                    {/* Plot Body Information */}
                    {isVacant && (
                      <div className="space-y-1.5 text-success-800 dark:text-success-300 py-1">
                        <p className="text-xs leading-relaxed">
                          {t(
                            'colony.vacant_plot_desc',
                            'Demarcated & available for displaced family allotment.'
                          )}
                        </p>
                        {isColonyActive ? (
                          <div className="flex items-center gap-1 text-xs font-semibold group-hover:underline text-success-700 dark:text-success-400 pt-1">
                            <span>{t('colony.pair_paf_cta', 'Initiate Allotment Docket')}</span>
                            <ArrowRight className="h-3 w-3 transition-transform group-hover:translate-x-0.5" />
                          </div>
                        ) : (
                          <div className="flex items-center gap-1 text-xs text-muted-foreground pt-1">
                            <Lock className="h-3 w-3" />
                            <span>{t('colony.locked_until_active', 'Awaiting Colony Activation')}</span>
                          </div>
                        )}
                      </div>
                    )}

                    {(isReserved || isAllotted || isHandedOver) && (
                      <div className="space-y-1 text-muted-foreground py-0.5">
                        {plot.allotted_paf_id ? (
                          <>
                            <div className="flex items-start justify-between gap-1">
                              <span
                                className={cn(
                                  'text-xs uppercase font-semibold',
                                  isReserved && 'text-warning-800 dark:text-warning-300',
                                  isAllotted && 'text-info-800 dark:text-info-300',
                                  isHandedOver && 'text-brand-foreground-strong dark:text-brand-soft'
                                )}
                              >
                                {isReserved
                                  ? t('colony.earmarked_for', 'Reserved For:')
                                  : isHandedOver
                                  ? t('colony.handed_over_to', 'Handed Over:')
                                  : t('colony.occupant_label', 'Occupant:')}
                              </span>
                              <span className="font-mono text-xs text-foreground font-semibold">
                                {plot.allotted_paf_id}
                              </span>
                            </div>
                            {plot.paf_family?.family_head_name && (
                              <div className="text-xs font-medium text-foreground truncate">
                                {plot.paf_family.family_head_name}
                              </div>
                            )}
                            {plot.allotment_ref && (
                              <div className="bg-muted/70 text-foreground px-1.5 py-0.5 rounded font-mono text-xs truncate mt-1">
                                {plot.allotment_ref}
                              </div>
                            )}
                          </>
                        ) : (
                          <p className="text-xs text-warning-800 dark:text-warning-300">
                            {t(
                              'colony.reserved_civic_desc',
                              'Earmarked for Civic Amenities / Community Infrastructure.'
                            )}
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>

      {/* Allotment Dockets Section */}
      {activeColony && (
        <Card className="border-border/60 shadow-xs">
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div>
                <CardTitle className="text-base flex items-center gap-2">
                  <FileText className="h-4 w-4 text-success-600" />
                  {t('colony.dockets_section_title', 'Allotment Dockets')}
                  <Badge variant="outline" className="text-xs font-mono">
                    {allotmentDockets.length}
                  </Badge>
                </CardTitle>
                <CardDescription className="text-xs">
                  {t(
                    'colony.dockets_section_desc',
                    'Track 10-stage plot allotment workflows from DRAFT through SANCTIONED, POSSESSION_GIVEN, and deed CLOSED.'
                  )}
                </CardDescription>
              </div>
            </div>
          </CardHeader>
          <CardContent>
            {allotmentDockets.length === 0 ? (
              <div className="rounded-lg border border-dashed border-border/60 p-6 text-center text-xs text-muted-foreground">
                {t(
                  'colony.no_dockets_yet',
                  'No allotment dockets initiated for this colony yet. Activate the colony and click a VACANT plot to initiate a DRAFT docket.'
                )}
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs border-collapse">
                  <thead>
                    <tr className="border-b border-border/60 text-left text-muted-foreground">
                      <th className="py-2 pr-3 font-semibold">
                        {t('docket.col_ref', 'Docket Ref')}
                      </th>
                      <th className="py-2 pr-3 font-semibold">
                        {t('docket.col_paf', 'PAF ID / Family Head')}
                      </th>
                      <th className="py-2 pr-3 font-semibold">
                        {t('docket.col_plot', 'Plot No')}
                      </th>
                      <th className="py-2 pr-3 font-semibold">
                        {t('docket.col_stage', 'Docket Stage')}
                      </th>
                      <th className="py-2 pr-3 font-semibold">
                        {t('docket.col_possession', 'Possession')}
                      </th>
                      <th className="py-2 pr-3 font-semibold">
                        {t('docket.col_deed', 'Deed Reg No')}
                      </th>
                      <th className="py-2 text-right font-semibold">
                        {t('docket.col_action', 'Action')}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border/50">
                    {allotmentDockets.map((docket) => (
                      <tr key={docket.allotment_id} className="hover:bg-muted/20">
                        <td className="py-2.5 pr-3 font-mono font-medium text-foreground">
                          {docket.allotment_ref}
                        </td>
                        <td className="py-2.5 pr-3">
                          <div className="font-medium text-foreground">
                            {docket.paf_head_name || '—'}
                          </div>
                          <div className="font-mono text-xs text-muted-foreground">
                            {docket.paf_id}
                          </div>
                        </td>
                        <td className="py-2.5 pr-3 font-mono">{docket.plot_no}</td>
                        <td className="py-2.5 pr-3">
                          <Badge
                            variant="outline"
                            className={cn(
                              'font-mono text-xs',
                              getDocketStatusBadgeClass(docket.status)
                            )}
                          >
                            {docket.status}
                          </Badge>
                        </td>
                        <td className="py-2.5 pr-3 font-mono text-xs">
                          {docket.possession_status || 'PENDING'}
                        </td>
                        <td className="py-2.5 pr-3 font-mono text-xs">
                          {docket.deed_reg_no || '—'}
                        </td>
                        <td className="py-2.5 text-right">
                          <Button asChild size="sm" variant="outline" className="h-7 text-xs gap-1">
                            <Link href={`/resettlement-colony/dockets/${docket.allotment_id}`}>
                              {t('colony.open_docket_btn', 'Open Docket')}
                              <ExternalLink className="h-3 w-3" />
                            </Link>
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </CardContent>
        </Card>
      )}

      {/* Create Resettlement Colony Dialog */}
      <CreateColonyDialog
        open={newColonyOpen}
        onOpenChange={setNewColonyOpen}
        onSuccess={(created) => {
          refetchColonies()
          const code = created?.colony_code || created?.data?.colony_code
          if (code) {
            setSelectedColonyCode(code)
          }
        }}
      />

      {/* Colony Workflow Justification Dialog */}
      <Dialog
        open={Boolean(pendingTransition)}
        onOpenChange={(open) => {
          if (!open) {
            setPendingTransition(null)
            transitionForm.reset()
          }
        }}
      >
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base">
              <ShieldCheck className="h-5 w-5 text-success-600" />
              {pendingTransition?.metadata?.label || pendingTransition?.action}
            </DialogTitle>
            <DialogDescription className="text-xs">
              {pendingTransition
                ? `${activeColony?.colony_code}: ${pendingTransition.from} → ${pendingTransition.to}`
                : ''}
            </DialogDescription>
          </DialogHeader>

          <Form {...transitionForm}>
            <form
              onSubmit={transitionForm.handleSubmit((values) =>
                advanceColonyMutation.mutate(values)
              )}
              className="space-y-4 text-xs"
            >
              <FormField
                control={transitionForm.control}
                name="justification"
                render={({ field, fieldState }) => (
                  <FormItem className="space-y-1.5">
                    <FormLabel className="text-xs font-medium">
                      {t('colony.justification_label', 'Statutory Justification (min 20 characters) *')}
                    </FormLabel>
                    <FormControl>
                      <Textarea
                        placeholder={t(
                          'colony.justification_placeholder',
                          'Record site inspection, vetting observations, or approval basis (at least 20 characters)...'
                        )}
                        rows={4}
                        aria-invalid={!!fieldState.error}
                        disabled={advanceColonyMutation.isPending}
                        {...field}
                      />
                    </FormControl>
                    <FormMessage
                      translateError={translateValidation}
                      className="min-h-[1.25rem] text-xs"
                    />
                  </FormItem>
                )}
              />

              <DialogFooter className="gap-2 sm:gap-0">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setPendingTransition(null)}
                  disabled={advanceColonyMutation.isPending}
                >
                  {t('common.cancel', 'Cancel')}
                </Button>
                <Button
                  type="submit"
                  size="sm"
                  disabled={advanceColonyMutation.isPending}
                  className="bg-success-600 hover:bg-success-700 text-white gap-2"
                >
                  {advanceColonyMutation.isPending && (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  )}
                  {t('colony.confirm_transition_btn', 'Submit Transition')}
                </Button>
              </DialogFooter>
            </form>
          </Form>
        </DialogContent>
      </Dialog>

      {/* Dialog 2: Displaced PAF Pairing Modal (Creates DRAFT Docket) */}
      <Dialog open={pairingModalOpen} onOpenChange={setPairingModalOpen}>
        <DialogContent className="max-w-2xl max-h-[85vh] flex flex-col">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <UserCheck className="h-5 w-5 text-success-600" />
              {t(
                'colony.pairing_modal_title',
                { plot_no: selectedPlotForPairing?.plot_no ?? '' },
                'Initiate Allotment Docket for Plot {plot_no}'
              )}
            </DialogTitle>
            <DialogDescription className="text-xs">
              {t(
                'colony.pairing_modal_desc',
                {
                  colony_name: activeColony?.colony_name ?? '',
                  area_sqm: String(selectedPlotForPairing?.area_sqm ?? 100),
                },
                'Create a DRAFT resettlement allotment docket in {colony_name} ({area_sqm} m²) from the verified R&R candidate pipeline.'
              )}
            </DialogDescription>
          </DialogHeader>

          {/* Statutory Verification Card */}
          <div className="rounded-xl border border-info-300/80 bg-info-50/80 p-3 text-xs text-info-950 dark:border-info-900/60 dark:bg-info-950/40 dark:text-info-200 flex items-start gap-2.5">
            <ShieldCheck className="h-4 w-4 text-info-600 dark:text-info-400 shrink-0 mt-0.5" />
            <div className="space-y-0.5 text-xs leading-relaxed">
              <span className="font-bold text-info-900 dark:text-info-100">
                {t('colony.pairing_invariant_title', 'Statutory Invariant Verification (BR-46 / DEC-36)')}
              </span>
              <p className="text-info-800/90 dark:text-info-300">
                {t(
                  'colony.pairing_invariant_desc',
                  'Only verified displaced PAFs opting for PLOT with a published R&R award (and no cash-in-lieu or existing plot) appear below. Plot reservation occurs when the docket advances to PLOT_SELECTED.'
                )}
              </p>
            </div>
          </div>

          {/* PAF Search & List */}
          <div className="space-y-2 flex-1 overflow-hidden flex flex-col pt-1">
            <div className="relative">
              <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
              <Input
                placeholder={t(
                  'colony.search_pafs_ph',
                  'Search eligible displaced families by name or PAF ID...'
                )}
                value={pafSearchQuery}
                onChange={(e) => setPafSearchQuery(e.target.value)}
                className="pl-8 h-8 text-xs"
              />
            </div>

            <div className="flex-1 overflow-y-auto border border-border/60 rounded-lg min-h-[200px] max-h-[320px]">
              {pafsLoading ? (
                <div className="flex flex-col items-center justify-center p-8 text-xs text-muted-foreground">
                  <Loader2 className="h-6 w-6 animate-spin text-success-600 mb-2" />
                  {t('colony.loading_pafs', 'Resolving eligible displaced families (BR-46)...')}
                </div>
              ) : filteredPafs.length === 0 ? (
                <div className="flex flex-col items-center justify-center p-8 text-center text-xs text-muted-foreground">
                  <Users className="h-6 w-6 mb-2 text-muted-foreground" />
                  <p className="font-semibold text-foreground">
                    {t('colony.no_eligible_pafs', 'No unallotted displaced families found')}
                  </p>
                  <p className="text-xs mt-0.5">
                    {t(
                      'colony.no_eligible_pafs_desc',
                      'All verified displaced PLOT candidates in this project have dockets or no R&R award has published eligible candidates yet.'
                    )}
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
                            ? 'bg-success-50 dark:bg-success-950/40 border-l-4 border-l-emerald-600'
                            : 'hover:bg-muted/40'
                        )}
                      >
                        <div className="space-y-0.5">
                          <div className="flex items-center gap-2">
                            <span className="font-semibold text-foreground">
                              {paf.family_head_name}
                            </span>
                            <Badge variant="outline" className="text-xs font-mono px-1.5 py-0">
                              {paf.paf_id}
                            </Badge>
                            {paf.sc_st_obc && (
                              <Badge variant="secondary" className="text-xs px-1 py-0">
                                {paf.sc_st_obc}
                              </Badge>
                            )}
                            {paf.is_bpl && (
                              <Badge className="text-xs bg-warning-500/10 text-warning-600 dark:text-warning-400 border border-warning-500/20 px-1 py-0">
                                BPL
                              </Badge>
                            )}
                          </div>
                          <div className="text-xs text-muted-foreground flex items-center gap-3">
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
                              ? 'border-success-600 bg-success-600 text-white'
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
              {t('common.cancel', 'Cancel')}
            </Button>
            <Button
              size="sm"
              disabled={allotMutation.isPending || !selectedPafId}
              onClick={handleConfirmPairing}
              className="bg-success-600 hover:bg-success-700 text-white gap-2"
            >
              {allotMutation.isPending && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              {t('colony.create_draft_docket_btn', 'Initiate DRAFT Docket')}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
