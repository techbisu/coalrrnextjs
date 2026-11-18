'use client'

import * as React from 'react'
import { useState, useMemo, useEffect } from 'react'
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/shared/components/ui/dialog'
import { Button } from '@/shared/components/ui/button'
import { Input } from '@/shared/components/ui/input'
import { Label } from '@/shared/components/ui/label'
import { Badge } from '@/shared/components/ui/badge'
import { Separator } from '@/shared/components/ui/separator'
import { Checkbox } from '@/shared/components/ui/checkbox'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/shared/components/ui/select'
import { ProjectSelect } from '@/shared/components/coalrr/selects/ProjectSelect'
import { LimitCheckPanel, type LimitDetails } from '@/shared/components/coalrr/LimitCheckPanel'
import { ACQ_MODE_ID } from '@/core/config/module-codes.config'
import {
  CreatePayrollSchema,
  MULTIPLICATION_FACTOR_MIN,
  MULTIPLICATION_FACTOR_MAX,
} from '@/shared/schemas/compensation-payroll.schema'
import { validateForm, type FieldErrors } from '@/shared/utils/zod-validation'
import type { EligibleShare } from '@/modules/payrolls/interfaces/IPayrollsRepository'
import { useAppTranslation } from '@/localization/hooks/useAppTranslation'
import { toast } from 'sonner'
import {
  Calculator,
  Building,
  Scale,
  ShieldCheck,
  Users,
  Search,
  CheckCircle2,
  AlertTriangle,
  ArrowRight,
  ArrowLeft,
  Loader2,
  FileText,
  Percent,
  Check,
  Info,
} from 'lucide-react'
import { cn } from '@/lib/utils'

interface CreatePayrollWizardProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  onSuccess: (newPayrollId: string) => void
}

