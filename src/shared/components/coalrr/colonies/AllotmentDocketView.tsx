'use client'

import * as React from 'react'
import Link from 'next/link'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  CheckCircle2,
  Clock,
  FileText,
  History,
  Loader2,
  MapPin,
  MessageSquare,
  ShieldCheck,
  Undo2,
  UserCheck,
  XCircle,
  AlertCircle,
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
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from '@/shared/components/ui/form'
import { toast } from 'sonner'
import { cn } from '@/lib/utils'
import { formatDate } from '@/lib/utils/formatters'
import { useAppTranslation } from '@/localization/hooks/useAppTranslation'
import { StageProgressLine } from '@/shared/components/coalrr/workflow/StageProgressLine'
import {
  AdvanceRnrAllotmentSchema,
  type AdvanceRnrAllotmentInput,
} from '@/shared/schemas/rnr-payroll.schema'

export interface AllotmentDocketViewProps {
  allotmentId: string
}

interface DocketResponse {
  docket: {
    allotment_id: string
    allotment_ref: string
    paf_id: string
    colony_code: string
    plot_no: string
    plot_area_sqm: number
    allotted_at: string
    allotted_by?: string
    status: string
    possession_status: string
    deed_reg_no: string | null
    deed_reg_date: string | null
    remarks?: string | null
    created_at: string
  }
  paf_family: {
    paf_id: string
    family_head_name: string
    category: string
    sc_st_obc: string | null
    is_bpl: boolean | null
    resettlement_option: string | null
    housing_option: string | null
    proj_cd: string | null
  } | null
  colony: {
    colony_id: string
    colony_code: string
    colony_name: string
    proj_cd: string | null
    status: string
    civic_amenities_certified?: boolean
    is_urban?: boolean
  } | null
  plot: {
    id: string
    colony_code: string
    plot_no: string
    area_sqm: number
    status: string
    possession_status?: string | null
  } | null
  available_plots: Array<{
    id: string
    plot_no: string
    area_sqm: number
    status: string
  }>
  civic_amenities_certified: boolean
  workflow: {
    process: {
      id: string
      state: string
      claimedBy: number | null
    } | null
    currentState: {
      code: string
      label: string
      assignedRole?: string
      isTerminal?: boolean
    }
    availableTransitions: Array<{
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
    }>
    claim: {
      isClaimed: boolean
      claimedBy: number | null
      isClaimedByMe: boolean
    } | null
    states: Array<{
      state_code: string
      label: string
      step_order: number
      is_terminal: boolean
      assignedRole?: string
    }>
  }
  history: Array<{
    id: string
    action: string
    fromState: string
    toState: string
    actorId: number
    actorName?: string
    actorRole?: string
    justification: string
    recommendation?: string | null
    createdAt: string
  }>
}

const VALIDATION_FALLBACKS: Record<string, string> = {
  'validation.required': 'This field is required',
  'validation.min_20_chars': 'Justification must be at least 20 characters',
  'validation.justification_min_20_chars': 'Justification must be at least 20 characters',
  'validation.deed_reg_no_required': 'Registered deed number is required to close allotment',
}

function getStatusBadgeClass(status: string): string {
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
    return 'border-warning-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300'
  }
  return 'border-muted-400/50 bg-slate-500/10 text-slate-700 dark:text-slate-300'
}

