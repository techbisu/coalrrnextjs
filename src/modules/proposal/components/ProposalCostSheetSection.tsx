'use client'

import * as React from 'react'
import { forwardRef, useImperativeHandle } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/shared/components/ui/card'
import { Button } from '@/shared/components/ui/button'
import { Input } from '@/shared/components/ui/input'
import { Label } from '@/shared/components/ui/label'
import { Badge } from '@/shared/components/ui/badge'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/shared/components/ui/dialog'
import { toast } from 'sonner'
import {
  Calculator,
  IndianRupee,
  Save,
  RefreshCw,
  Sparkles,
  FileCheck2,
  Building2,
  TreePine,
  Landmark,
  Users,
  ShieldAlert,
  Lock,
  Eye,
  Edit3,
  CheckCircle2,
  Clock,
  Scale,
  Briefcase,
  TrendingUp,
  Coins,
  ChevronRight,
  Info
} from 'lucide-react'
import { formatINR, formatINRCompact, formatFixedNumber } from '@/lib/utils/formatters'
import { defaultCompensationRates } from '@/core/config/proposal.config'
import { useAppTranslation } from '@/localization/hooks/useAppTranslation'

export interface ProposalCostSheetSectionProps {
  proposalId: string
  readOnly?: boolean
  initialOpen?: boolean
}