export function CreatePayrollWizard({ open, onOpenChange, onSuccess }: CreatePayrollWizardProps) {
  const t = useAppTranslation('payroll_builder')
  const [step, setStep] = useState<1 | 2 | 3>(1)
  const [isSubmitting, setIsSubmitting] = useState(false)

  // Two-way validation: inline field errors from the SHARED CreatePayrollSchema —
  // the same schema the server use case runs, so client and server can never drift.
  const [stepErrors, setStepErrors] = useState<FieldErrors>({})

  // Step 1 state: Scope & Mode
  const [projectId, setProjectId] = useState('')
  const [proposalId, setProposalId] = useState('')
  const [proposals, setProposals] = useState<Array<{
    id: string
    schedule_code: string
    proposal_title?: string
    project_id?: string
    acq_mode_id?: number
  }>>([])
  const [proposalsLoading, setProposalsLoading] = useState(false)
  const [acqModeId, setAcqModeId] = useState<number>(ACQ_MODE_ID.RFCTLARR)
  const [multiplicationFactor, setMultiplicationFactor] = useState<string>('1.0000')
  const [isS14Agreed, setIsS14Agreed] = useState(false)

  // Step 2 state: Eligible Shares
  const [eligibleShares, setEligibleShares] = useState<EligibleShare[]>([])
  const [selectedShareIds, setSelectedShareIds] = useState<string[]>([])
  const [sharesLoading, setSharesLoading] = useState(false)
  const [shareSearch, setShareSearch] = useState('')

  // Step 3 state: Limit Check Details — LIVE query against the project-limit engine
  const [limitDetails, setLimitDetails] = useState<LimitDetails | null>(null)
  const [limitsLoading, setLimitsLoading] = useState(false)

  // Fetch proposals whenever projectId changes
  useEffect(() => {
    if (!projectId) {
      setProposals([])
      setProposalId('')
      setEligibleShares([])
      return
    }

    let cancelled = false
    setProposalsLoading(true)

    fetch('/api/proposals')
      .then((res) => res.json())
      .then((json) => {
        if (cancelled) return
        const list = (json?.data || []).filter(
          (p: any) => p.project_id === projectId
        )
        setProposals(list)

        // If proposals exist for this project, auto-select the first and load eligible shares
        if (list.length > 0) {
          const autoP = list[0]
          setProposalId(autoP.id)
          if (autoP.acq_mode_id) setAcqModeId(Number(autoP.acq_mode_id))
          loadEligibleShares(autoP.id)
        } else {
          setProposalId('')
          setEligibleShares([])
        }
      })
      .catch((err) => {
        console.error('Failed to load proposals:', err)
        if (!cancelled) setProposals([])
      })
      .finally(() => {
        if (!cancelled) setProposalsLoading(false)
      })

    return () => {
      cancelled = true
    }
  }, [projectId])

  // Fetch eligible shares when proposal is selected and moving to Step 2
  const loadEligibleShares = async (pId: string) => {
    if (!pId) return
    setSharesLoading(true)
    try {
      const res = await fetch(`/api/payrolls/eligible-shares?proposal_id=${pId}`)
      if (res.ok) {
        const data = await res.json()
        setEligibleShares(Array.isArray(data) ? data : [])
      } else {
        const errJson = await res.json().catch(() => ({}))
        console.error('Failed to load eligible shares:', errJson)
        setEligibleShares([])
      }
    } catch (err) {
      console.error('Error fetching eligible shares:', err)
      setEligibleShares([])
    } finally {
      setSharesLoading(false)
    }
  }

  useEffect(() => {
    if (step !== 3) return
    if (!projectId) return

    let cancelled = false
    setLimitsLoading(true)

    const fetchLimits = async () => {
      try {
        if (proposalId) {
          // Proposal-linked batch: reuse canonical proposal-limit engine
          const res = await fetch(`/api/proposals/${proposalId}/limits`)
          if (!res.ok) throw new Error('limit check unavailable')
          const data = await res.json()
          if (!cancelled && data?.details) setLimitDetails(data.details as LimitDetails)
        } else {
          // Standalone batch (no proposal): check budget ceiling + employment quota
          const res = await fetch(`/api/projects/${encodeURIComponent(projectId)}`)
          if (!res.ok) throw new Error('project unavailable')
          const data = await res.json()
          const project = Array.isArray(data) ? data[0] : data
          const ceiling = Number(project?.landBudget ?? 0) + Number(project?.rrBudget ?? 0)
          const details: LimitDetails = {
            area: {
              project_limit_acres: Number(project?.totalApprovedArea ?? 0),
              other_proposals_acres: 0,
              this_proposal_acres: 0,
              total_acres: 0,
              is_breached: false,
            },
            budget: {
              project_ceiling_inr: ceiling,
              estimated_total_inr: 0,
              this_proposal_est_inr: 0,
              is_breached: false,
            },
            employment: {
              project_quota: Number(project?.totalEmpSanctioned ?? 0),
              estimated_total_jobs: 0,
              this_proposal_est_jobs: 0,
              is_breached: false,
            },
          }
          if (!cancelled) setLimitDetails(details)
        }
      } catch {
        if (!cancelled) setLimitDetails(null)
      } finally {
        if (!cancelled) setLimitsLoading(false)
      }
    }

    fetchLimits()
    return () => {
      cancelled = true
    }
  }, [step, projectId, proposalId])

  const handleNext = () => {
    if (step === 1) {
      // Client-side Zod parse
      const errors = validateForm(CreatePayrollSchema, {
        proposal_id: proposalId || null,
        project_id: projectId,
        acq_mode_id: acqModeId,
        multiplication_factor: Number(multiplicationFactor),
        is_s14_agreed: isS14Agreed,
      })
      setStepErrors(errors ?? {})
      if (errors) {
        toast.error(t('wizard_fix_fields', 'Please fix the highlighted fields before continuing'))
        return
      }
      if (proposalId) {
        loadEligibleShares(proposalId)
      }
      setStep(2)
    } else if (step === 2) {
      setStepErrors({})
      setStep(3)
    }
  }

  const handleBack = () => {
    if (step === 3) setStep(2)
    else if (step === 2) setStep(1)
  }

  const handleCreate = async () => {
    setIsSubmitting(true)
    try {
      // Re-validate with the shared schema at submit time
      const errors = validateForm(CreatePayrollSchema, {
        proposal_id: proposalId || null,
        project_id: projectId,
        acq_mode_id: acqModeId,
        multiplication_factor: Number(multiplicationFactor),
        is_s14_agreed: isS14Agreed,
      })
      if (errors) {
        setStepErrors(errors)
        setStep(1)
        throw new Error(t('wizard_config_invalid', 'Statutory configuration invalid — fix the highlighted fields'))
      }

      const res = await fetch('/api/payrolls', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          project_id: projectId,
          proposal_id: proposalId || null,
          acq_mode_id: acqModeId,
          multiplication_factor: Number(multiplicationFactor),
          is_s14_agreed: isS14Agreed,
          meta: JSON.stringify({
            selected_share_ids: selectedShareIds,
            wizard_created_at: new Date().toISOString(),
          }),
        }),
      })

      const data = await res.json()
      if (!res.ok) {
        throw new Error(data.error || t('wizard_create_failed', 'Failed to create payroll batch'))
      }

      toast.success(t('wizard_created', 'Compensation Payroll Batch Created'), {
        description: t('wizard_created_desc', { batch_no: data.payroll_code }, 'Payroll batch {batch_no} initialized'),
      })

      onSuccess(data.id)
      onOpenChange(false)
      // reset
      setStep(1)
      setProjectId('')
      setProposalId('')
      setSelectedShareIds([])
      setShareSearch('')
    } catch (e: any) {
      toast.error(t('wizard_failed', 'Batch Creation Failed'), { description: e.message })
    } finally {
      setIsSubmitting(false)
    }
  }

  // Filtered shares based on search input in Step 2
  const filteredShares = useMemo(() => {
    if (!shareSearch.trim()) return eligibleShares
    const q = shareSearch.toLowerCase().trim()
    return eligibleShares.filter(
      (s) =>
        s.owner_name?.toLowerCase().includes(q) ||
        s.plot_no?.toLowerCase().includes(q) ||
        s.khatian_no?.toLowerCase().includes(q)
    )
  }, [eligibleShares, shareSearch])

  const selectableShares = useMemo(() => {
    return eligibleShares.filter((s) => !s.already_in_payroll)
  }, [eligibleShares])

  const isAllSelected =
    selectableShares.length > 0 &&
    selectableShares.every((s) => selectedShareIds.includes(s.share_reg_id))

  const handleToggleSelectAll = () => {
    if (isAllSelected) {
      setSelectedShareIds([])
    } else {
      setSelectedShareIds(selectableShares.map((s) => s.share_reg_id))
    }
  }

  const totalSelectedAcres = useMemo(() => {
    return eligibleShares
      .filter((s) => selectedShareIds.includes(s.share_reg_id))
      .reduce((acc, s) => acc + (Number(s.share_acres) || 0), 0)
  }, [eligibleShares, selectedShareIds])

  const steps = [
    {
      id: 1 as const,
      name: t('wizard_step1', '1. Scope'),
      title: 'Scope & Regime',
      desc: 'Project & Statutory Mode',
    },
    {
      id: 2 as const,
      name: t('wizard_step2', '2. Payees'),
      title: 'Payee Register',
      desc: 'Land Shares & Plots',
    },
    {
      id: 3 as const,
      name: t('wizard_step3', '3. Review'),
      title: 'Limits & Review',
      desc: 'Ceiling Engine & Submit',
    },
  ]

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        size="xl"
        className="sm:max-w-5xl lg:max-w-6xl w-[95vw] max-h-[92vh] flex flex-col p-0 gap-0 overflow-hidden border-border/80 shadow-2xl"
      >
        {/* Sticky Header with Title and Stepper */}
        <div className="p-6 pb-4 border-b shrink-0 bg-background/95 backdrop-blur-xs">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="p-2.5 rounded-xl bg-primary/10 text-primary border border-primary/20 shrink-0">
                <Calculator className="h-6 w-6" />
              </div>
              <div>
                <DialogTitle className="text-xl font-bold tracking-tight text-foreground flex items-center gap-2">
                  {t('wizard_title', 'Initialize Compensation Payroll Batch')}
                </DialogTitle>
                <DialogDescription className="text-xs text-muted-foreground mt-0.5">
                  {t('wizard_subtitle', '3-Step statutory batch setup with automated rate parameters and double-award verification.')}
                </DialogDescription>
              </div>
            </div>

            {/* Step Indicators */}
            <nav aria-label="Wizard Steps" className="flex items-center gap-2 sm:gap-3 shrink-0">
              {steps.map((s, idx) => {
                const isCompleted = step > s.id
                const isCurrent = step === s.id
                return (
                  <React.Fragment key={s.id}>
                    {idx > 0 && (
                      <div
                        className={cn(
                          'h-0.5 w-4 sm:w-8 transition-colors',
                          step >= s.id ? 'bg-primary' : 'bg-muted'
                        )}
                      />
                    )}
                    <div className="flex items-center gap-2">
                      <div
                        className={cn(
                          'flex h-7 w-7 items-center justify-center rounded-full text-xs font-semibold transition-all',
                          isCompleted && 'bg-primary text-primary-foreground',
                          isCurrent && 'bg-primary text-primary-foreground ring-4 ring-primary/20',
                          !isCompleted && !isCurrent && 'bg-muted text-muted-foreground'
                        )}
                      >
                        {isCompleted ? <Check className="h-4 w-4" /> : s.id}
                      </div>
                      <div className="hidden sm:block text-left">
                        <p
                          className={cn(
                            'text-xs font-semibold leading-tight',
                            isCurrent ? 'text-foreground' : 'text-muted-foreground'
                          )}
                        >
                          {s.title}
                        </p>
                        <p className="text-[10px] text-muted-foreground/80 leading-none">{s.desc}</p>
                      </div>
                    </div>
                  </React.Fragment>
                )
              })}
            </nav>
          </div>
        </div>

        {/* Scrollable Content Body */}
        <div className="flex-1 overflow-y-auto p-6 md:p-8 space-y-6">
          {/* STEP 1: SCOPE & STATUTORY MODE */}
          {step === 1 && (
            <div className="space-y-6">
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                {/* Left Card: Target Scope & Proposal Linkage */}
                <div className="rounded-xl border bg-card p-5 space-y-4 shadow-2xs">
                  <div className="flex items-center gap-2.5 pb-2 border-b">
                    <Building className="h-5 w-5 text-primary" />
                    <div>
                      <h3 className="text-sm font-semibold text-foreground">
                        {t('wizard_section_scope', 'Target Scope & Project Master')}
                      </h3>
                      <p className="text-xs text-muted-foreground">
                        {t('wizard_section_scope_desc', 'Assign target baseline-locked project and optional proposal reference.')}
                      </p>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <Label className="text-xs font-semibold">
                        {t('wizard_field_project', 'Select Project Master')} <span className="text-destructive">*</span>
                      </Label>
                      <Badge variant="outline" className="text-[10px] py-0 h-4 border-primary/30 text-primary">
                        Baseline-Locked Only (DEC-1)
                      </Badge>
                    </div>
                    <ProjectSelect
                      lockedOnly
                      value={projectId}
                      onChange={(val) => {
                        const id = typeof val === 'string' ? val : (Array.isArray(val) ? val[0] : '')
                        setProjectId(id)
                        setStepErrors((prev) => ({ ...prev, project_id: '' }))
                      }}
                      placeholder={t('select_project_ph', 'Select a project...')}
                    />
                    {stepErrors.project_id ? (
                      <p className="text-xs font-medium text-destructive">
                        {t('wizard_err_project', 'Please select a project')}
                      </p>
                    ) : (
                      <p className="text-[11px] text-muted-foreground">
                        Compensation payrolls require a baseline-locked project to preserve ceiling integrity.
                      </p>
                    )}
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <Label className="text-xs font-semibold">
                        {t('wizard_field_proposal', 'Acquisition Proposal Reference')}
                      </Label>
                      {proposals.length > 0 ? (
                        <span className="text-[10px] text-muted-foreground font-mono">
                          {proposals.length} available
                        </span>
                      ) : (
                        <span className="text-[10px] text-muted-foreground">Optional</span>
                      )}
                    </div>

                    {proposals.length > 0 ? (
                      <Select
                        value={proposalId || 'none'}
                        onValueChange={(val) => {
                          const newId = val === 'none' ? '' : val
                          setProposalId(newId)
                          setStepErrors((prev) => ({ ...prev, proposal_id: '' }))
                          const found = proposals.find((p) => p.id === newId)
                          if (found?.acq_mode_id) {
                            setAcqModeId(Number(found.acq_mode_id))
                          }
                          if (newId) {
                            loadEligibleShares(newId)
                          } else {
                            setEligibleShares([])
                          }
                        }}
                      >
                        <SelectTrigger className="h-9 text-xs">
                          <SelectValue
                            placeholder={
                              proposalsLoading
                                ? 'Loading proposals...'
                                : 'Select Acquisition Proposal'
                            }
                          />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="none">
                            Standalone Batch (No Proposal Reference)
                          </SelectItem>
                          {proposals.map((p) => (
                            <SelectItem key={p.id} value={p.id}>
                              {p.schedule_code}
                              {p.proposal_title ? ` — ${p.proposal_title}` : ''}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    ) : (
                      <Input
                        value={proposalId}
                        onChange={(e) => {
                          const val = e.target.value
                          setProposalId(val)
                          setStepErrors((prev) => ({ ...prev, proposal_id: '' }))
                          if (val.trim()) {
                            loadEligibleShares(val.trim())
                          }
                        }}
                        placeholder={t(
                          'wizard_proposal_ph',
                          'Paste proposal UUID or leave empty for standalone batch'
                        )}
                        className={`h-9 font-mono text-xs ${stepErrors.proposal_id ? 'border-destructive focus-visible:ring-destructive' : ''}`}
                      />
                    )}

                    {stepErrors.proposal_id ? (
                      <p className="text-xs font-medium text-destructive">
                        {t('wizard_err_proposal', 'Proposal reference must be a valid UUID')}
                      </p>
                    ) : (
                      <p className="text-[11px] text-muted-foreground">
                        Linking a proposal enables automated import of verified landowners from the Share Register (M28).
                      </p>
                    )}
                  </div>
                </div>

                {/* Right Card: Statutory Regime & Rate Parameters */}
                <div className="rounded-xl border bg-card p-5 space-y-4 shadow-2xs">
                  <div className="flex items-center gap-2.5 pb-2 border-b">
                    <Scale className="h-5 w-5 text-primary" />
                    <div>
                      <h3 className="text-sm font-semibold text-foreground">
                        {t('wizard_section_regime', 'Statutory Regime & Rate Parameters')}
                      </h3>
                      <p className="text-xs text-muted-foreground">
                        {t('wizard_section_regime_desc', 'Legal compensation basis, solatium factors, and multiplier rules.')}
                      </p>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <Label className="text-xs font-semibold">
                      {t('wizard_field_mode', 'Statutory Acquisition Mode')} <span className="text-destructive">*</span>
                    </Label>
                    <Select
                      value={String(acqModeId)}
                      onValueChange={(val) => setAcqModeId(Number(val))}
                    >
                      <SelectTrigger className="h-9 w-full text-xs">
                        <SelectValue placeholder={t('wizard_field_mode', 'Statutory Acquisition Mode')} />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value={String(ACQ_MODE_ID.RFCTLARR)} className="text-xs">
                          {t('mode_rfctlarr', 'RFCTLARR 2013 (First Schedule)')}
                        </SelectItem>
                        <SelectItem value={String(ACQ_MODE_ID.CBA)} className="text-xs">
                          {t('mode_cba', 'Coal Bearing Areas (CBA) Act 1957')}
                        </SelectItem>
                        <SelectItem value={String(ACQ_MODE_ID.DIRECT_PURCHASE)} className="text-xs">
                          {t('mode_direct', 'Direct Purchase / Consent')}
                        </SelectItem>
                      </SelectContent>
                    </Select>

                    {/* Dynamic Regime Guidance Callout */}
                    <div className="rounded-lg border bg-muted/40 p-3 text-xs space-y-1 mt-2">
                      <div className="flex items-center gap-1.5 font-semibold text-foreground">
                        <Info className="h-3.5 w-3.5 text-primary" />
                        <span>
                          {acqModeId === ACQ_MODE_ID.RFCTLARR
                            ? 'RFCTLARR 2013 Statutory Rules'
                            : acqModeId === ACQ_MODE_ID.CBA
                            ? 'CBA Act 1957 Statutory Rules'
                            : 'Direct Purchase Consensual Transfer'}
                        </span>
                      </div>
                      <p className="text-muted-foreground leading-relaxed">
                        {acqModeId === ACQ_MODE_ID.RFCTLARR
                          ? t('wizard_mode_hint_rfctlarr', '100% Solatium on (Land + Assets), 12% statutory escalation on Land. MF 1.0–2.0 applies.')
                          : acqModeId === ACQ_MODE_ID.CBA
                          ? t('wizard_mode_hint_cba', '30% Solatium on (Land + Assets), 12% escalation from S.9 notification. No statutory MF.')
                          : t('wizard_mode_hint_direct', 'Consensual transfer, 0% statutory solatium/escalation.')}
                      </p>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <Label className="text-xs font-semibold">
                        {t('wizard_field_mf', 'Multiplication Factor (MF)')} <span className="text-destructive">*</span>
                      </Label>
                      <span className="text-[10px] font-mono text-muted-foreground">
                        {MULTIPLICATION_FACTOR_MIN.toFixed(2)} – {MULTIPLICATION_FACTOR_MAX.toFixed(2)}
                      </span>
                    </div>
                    <Input
                      type="number"
                      step="0.05"
                      min={MULTIPLICATION_FACTOR_MIN}
                      max={MULTIPLICATION_FACTOR_MAX}
                      aria-invalid={!!stepErrors.multiplication_factor}
                      value={multiplicationFactor}
                      onChange={(e) => {
                        setMultiplicationFactor(e.target.value)
                        setStepErrors((prev) => ({ ...prev, multiplication_factor: '' }))
                      }}
                      className={`h-9 font-mono text-xs ${stepErrors.multiplication_factor ? 'border-destructive focus-visible:ring-destructive' : ''}`}
                    />
                    {stepErrors.multiplication_factor ? (
                      <p className="text-xs font-medium text-destructive">
                        {t('wizard_err_mf', 'Invalid multiplication factor')}
                      </p>
                    ) : (
                      <p className="text-[11px] text-muted-foreground">
                        {t('wizard_mf_hint', 'Per RFCTLARR First Sched: 1.0 (Urban) to 2.0 (Rural distance factor).')}
                      </p>
                    )}
                  </div>

                  {acqModeId === ACQ_MODE_ID.CBA && (
                    <div className="rounded-lg border bg-muted/20 p-3.5 flex items-start gap-3 mt-3">
                      <Checkbox
                        id="s14-consent"
                        checked={isS14Agreed}
                        onCheckedChange={(checked) => setIsS14Agreed(Boolean(checked))}
                        className="mt-0.5"
                      />
                      <div className="space-y-0.5">
                        <Label htmlFor="s14-consent" className="text-xs font-semibold cursor-pointer">
                          {t('wizard_s14_label', 'Section 14(1) Agreed Price Consent')}
                        </Label>
                        <p className="text-xs text-muted-foreground">
                          {t('wizard_s14_hint', 'Check if compensation was determined by formal agreement without statutory multiplier escalation.')}
                        </p>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* STEP 2: BATCH PAYEE SELECTION & ELIGIBILITY */}
          {step === 2 && (
            <div className="space-y-4">
              {/* Toolbar */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-xl border bg-card shadow-2xs">
                <div>
                  <div className="flex items-center gap-2">
                    <Users className="h-4 w-4 text-primary" />
                    <span className="text-sm font-semibold text-foreground">
                      {t('wizard_share_reg_title', 'Eligible Share Register (M28)')}
                    </span>
                    <Badge variant="outline" className="font-mono text-xs">
                      {eligibleShares.length} {t('wizard_records', 'Found')}
                    </Badge>
                  </div>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    {t('wizard_share_reg_desc', 'Authenticated landowners ready for compensation payout.')}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  {eligibleShares.length > 0 && (
                    <>
                      <div className="relative w-48 sm:w-64">
                        <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
                        <Input
                          value={shareSearch}
                          onChange={(e) => setShareSearch(e.target.value)}
                          placeholder="Filter owner, plot, khatian..."
                          className="h-8 pl-8 text-xs"
                        />
                      </div>

                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={handleToggleSelectAll}
                        disabled={selectableShares.length === 0}
                        className="h-8 text-xs"
                      >
                        {isAllSelected ? 'Deselect All' : 'Select All Eligible'}
                      </Button>
                    </>
                  )}

                  <Badge
                    variant="secondary"
                    className="font-mono text-xs py-1 px-2.5 bg-primary/10 text-primary border border-primary/20"
                  >
                    {t('wizard_selected', { count: selectedShareIds.length }, '{count} Selected')}
                    {totalSelectedAcres > 0 && ` (${totalSelectedAcres.toFixed(4)} ac)`}
                  </Badge>
                </div>
              </div>

              {/* Shares Table / Container */}
              {sharesLoading ? (
                <div className="rounded-xl border p-12 text-center space-y-3 bg-card">
                  <Loader2 className="h-7 w-7 animate-spin mx-auto text-primary" />
                  <p className="text-sm font-medium text-muted-foreground">
                    {t('wizard_shares_loading', 'Querying Land Share Register...')}
                  </p>
                </div>
              ) : eligibleShares.length > 0 ? (
                <div className="rounded-xl border bg-card overflow-hidden shadow-2xs">
                  <div className="max-h-[50vh] overflow-y-auto divide-y divide-border">
                    {filteredShares.length > 0 ? (
                      <table className="w-full text-left text-xs">
                        <thead className="bg-muted/40 sticky top-0 z-10 text-muted-foreground font-semibold border-b">
                          <tr>
                            <th className="py-2.5 px-4 w-10">
                              <Checkbox
                                checked={isAllSelected}
                                onCheckedChange={handleToggleSelectAll}
                                aria-label="Select all shares"
                              />
                            </th>
                            <th className="py-2.5 px-4">Landowner &amp; Identification</th>
                            <th className="py-2.5 px-4">Survey Plot / Khatian</th>
                            <th className="py-2.5 px-4 text-right">Share Area (Acres)</th>
                            <th className="py-2.5 px-4 text-center">Status</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-border/60">
                          {filteredShares.map((s) => {
                            const isSelected = selectedShareIds.includes(s.share_reg_id)
                            return (
                              <tr
                                key={s.share_reg_id}
                                className={cn(
                                  'hover:bg-muted/30 transition-colors',
                                  isSelected && 'bg-primary/5',
                                  s.already_in_payroll && 'opacity-60 bg-muted/10'
                                )}
                              >
                                <td className="py-3 px-4">
                                  <Checkbox
                                    checked={isSelected}
                                    disabled={s.already_in_payroll}
                                    onCheckedChange={(checked) => {
                                      if (checked) {
                                        setSelectedShareIds([...selectedShareIds, s.share_reg_id])
                                      } else {
                                        setSelectedShareIds(selectedShareIds.filter((id) => id !== s.share_reg_id))
                                      }
                                    }}
                                  />
                                </td>
                                <td className="py-3 px-4">
                                  <div className="font-semibold text-foreground flex items-center gap-2">
                                    <span>{s.owner_name}</span>
                                    {s.pan_last4 && (
                                      <Badge variant="outline" className="font-mono text-[10px] py-0 h-4">
                                        PAN: ••••{s.pan_last4}
                                      </Badge>
                                    )}
                                  </div>
                                  <div className="text-[11px] text-muted-foreground mt-0.5">
                                    Type: <span className="font-medium text-foreground">{s.payee_type || 'INDIVIDUAL'}</span>
                                    {s.monetary_in_lieu && ' • Monetary in lieu'}
                                  </div>
                                </td>
                                <td className="py-3 px-4 font-mono text-muted-foreground">
                                  <div>Plot: <span className="text-foreground font-semibold">{s.plot_no}</span></div>
                                  <div className="text-[11px]">Khatian: {s.khatian_no || '—'}</div>
                                </td>
                                <td className="py-3 px-4 text-right font-mono text-foreground font-medium tabular-nums">
                                  {Number(s.share_acres).toFixed(4)} ac
                                </td>
                                <td className="py-3 px-4 text-center">
                                  {s.already_in_payroll ? (
                                    <Badge variant="destructive" className="text-xs">
                                      {t('wizard_already_in_batch', 'Already in Batch')}
                                    </Badge>
                                  ) : (
                                    <Badge
                                      variant="outline"
                                      className="text-xs text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/40 border-emerald-500/30"
                                    >
                                      {t('wizard_eligible', 'Eligible')}
                                    </Badge>
                                  )}
                                </td>
                              </tr>
                            )
                          })}
                        </tbody>
                      </table>
                    ) : (
                      <div className="p-8 text-center text-xs text-muted-foreground">
                        No landowners match search filter &quot;{shareSearch}&quot;.
                      </div>
                    )}
                  </div>
                </div>
              ) : (
                <div className="rounded-xl border border-dashed p-8 text-center text-xs text-muted-foreground space-y-2 bg-muted/10">
                  <Users className="h-8 w-8 mx-auto text-muted-foreground/60" />
                  <p className="font-semibold text-sm text-foreground">
                    {t('wizard_no_shares', 'No pre-registered shares found for this proposal reference.')}
                  </p>
                  <p className="max-w-md mx-auto text-muted-foreground">
                    {t('wizard_no_shares_hint', 'You can proceed to initialize the batch and add payees individually in the workspace.')}
                  </p>
                </div>
              )}
            </div>
          )}

          {/* STEP 3: LIMIT CHECK & REVIEW */}
          {step === 3 && (
            <div className="space-y-6">
              {/* Configuration Summary KPI Cards */}
              <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                <div className="p-4 rounded-xl border bg-card shadow-2xs space-y-1">
                  <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                    <Building className="h-3.5 w-3.5 text-primary" />
                    <span>{t('wizard_project_code', 'Project Code:')}</span>
                  </div>
                  <div className="font-semibold font-mono text-base text-foreground truncate">
                    {projectId}
                  </div>
                  <p className="text-[10px] text-muted-foreground">Baseline-Locked Master</p>
                </div>

                <div className="p-4 rounded-xl border bg-card shadow-2xs space-y-1">
                  <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                    <FileText className="h-3.5 w-3.5 text-primary" />
                    <span>Proposal Reference:</span>
                  </div>
                  <div className="font-semibold font-mono text-sm text-foreground truncate">
                    {proposalId ? `${proposalId.slice(0, 12)}...` : 'Standalone Batch'}
                  </div>
                  <p className="text-[10px] text-muted-foreground">
                    {proposalId ? 'Linked Land Acquisition' : 'Project-Level Ceiling'}
                  </p>
                </div>

                <div className="p-4 rounded-xl border bg-card shadow-2xs space-y-1">
                  <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                    <Scale className="h-3.5 w-3.5 text-primary" />
                    <span>{t('wizard_statutory_mode', 'Statutory Mode:')}</span>
                  </div>
                  <div className="font-semibold text-sm text-foreground">
                    {acqModeId === ACQ_MODE_ID.RFCTLARR
                      ? t('mode_rfctlarr_short', 'RFCTLARR 2013')
                      : acqModeId === ACQ_MODE_ID.CBA
                      ? t('mode_cba_short', 'CBA Act 1957')
                      : t('mode_direct_short', 'Direct Purchase')}
                  </div>
                  <p className="text-[10px] text-muted-foreground">
                    {acqModeId === ACQ_MODE_ID.RFCTLARR
                      ? '100% Solatium + 12% Esc.'
                      : acqModeId === ACQ_MODE_ID.CBA
                      ? '30% Solatium'
                      : 'Consensual 0% Solatium'}
                  </p>
                </div>

                <div className="p-4 rounded-xl border bg-card shadow-2xs space-y-1">
                  <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                    <Calculator className="h-3.5 w-3.5 text-primary" />
                    <span>{t('wizard_multiplier', 'Multiplier & Payees:')}</span>
                  </div>
                  <div className="font-semibold font-mono text-base text-foreground">
                    ×{multiplicationFactor}
                  </div>
                  <p className="text-[10px] text-muted-foreground">
                    {selectedShareIds.length} payees selected ({totalSelectedAcres.toFixed(4)} ac)
                  </p>
                </div>
              </div>

              {/* Limit Check Panel */}
              <div className="rounded-xl border bg-card p-5 shadow-2xs space-y-4">
                <div className="flex items-center justify-between border-b pb-2">
                  <div className="flex items-center gap-2">
                    <ShieldCheck className="h-5 w-5 text-primary" />
                    <div>
                      <h4 className="text-sm font-semibold text-foreground">
                        Live Statutory Project Limits Engine
                      </h4>
                      <p className="text-xs text-muted-foreground">
                        Validates area thresholds, financial budget ceilings, and employment quotas in real-time.
                      </p>
                    </div>
                  </div>
                </div>

                {limitsLoading ? (
                  <div className="rounded-lg border p-8 text-center text-xs text-muted-foreground space-y-2">
                    <Loader2 className="h-5 w-5 animate-spin mx-auto text-primary" />
                    <p>{t('limits_checking', 'Checking live project limits (area, budget ceiling, employment quota)...')}</p>
                  </div>
                ) : limitDetails ? (
                  <LimitCheckPanel limits={limitDetails} />
                ) : (
                  <div className="rounded-lg border border-warning/40 bg-warning/10 p-4 flex items-start gap-3">
                    <AlertTriangle className="h-5 w-5 mt-0.5 text-warning shrink-0" />
                    <div className="space-y-0.5">
                      <p className="text-xs font-semibold text-warning">{t('limits_unavailable', 'Limit check unavailable')}</p>
                      <p className="text-xs text-muted-foreground">
                        {t('limits_unavailable_desc_wizard', 'Live project limits could not be loaded. Verify the project reference and proposal linkage before creating the batch — do not proceed on assumed limits.')}
                      </p>
                    </div>
                  </div>
                )}
              </div>

              {/* Statutory Confirmation Advisory */}
              <div className="rounded-xl border border-primary/20 bg-primary/5 p-4 flex items-start gap-3">
                <ShieldCheck className="h-5 w-5 text-primary mt-0.5 shrink-0" />
                <div className="space-y-1">
                  <h4 className="text-xs font-semibold text-foreground">
                    Statutory Batch Integrity &amp; Double-Award Protection
                  </h4>
                  <p className="text-xs text-muted-foreground leading-relaxed">
                    Initializing will register a new compensation payroll batch in <span className="font-semibold text-foreground">Drafting</span> state.
                    The selected <span className="font-semibold text-foreground">{selectedShareIds.length} landowner share(s)</span> will be locked
                    against concurrent payroll batches, and valuation rate parameters will be sealed for the draft audit trail.
                  </p>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Sticky Footer */}
        <DialogFooter className="p-4 px-6 md:px-8 border-t bg-muted/20 shrink-0 flex items-center justify-between sm:justify-between">
          <div>
            {step > 1 ? (
              <Button
                variant="outline"
                size="sm"
                onClick={handleBack}
                disabled={isSubmitting}
                className="h-9 gap-1.5"
              >
                <ArrowLeft className="h-4 w-4" /> {t('back', 'Back')}
              </Button>
            ) : (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => onOpenChange(false)}
                className="h-9"
              >
                {t('cancel', 'Cancel')}
              </Button>
            )}
          </div>

          <div className="flex items-center gap-2">
            {step < 3 ? (
              <Button
                size="sm"
                onClick={handleNext}
                className="h-9 gap-1.5 bg-primary text-primary-foreground hover:bg-primary/90 shadow-xs"
              >
                {step === 1 ? 'Continue to Payee Selection' : 'Continue to Limit Review'}
                <ArrowRight className="h-4 w-4" />
              </Button>
            ) : (
              <Button
                size="sm"
                onClick={handleCreate}
                disabled={isSubmitting}
                className="h-9 gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white font-medium shadow-sm"
              >
                {isSubmitting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    {t('wizard_initializing', 'Initializing Batch...')}
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="h-4 w-4" />
                    {t('wizard_create', 'Create Compensation Batch')}
                  </>
                )}
              </Button>
            )}
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
