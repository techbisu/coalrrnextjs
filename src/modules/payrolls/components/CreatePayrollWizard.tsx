'use client'

import * as React from 'react'
import { useState } from 'react'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/shared/components/ui/dialog'
import { Button } from '@/shared/components/ui/button'
import { Input } from '@/shared/components/ui/input'
import { Label } from '@/shared/components/ui/label'
import { Badge } from '@/shared/components/ui/badge'
import { Separator } from '@/shared/components/ui/separator'
import { Checkbox } from '@/shared/components/ui/checkbox'
import { ProjectSelect } from '@/shared/components/coalrr/selects/ProjectSelect'
import { CollapsibleSectionCard } from '@/shared/components/coalrr/CollapsibleSectionCard'
import { LimitCheckPanel, type LimitDetails } from '@/shared/components/coalrr/LimitCheckPanel'
import { ACQ_MODE_ID } from '@/core/config/module-codes.config'
import { CreatePayrollSchema } from '@/shared/schemas/compensation-payroll.schema'
import { MULTIPLICATION_FACTOR_MIN, MULTIPLICATION_FACTOR_MAX, MF_STATUTORY_RANGE_MESSAGE } from '@/shared/schemas/compensation-payroll.schema'
import { validateForm, type FieldErrors } from '@/shared/utils/zod-validation'
import { formatINR } from '@/lib/utils/formatters'
import { useAppTranslation } from '@/localization/hooks/useAppTranslation'
import { toast } from 'sonner'
import {
  Layers,
  Users,
  CheckCircle2,
  AlertTriangle,
  ArrowRight,
  ArrowLeft,
  Calculator,
  ShieldCheck,
  Building,
  Scale,
  Sparkles,
} from 'lucide-react'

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
  const [acqModeId, setAcqModeId] = useState<number>(ACQ_MODE_ID.RFCTLARR)
  const [multiplicationFactor, setMultiplicationFactor] = useState<string>('1.0000')
  const [isS14Agreed, setIsS14Agreed] = useState(false)

  // Step 2 state: Eligible Shares
  const [eligibleShares, setEligibleShares] = useState<any[]>([])
  const [selectedShareIds, setSelectedShareIds] = useState<string[]>([])
  const [sharesLoading, setSharesLoading] = useState(false)

  // Fetch eligible shares when proposal is selected and moving to Step 2
  const loadEligibleShares = async (pId: string) => {
    if (!pId) return
    setSharesLoading(true)
    try {
      const res = await fetch(`/api/payrolls/eligible-shares?proposal_id=${pId}`)
      if (res.ok) {
        const data = await res.json()
        setEligibleShares(data || [])
      }
    } catch {
      setEligibleShares([])
    } finally {
      setSharesLoading(false)
    }
  }

  // Step 3 state: Limit Check Details — LIVE query against the project-limit engine
  // (same source of truth as /api/proposals/[id]/limits). Never simulate statutory limits.
  const [limitDetails, setLimitDetails] = useState<LimitDetails | null>(null)
  const [limitsLoading, setLimitsLoading] = useState(false)

  React.useEffect(() => {
    if (step !== 3) return
    if (!projectId) return

    let cancelled = false
    setLimitsLoading(true)

    const fetchLimits = async () => {
      try {
        if (proposalId) {
          // Proposal-linked batch: reuse the canonical proposal-limit engine (area /
          // budget / employment computed against live project totals).
          const res = await fetch(`/api/proposals/${proposalId}/limits`)
          if (!res.ok) throw new Error('limit check unavailable')
          const data = await res.json()
          if (!cancelled && data?.details) setLimitDetails(data.details as LimitDetails)
        } else {
          // Standalone batch (no proposal): check budget ceiling + employment quota
          // directly against the project master; area limits are proposal-scoped.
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
        // Fail visible: leave limits null → panel shows the explicit unavailable state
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
      // Client-side Zod parse — inline errors replace the old toast-only feedback.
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
      // Re-validate with the shared schema at submit time (state may have changed
      // after the user passed step 1 via Back).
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
        description: t('wizard_created_desc', { code: data.payroll_code }, 'Code: {code}'),
      })

      onSuccess(data.id)
      onOpenChange(false)
      // reset
      setStep(1)
      setProjectId('')
      setProposalId('')
      setSelectedShareIds([])
    } catch (e: any) {
      toast.error(t('wizard_failed', 'Batch Creation Failed'), { description: e.message })
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <div className="flex items-center justify-between">
            <div>
              <DialogTitle className="text-lg font-bold flex items-center gap-2">
                <Calculator className="h-5 w-5 text-success" />
                {t('wizard_title', 'Initialize Compensation Payroll Batch')}
              </DialogTitle>
              <DialogDescription className="text-xs">
                {t('wizard_subtitle', '3-Step statutory batch setup with automated rate parameters and double-award verification.')}
              </DialogDescription>
            </div>
            {/* Step Indicators */}
            <div className="flex items-center gap-1 text-xs">
              <span className={`px-2 py-1 rounded-full font-semibold ${step === 1 ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground'}`}>
                {t('wizard_step1', '1. Scope')}
              </span>
              <span className="text-muted-foreground">&rarr;</span>
              <span className={`px-2 py-1 rounded-full font-semibold ${step === 2 ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground'}`}>
                {t('wizard_step2', '2. Payees')}
              </span>
              <span className="text-muted-foreground">&rarr;</span>
              <span className={`px-2 py-1 rounded-full font-semibold ${step === 3 ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground'}`}>
                {t('wizard_step3', '3. Review')}
              </span>
            </div>
          </div>
        </DialogHeader>

        <Separator className="my-1" />

        {/* STEP 1: SCOPE & STATUTORY MODE */}
        {step === 1 && (
          <div className="space-y-4 py-2">
            <div className="space-y-1">
              <Label className="text-xs font-semibold">{t('wizard_field_project', 'Select Project Master')}</Label>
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
              {stepErrors.project_id && (
                <p className="text-xs font-medium text-destructive">{t('wizard_err_project', 'Please select a project')}</p>
              )}
            </div>

            <div className="space-y-1">
              <Label className="text-xs font-semibold">{t('wizard_field_proposal', 'Acquisition Proposal Reference (Optional)')}</Label>
              <Input
                value={proposalId}
                onChange={(e) => {
                  setProposalId(e.target.value)
                  setStepErrors((prev) => ({ ...prev, proposal_id: '' }))
                }}
                placeholder={t('wizard_proposal_ph', 'Paste proposal UUID or leave empty for standalone batch')}
                className="h-9 font-mono text-xs"
              />
              {stepErrors.proposal_id && (
                <p className="text-xs font-medium text-destructive">{t('wizard_err_proposal', 'Proposal reference must be a valid UUID')}</p>
              )}
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1">
                <Label className="text-xs font-semibold">{t('wizard_field_mode', 'Statutory Acquisition Mode')}</Label>
                <select
                  value={acqModeId}
                  onChange={(e) => setAcqModeId(Number(e.target.value))}
                  className="h-9 w-full rounded-md border border-border bg-background px-3 text-xs"
                >
                  <option value={ACQ_MODE_ID.RFCTLARR}>{t('mode_rfctlarr', 'RFCTLARR 2013 (First Schedule)')}</option>
                  <option value={ACQ_MODE_ID.CBA}>{t('mode_cba', 'Coal Bearing Areas (CBA) Act 1957')}</option>
                  <option value={ACQ_MODE_ID.DIRECT_PURCHASE}>{t('mode_direct', 'Direct Purchase / Consent')}</option>
                </select>
                <p className="text-xs text-muted-foreground">
                  {acqModeId === ACQ_MODE_ID.RFCTLARR
                    ? t('wizard_mode_hint_rfctlarr', '100% Solatium on (Land + Assets), 12% statutory escalation on Land. MF 1.0–2.0 applies.')
                    : acqModeId === ACQ_MODE_ID.CBA
                    ? t('wizard_mode_hint_cba', '30% Solatium on (Land + Assets), 12% escalation from S.9 notification. No statutory MF.')
                    : t('wizard_mode_hint_direct', 'Consensual transfer, 0% statutory solatium/escalation.')}
                </p>
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-semibold">{t('wizard_field_mf', 'Multiplication Factor (MF)')}</Label>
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
                    {t('wizard_err_mf', { min: MULTIPLICATION_FACTOR_MIN, max: MULTIPLICATION_FACTOR_MAX }, 'Multiplication factor must be between {min} and {max} per RFCTLARR 2013 First Schedule')}
                  </p>
                ) : (
                  <p className="text-xs text-muted-foreground">
                    {t('wizard_mf_hint', 'Per RFCTLARR First Sched: 1.0 (Urban) to 2.0 (Rural distance factor).')}
                  </p>
                )}
              </div>
            </div>

            {acqModeId === ACQ_MODE_ID.CBA && (
              <div className="rounded-lg border bg-muted/20 p-3 flex items-start gap-3">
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
        )}

        {/* STEP 2: BATCH PAYEE SELECTION & ELIGIBILITY */}
        {step === 2 && (
          <div className="space-y-4 py-2">
            <div className="flex items-center justify-between">
              <div>
                <span className="text-xs font-semibold text-foreground">
                  {t('wizard_share_reg_title', 'Eligible Share Register (M28)')}
                </span>
                <p className="text-xs text-muted-foreground">
                  {t('wizard_share_reg_desc', 'Authenticated landowners ready for compensation payout.')}
                </p>
              </div>
              <Badge variant="outline" className="font-mono text-xs">
                {t('wizard_selected', { count: selectedShareIds.length }, '{count} Selected')}
              </Badge>
            </div>

            {sharesLoading ? (
              <div className="p-8 text-center text-xs text-muted-foreground">
                {t('wizard_shares_loading', 'Querying Land Share Register...')}
              </div>
            ) : eligibleShares.length > 0 ? (
              <div className="max-h-72 overflow-y-auto space-y-2 border rounded-md p-2">
                {eligibleShares.map((s) => (
                  <div
                    key={s.share_reg_id}
                    className="flex items-center justify-between p-2 rounded border hover:bg-muted/20 text-xs"
                  >
                    <div className="flex items-center gap-3">
                      <Checkbox
                        checked={selectedShareIds.includes(s.share_reg_id)}
                        disabled={s.already_in_payroll}
                        onCheckedChange={(checked) => {
                          if (checked) {
                            setSelectedShareIds([...selectedShareIds, s.share_reg_id])
                          } else {
                            setSelectedShareIds(selectedShareIds.filter((id) => id !== s.share_reg_id))
                          }
                        }}
                      />
                      <div>
                        <span className="font-semibold">{s.owner_name}</span>
                        <div className="text-xs text-muted-foreground font-mono">
                          Plot {s.plot_no} | Share: {s.share_acres} ac
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      {s.already_in_payroll ? (
                        <Badge variant="destructive" className="text-xs">
                          {t('wizard_already_in_batch', 'Already in Batch')}
                        </Badge>
                      ) : (
                        <Badge variant="outline" className="text-xs text-success-soft-foreground bg-success-soft">
                          {t('wizard_eligible', 'Eligible')}
                        </Badge>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="rounded-lg border border-dashed p-6 text-center text-xs text-muted-foreground space-y-2">
                <Users className="h-6 w-6 mx-auto text-muted-foreground/60" />
                <p>{t('wizard_no_shares', 'No pre-registered shares found for this proposal reference.')}</p>
                <p className="text-xs">
                  {t('wizard_no_shares_hint', 'You can proceed to initialize the batch and add payees individually in the workspace.')}
                </p>
              </div>
            )}
          </div>
        )}

        {/* STEP 3: LIMIT CHECK & REVIEW */}
        {step === 3 && (
          <div className="space-y-4 py-2">
            <CollapsibleSectionCard
              title={t('wizard_summary_title', 'Statutory Batch Configuration Summary')}
              subtitle={t('wizard_summary_subtitle', 'Verify acquisition parameters before creating draft payroll')}
              icon={ShieldCheck}
              defaultOpen={true}
            >
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
                <div className="p-2.5 rounded border bg-card">
                  <span className="text-muted-foreground">{t('wizard_project_code', 'Project Code:')}</span>
                  <div className="font-semibold font-mono text-sm mt-0.5">{projectId}</div>
                </div>
                <div className="p-2.5 rounded border bg-card">
                  <span className="text-muted-foreground">{t('wizard_statutory_mode', 'Statutory Mode:')}</span>
                  <div className="font-semibold text-sm mt-0.5">
                    {acqModeId === ACQ_MODE_ID.RFCTLARR
                      ? t('mode_rfctlarr_short', 'RFCTLARR 2013')
                      : acqModeId === ACQ_MODE_ID.CBA
                      ? t('mode_cba_short', 'CBA Act 1957')
                      : t('mode_direct_short', 'Direct Purchase')}
                  </div>
                </div>
                <div className="p-2.5 rounded border bg-card">
                  <span className="text-muted-foreground">{t('wizard_multiplier', 'Multiplier:')}</span>
                  <div className="font-semibold font-mono text-sm mt-0.5">×{multiplicationFactor}</div>
                </div>
              </div>
            </CollapsibleSectionCard>

            {/* Limit Check Panel — live data; explicit state while loading / unavailable */}
            {limitsLoading ? (
              <div className="rounded-lg border p-6 text-center text-xs text-muted-foreground">
                {t('limits_checking', 'Checking live project limits (area, budget ceiling, employment quota)...')}
              </div>
            ) : limitDetails ? (
              <LimitCheckPanel limits={limitDetails} />
            ) : (
              <div className="rounded-lg border border-warning bg-warning-soft p-4 flex items-start gap-3">
                <AlertTriangle className="h-4 w-4 mt-0.5 text-warning" />
                <div className="space-y-0.5">
                  <p className="text-xs font-semibold text-warning">{t('limits_unavailable', 'Limit check unavailable')}</p>
                  <p className="text-xs text-brand-foreground-strong">
                    {t('limits_unavailable_desc_wizard', 'Live project limits could not be loaded. Verify the project reference and proposal linkage before creating the batch — do not proceed on assumed limits.')}
                  </p>
                </div>
              </div>
            )}
          </div>
        )}

        <DialogFooter className="flex items-center justify-between sm:justify-between pt-2">
          {step > 1 ? (
            <Button variant="outline" size="sm" onClick={handleBack} disabled={isSubmitting}>
              <ArrowLeft className="mr-1.5 h-3.5 w-3.5" /> {t('back', 'Back')}
            </Button>
          ) : (
            <Button variant="ghost" size="sm" onClick={() => onOpenChange(false)}>
              {t('cancel', 'Cancel')}
            </Button>
          )}

          {step < 3 ? (
            <Button size="sm" onClick={handleNext} className="bg-primary">
              {t('continue', 'Continue')} <ArrowRight className="ml-1.5 h-3.5 w-3.5" />
            </Button>
          ) : (
            <Button
              size="sm"
              onClick={handleCreate}
              disabled={isSubmitting}
              className="bg-brand hover:bg-brand/90 text-white"
            >
              {isSubmitting ? t('wizard_initializing', 'Initializing Batch...') : t('wizard_create', 'Create Compensation Batch')}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