export function ProposalCostSheetSection({
  proposalId,
  readOnly = false,
  initialOpen = false,
  open: externalOpen,
  onOpenChange: externalOnOpenChange,
}: ProposalCostSheetSectionProps & {
  open?: boolean
  onOpenChange?: (open: boolean) => void
}) {
  const queryClient = useQueryClient()
  const t = useAppTranslation('land_acquisition')
  const [isDialogOpen, setIsDialogOpen] = React.useState(initialOpen)

  // Fetch Cost Sheet Data
  const { data: costSheetData, isLoading: isLoadingCost, isError: isErrorCost } = useQuery({
    queryKey: ['proposal-cost-sheet', proposalId],
    queryFn: async () => {
      const res = await fetch(`/api/proposals/${proposalId}/cost-sheet`)
      if (!res.ok) throw new Error('Failed to load cost sheet')
      const json = await res.json()
      return json.cost_sheet
    },
    enabled: !!proposalId
  })

  // Fetch Mouza Abstract Data for live acreage readout
  const { data: abstractData } = useQuery({
    queryKey: ['mouza-abstract', proposalId],
    queryFn: async () => {
      const res = await fetch(`/api/proposals/${proposalId}/mouza-abstract`)
      if (!res.ok) return null
      return res.json()
    },
    enabled: !!proposalId
  })

  // Form State
  const [form, setForm] = React.useState({
    total_land_cost_est: 0,
    registration_cost_est: 0,
    mutation_cost_est: 0,
    total_rehab_cost_est: 0,
    total_employment_cost_est: 0,
    other_costs_est: 0,
    rate_tenancy_land_with_emp: 0,
    rate_tenancy_land_no_emp: 0,
    rate_govt_land: 0,
    rate_forest_land: 0,
  })

  // Sync form state when backend data loads
  React.useEffect(() => {
    if (costSheetData) {
      setForm({
        total_land_cost_est: Number(costSheetData.total_land_cost_est) || 0,
        registration_cost_est: Number(costSheetData.registration_cost_est) || 0,
        mutation_cost_est: Number(costSheetData.mutation_cost_est) || 0,
        total_rehab_cost_est: Number(costSheetData.total_rehab_cost_est) || 0,
        total_employment_cost_est: Number(costSheetData.total_employment_cost_est) || 0,
        other_costs_est: Number(costSheetData.other_costs_est) || 0,
        rate_tenancy_land_with_emp: Number(costSheetData.rate_tenancy_land_with_emp) || 0,
        rate_tenancy_land_no_emp: Number(costSheetData.rate_tenancy_land_no_emp) || 0,
        rate_govt_land: Number(costSheetData.rate_govt_land) || 0,
        rate_forest_land: Number(costSheetData.rate_forest_land) || 0,
      })
    }
  }, [costSheetData])

  // Calculated Grand Total
  const grandTotal = React.useMemo(() => {
    return (
      (form.total_land_cost_est || 0) +
      (form.registration_cost_est || 0) +
      (form.mutation_cost_est || 0) +
      (form.total_rehab_cost_est || 0) +
      (form.total_employment_cost_est || 0) +
      (form.other_costs_est || 0)
    )
  }, [form])

  // Scope & Acreage Metrics
  const totalAreaAcres = Number(abstractData?.grand_totals?.total_area_acres || 0)
  const totalMouzas = Number(abstractData?.grand_totals?.total_mouzas || 0)
  const totalPlots = Number(abstractData?.grand_totals?.total_plots || 0)
  const averageCostPerAcre = totalAreaAcres > 0 ? Math.round(grandTotal / totalAreaAcres) : 0

  // Status check: submitted vs draft
  const hasSubmittedCost = React.useMemo(() => {
    if (!costSheetData) return false
    const savedTotal = Number(costSheetData.grand_total_cost_est || 0)
    const savedLand = Number(costSheetData.total_land_cost_est || 0)
    return savedTotal > 0 || savedLand > 0
  }, [costSheetData])

  const isOpen = externalOpen !== undefined ? externalOpen : isDialogOpen

  // Reset form on dialog close if not saved
  const handleOpenChange = (open: boolean) => {
    if (!open && costSheetData) {
      setForm({
        total_land_cost_est: Number(costSheetData.total_land_cost_est) || 0,
        registration_cost_est: Number(costSheetData.registration_cost_est) || 0,
        mutation_cost_est: Number(costSheetData.mutation_cost_est) || 0,
        total_rehab_cost_est: Number(costSheetData.total_rehab_cost_est) || 0,
        total_employment_cost_est: Number(costSheetData.total_employment_cost_est) || 0,
        other_costs_est: Number(costSheetData.other_costs_est) || 0,
        rate_tenancy_land_with_emp: Number(costSheetData.rate_tenancy_land_with_emp) || 0,
        rate_tenancy_land_no_emp: Number(costSheetData.rate_tenancy_land_no_emp) || 0,
        rate_govt_land: Number(costSheetData.rate_govt_land) || 0,
        rate_forest_land: Number(costSheetData.rate_forest_land) || 0,
      })
    }
    if (externalOnOpenChange) {
      externalOnOpenChange(open)
    } else {
      setIsDialogOpen(open)
    }
  }

  // Mutation to Save Cost Sheet
  const saveMutation = useMutation({
    mutationFn: async () => {
      const payload = {
        ...form,
        grand_total_cost_est: grandTotal
      }
      const res = await fetch(`/api/proposals/${proposalId}/cost-sheet`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Failed to save cost sheet')
      return data
    },
    onSuccess: () => {
      toast.success(t('cost_sheet.saved_success', 'Cost calculation sheet saved successfully'))
      queryClient.invalidateQueries({ queryKey: ['proposal-cost-sheet', proposalId] })
      queryClient.invalidateQueries({ queryKey: ['workflow-snapshot'] })
      queryClient.invalidateQueries({ queryKey: ['proposal-section-status', proposalId] })
      queryClient.invalidateQueries({ queryKey: ['proposal-detail', proposalId] })
      queryClient.invalidateQueries({ queryKey: ['proposals', proposalId, 'limits'] })
      queryClient.invalidateQueries({ queryKey: ['proposal', proposalId] })
      queryClient.invalidateQueries({ queryKey: ['schedules', proposalId] })
      queryClient.invalidateQueries({ queryKey: ['schedule', proposalId] })
      queryClient.invalidateQueries({ queryKey: ['workflow-routing-history'] })
      setIsDialogOpen(false)
    },
    onError: (err: any) => {
      toast.error(err.message || 'Failed to save cost calculation sheet')
    }
  })

  // Auto-Calculate Normative Figures from Mouza Abstract Acreages
  const handleAutoCalculateNormative = () => {
    const areas = abstractData?.grand_totals?.land_type_areas || {}
    const tenancyAc = Number(areas['Tenancy / Rayati'] || areas['Tenancy'] || 0)
    const govtAc = Number(areas['Govt'] || areas['Govt Land'] || 0)
    const forestAc = Number(areas['Forest'] || areas['Forest Land'] || 0)

    // Check if we have any acreage data to work with
    const totalAcresFromAbstract = tenancyAc + govtAc + forestAc
    if (totalAcresFromAbstract <= 0 && abstractData) {
      toast.error(t('cost_sheet.auto_calc_no_data', 'No acreage data found in mouza abstract. Please ensure plot schedule is populated first.'))
      return
    }
    if (!abstractData || totalAcresFromAbstract <= 0) {
      toast.error(t('cost_sheet.auto_calc_no_data', 'Mouza abstract data not available. Please load plot schedule first.'))
      return
    }

    // Baseline rates fallback from statutory config if not set
    const tenancyRate = form.rate_tenancy_land_with_emp || defaultCompensationRates.privateRaiyatiRatePerAcre
    const govtRate = form.rate_govt_land || defaultCompensationRates.govtLandRatePerAcre
    const forestRate = form.rate_forest_land || defaultCompensationRates.forestLandRatePerAcre

    const estimatedLandCost = (tenancyAc * tenancyRate) + (govtAc * govtRate) + (forestAc * forestRate)
    const estimatedRegCost = Math.round(estimatedLandCost * defaultCompensationRates.stampDutyRegistrationRate)
    const estimatedMutationCost = Math.round(estimatedLandCost * defaultCompensationRates.mutationProcessingRate)

    // Normative R&R Provision
    const estimatedRehabCost = Math.round(tenancyAc * defaultCompensationRates.rehabRatePerAcre)

    // Normative Employment Liability (1 job per 2 Ac)
    const estimatedNominees = Math.floor(tenancyAc / 2.0)
    const estimatedEmpCost = estimatedNominees * defaultCompensationRates.resettlementGrantPerNominee

    // Normative Solatium & Contingencies
    const estimatedOtherCost = Math.round(estimatedLandCost * defaultCompensationRates.solatiumContingencyRate)

    setForm(prev => ({
      ...prev,
      rate_tenancy_land_with_emp: tenancyRate,
      rate_govt_land: govtRate,
      rate_forest_land: forestRate,
      total_land_cost_est: Math.round(estimatedLandCost),
      registration_cost_est: estimatedRegCost,
      mutation_cost_est: estimatedMutationCost,
      total_rehab_cost_est: estimatedRehabCost,
      total_employment_cost_est: estimatedEmpCost,
      other_costs_est: estimatedOtherCost
    }))

    toast.info(t('cost_sheet.normative_computed', 'Normative cost estimate generated based on plot acreages & baseline rates'))
  }

  // Cost percentage distribution for visual distribution bar
  const costDistribution = React.useMemo(() => {
    if (grandTotal <= 0) return { land: 0, solatium: 0, statutory: 0, rehab: 0, emp: 0 }
    return {
      land: Math.round(((form.total_land_cost_est || 0) / grandTotal) * 100),
      solatium: Math.round(((form.other_costs_est || 0) / grandTotal) * 100),
      statutory: Math.round((((form.registration_cost_est || 0) + (form.mutation_cost_est || 0)) / grandTotal) * 100),
      rehab: Math.round(((form.total_rehab_cost_est || 0) / grandTotal) * 100),
      emp: Math.round(((form.total_employment_cost_est || 0) / grandTotal) * 100)
    }
  }, [form, grandTotal])

  if (isLoadingCost) {
    return (
      <Card className="border-border/60 shadow-sm p-8 text-center">
        <div className="flex flex-col items-center justify-center space-y-3 text-muted-foreground">
          <RefreshCw className="h-6 w-6 animate-spin text-brand" />
          <p className="text-sm font-medium">
            {t('cost_sheet.loading', 'Loading Land Acquisition Financial Cost Calculation Sheet...')}
          </p>
        </div>
      </Card>
    )
  }

  if (isErrorCost) {
    return (
      <div className="p-6 rounded-lg bg-destructive-soft border border-destructive text-destructive-soft-foreground dark:bg-destructive-soft/30 dark:border-destructive text-xs">
        <div className="flex items-center gap-2 font-semibold">
          <ShieldAlert className="h-4 w-4 text-destructive" />
          <span>{t('cost_sheet.error_title', 'Error loading cost sheet')}</span>
        </div>
        <p className="mt-1 text-muted-foreground">
          {t('cost_sheet.error_desc', `Unable to fetch cost calculation data for proposal '${proposalId}'.`)}
        </p>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      {/* ─── High-Impact Financial Summary Section Card ───────────────────── */}
      <Card className="border-border/60 bg-card shadow-sm overflow-hidden">
        <CardHeader className="pb-4 bg-muted/20 border-b border-border/50">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2 flex-wrap">
                <Badge
                  variant="outline"
                  className="border-brand/40 bg-brand/10 text-brand text-xs px-2.5 py-0.5 font-semibold"
                >
                  CIL / ECL Land SOP § 4
                </Badge>
                <Badge variant="secondary" className="text-xs font-mono">
                  Proposal: {proposalId}
                </Badge>
                {hasSubmittedCost ? (
                  <Badge
                    variant="outline"
                    className="border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 text-xs px-2.5 py-0.5 flex items-center gap-1.5 font-semibold"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                    {t('cost_sheet.status_submitted', 'Cost Calculation Submitted')}
                  </Badge>
                ) : (
                  <Badge
                    variant="outline"
                    className="border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-400 text-xs px-2.5 py-0.5 flex items-center gap-1.5 font-semibold"
                  >
                    <Clock className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" />
                    {t('cost_sheet.status_draft', 'Draft / Calculation Pending')}
                  </Badge>
                )}
              </div>

              <CardTitle className="text-lg font-bold flex items-center gap-2 text-foreground mt-1.5">
                <Coins className="h-5 w-5 text-brand" />
                {t('cost_sheet.summary_title', 'Land Acquisition Financial Cost Summary')}
              </CardTitle>
              <CardDescription className="text-xs text-muted-foreground">
                {t(
                  'cost_sheet.summary_desc',
                  'Normative financial estimation and statutory budget ceiling for land valuation, registration, R&R, and levies.'
                )}
              </CardDescription>
            </div>

            {/* Action Buttons */}
            <div className="flex items-center gap-2 flex-wrap">
              {readOnly ? (
                <Badge
                  variant="outline"
                  className="border-warning bg-warning-soft text-warning-soft-foreground text-xs px-2.5 py-1 flex items-center gap-1.5 font-semibold dark:bg-warning-soft/30 dark:border-warning"
                >
                  <Lock className="h-3.5 w-3.5" />
                  {t('cost_sheet.locked', 'Calculation sheet locked')}
                </Badge>
              ) : null}

              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setIsDialogOpen(true)}
                className="text-xs gap-1.5 font-semibold border-border hover:bg-muted"
              >
                <Eye className="h-3.5 w-3.5 text-muted-foreground" />
                {t('cost_sheet.btn_view_breakdown', 'View Full Calculation Breakdown')}
              </Button>

              {!readOnly && (
                <Button
                  type="button"
                  size="sm"
                  onClick={() => setIsDialogOpen(true)}
                  className="text-xs gap-1.5 bg-brand hover:bg-brand/90 text-white font-semibold shadow-xs"
                >
                  <Edit3 className="h-3.5 w-3.5" />
                  {hasSubmittedCost
                    ? t('cost_sheet.btn_edit_parameters', 'Edit Calculation Parameters')
                    : t('cost_sheet.btn_calculate_now', 'Open Calculation Sheet')}
                </Button>
              )}
            </div>
          </div>
        </CardHeader>

        <CardContent className="p-5 sm:p-6 space-y-6">
          {/* Hero Financial Banner */}
          <div className="rounded-xl border border-border/80 bg-gradient-to-br from-brand/10 via-background to-muted/30 p-5 shadow-xs">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div className="space-y-1">
                <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground font-mono">
                  {t('cost_sheet.total_commitment_label', 'Total Acquisition Financial Commitment')}
                </span>
                <div className="flex items-baseline gap-3 flex-wrap">
                  <span className="text-3xl sm:text-4xl font-extrabold font-mono text-foreground tracking-tight">
                    {formatINR(grandTotal)}
                  </span>
                  <Badge variant="secondary" className="text-xs font-mono font-bold px-2 py-0.5">
                    {formatINRCompact(grandTotal)}
                  </Badge>
                </div>
                <p className="text-xs text-muted-foreground">
                  {t(
                    'cost_sheet.total_commitment_sub',
                    'Consolidated budget commitment covering land acquisition, solatium, PAF rehabilitation, and statutory charges.'
                  )}
                </p>
              </div>

              {/* KPI Chips */}
              <div className="flex items-center gap-3 flex-wrap">
                <div className="rounded-lg border border-border/60 bg-background/80 px-4 py-2.5 shadow-2xs">
                  <div className="text-[10px] uppercase font-bold text-muted-foreground">
                    {t('cost_sheet.avg_cost_per_acre', 'Average Cost / Acre')}
                  </div>
                  <div className="text-base font-bold font-mono text-foreground">
                    {totalAreaAcres > 0 ? `${formatINR(averageCostPerAcre)}` : '—'}
                  </div>
                  <div className="text-[10px] text-muted-foreground">
                    {t('cost_sheet.across_acreage', `Across ${formatFixedNumber(totalAreaAcres, 4)} Ac`)}
                  </div>
                </div>

                <div className="rounded-lg border border-border/60 bg-background/80 px-4 py-2.5 shadow-2xs">
                  <div className="text-[10px] uppercase font-bold text-muted-foreground">
                    {t('cost_sheet.schedule_scope', 'Schedule Scope')}
                  </div>
                  <div className="text-base font-bold font-mono text-foreground">
                    {totalMouzas} {totalMouzas === 1 ? 'Mouza' : 'Mouzas'} · {totalPlots} {totalPlots === 1 ? 'Plot' : 'Plots'}
                  </div>
                  <div className="text-[10px] text-muted-foreground">
                    {formatFixedNumber(totalAreaAcres, 4)} Ac Operative Area
                  </div>
                </div>
              </div>
            </div>

            {/* Visual Cost Distribution Bar */}
            {grandTotal > 0 && (
              <div className="mt-5 pt-4 border-t border-border/50 space-y-2">
                <div className="flex justify-between items-center text-[11px] text-muted-foreground font-medium">
                  <span>{t('cost_sheet.cost_distribution', 'Financial Allocation Distribution')}</span>
                  <span className="font-mono">100% Total Budget</span>
                </div>
                <div className="h-2.5 w-full bg-muted/60 rounded-full overflow-hidden flex">
                  {costDistribution.land > 0 && (
                    <div
                      style={{ width: `${costDistribution.land}%` }}
                      className="bg-emerald-600 transition-all"
                      title={`Land Cost: ${costDistribution.land}%`}
                    />
                  )}
                  {costDistribution.solatium > 0 && (
                    <div
                      style={{ width: `${costDistribution.solatium}%` }}
                      className="bg-blue-600 transition-all"
                      title={`Solatium & Contingency: ${costDistribution.solatium}%`}
                    />
                  )}
                  {costDistribution.statutory > 0 && (
                    <div
                      style={{ width: `${costDistribution.statutory}%` }}
                      className="bg-amber-500 transition-all"
                      title={`Registration & Mutation: ${costDistribution.statutory}%`}
                    />
                  )}
                  {costDistribution.rehab > 0 && (
                    <div
                      style={{ width: `${costDistribution.rehab}%` }}
                      className="bg-purple-600 transition-all"
                      title={`R&R Package: ${costDistribution.rehab}%`}
                    />
                  )}
                  {costDistribution.emp > 0 && (
                    <div
                      style={{ width: `${costDistribution.emp}%` }}
                      className="bg-teal-600 transition-all"
                      title={`Employment Liability: ${costDistribution.emp}%`}
                    />
                  )}
                </div>

                {/* Distribution Legend */}
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-[11px] text-muted-foreground pt-1">
                  <div className="flex items-center gap-1.5">
                    <span className="h-2 w-2 rounded-full bg-emerald-600" />
                    <span>Land Cost ({costDistribution.land}%)</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="h-2 w-2 rounded-full bg-blue-600" />
                    <span>Solatium & Contingency ({costDistribution.solatium}%)</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="h-2 w-2 rounded-full bg-amber-500" />
                    <span>Reg & Mutation ({costDistribution.statutory}%)</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="h-2 w-2 rounded-full bg-purple-600" />
                    <span>R&R Package ({costDistribution.rehab}%)</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <span className="h-2 w-2 rounded-full bg-teal-600" />
                    <span>Employment ({costDistribution.emp}%)</span>
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* 6 Key Financial Metrics Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
            {/* 1. Total Land Cost */}
            <div className="rounded-lg border border-border/60 bg-muted/20 p-3.5 hover:bg-muted/30 transition-colors space-y-1.5">
              <div className="flex items-center justify-between text-muted-foreground">
                <span className="text-xs font-semibold flex items-center gap-1.5 text-foreground">
                  <Landmark className="h-3.5 w-3.5 text-emerald-600" />
                  01. Land Acquisition Cost
                </span>
                <span className="text-[11px] font-mono font-medium">
                  {grandTotal > 0 ? `${costDistribution.land}%` : '—'}
                </span>
              </div>
              <div className="text-lg font-bold font-mono text-foreground">
                {formatINR(form.total_land_cost_est)}
              </div>
              <p className="text-[11px] text-muted-foreground">
                Base land valuation across Rayati, Govt, and Forest categories.
              </p>
            </div>

            {/* 2. Solatium & Statutory Contingency */}
            <div className="rounded-lg border border-border/60 bg-muted/20 p-3.5 hover:bg-muted/30 transition-colors space-y-1.5">
              <div className="flex items-center justify-between text-muted-foreground">
                <span className="text-xs font-semibold flex items-center gap-1.5 text-foreground">
                  <Scale className="h-3.5 w-3.5 text-blue-600" />
                  02. Solatium & Contingencies
                </span>
                <span className="text-[11px] font-mono font-medium">
                  {grandTotal > 0 ? `${costDistribution.solatium}%` : '—'}
                </span>
              </div>
              <div className="text-lg font-bold font-mono text-foreground">
                {formatINR(form.other_costs_est)}
              </div>
              <p className="text-[11px] text-muted-foreground">
                Statutory solatium (100% / 10% provision) & State administrative charges.
              </p>
            </div>

            {/* 3. Registration Cost */}
            <div className="rounded-lg border border-border/60 bg-muted/20 p-3.5 hover:bg-muted/30 transition-colors space-y-1.5">
              <div className="flex items-center justify-between text-muted-foreground">
                <span className="text-xs font-semibold flex items-center gap-1.5 text-foreground">
                  <FileCheck2 className="h-3.5 w-3.5 text-indigo-600" />
                  03. Registration & Stamp Duty
                </span>
                <span className="text-[11px] font-mono font-medium">
                  {grandTotal > 0
                    ? `${Math.round(((form.registration_cost_est || 0) / grandTotal) * 100)}%`
                    : '—'}
                </span>
              </div>
              <div className="text-lg font-bold font-mono text-foreground">
                {formatINR(form.registration_cost_est)}
              </div>
              <p className="text-[11px] text-muted-foreground">
                State stamp duty, deed registration & court fee provision (~6%).
              </p>
            </div>

            {/* 4. Mutation Cost */}
            <div className="rounded-lg border border-border/60 bg-muted/20 p-3.5 hover:bg-muted/30 transition-colors space-y-1.5">
              <div className="flex items-center justify-between text-muted-foreground">
                <span className="text-xs font-semibold flex items-center gap-1.5 text-foreground">
                  <Building2 className="h-3.5 w-3.5 text-amber-600" />
                  04. Mutation & Record Processing
                </span>
                <span className="text-[11px] font-mono font-medium">
                  {grandTotal > 0
                    ? `${Math.round(((form.mutation_cost_est || 0) / grandTotal) * 100)}%`
                    : '—'}
                </span>
              </div>
              <div className="text-lg font-bold font-mono text-foreground">
                {formatINR(form.mutation_cost_est)}
              </div>
              <p className="text-[11px] text-muted-foreground">
                Revenue record mutation, demarcation & BL&LRO processing fee (~1%).
              </p>
            </div>

            {/* 5. R&R Package Cost */}
            <div className="rounded-lg border border-border/60 bg-muted/20 p-3.5 hover:bg-muted/30 transition-colors space-y-1.5">
              <div className="flex items-center justify-between text-muted-foreground">
                <span className="text-xs font-semibold flex items-center gap-1.5 text-foreground">
                  <Users className="h-3.5 w-3.5 text-purple-600" />
                  05. R&R / Rehabilitation Package
                </span>
                <span className="text-[11px] font-mono font-medium">
                  {grandTotal > 0 ? `${costDistribution.rehab}%` : '—'}
                </span>
              </div>
              <div className="text-lg font-bold font-mono text-foreground">
                {formatINR(form.total_rehab_cost_est)}
              </div>
              <p className="text-[11px] text-muted-foreground">
                Resettlement grant, shifting allowance & project affected family package.
              </p>
            </div>

            {/* 6. Employment Package Liability */}
            <div className="rounded-lg border border-border/60 bg-muted/20 p-3.5 hover:bg-muted/30 transition-colors space-y-1.5">
              <div className="flex items-center justify-between text-muted-foreground">
                <span className="text-xs font-semibold flex items-center gap-1.5 text-foreground">
                  <Briefcase className="h-3.5 w-3.5 text-teal-600" />
                  06. Employment Financial Liability
                </span>
                <span className="text-[11px] font-mono font-medium">
                  {grandTotal > 0 ? `${costDistribution.emp}%` : '—'}
                </span>
              </div>
              <div className="text-lg font-bold font-mono text-foreground">
                {formatINR(form.total_employment_cost_est)}
              </div>
              <p className="text-[11px] text-muted-foreground">
                Financial reserve for direct employment nominees or monetary compensation in lieu.
              </p>
            </div>
          </div>

          {/* Quick Trigger Callout when Grand Total is 0 / Pending */}
          {!hasSubmittedCost && (
            <div className="flex flex-col sm:flex-row items-center justify-between gap-4 p-4 rounded-xl border border-dashed border-brand/50 bg-brand/5">
              <div className="flex items-center gap-3">
                <div className="p-2.5 rounded-lg bg-brand/10 text-brand">
                  <Calculator className="h-5 w-5" />
                </div>
                <div>
                  <h4 className="text-xs font-bold text-foreground">
                    {t('cost_sheet.unsubmitted_title', 'Financial Cost Calculation Sheet Pending Submission')}
                  </h4>
                  <p className="text-xs text-muted-foreground">
                    {t(
                      'cost_sheet.unsubmitted_desc',
                      'Open the calculation dialog to compute normative figures based on schedule acreages or edit line items.'
                    )}
                  </p>
                </div>
              </div>
              <Button
                type="button"
                size="sm"
                onClick={() => setIsDialogOpen(true)}
                className="text-xs gap-1.5 bg-brand hover:bg-brand/90 text-white font-semibold shrink-0"
              >
                <Sparkles className="h-3.5 w-3.5" />
                {t('cost_sheet.btn_open_calc', 'Open Calculation Dialog')}
              </Button>
            </div>
          )}
        </CardContent>
      </Card>

      {/* ─── Responsive Calculation Section Dialog Popup ───────────────────── */}
      <Dialog open={isOpen} onOpenChange={handleOpenChange}>
        <DialogContent
          size="xl"
          className="max-w-5xl max-h-[90vh] flex flex-col p-0 gap-0 overflow-hidden"
        >
          {/* Dialog Header */}
          <DialogHeader className="p-5 sm:p-6 pb-4 border-b bg-muted/20">
            <div className="flex flex-wrap items-center justify-between gap-4 pr-6">
              <div className="space-y-1">
                <div className="flex items-center gap-2 flex-wrap">
                  <Badge
                    variant="outline"
                    className="border-brand/40 bg-brand/10 text-brand text-xs px-2.5 py-0.5 font-semibold"
                  >
                    CIL / ECL Land SOP § 4
                  </Badge>
                  <Badge variant="secondary" className="text-xs font-mono">
                    Proposal: {proposalId}
                  </Badge>
                  {hasSubmittedCost ? (
                    <Badge
                      variant="outline"
                      className="border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 text-xs px-2 py-0.5 flex items-center gap-1 font-semibold"
                    >
                      <CheckCircle2 className="h-3 w-3 text-emerald-600 dark:text-emerald-400" />
                      Submitted
                    </Badge>
                  ) : (
                    <Badge
                      variant="outline"
                      className="border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-400 text-xs px-2 py-0.5 flex items-center gap-1 font-semibold"
                    >
                      <Clock className="h-3 w-3 text-amber-600 dark:text-amber-400" />
                      Draft
                    </Badge>
                  )}
                </div>

                <DialogTitle className="text-lg font-bold flex items-center gap-2 text-foreground mt-1">
                  <Calculator className="h-5 w-5 text-brand" />
                  {t('cost_sheet.dialog_title', 'Land Acquisition Financial Cost Calculation Sheet')}
                </DialogTitle>
                <DialogDescription className="text-xs text-muted-foreground">
                  {t(
                    'cost_sheet.dialog_desc',
                    'Interactive normative financial model for land valuation, stamp duty, mutation, PAF rehabilitation, and statutory allowances.'
                  )}
                </DialogDescription>
              </div>

              {!readOnly && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleAutoCalculateNormative}
                  className="text-xs gap-1.5 border-brand/40 hover:bg-brand/10 text-brand font-semibold"
                >
                  <Sparkles className="h-3.5 w-3.5 text-brand" />
                  {t('cost_sheet.btn_auto_normative', 'Auto-Calculate Normative')}
                </Button>
              )}
            </div>
          </DialogHeader>

          {/* Dialog Scrollable Body */}
          <div className="p-5 sm:p-6 space-y-6 overflow-y-auto flex-1">
            {/* Read-Only Notice if locked */}
            {readOnly && (
              <div className="flex items-center gap-2.5 p-3 rounded-lg bg-warning-soft border border-warning text-warning-soft-foreground text-xs dark:bg-warning-soft/30 dark:border-warning">
                <Lock className="h-4 w-4 shrink-0 text-warning" />
                <div>
                  <span className="font-semibold">Calculation Sheet Locked</span>
                  <span className="ml-1 text-muted-foreground">
                    — Cost calculations can only be edited during the Drafting state. All financial figures are read-only.
                  </span>
                </div>
              </div>
            )}

            {/* Baseline Rates & Mouza Readout Grid */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
              {/* Baseline Rates Input Panel */}
              <Card className="lg:col-span-2 border-border/60 shadow-2xs">
                <CardHeader className="py-2.5 px-4 bg-muted/30 border-b">
                  <CardTitle className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                    <Landmark className="h-3.5 w-3.5 text-brand" />
                    1. Land Category Baseline Rates (₹ / Acre)
                  </CardTitle>
                </CardHeader>
                <CardContent className="p-4">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                    <div className="space-y-1.5">
                      <Label className="text-xs font-medium flex items-center gap-1">
                        <Building2 className="h-3.5 w-3.5 text-emerald-600" />
                        Tenancy Rate (With Employment)
                      </Label>
                      <div className="relative">
                        <span className="absolute left-2.5 top-2 text-muted-foreground">₹</span>
                        <Input
                          type="number"
                          disabled={readOnly}
                          value={form.rate_tenancy_land_with_emp || ''}
                          onChange={(e) =>
                            setForm({ ...form, rate_tenancy_land_with_emp: parseFloat(e.target.value) || 0 })
                          }
                          placeholder="e.g. 1500000"
                          className="h-8 pl-7 text-xs font-mono"
                        />
                      </div>
                      <span className="text-[11px] text-muted-foreground font-mono">
                        {formatINRCompact(form.rate_tenancy_land_with_emp)} / Ac
                      </span>
                    </div>

                    <div className="space-y-1.5">
                      <Label className="text-xs font-medium flex items-center gap-1">
                        <Building2 className="h-3.5 w-3.5 text-amber-600" />
                        Tenancy Rate (Monetary / No Emp)
                      </Label>
                      <div className="relative">
                        <span className="absolute left-2.5 top-2 text-muted-foreground">₹</span>
                        <Input
                          type="number"
                          disabled={readOnly}
                          value={form.rate_tenancy_land_no_emp || ''}
                          onChange={(e) =>
                            setForm({ ...form, rate_tenancy_land_no_emp: parseFloat(e.target.value) || 0 })
                          }
                          placeholder="e.g. 3000000"
                          className="h-8 pl-7 text-xs font-mono"
                        />
                      </div>
                      <span className="text-[11px] text-muted-foreground font-mono">
                        {formatINRCompact(form.rate_tenancy_land_no_emp)} / Ac
                      </span>
                    </div>

                    <div className="space-y-1.5">
                      <Label className="text-xs font-medium flex items-center gap-1">
                        <Landmark className="h-3.5 w-3.5 text-blue-600" />
                        Govt Land Rate (Transfer Fee)
                      </Label>
                      <div className="relative">
                        <span className="absolute left-2.5 top-2 text-muted-foreground">₹</span>
                        <Input
                          type="number"
                          disabled={readOnly}
                          value={form.rate_govt_land || ''}
                          onChange={(e) =>
                            setForm({ ...form, rate_govt_land: parseFloat(e.target.value) || 0 })
                          }
                          placeholder="e.g. 500000"
                          className="h-8 pl-7 text-xs font-mono"
                        />
                      </div>
                      <span className="text-[11px] text-muted-foreground font-mono">
                        {formatINRCompact(form.rate_govt_land)} / Ac
                      </span>
                    </div>

                    <div className="space-y-1.5">
                      <Label className="text-xs font-medium flex items-center gap-1">
                        <TreePine className="h-3.5 w-3.5 text-emerald-700" />
                        Forest Land Rate (NPV & CA)
                      </Label>
                      <div className="relative">
                        <span className="absolute left-2.5 top-2 text-muted-foreground">₹</span>
                        <Input
                          type="number"
                          disabled={readOnly}
                          value={form.rate_forest_land || ''}
                          onChange={(e) =>
                            setForm({ ...form, rate_forest_land: parseFloat(e.target.value) || 0 })
                          }
                          placeholder="e.g. 1200000"
                          className="h-8 pl-7 text-xs font-mono"
                        />
                      </div>
                      <span className="text-[11px] text-muted-foreground font-mono">
                        {formatINRCompact(form.rate_forest_land)} / Ac
                      </span>
                    </div>
                  </div>
                </CardContent>
              </Card>

              {/* Acreage Readout Card */}
              <Card className="border-border/60 shadow-2xs bg-muted/20">
                <CardHeader className="py-2.5 px-4 bg-muted/30 border-b">
                  <CardTitle className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                    <FileCheck2 className="h-3.5 w-3.5 text-brand" />
                    Mouza Plot Schedule Summary
                  </CardTitle>
                </CardHeader>
                <CardContent className="p-4 space-y-2.5 text-xs">
                  <div className="flex justify-between items-center pb-1.5 border-b border-border/50">
                    <span className="text-muted-foreground">Total Proposal Mouzas:</span>
                    <span className="font-semibold text-foreground">{totalMouzas}</span>
                  </div>
                  <div className="flex justify-between items-center pb-1.5 border-b border-border/50">
                    <span className="text-muted-foreground">Total Acquired Plots:</span>
                    <span className="font-semibold text-foreground">{totalPlots}</span>
                  </div>
                  <div className="flex justify-between items-center pb-1.5 border-b border-border/50">
                    <span className="text-muted-foreground">Net Acquired Acreage:</span>
                    <span className="font-bold text-brand font-mono">
                      {formatFixedNumber(totalAreaAcres, 4)} Acres
                    </span>
                  </div>

                  <div className="pt-0.5">
                    <span className="text-[11px] font-semibold text-muted-foreground block mb-1">
                      Category Acreage Breakdown:
                    </span>
                    <div className="space-y-1">
                      {Object.entries(abstractData?.grand_totals?.land_type_areas || {}).map(([cat, area]: any) => (
                        <div key={cat} className="flex justify-between text-xs font-mono">
                          <span className="text-muted-foreground">{cat}:</span>
                          <span className="font-semibold">{Number(area).toFixed(4)} Ac</span>
                        </div>
                      ))}
                    </div>
                  </div>
                </CardContent>
              </Card>
            </div>

            {/* Detailed Financial Calculation Sheet Table */}
            <Card className="border-border/60 shadow-2xs overflow-hidden">
              <CardHeader className="py-2.5 px-4 bg-muted/40 border-b">
                <CardTitle className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                  <IndianRupee className="h-3.5 w-3.5 text-brand" />
                  2. Detailed Financial Cost Calculation Sheet
                </CardTitle>
              </CardHeader>
              <CardContent className="p-0">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs border-collapse">
                    <thead>
                      <tr className="bg-muted/60 text-muted-foreground border-b text-xs uppercase tracking-wider font-semibold">
                        <th className="py-2.5 px-4">Sl No.</th>
                        <th className="py-2.5 px-4">Financial Cost Head / Line Item</th>
                        <th className="py-2.5 px-4">Normative / Estimation Basis</th>
                        <th className="py-2.5 px-4 text-right">Estimated Amount (₹)</th>
                        <th className="py-2.5 px-4 text-right">Rupee Representation</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border/60">
                      {/* 1. Land Cost */}
                      <tr className="hover:bg-muted/30 transition-colors">
                        <td className="py-3 px-4 font-mono font-medium">01</td>
                        <td className="py-3 px-4">
                          <div className="font-semibold text-foreground flex items-center gap-1.5">
                            <Landmark className="h-3.5 w-3.5 text-emerald-600" />
                            Land Acquisition Cost (total_land_cost_est)
                          </div>
                          <p className="text-xs text-muted-foreground mt-0.5">
                            Base land valuation across Rayati, Govt, and Forest categories.
                          </p>
                        </td>
                        <td className="py-3 px-4 text-xs text-muted-foreground font-mono">
                          Sum (Category Area × Rate per Acre)
                        </td>
                        <td className="py-3 px-4 text-right">
                          <Input
                            type="number"
                            disabled={readOnly}
                            value={form.total_land_cost_est || ''}
                            onChange={(e) =>
                              setForm({ ...form, total_land_cost_est: parseFloat(e.target.value) || 0 })
                            }
                            className="h-8 w-44 ml-auto text-right font-mono text-xs font-semibold"
                          />
                        </td>
                        <td className="py-3 px-4 text-right font-mono font-semibold text-emerald-600 dark:text-emerald-400">
                          {formatINR(form.total_land_cost_est)}
                        </td>
                      </tr>

                      {/* 2. Registration Cost */}
                      <tr className="hover:bg-muted/30 transition-colors">
                        <td className="py-3 px-4 font-mono font-medium">02</td>
                        <td className="py-3 px-4">
                          <div className="font-semibold text-foreground flex items-center gap-1.5">
                            <FileCheck2 className="h-3.5 w-3.5 text-indigo-600" />
                            Registration & Stamp Duty Cost (registration_cost_est)
                          </div>
                          <p className="text-xs text-muted-foreground mt-0.5">
                            State Government stamp duty, deed registration & court fee provision.
                          </p>
                        </td>
                        <td className="py-3 px-4 text-xs text-muted-foreground font-mono">
                          Approx. 6% of base land acquisition cost
                        </td>
                        <td className="py-3 px-4 text-right">
                          <Input
                            type="number"
                            disabled={readOnly}
                            value={form.registration_cost_est || ''}
                            onChange={(e) =>
                              setForm({ ...form, registration_cost_est: parseFloat(e.target.value) || 0 })
                            }
                            className="h-8 w-44 ml-auto text-right font-mono text-xs font-semibold"
                          />
                        </td>
                        <td className="py-3 px-4 text-right font-mono font-semibold text-indigo-600 dark:text-indigo-400">
                          {formatINR(form.registration_cost_est)}
                        </td>
                      </tr>

                      {/* 3. Mutation Cost */}
                      <tr className="hover:bg-muted/30 transition-colors">
                        <td className="py-3 px-4 font-mono font-medium">03</td>
                        <td className="py-3 px-4">
                          <div className="font-semibold text-foreground flex items-center gap-1.5">
                            <Building2 className="h-3.5 w-3.5 text-amber-600" />
                            Mutation Fee & Record Processing (mutation_cost_est)
                          </div>
                          <p className="text-xs text-muted-foreground mt-0.5">
                            Revenue record mutation, demarcation, & BL&LRO processing fee.
                          </p>
                        </td>
                        <td className="py-3 px-4 text-xs text-muted-foreground font-mono">
                          Approx. 1% of land cost or statutory per-plot mutation fee
                        </td>
                        <td className="py-3 px-4 text-right">
                          <Input
                            type="number"
                            disabled={readOnly}
                            value={form.mutation_cost_est || ''}
                            onChange={(e) =>
                              setForm({ ...form, mutation_cost_est: parseFloat(e.target.value) || 0 })
                            }
                            className="h-8 w-44 ml-auto text-right font-mono text-xs font-semibold"
                          />
                        </td>
                        <td className="py-3 px-4 text-right font-mono font-semibold text-amber-600 dark:text-amber-400">
                          {formatINR(form.mutation_cost_est)}
                        </td>
                      </tr>

                      {/* 4. R&R Cost */}
                      <tr className="hover:bg-muted/30 transition-colors">
                        <td className="py-3 px-4 font-mono font-medium">04</td>
                        <td className="py-3 px-4">
                          <div className="font-semibold text-foreground flex items-center gap-1.5">
                            <Users className="h-3.5 w-3.5 text-purple-600" />
                            R&R / Rehabilitation Package (total_rehab_cost_est)
                          </div>
                          <p className="text-xs text-muted-foreground mt-0.5">
                            Resettlement grant, shifting allowance, house structure provision, & PAF package.
                          </p>
                        </td>
                        <td className="py-3 px-4 text-xs text-muted-foreground font-mono">
                          Normative provision (₹ 2.00 Lakhs / Tenancy Acre)
                        </td>
                        <td className="py-3 px-4 text-right">
                          <Input
                            type="number"
                            disabled={readOnly}
                            value={form.total_rehab_cost_est || ''}
                            onChange={(e) =>
                              setForm({ ...form, total_rehab_cost_est: parseFloat(e.target.value) || 0 })
                            }
                            className="h-8 w-44 ml-auto text-right font-mono text-xs font-semibold"
                          />
                        </td>
                        <td className="py-3 px-4 text-right font-mono font-semibold text-purple-600 dark:text-purple-400">
                          {formatINR(form.total_rehab_cost_est)}
                        </td>
                      </tr>

                      {/* 5. Employment Liability */}
                      <tr className="hover:bg-muted/30 transition-colors">
                        <td className="py-3 px-4 font-mono font-medium">05</td>
                        <td className="py-3 px-4">
                          <div className="font-semibold text-foreground flex items-center gap-1.5">
                            <Briefcase className="h-3.5 w-3.5 text-teal-600" />
                            Employment Package Financial Liability (total_employment_cost_est)
                          </div>
                          <p className="text-xs text-muted-foreground mt-0.5">
                            Financial reserve for direct employment nominees or monetary compensation in lieu.
                          </p>
                        </td>
                        <td className="py-3 px-4 text-xs text-muted-foreground font-mono">
                          Floor(Tenancy Ac / 2.00) × Package Rate
                        </td>
                        <td className="py-3 px-4 text-right">
                          <Input
                            type="number"
                            disabled={readOnly}
                            value={form.total_employment_cost_est || ''}
                            onChange={(e) =>
                              setForm({ ...form, total_employment_cost_est: parseFloat(e.target.value) || 0 })
                            }
                            className="h-8 w-44 ml-auto text-right font-mono text-xs font-semibold"
                          />
                        </td>
                        <td className="py-3 px-4 text-right font-mono font-semibold text-teal-600 dark:text-teal-400">
                          {formatINR(form.total_employment_cost_est)}
                        </td>
                      </tr>

                      {/* 6. Other Statutory Costs / Solatium */}
                      <tr className="hover:bg-muted/30 transition-colors">
                        <td className="py-3 px-4 font-mono font-medium">06</td>
                        <td className="py-3 px-4">
                          <div className="font-semibold text-foreground flex items-center gap-1.5">
                            <Scale className="h-3.5 w-3.5 text-blue-600" />
                            Solatium, Statutory Interest & Contingency (other_costs_est)
                          </div>
                          <p className="text-xs text-muted-foreground mt-0.5">
                            100% Solatium premium, 12% statutory interest, administrative charges to State Govt, & contingencies.
                          </p>
                        </td>
                        <td className="py-3 px-4 text-xs text-muted-foreground font-mono">
                          Approx. 10% normative or statutory Solatium schedule
                        </td>
                        <td className="py-3 px-4 text-right">
                          <Input
                            type="number"
                            disabled={readOnly}
                            value={form.other_costs_est || ''}
                            onChange={(e) =>
                              setForm({ ...form, other_costs_est: parseFloat(e.target.value) || 0 })
                            }
                            className="h-8 w-44 ml-auto text-right font-mono text-xs font-semibold"
                          />
                        </td>
                        <td className="py-3 px-4 text-right font-mono font-semibold text-blue-600 dark:text-blue-400">
                          {formatINR(form.other_costs_est)}
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </CardContent>
            </Card>

            {/* Prominent Live Grand Total Banner in Dialog */}
            <div className="rounded-xl border-2 border-brand/50 bg-gradient-to-r from-brand/10 via-background to-brand/10 p-4 shadow-sm">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2">
                    <Badge className="bg-brand text-white font-bold text-xs">
                      GRAND TOTAL ESTIMATION
                    </Badge>
                    <span className="text-xs text-muted-foreground font-mono">
                      Sum of Line Items 01 through 06
                    </span>
                  </div>
                  <h3 className="text-sm font-bold tracking-tight text-foreground">
                    Total Acquisition Financial Commitment:
                  </h3>
                </div>

                <div className="text-right">
                  <p className="text-2xl font-extrabold font-mono text-foreground">
                    {formatINR(grandTotal)}
                  </p>
                  <p className="text-xs text-muted-foreground font-semibold font-mono">
                    ({formatINRCompact(grandTotal)})
                  </p>
                </div>
              </div>
            </div>
          </div>

          {/* Sticky Dialog Footer */}
          <DialogFooter className="p-4 px-6 border-t bg-muted/30 flex items-center justify-between sm:justify-between">
            <div className="text-left hidden sm:block">
              <span className="text-xs text-muted-foreground block font-medium">Grand Total Estimate:</span>
              <span className="text-base font-extrabold font-mono text-foreground">
                {formatINR(grandTotal)}
              </span>
            </div>

            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => handleOpenChange(false)}
                className="text-xs"
              >
                {readOnly ? 'Close' : 'Cancel'}
              </Button>
              {!readOnly && (
                <Button
                  type="button"
                  size="sm"
                  onClick={() => saveMutation.mutate()}
                  disabled={saveMutation.isPending}
                  className="text-xs gap-1.5 bg-brand hover:bg-brand/90 text-white font-semibold shadow-xs"
                >
                  {saveMutation.isPending ? (
                    <RefreshCw className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Save className="h-3.5 w-3.5" />
                  )}
                  {t('cost_sheet.btn_save_submit', 'Save & Submit Cost Sheet')}
                </Button>
              )}
            </div>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
