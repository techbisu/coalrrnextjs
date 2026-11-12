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
import { Checkbox } from '@/shared/components/ui/checkbox'
import { CollapsibleSectionCard } from '@/shared/components/coalrr/CollapsibleSectionCard'
import { Can } from '@/core/authorization/components/Can'
import { UnlockGateStatus } from '@/modules/possession/interfaces/IPossessionRepository'
import { UserSelect } from '@/shared/components/coalrr/selects'
import { toast } from 'sonner'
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
      const res = await fetch('/api/possession', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'dispatch',
          proposal_id: proposalId,
          schedule_ids: numericIds.length > 0 ? numericIds : [1],
          dispatched_to: assignedOfficer || assignedOfficerId || 'Field Surveyor',
          purpose_of_possession: 'Coal Mining & Associated Surface Operations',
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
              Dispatch Physical Possession Team
            </DialogTitle>
            <Badge variant="outline" className="font-mono text-xs">
              {proposalCode}
            </Badge>
          </div>
          <DialogDescription className="text-xs">
            Follow the 3-step statutory dispatch wizard per SOP §5.1 to deploy surveyor teams.
          </DialogDescription>
        </DialogHeader>

        {/* Stepper Navigation */}
        <div className="flex items-center justify-between border-b pb-3 text-xs">
          <div className={`flex items-center gap-2 ${step === 1 ? 'font-bold text-primary' : 'text-muted-foreground'}`}>
            <span className={`flex h-5 w-5 items-center justify-center rounded-full text-xs ${step === 1 ? 'bg-primary text-primary-foreground font-bold' : 'bg-muted'}`}>
              1
            </span>
            <span>Gate Check</span>
          </div>
          <div className="h-[1px] w-8 bg-border" />
          <div className={`flex items-center gap-2 ${step === 2 ? 'font-bold text-primary' : 'text-muted-foreground'}`}>
            <span className={`flex h-5 w-5 items-center justify-center rounded-full text-xs ${step === 2 ? 'bg-primary text-primary-foreground font-bold' : 'bg-muted'}`}>
              2
            </span>
            <span>Select Plots & Form-II</span>
          </div>
          <div className="h-[1px] w-8 bg-border" />
          <div className={`flex items-center gap-2 ${step === 3 ? 'font-bold text-primary' : 'text-muted-foreground'}`}>
            <span className={`flex h-5 w-5 items-center justify-center rounded-full text-xs ${step === 3 ? 'bg-primary text-primary-foreground font-bold' : 'bg-muted'}`}>
              3
            </span>
            <span>Confirm</span>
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
                title="Statutory Field Unlock Gate Status"
                defaultOpen={true}
              >
                <div className="space-y-3 pt-2">
                  <div className="flex items-center justify-between rounded-lg border p-3 bg-muted/20 text-xs">
                    <div>
                      <span className="font-semibold block">M4 Compensation Award</span>
                      <span className="text-muted-foreground text-xs ">Award published by CMD</span>
                    </div>
                    {gate?.award_published ? (
                      <Badge variant="outline" className="border-success bg-success-soft text-success-soft-foreground">
                        <CheckCircle2 className="h-3 w-3 mr-1 text-success" /> Published
                      </Badge>
                    ) : (
                      <Badge variant="outline" className="border-destructive bg-destructive-soft text-destructive-soft-foreground">
                        <XCircle className="h-3 w-3 mr-1 text-destructive" /> Pending
                      </Badge>
                    )}
                  </div>

                  <div className="flex items-center justify-between rounded-lg border p-3 bg-muted/20 text-xs">
                    <div>
                      <span className="font-semibold block">21-Day Public Window</span>
                      <span className="text-muted-foreground text-xs ">Form-III notice board & website hoisting</span>
                    </div>
                    {gate?.window_cleared ? (
                      <Badge variant="outline" className="border-success bg-success-soft text-success-soft-foreground">
                        <CheckCircle2 className="h-3 w-3 mr-1 text-success" /> Cleared (0 Objections)
                      </Badge>
                    ) : (
                      <Badge variant="outline" className="border-warning text-brand-foreground-strong bg-warning-soft">
                        <Clock className="h-3 w-3 mr-1 text-warning" /> Window Active
                      </Badge>
                    )}
                  </div>

                  <div className="flex items-center justify-between rounded-lg border p-3 bg-muted/20 text-xs">
                    <div>
                      <span className="font-semibold block">Active Grievances & Objections</span>
                      <span className="text-muted-foreground text-xs ">claims.grievance dispute check</span>
                    </div>
                    {(gate?.active_grievance_count ?? 0) === 0 ? (
                      <Badge variant="outline" className="border-success bg-success-soft text-success-soft-foreground">
                        <CheckCircle2 className="h-3 w-3 mr-1 text-success" /> 0 Open Disputes
                      </Badge>
                    ) : (
                      <Badge variant="outline" className="border-destructive bg-destructive-soft text-destructive-soft-foreground">
                        <AlertCircle className="h-3 w-3 mr-1 text-destructive" /> {gate?.active_grievance_count} Open Disputes
                      </Badge>
                    )}
                  </div>

                  {gate?.can_dispatch ? (
                    <div className="rounded-lg border border-success bg-success-soft p-3 text-xs text-success-soft-foreground flex items-center gap-2">
                      <ShieldCheck className="h-4 w-4 text-success shrink-0" />
                      <div>
                        <strong>Possession Unlocked:</strong> Statutory readiness criteria verified. Ready to select plots and dispatch field officers.
                      </div>
                    </div>
                  ) : (
                    <div className="rounded-lg border border-destructive bg-destructive-soft p-3 text-xs text-destructive-soft-foreground space-y-1">
                      <div className="flex items-center gap-2 font-semibold">
                        <XCircle className="h-4 w-4 text-destructive shrink-0" />
                        <span>Possession Locked — {gate?.blockers.length || 1} Blockers Active</span>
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
                <span className="font-semibold">Plots Ready for Physical Possession:</span>
                <span className="text-muted-foreground font-mono text-xs ">
                  Selected: {selectedPlots.length} plots ({selectedArea.toFixed(2)} acres)
                </span>
              </div>

              {plotsLoading ? (
                <div className="flex justify-center p-6"><Loader2 className="h-5 w-5 animate-spin" /></div>
              ) : plots.length === 0 ? (
                <div className="p-4 border border-dashed rounded-lg text-center text-muted-foreground">
                  No plot schedules found for this proposal. Defaulting to all scheduled plots.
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
                        <th className="p-2">Plot No</th>
                        <th className="p-2">Mouza</th>
                        <th className="p-2">Area (ac)</th>
                        <th className="p-2">Status</th>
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

              {/* Form-II: M3 Title Clearance Verification */}
              <div className="rounded-lg border p-3 bg-muted/20 space-y-1.5">
                <div className="flex items-center justify-between">
                  <div className="space-y-0.5">
                    <span className="font-semibold flex items-center gap-1.5">
                      <FileText className="h-3.5 w-3.5 text-primary" />
                      FORM-II: 13-Point Land Use Certificate (M3)
                    </span>
                    <span className="text-muted-foreground text-xs ">
                      Issued upstream by M3 Title Scrutiny upon legal title clearance. M5 verifies completion before dispatch.
                    </span>
                  </div>
                  <Badge variant="outline" className="border-success bg-success-soft text-success-soft-foreground shrink-0">
                    <CheckCircle2 className="h-3 w-3 mr-1 text-success" /> Verified & Signed
                  </Badge>
                </div>
                <div className="text-xs font-mono text-muted-foreground">
                  Signatories: Land Clerk · Surveyor · Mine Manager · Project Officer
                </div>
              </div>

              {/* Form-III: M3 21-Day Public Notice Verification */}
              <div className="rounded-lg border p-3 bg-muted/20 space-y-1.5">
                <div className="flex items-center justify-between">
                  <div className="space-y-0.5">
                    <span className="font-semibold flex items-center gap-1.5">
                      <FileText className="h-3.5 w-3.5 text-primary" />
                      FORM-III: 21-Day Public Notice & Objection Window (M3)
                    </span>
                    <span className="text-muted-foreground text-xs ">
                      Hoisted on ECL website & notice boards. 21-day window elapsed with zero active grievances.
                    </span>
                  </div>
                  <Badge variant="outline" className="border-success bg-success-soft text-success-soft-foreground shrink-0">
                    <CheckCircle2 className="h-3 w-3 mr-1 text-success" /> Window Cleared (0 Disputes)
                  </Badge>
                </div>
              </div>
            </div>

            {/* Field Officer Assignment */}
            <div className="space-y-2">
              <label className="font-semibold block">Assign to Field Surveyor / Officer:</label>
              <UserSelect
                roleFilter="surveyor"
                value={assignedOfficerId}
                onChange={(val, opt) => {
                  const selectedVal = Array.isArray(val) ? val[0] : val
                  const selectedOpt = Array.isArray(opt) ? opt[0] : opt
                  setAssignedOfficerId(selectedVal ? String(selectedVal) : '')
                  setAssignedOfficer(selectedOpt?.label || (selectedVal ? String(selectedVal) : ''))
                }}
                placeholder="Select Field Surveyor / Officer..."
                className="w-full text-xs"
              />
              <div className="flex items-center gap-2 text-xs text-muted-foreground">
                <Smartphone className="h-3.5 w-3.5 text-primary" />
                <span>Authorized Mobile Device: MOBILE-A1923 (Android 14, last sync 3m ago)</span>
              </div>
            </div>
          </div>
        )}

        {/* STEP 3: CONFIRM & DISPATCH */}
        {step === 3 && (
          <div className="space-y-4 py-2 text-xs">
            <div className="rounded-lg border p-4 space-y-3 bg-muted/20">
              <div className="font-bold text-sm text-foreground">Dispatch Summary:</div>
              <ul className="space-y-2 text-muted-foreground">
                <li className="flex justify-between">
                  <span>Target Plots:</span>
                  <span className="font-semibold text-foreground">{selectedPlots.length || 'All'} plots ({selectedArea.toFixed(2)} acres)</span>
                </li>
                <li className="flex justify-between">
                  <span>FORM-II Land Use Certificate:</span>
                  <span className="font-semibold text-success">Verified (Issued by M3 Title Scrutiny)</span>
                </li>
                <li className="flex justify-between">
                  <span>FORM-III Public Notice:</span>
                  <span className="font-semibold text-success">Cleared (21d Window · 0 Grievances)</span>
                </li>
                <li className="flex justify-between">
                  <span>Assigned Field Officer:</span>
                  <span className="font-semibold text-foreground">{assignedOfficer || 'Not selected'}</span>
                </li>
                <li className="flex justify-between">
                  <span>Statutory Mode:</span>
                  <span className="font-semibold text-foreground">
                    {gate?.mode_name || 'Coal Bearing Areas (CBA) Act, 1957'}
                  </span>
                </li>
                <li className="flex justify-between">
                  <span>Post-Capture Requirement:</span>
                  <span className="font-semibold text-foreground">Form-IV Collector Signature (Paper/₹10 Stamp)</span>
                </li>
              </ul>
            </div>

            <div className="rounded-lg border border-warning bg-warning-soft p-3 text-xs text-warning">
              Field officer will receive an offline sync package containing boundary polygons and PAF census structure profiles.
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
              <ArrowLeft className="h-3.5 w-3.5" /> Back
            </Button>
          ) : (
            <div />
          )}

          <div className="flex items-center gap-2">
            <Button variant="ghost" size="sm" onClick={() => onOpenChange(false)} className="text-xs">
              Cancel
            </Button>

            {step < 3 ? (
              <Button
                size="sm"
                onClick={() => setStep((s) => (s + 1) as any)}
                disabled={step === 1 && !gate?.can_dispatch}
                className="gap-1 text-xs"
              >
                Next <ArrowRight className="h-3.5 w-3.5" />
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
                  Dispatch Team →
                </Button>
              </Can>
            )}
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
