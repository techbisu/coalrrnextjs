'use client'

import * as React from 'react'
import { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/shared/components/ui/dialog'
import { Button } from '@/shared/components/ui/button'
import { Badge } from '@/shared/components/ui/badge'
import { Label } from '@/shared/components/ui/label'
import { Checkbox } from '@/shared/components/ui/checkbox'
import { CollapsibleSectionCard } from '@/shared/components/coalrr/CollapsibleSectionCard'
import { Can } from '@/core/authorization/components/Can'
import { UnlockGateStatus } from '@/modules/possession/interfaces/IPossessionRepository'
import { UserSelect } from '@/shared/components/coalrr/selects'
import { toast } from 'sonner'
import { useAppTranslation } from '@/localization/hooks/useAppTranslation'
import {
  CheckCircle2,
  XCircle,
  AlertCircle,
  Clock,
  ShieldCheck,
  FileText,
  Send,
  Loader2,
  ArrowRight,
  ArrowLeft,
  Smartphone,
  UserCheck,
  Info,
} from 'lucide-react'

interface PlotItem {
  schedule_id: string
  plot_no: string
  mouza: string
  area_acres: number
  poss_status: string
}

interface DispatchWizardModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  proposalId: string
  proposalCode?: string
  onDispatched?: () => void
}