export function AllotmentDocketView({ allotmentId }: AllotmentDocketViewProps) {
  const queryClient = useQueryClient()
  const t = useAppTranslation('rnr')
  const tWorkflow = useAppTranslation('workflow')

  const { data, isLoading, error } = useQuery<DocketResponse>({
    queryKey: ['allotment-docket', allotmentId],
    enabled: Boolean(allotmentId),
    queryFn: async () => {
      const res = await fetch(
        `/api/rnr-payrolls/colony-allotment/${encodeURIComponent(allotmentId)}`
      )
      if (!res.ok) {
        const err = await res.json().catch(() => ({}))
        throw new Error(err.error || 'Failed to load allotment docket')
      }
      const json = await res.json()
      return json.data || json
    },
  })

  const form = useForm<AdvanceRnrAllotmentInput>({
    resolver: zodResolver(AdvanceRnrAllotmentSchema) as any,
    mode: 'onTouched',
    reValidateMode: 'onChange',
    defaultValues: {
      action: '',
      toState: '',
      justification: '',
      recommendation: '',
      colony_code: '',
      plot_no: '',
      deed_reg_no: '',
      deed_reg_date: '',
    },
  })

  // Keep default action/toState/plot_no/colony_code synced when docket data loads
  React.useEffect(() => {
    if (!data) return
    const firstTr =
      data.workflow.availableTransitions.find((tr) => tr.allowed) ??
      data.workflow.availableTransitions[0]
    const initialPlotNo =
      data.docket.plot_no && data.docket.plot_no !== 'PENDING'
        ? data.docket.plot_no
        : data.available_plots[0]?.plot_no ?? ''

    form.reset({
      action: firstTr?.action ?? '',
      toState: firstTr?.to ?? '',
      justification: '',
      recommendation: '',
      colony_code: data.docket.colony_code,
      plot_no: initialPlotNo,
      deed_reg_no: data.docket.deed_reg_no ?? '',
      deed_reg_date: data.docket.deed_reg_date
        ? String(data.docket.deed_reg_date).slice(0, 10)
        : '',
    })
  }, [data, form])

  const advanceMutation = useMutation({
    mutationFn: async (values: AdvanceRnrAllotmentInput) => {
      const payload: Record<string, unknown> = {
        action: values.action,
        toState: values.toState,
        justification: values.justification,
      }
      if (values.recommendation?.trim()) {
        payload.recommendation = values.recommendation.trim()
      }
      if (values.colony_code?.trim()) {
        payload.colony_code = values.colony_code.trim()
      }
      if (values.plot_no?.trim()) {
        payload.plot_no = values.plot_no.trim()
      }
      if (values.deed_reg_no?.trim()) {
        payload.deed_reg_no = values.deed_reg_no.trim()
      }
      if (values.deed_reg_date?.trim()) {
        payload.deed_reg_date = values.deed_reg_date.trim()
      }

      const res = await fetch(
        `/api/rnr-payrolls/colony-allotment/${encodeURIComponent(allotmentId)}/advance`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        }
      )
      const json = await res.json().catch(() => ({}))
      if (!res.ok) {
        throw new Error(json.error || 'Failed to advance allotment docket')
      }
      return json.data || json
    },
    onSuccess: (res) => {
      toast.success(
        t('docket.transition_success', 'Allotment docket updated'),
        {
          description: `${res.fromState} → ${res.toState}`,
        }
      )
      queryClient.invalidateQueries({ queryKey: ['allotment-docket', allotmentId] })
      queryClient.invalidateQueries({ queryKey: ['colony-detail'] })
      queryClient.invalidateQueries({ queryKey: ['resettlement-colonies'] })
    },
    onError: (err: Error) => {
      toast.error(t('docket.transition_failed', 'Docket transition blocked'), {
        description: err.message,
      })
    },
  })

  const claimMutation = useMutation({
    mutationFn: async ({
      processId,
      action,
    }: {
      processId: string
      action: 'CLAIM' | 'RELEASE'
    }) => {
      const res = await fetch('/api/workflow/spine/claim', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ processId, action }),
      })
      const json = await res.json().catch(() => ({}))
      if (!res.ok) {
        throw new Error(json.error || 'Failed to update desk claim')
      }
      return json
    },
    onSuccess: (_res, vars) => {
      toast.success(
        vars.action === 'CLAIM'
          ? tWorkflow('claim_success', 'Proposal pinned to your desk')
          : tWorkflow('release_success', 'Proposal released from your desk')
      )
      queryClient.invalidateQueries({ queryKey: ['allotment-docket', allotmentId] })
      queryClient.invalidateQueries({ queryKey: ['workflow-inbox'] })
      queryClient.invalidateQueries({ queryKey: ['workflow-spine-inbox'] })
      queryClient.invalidateQueries({ queryKey: ['colony-detail'] })
    },
    onError: (err: Error) => {
      toast.error(t('colony.claim_failed', 'Failed to claim workflow'), {
        description: err.message,
      })
    },
  })

  const translateValidation = React.useCallback(
    (key: string) => t(key, VALIDATION_FALLBACKS[key] ?? key),
    [t]
  )

  const watchedJustification = form.watch('justification') ?? ''
  const watchedPlotNo = form.watch('plot_no') ?? ''

  if (isLoading) {
    return (
      <div className="p-6 flex flex-col items-center justify-center min-h-[320px] gap-2">
        <Loader2 className="h-7 w-7 animate-spin text-success-600" />
        <p className="text-xs text-muted-foreground">
          {t('docket.loading', 'Loading allotment docket...')}
        </p>
      </div>
    )
  }

  if (error || !data) {
    return (
      <div className="p-6 space-y-4">
        <Button asChild variant="outline" size="sm">
          <Link href="/resettlement-colony">
            <ArrowLeft className="h-4 w-4 mr-1.5" />
            {t('docket.back_to_colonies', 'Back to Resettlement Colonies')}
          </Link>
        </Button>
        <div className="rounded-xl border border-destructive/40 bg-destructive/10 p-6 text-sm text-destructive flex items-center gap-2">
          <AlertCircle className="h-5 w-5 shrink-0" />
          <span>{(error as Error)?.message || t('docket.not_found', 'Allotment docket not found')}</span>
        </div>
      </div>
    )
  }

  const { docket, paf_family, colony, available_plots, civic_amenities_certified, workflow, history } =
    data
  const transitions = workflow.availableTransitions ?? []
  const hasSelectPlotTransition = transitions.some((tr) => tr.to === 'PLOT_SELECTED')
  const hasCloseTransition = transitions.some((tr) => tr.to === 'CLOSED')
  const linearStates = workflow.states.filter((s) => s.state_code !== 'CANCELLED')
  const currentStepIdx = linearStates.findIndex((s) => s.state_code === docket.status)
  const isTerminalState =
    Boolean(workflow.currentState?.isTerminal) ||
    docket.status === 'CLOSED' ||
    docket.status === 'CANCELLED'
  const workflowProcessId = workflow.process?.id ?? null
  const isClaimed = Boolean(workflow.claim?.isClaimed)
  const isClaimedByMe = Boolean(workflow.claim?.isClaimedByMe)

  const handleActionClick = (tr: (typeof transitions)[number]) => {
    form.setValue('action', tr.action, { shouldValidate: false })
    form.setValue('toState', tr.to, { shouldValidate: false })
    void form.handleSubmit((values) =>
      advanceMutation.mutate({
        ...values,
        action: tr.action,
        toState: tr.to,
      })
    )()
  }

  return (
    <div className="space-y-6 p-6 max-w-6xl mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="space-y-1.5">
          <Button asChild variant="ghost" size="sm" className="h-7 px-2 -ml-2 text-xs text-muted-foreground">
            <Link href="/resettlement-colony">
              <ArrowLeft className="h-3.5 w-3.5 mr-1" />
              {t('docket.back_to_colonies', 'Back to Resettlement Colonies')}
            </Link>
          </Button>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-xl font-bold tracking-tight text-foreground flex items-center gap-2">
              <FileText className="h-5 w-5 text-success-600" />
              <span className="font-mono">{docket.allotment_ref}</span>
            </h1>
            <Badge
              variant="outline"
              data-testid="docket-status-badge"
              className={cn('font-mono text-xs font-semibold', getStatusBadgeClass(docket.status))}
            >
              {docket.status}
            </Badge>
            <Badge
              variant="outline"
              data-testid="docket-amenities-badge"
              className={cn(
                'text-xs font-medium',
                civic_amenities_certified
                  ? 'border-success-500/40 bg-success-500/10 text-success-700 dark:text-success-300'
                  : 'border-warning-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300'
              )}
            >
              {civic_amenities_certified
                ? t('colony.amenities_certified_badge', 'Civic Amenities Certified')
                : t('colony.amenities_pending_badge', 'Civic Amenities Certification Pending')}
            </Badge>
          </div>
          <p className="text-xs text-muted-foreground">
            {t(
              'docket.subtitle',
              'Statutory 10-stage resettlement colony plot allotment docket under BR-46 / DEC-36'
            )}
          </p>
        </div>
      </div>

      {/* 10-State Stepper */}
      <Card className="border-border/60 shadow-xs">
        <CardHeader className="pb-3">
          <CardTitle className="text-sm font-semibold">
            {t('docket.stepper_title', 'Allotment Lifecycle Progression (10-State Machine)')}
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <StageProgressLine
            states={linearStates}
            currentStateCode={docket.status}
          />

          <div
            data-testid="allotment-10state-stepper"
            className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-2"
          >
            {workflow.states.map((st) => {
              const isCurrent = st.state_code === docket.status
              const stIdx = linearStates.findIndex((l) => l.state_code === st.state_code)
              const isDone =
                docket.status !== 'CANCELLED' &&
                currentStepIdx >= 0 &&
                stIdx >= 0 &&
                stIdx < currentStepIdx

              return (
                <div
                  key={st.state_code}
                  className={cn(
                    'rounded-lg border px-2.5 py-2 text-xs transition-colors',
                    isCurrent &&
                      st.state_code === 'CANCELLED' &&
                      'border-destructive bg-destructive/10 text-destructive font-semibold',
                    isCurrent &&
                      st.state_code !== 'CANCELLED' &&
                      'border-success-600 bg-success-500/10 text-success-800 dark:text-success-200 font-semibold',
                    isDone &&
                      'border-success-500/30 bg-success-50/40 dark:bg-success-950/20 text-foreground',
                    !isCurrent &&
                      !isDone &&
                      'border-border/50 bg-muted/20 text-muted-foreground'
                  )}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="font-mono text-xs truncate">{st.state_code}</span>
                    {isDone && <CheckCircle2 className="h-3 w-3 text-success-600 shrink-0" />}
                  </div>
                  <div className="text-xs opacity-80 truncate mt-0.5">{st.label}</div>
                </div>
              )
            })}
          </div>
        </CardContent>
      </Card>

      {/* Summary Details Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <Card className="border-border/60 shadow-xs">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm flex items-center gap-2">
              <UserCheck className="h-4 w-4 text-success-600" />
              {t('docket.paf_card_title', 'Displaced PAF Details')}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs space-y-2">
            <div className="flex justify-between">
              <span className="text-muted-foreground">{t('docket.paf_id', 'PAF ID')}</span>
              <span className="font-mono font-semibold">{docket.paf_id}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">{t('docket.family_head', 'Family Head')}</span>
              <span className="font-medium">{paf_family?.family_head_name || '—'}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">{t('docket.category', 'Category')}</span>
              <span>{paf_family?.category || '—'}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">
                {t('docket.resettlement_option', 'Resettlement Option')}
              </span>
              <Badge variant="outline" className="font-mono text-xs">
                {paf_family?.resettlement_option || paf_family?.housing_option || 'PLOT'}
              </Badge>
            </div>
          </CardContent>
        </Card>

        <Card className="border-border/60 shadow-xs">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm flex items-center gap-2">
              <Building2 className="h-4 w-4 text-sky-600" />
              {t('docket.colony_plot_card_title', 'Colony & Plot Allocation')}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-xs space-y-2">
            <div className="flex justify-between">
              <span className="text-muted-foreground">{t('docket.colony', 'Colony')}</span>
              <span className="font-medium">
                {colony?.colony_name || docket.colony_code} ({docket.colony_code})
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">{t('docket.plot_no', 'Plot No')}</span>
              <span className="font-mono font-semibold flex items-center gap-1">
                <MapPin className="h-3 w-3 text-success-600" />
                {docket.plot_no} ({docket.plot_area_sqm} m²)
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">
                {t('docket.possession_status', 'Possession Status')}
              </span>
              <Badge variant="outline" className="font-mono text-xs">
                {docket.possession_status}
              </Badge>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">{t('docket.deed_reg_no', 'Deed Reg No')}</span>
              <span className="font-mono">{docket.deed_reg_no || '—'}</span>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Workflow Action Panel (React Hook Form + Shared Zod Schema) */}
      <Card className="border-border/60 shadow-xs">
        <CardHeader className="pb-3">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div className="space-y-1">
              <CardTitle className="text-sm flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-success-600" />
                {t('docket.action_panel_title', 'Workflow Action Panel')}
              </CardTitle>
              <CardDescription className="text-xs">
                {t(
                  'docket.action_panel_desc',
                  'Advance, return, or cancel this docket with mandatory statutory justification (minimum 20 characters).'
                )}
              </CardDescription>
            </div>

            {workflowProcessId && !isTerminalState && (
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {!isClaimed ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={claimMutation.isPending}
                    onClick={() =>
                      claimMutation.mutate({ processId: workflowProcessId, action: 'CLAIM' })
                    }
                    className="h-8 text-xs gap-1.5"
                  >
                    {claimMutation.isPending && (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    )}
                    {t('colony.claim_to_desk', 'Claim to My Desk')}
                  </Button>
                ) : isClaimedByMe ? (
                  <>
                    <Badge
                      variant="outline"
                      data-testid="docket-claimed-badge"
                      className="border-success-500/40 bg-success-500/10 text-success-700 dark:text-success-300 text-xs gap-1"
                    >
                      <UserCheck className="h-3 w-3" />
                      {tWorkflow('claimed_by_you', 'Claimed by You')}
                    </Badge>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={claimMutation.isPending}
                      onClick={() =>
                        claimMutation.mutate({ processId: workflowProcessId, action: 'RELEASE' })
                      }
                      className="h-8 text-xs gap-1.5"
                    >
                      {claimMutation.isPending && (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      )}
                      {tWorkflow('release_claim', 'Release / Unclaim Desk')}
                    </Button>
                  </>
                ) : (
                  <Badge
                    variant="outline"
                    data-testid="docket-claimed-badge"
                    className="border-warning-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300 text-xs gap-1"
                  >
                    <UserCheck className="h-3 w-3" />
                    {workflow.claim?.claimedBy
                      ? `${tWorkflow('claimed_by', 'Claimed by')} #${workflow.claim.claimedBy}`
                      : tWorkflow('claimed_by', 'Claimed by')}
                  </Badge>
                )}
              </div>
            )}
          </div>
        </CardHeader>
        <CardContent>
          {transitions.length === 0 ? (
            <div className="rounded-lg border border-border/60 bg-muted/20 p-4 text-xs text-muted-foreground">
              {t(
                'docket.terminal_notice',
                { status: docket.status },
                'This docket is in a terminal state ({status}). No further transitions are available.'
              )}
            </div>
          ) : (
            <Form {...form}>
              <form
                onSubmit={(e) => e.preventDefault()}
                className="space-y-4 text-xs"
              >
                {/* Conditional Plot Selector when advancing to PLOT_SELECTED */}
                {hasSelectPlotTransition && (
                  <FormField
                    control={form.control}
                    name="plot_no"
                    render={({ field, fieldState }) => (
                      <FormItem className="space-y-1">
                        <FormLabel className="text-xs font-medium">
                          {t('docket.select_plot_label', 'Colony Plot Number (Earmark on PLOT_SELECTED)')}
                        </FormLabel>
                        <FormControl>
                          {available_plots.length > 0 ? (
                            <select
                              aria-label={t('docket.select_plot_label', 'Colony Plot Number')}
                              aria-invalid={!!fieldState.error}
                              disabled={advanceMutation.isPending}
                              value={field.value || ''}
                              onChange={(e) => field.onChange(e.target.value)}
                              onBlur={field.onBlur}
                              className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-xs shadow-xs"
                            >
                              {docket.plot_no &&
                                docket.plot_no !== 'PENDING' &&
                                !available_plots.some((p) => p.plot_no === docket.plot_no) && (
                                  <option value={docket.plot_no}>{docket.plot_no}</option>
                                )}
                              {available_plots.map((p) => (
                                <option key={p.id} value={p.plot_no}>
                                  {p.plot_no} ({p.area_sqm} m² - {p.status})
                                </option>
                              ))}
                            </select>
                          ) : (
                            <Input
                              placeholder="e.g. P-001"
                              aria-invalid={!!fieldState.error}
                              disabled={advanceMutation.isPending}
                              {...field}
                              value={field.value || ''}
                            />
                          )}
                        </FormControl>
                        <FormMessage
                          translateError={translateValidation}
                          className="min-h-[1.25rem] text-xs"
                        />
                      </FormItem>
                    )}
                  />
                )}

                {/* Conditional Deed Registration inputs when advancing to CLOSED */}
                {hasCloseTransition && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    <FormField
                      control={form.control}
                      name="deed_reg_no"
                      render={({ field, fieldState }) => (
                        <FormItem className="space-y-1">
                          <FormLabel className="text-xs font-medium">
                            {t('docket.deed_reg_no_label', 'Registered Title Deed No *')}
                          </FormLabel>
                          <FormControl>
                            <Input
                              placeholder="e.g. DEED/ECL/2026/0042"
                              aria-invalid={!!fieldState.error}
                              disabled={advanceMutation.isPending}
                              {...field}
                              value={field.value || ''}
                            />
                          </FormControl>
                          <FormMessage
                            translateError={translateValidation}
                            className="min-h-[1.25rem] text-xs"
                          />
                        </FormItem>
                      )}
                    />

                    <FormField
                      control={form.control}
                      name="deed_reg_date"
                      render={({ field, fieldState }) => (
                        <FormItem className="space-y-1">
                          <FormLabel className="text-xs font-medium">
                            {t('docket.deed_reg_date_label', 'Deed Registration Date (Optional)')}
                          </FormLabel>
                          <FormControl>
                            <Input
                              type="date"
                              aria-invalid={!!fieldState.error}
                              disabled={advanceMutation.isPending}
                              {...field}
                              value={field.value || ''}
                            />
                          </FormControl>
                          <FormMessage
                            translateError={translateValidation}
                            className="min-h-[1.25rem] text-xs"
                          />
                        </FormItem>
                      )}
                    />
                  </div>
                )}

                {/* Mandatory BR-29 Justification */}
                <FormField
                  control={form.control}
                  name="justification"
                  render={({ field, fieldState }) => (
                    <FormItem className="space-y-1.5">
                      <div className="flex items-center justify-between">
                        <FormLabel className="text-xs font-medium">
                          {t(
                            'docket.justification_label',
                            'Statutory Justification (min 20 characters) *'
                          )}
                        </FormLabel>
                        <span
                          className={cn(
                            'text-xs font-mono',
                            watchedJustification.trim().length >= 20
                              ? 'text-success-600'
                              : 'text-muted-foreground'
                          )}
                        >
                          {watchedJustification.trim().length}/20 min
                        </span>
                      </div>
                      <FormControl>
                        <Textarea
                          placeholder={t(
                            'docket.justification_placeholder',
                            'Enter verification findings, statutory checks, or reason for return/cancellation (minimum 20 characters)...'
                          )}
                          rows={3}
                          aria-invalid={!!fieldState.error}
                          disabled={advanceMutation.isPending}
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

                {/* Blocked transition hints */}
                {transitions.some((tr) => !tr.allowed && tr.blockedReason) && (
                  <div className="space-y-1.5">
                    {transitions
                      .filter((tr) => !tr.allowed && tr.blockedReason)
                      .map((tr) => (
                        <div
                          key={`blocked-${tr.action}-${tr.to}`}
                          className="rounded-md border border-warning-500/30 bg-amber-50/60 dark:bg-amber-950/20 px-3 py-2 text-xs text-amber-900 dark:text-amber-200"
                        >
                          <span className="font-semibold">{tr.metadata?.label || tr.action}:</span>{' '}
                          {tr.blockedReason}
                        </div>
                      ))}
                  </div>
                )}

                {/* Dynamic Action Buttons */}
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  {transitions.map((tr) => {
                    const isReturn = tr.action === 'RETURN'
                    const isCancel = tr.action === 'CANCEL'
                    const allowPendingPlotSelect =
                      tr.to === 'PLOT_SELECTED' &&
                      docket.plot_no === 'PENDING' &&
                      Boolean(watchedPlotNo.trim()) &&
                      tr.blockedReason?.includes('selected')
                    const isEnabled = tr.allowed || Boolean(allowPendingPlotSelect)

                    return (
                      <Button
                        key={`${tr.action}-${tr.to}`}
                        type="button"
                        size="sm"
                        variant={isCancel ? 'destructive' : isReturn ? 'outline' : 'default'}
                        disabled={advanceMutation.isPending || !isEnabled}
                        title={tr.blockedReason || undefined}
                        onClick={() => handleActionClick(tr)}
                        className={cn(
                          'gap-1.5 text-xs',
                          !isCancel &&
                            !isReturn &&
                            'bg-success-600 hover:bg-success-700 text-white'
                        )}
                      >
                        {advanceMutation.isPending ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : isCancel ? (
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
                </div>
              </form>
            </Form>
          )}
        </CardContent>
      </Card>

      {/* Immutable Audit History Timeline */}
      <Card className="border-border/60 shadow-xs">
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between">
            <CardTitle className="text-sm flex items-center gap-2">
              <History className="h-4 w-4 text-primary" />
              {t('docket.history_title', 'Docket Workflow Audit History')}
            </CardTitle>
            <Badge variant="outline" className="text-xs font-mono">
              {history.length} {history.length === 1 ? 'event' : 'events'}
            </Badge>
          </div>
        </CardHeader>
        <CardContent>
          {history.length === 0 ? (
            <div className="rounded-lg border border-dashed border-border/60 p-6 text-center text-xs text-muted-foreground">
              {t('docket.history_empty', 'No workflow transitions recorded yet.')}
            </div>
          ) : (
            <div data-testid="docket-history-timeline" className="space-y-4">
              {history.map((item) => (
                <div
                  key={item.id}
                  className="rounded-lg border border-border/60 bg-muted/15 p-3.5 text-xs space-y-2"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant="outline" className="font-mono text-xs">
                        {item.action}
                      </Badge>
                      <span className="flex items-center gap-1.5 font-mono text-xs">
                        <span>{item.fromState}</span>
                        <ArrowRight className="h-3 w-3 text-muted-foreground" />
                        <span className="font-semibold text-foreground">{item.toState}</span>
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5 text-xs font-mono text-muted-foreground">
                      <Clock className="h-3 w-3" />
                      <span>{formatDate(item.createdAt)}</span>
                    </div>
                  </div>

                  <div className="text-xs text-muted-foreground">
                    <span className="font-medium text-foreground">
                      {item.actorName || `Officer #${item.actorId}`}
                    </span>
                    {item.actorRole ? ` (${item.actorRole})` : ''}
                  </div>

                  {item.justification && (
                    <div className="rounded-md bg-background/80 border border-border/50 p-2.5 flex items-start gap-2">
                      <MessageSquare className="h-3.5 w-3.5 text-primary shrink-0 mt-0.5" />
                      <p className="text-foreground whitespace-pre-wrap">{item.justification}</p>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