export function DispatchWizardModal({
  open,
  onOpenChange,
  proposalId,
  proposalCode = 'Proposal',
  onDispatched,
}: DispatchWizardModalProps) {
  const [step, setStep] = useState<1 | 2 | 3>(1)
  const [selectedPlotIds, setSelectedPlotIds] = useState<string[]>([])
  const [assignedOfficerId, setAssignedOfficerId] = useState('')
  const [assignedOfficer, setAssignedOfficer] = useState('')
  const qc = useQueryClient()
  const t = useAppTranslation('possession')

  // 1. Fetch Unlock Gate Status
  const { data: gateRes, isLoading: gateLoading } = useQuery<{ data: UnlockGateStatus }>({
    queryKey: ['possession_unlock_gate', proposalId],
    queryFn: async () => {
      const res = await fetch(`/api/possession?proposal_id=${proposalId}&action=unlock_gate`)
      if (!res.ok) throw new Error('Failed to load unlock gate status')
      return res.json()
    },
    enabled: open,
  })

  // 2. Fetch Plots for this proposal
  const { data: plotsRes, isLoading: plotsLoading } = useQuery<{ data: PlotItem[] }>({
    queryKey: ['possession_plots', proposalId],
    queryFn: async () => {
      const res = await fetch(`/api/possession?proposal_id=${proposalId}&action=plots`)
      if (!res.ok) throw new Error('Failed to load plots')
      return res.json()
    },
    enabled: open && step >= 2,
  })

  const gate = gateRes?.data
  const plots = plotsRes?.data || []

  // Initialize selected plots if none selected
  React.useEffect(() => {
    if (plots.length > 0 && selectedPlotIds.length === 0) {
      const pendingIds = plots.filter((p) => p.poss_status !== 'TAKEN').map((p) => p.schedule_id)
      setSelectedPlotIds(pendingIds)
    }
  }, [plots, selectedPlotIds.length])

  const selectedPlots = plots.filter((p) => selectedPlotIds.includes(p.schedule_id))
  const selectedArea = selectedPlots.reduce((sum, p) => sum + Number(p.area_acres || 0), 0)

  // Dispatch Mutation
  const dispatchMutation = useMutation({
    mutationFn: async () => {
      const numericIds = selectedPlotIds.map((id) => Number(id)).filter(Boolean)
      if (numericIds.length === 0) {
        throw new Error('Select at least one plot to dispatch a field team')
      }
      const officer = assignedOfficer || assignedOfficerId
      if (!officer) {
        throw new Error('Assign an officer / surveyor before dispatching')
      }
      const res = await fetch('/api/possession', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'dispatch',
          proposal_id: proposalId,
          schedule_ids: numericIds,
          dispatched_to: officer,
        }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Failed to dispatch field team')
      return data
    },
    onSuccess: () => {
      toast.success('Field Team Dispatched Successfully', {
        description: 'Possession record set to DISPATCHED. Field survey task assigned to mobile officer.',
      })
      qc.invalidateQueries({ queryKey: ['possession_records', proposalId] })
      qc.invalidateQueries({ queryKey: ['possession_status', proposalId] })
      qc.invalidateQueries({ queryKey: ['possession_plots', proposalId] })
      onDispatched?.()
      onOpenChange(false)
      setStep(1)
    },
    onError: (err: any) => {
      toast.error('Dispatch Blocked', { description: err.message })
    },
  })

  const togglePlot = (id: string) => {
    setSelectedPlotIds((prev) =>
      prev.includes(id) ? prev.filter((p) => p !== id) : [...prev, id]
    )
  }

  const toggleAll = () => {
    if (selectedPlotIds.length === plots.length) {
      setSelectedPlotIds([])
    } else {
      setSelectedPlotIds(plots.map((p) => p.schedule_id))
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <div className="flex items-center justify-between">
            <DialogTitle className="text-base font-bold flex items-center gap-2">
              <Send className="h-4 w-4 text-primary" />
              {t('ui.dispatch.title')}
            </DialogTitle>
            <Badge variant="outline" className="font-mono text-xs">
              {proposalCode}
            </Badge>
          </div>
          <DialogDescription className="text-xs">
            {t('ui.dispatch.description')}
          </DialogDescription>
        </DialogHeader>

        {/* Stepper Navigation */}
        <div className="flex items-center justify-between border-b pb-3 text-xs">
          <div className={`flex items-center gap-2 ${step === 1 ? 'font-bold text-primary' : 'text-muted-foreground'}`}>
            <span className={`flex h-5 w-5 items-center justify-center rounded-full text-xs ${step === 1 ? 'bg-primary text-primary-foreground font-bold' : 'bg-muted'}`}>
              1
            </span>
            <span>{t('ui.dispatch.step_gate')}</span>
          </div>
          <div className="h-[1px] w-8 bg-border" />
          <div className={`flex items-center gap-2 ${step === 2 ? 'font-bold text-primary' : 'text-muted-foreground'}`}>
            <span className={`flex h-5 w-5 items-center justify-center rounded-full text-xs ${step === 2 ? 'bg-primary text-primary-foreground font-bold' : 'bg-muted'}`}>
              2
            </span>
            <span>{t('ui.dispatch.stepper_plots')}</span>
          </div>
          <div className="h-[1px] w-8 bg-border" />
          <div className={`flex items-center gap-2 ${step === 3 ? 'font-bold text-primary' : 'text-muted-foreground'}`}>
            <span className={`flex h-5 w-5 items-center justify-center rounded-full text-xs ${step === 3 ? 'bg-primary text-primary-foreground font-bold' : 'bg-muted'}`}>
              3
            </span>
            <span>{t('ui.dispatch.stepper_confirm')}</span>
          </div>
        </div>

        {/* STEP 1: UNLOCK GATE CHECK */}
        {step === 1 && (
          <div className="space-y-4 py-2">
            {gateLoading ? (
              <div className="flex items-center justify-center p-8">
                <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
              </div>
            ) : (
              <CollapsibleSectionCard
                title={t('ui.dispatch.gate_section_title')}
                defaultOpen={true}
              >
                <div className="space-y-3 pt-2">
                  <div className="flex items-center justify-between rounded-lg border p-3 bg-muted/20 text-xs">
                    <div>
                      <span className="font-semibold block">{t('ui.dispatch.gate_award_label')}</span>
                      <span className="text-muted-foreground text-xs ">{t('ui.dispatch.gate_award_desc')}</span>
                    </div>
                    {gate?.award_published ? (
                      <Badge variant="outline" className="border-success bg-success-soft text-success-soft-foreground">
                        <CheckCircle2 className="h-3 w-3 mr-1 text-success" /> {t('ui.dispatch.badge_published')}
                      </Badge>
                    ) : (
                      <Badge variant="outline" className="border-destructive bg-destructive-soft text-destructive-soft-foreground">
                        <XCircle className="h-3 w-3 mr-1 text-destructive" /> {t('ui.dispatch.badge_pending')}
                      </Badge>
                    )}
                  </div>

                  <div className="flex items-center justify-between rounded-lg border p-3 bg-muted/20 text-xs">
                    <div>
                      <span className="font-semibold block">{t('ui.dispatch.gate_window_label')}</span>
                      <span className="text-muted-foreground text-xs ">{t('ui.dispatch.gate_window_desc')}</span>
                    </div>
                    {gate?.window_cleared ? (
                      <Badge variant="outline" className="border-success bg-success-soft text-success-soft-foreground">
                        <CheckCircle2 className="h-3 w-3 mr-1 text-success" /> {t('ui.dispatch.gate_window_cleared')}
                      </Badge>
                    ) : (
                      <Badge variant="outline" className="border-warning text-brand-foreground-strong bg-warning-soft">
                        <Clock className="h-3 w-3 mr-1 text-warning" /> {t('ui.dispatch.gate_window_active')}
                      </Badge>
                    )}
                  </div>

                  <div className="flex items-center justify-between rounded-lg border p-3 bg-muted/20 text-xs">
                    <div>
                      <span className="font-semibold block">{t('ui.dispatch.gate_grievance_label')}</span>
                      <span className="text-muted-foreground text-xs ">{t('ui.dispatch.gate_grievance_desc')}</span>
                    </div>
                    {(gate?.active_grievance_count ?? 0) === 0 ? (
                      <Badge variant="outline" className="border-success bg-success-soft text-success-soft-foreground">
                        <CheckCircle2 className="h-3 w-3 mr-1 text-success" /> {t('ui.dispatch.badge_grievance_none')}
                      </Badge>
                    ) : (
                      <Badge variant="outline" className="border-destructive bg-destructive-soft text-destructive-soft-foreground">
                        <AlertCircle className="h-3 w-3 mr-1 text-destructive" /> {t('ui.dispatch.gate_grievance_open', { count: gate?.active_grievance_count })}
                      </Badge>
                    )}
                  </div>

                  {gate?.can_dispatch ? (
                    <div className="rounded-lg border border-success bg-success-soft p-3 text-xs text-success-soft-foreground flex items-center gap-2">
                      <ShieldCheck className="h-4 w-4 text-success shrink-0" />
                      <div>
                        <strong>{t('ui.dispatch.gate_unlocked_title')}:</strong> {t('ui.dispatch.gate_unlocked_desc')}
                      </div>
                    </div>
                  ) : (
                    <div className="rounded-lg border border-destructive bg-destructive-soft p-3 text-xs text-destructive-soft-foreground space-y-1">
                      <div className="flex items-center gap-2 font-semibold">
                        <XCircle className="h-4 w-4 text-destructive shrink-0" />
                        <span>{t('ui.dispatch.gate_locked_title', { count: gate?.blockers.length || 1 })}</span>
                      </div>
                      <ul className="list-disc list-inside text-xs text-destructive-soft-foreground pl-1">
                        {gate?.blockers.map((b, i) => (
                          <li key={i}>{b}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              </CollapsibleSectionCard>
            )}
          </div>
        )}

        {/* STEP 2: SELECT PLOTS & GENERATE FORM-II */}
        {step === 2 && (
          <div className="space-y-4 py-2 text-xs">
            <div>
              <div className="flex items-center justify-between pb-2">
                <span className="font-semibold">{t('ui.list.col_proposal')}</span>
                <span className="text-muted-foreground font-mono text-xs ">
                  Selected: {selectedPlots.length} plots ({selectedArea.toFixed(2)} acres)
                </span>
              </div>

              {plotsLoading ? (
                <div className="flex justify-center p-6"><Loader2 className="h-5 w-5 animate-spin" /></div>
              ) : plots.length === 0 ? (
                <div className="p-4 border border-dashed rounded-lg text-center text-muted-foreground">
                  {t('ui.list.empty')}
                </div>
              ) : (
                <div className="border rounded-lg overflow-hidden max-h-48 overflow-y-auto overflow-x-auto">
                  <table className="w-full text-left">
                    <thead className="bg-muted/40 text-xs font-semibold border-b">
                      <tr>
                        <th className="p-2 w-8">
                          <Checkbox
                            checked={selectedPlotIds.length === plots.length && plots.length > 0}
                            onCheckedChange={toggleAll}
                          />
                        </th>
                        <th className="p-2">{t('ui.dispatch.col_plot_no')}</th>
                        <th className="p-2">{t('ui.dispatch.col_mouza')}</th>
                        <th className="p-2">{t('ui.dispatch.col_area')}</th>
                        <th className="p-2">{t('ui.dispatch.col_status')}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y font-mono text-xs ">
                      {plots.map((p) => (
                        <tr key={p.schedule_id} className="hover:bg-muted/20">
                          <td className="p-2">
                            <Checkbox
                              checked={selectedPlotIds.includes(p.schedule_id)}
                              onCheckedChange={() => togglePlot(p.schedule_id)}
                            />
                          </td>
                          <td className="p-2 font-semibold">{p.plot_no}</td>
                          <td className="p-2">{p.mouza}</td>
                          <td className="p-2">{Number(p.area_acres || 0).toFixed(2)}</td>
                          <td className="p-2">
                            <Badge variant="outline" className="text-xs">
                              {p.poss_status || 'PENDING'}
                            </Badge>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {/* Statutory Prerequisite Verification Cards */}
            <div className="space-y-2">
              <div className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                Statutory Prerequisites Verified from M3 (Citizen Claims):
              </div>

              {/* Form-II: M3 Title Clearance Verification — driven by actual gate data */}
              <div className="rounded-lg border p-3 bg-muted/20 space-y-1.5">
                <div className="flex items-center justify-between">
                  <div className="space-y-0.5">
                    <span className="font-semibold flex items-center gap-1.5">
                      <FileText className="h-3.5 w-3.5 text-primary" />
                      {t('ui.collector_sign.form_ii_title')}
                    </span>
                    <span className="text-muted-foreground text-xs ">
                      {t('ui.collector_sign.form_ii_desc')}
                    </span>
                  </div>
                  {gate?.form_ii_verified ? (
                    <Badge variant="outline" className="border-success bg-success-soft text-success-soft-foreground shrink-0">
                      <CheckCircle2 className="h-3 w-3 mr-1 text-success" /> Verified & Signed
                    </Badge>
                  ) : (
                    <Badge variant="outline" className="border-warning bg-warning-soft text-brand-foreground-strong shrink-0">
                      <Info className="h-3 w-3 mr-1 text-warning" /> Pending M3
                    </Badge>
                  )}
                </div>
                <div className="text-xs font-mono text-muted-foreground">
                  Signatories: Land Clerk · Surveyor · Mine Manager · Project Officer
                </div>
              </div>

              {/* Form-III: M3 21-Day Public Notice Verification — driven by actual gate data */}
              <div className="rounded-lg border p-3 bg-muted/20 space-y-1.5">
                <div className="flex items-center justify-between">
                  <div className="space-y-0.5">
                    <span className="font-semibold flex items-center gap-1.5">
                      <FileText className="h-3.5 w-3.5 text-primary" />
                      {t('ui.collector_sign.form_iii_title')}
                    </span>
                    <span className="text-muted-foreground text-xs ">
                      {t('ui.collector_sign.form_iii_desc')}
                    </span>
                  </div>
                  {gate?.window_cleared ? (
                    <Badge variant="outline" className="border-success bg-success-soft text-success-soft-foreground shrink-0">
                      <CheckCircle2 className="h-3 w-3 mr-1 text-success" /> Window Cleared (0 Disputes)
                    </Badge>
                  ) : (
                    <Badge variant="outline" className="border-warning bg-warning-soft text-brand-foreground-strong shrink-0">
                      <Clock className="h-3 w-3 mr-1 text-warning" /> Window Active
                    </Badge>
                  )}
                </div>
              </div>
            </div>

            {/* Field Officer Assignment */}
            <div className="space-y-2">
              <Label className="font-semibold block">{t('ui.list.plots_label')}</Label>
              <UserSelect
                roleFilter="surveyor"
                value={assignedOfficerId}
                onChange={(val, opt) => {
                  const selectedVal = Array.isArray(val) ? val[0] : val
                  const selectedOpt = Array.isArray(opt) ? opt[0] : opt
                  setAssignedOfficerId(selectedVal ? String(selectedVal) : '')
                  setAssignedOfficer(selectedOpt?.label || (selectedVal ? String(selectedVal) : ''))
                }}
                placeholder={t('ui.list officer_placeholder')}
                className="w-full text-xs"
              />
              <div className="flex items-center gap-2 text-xs text-muted-foreground">
                <Smartphone className="h-3.5 w-3.5 text-primary" />
                <span>
                  {t('ui.dispatch.officer_mobile_hint')}
                </span>
              </div>
            </div>
          </div>
        )}

        {/* STEP 3: CONFIRM & DISPATCH */}
        {step === 3 && (
          <div className="space-y-4 py-2 text-xs">
            <div className="rounded-lg border p-4 space-y-3 bg-muted/20">
              <div className="font-bold text-sm text-foreground">{t('ui.dispatch.summary_title')}</div>
              <ul className="space-y-2 text-muted-foreground">
                <li className="flex justify-between">
                  <span>{t('ui.dispatch.summary_plots')}</span>
                  <span className="font-semibold text-foreground">{t('ui.dispatch.summary_target_plots', { defaultValue: '{count} plots ({area} acres)', count: selectedPlots.length, area: selectedArea.toFixed(2) })}</span>
                </li>
                <li className="flex justify-between">
                  <span>{t('ui.dispatch.summary_form_ii')}</span>
                  <span className="font-semibold text-success">{t('ui.dispatch.summary_form_ii_value')}</span>
                </li>
                <li className="flex justify-between">
                  <span>{t('ui.dispatch.summary_form_iii')}</span>
                  <span className="font-semibold text-success">{t('ui.dispatch.summary_form_iii_value')}</span>
                </li>
                <li className="flex justify-between">
                  <span>{t('ui.dispatch.summary_officer')}</span>
                  <span className="font-semibold text-foreground">{assignedOfficer || t('ui.dispatch.summary_not_selected')}</span>
                </li>
                <li className="flex justify-between">
                  <span>Statutory Mode:</span>
                  <span className="font-semibold text-foreground">
                    {gate?.mode_name || t('ui.dispatch.summary_mode_unknown')}
                  </span>
                </li>
                <li className="flex justify-between">
                  <span>Post-Capture Requirement:</span>
                  <span className="font-semibold text-foreground">{t('ui.dispatch.summary_post_capture_value')}</span>
                </li>
              </ul>
            </div>

            <div className="rounded-lg border border-warning bg-warning-soft p-3 text-xs text-warning">
              {t('ui.dispatch.offline_warning')}
            </div>
          </div>
        )}

        <DialogFooter className="flex items-center justify-between sm:justify-between pt-2 border-t">
          {step > 1 ? (
            <Button
              variant="outline"
              size="sm"
              onClick={() => setStep((s) => (s - 1) as any)}
              className="gap-1 text-xs"
            >
              <ArrowLeft className="h-3.5 w-3.5" /> {t('ui.list.btn_back')}
            </Button>
          ) : (
            <div />
          )}

          <div className="flex items-center gap-2">
            <Button variant="ghost" size="sm" onClick={() => onOpenChange(false)} className="text-xs">
              {t('ui.list.btn_cancel')}
            </Button>

            {step < 3 ? (
              <Button
                size="sm"
                onClick={() => setStep((s) => (s + 1) as any)}
                disabled={step === 1 && !gate?.can_dispatch}
                className="gap-1 text-xs"
              >
                {t('ui.list.btn_next')} <ArrowRight className="h-3.5 w-3.5" />
              </Button>
            ) : (
              <Can permission="possession.dispatch">
                <Button
                  size="sm"
                  onClick={() => dispatchMutation.mutate()}
                  disabled={dispatchMutation.isPending}
                  className="gap-1 text-xs bg-brand hover:bg-brand/90 text-white"
                >
                  {dispatchMutation.isPending ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Send className="h-3.5 w-3.5" />
                  )}
                  {t('ui.dispatch.btn_dispatch')}
                </Button>
              </Can>
            )}
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
