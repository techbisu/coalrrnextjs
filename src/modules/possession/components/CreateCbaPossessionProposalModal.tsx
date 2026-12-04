'use client'

import * as React from 'react'
import { useState, useMemo } from 'react'
import { useRouter } from 'next/navigation'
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
import { Input } from '@/shared/components/ui/input'
import { Label } from '@/shared/components/ui/label'
import { Textarea } from '@/shared/components/ui/textarea'
import { Card, CardHeader, CardTitle, CardContent } from '@/shared/components/ui/card'
import { toast } from 'sonner'
import {
  Building2,
  FileText,
  Layers,
  MapPin,
  CheckCircle2,
  ArrowRight,
  ArrowLeft,
  Loader2,
  ListChecks,
  Plus,
} from 'lucide-react'

interface CbaParentProposal {
  proposal_id: string
  proposal_no: string
  proj_cd: string
  mine_cd: string
  area_cd: string
  title: string
  proposal_type: string
  total_plots: number
  pending_plots_count: number
  plots: {
    schedule_id: string
    plot_no: string
    area_acres: number
    poss_status: string
    already_in_proposal: boolean
  }[]
}

interface CbaProposalCreated {
  poss_proposal_id: string
  poss_proposal_ref: string
  proposal_id: string
  possession_id: string
  status: string
  unlock_gate_warnings?: string[]
}

interface CreateCbaPossessionProposalModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  onCreated?: (newProposalId: string) => void
}

export function CreateCbaPossessionProposalModal({
  open,
  onOpenChange,
  onCreated,
}: CreateCbaPossessionProposalModalProps) {
  const router = useRouter()
  const qc = useQueryClient()
  const [step, setStep] = useState<1 | 2 | 3>(1)

  const [selectedParentId, setSelectedParentId] = useState<string>('')
  const [selectedPlotIds, setSelectedPlotIds] = useState<string[]>([])
  const [purpose, setPurpose] = useState('Coal Mining, Surface Extraction & Associated Colliery Infrastructure')
  const [targetDate, setTargetDate] = useState(
    new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString().split('T')[0]
  )

  // Fetch CBA Parent Proposals
  const { data: parentsRes, isLoading: parentsLoading } = useQuery<{ data: CbaParentProposal[] }>({
    queryKey: ['cba_parent_proposals'],
    queryFn: async () => {
      const res = await fetch('/api/possession?action=cba_parents')
      if (!res.ok) throw new Error('Failed to load CBA parent proposals')
      return res.json()
    },
    enabled: open,
  })

  const parents = parentsRes?.data || []

  const selectedParent = useMemo(() => {
    return parents.find((p) => p.proposal_id === selectedParentId) || null
  }, [parents, selectedParentId])

  // Select parent — canonical PP/<projCd>/<seq> ref is allocated atomically server-side
  const handleSelectParent = (parent: CbaParentProposal) => {
    setSelectedParentId(parent.proposal_id)

    // Select pending plots by default
    const pendingIds = parent.plots.filter((p) => p.poss_status !== 'TAKEN').map((p) => p.schedule_id)
    setSelectedPlotIds(pendingIds)
  }

  const selectedPlots = useMemo(() => {
    if (!selectedParent) return []
    return selectedParent.plots.filter((p) => selectedPlotIds.includes(p.schedule_id))
  }, [selectedParent, selectedPlotIds])

  const selectedTotalArea = selectedPlots.reduce((sum, p) => sum + Number(p.area_acres || 0), 0)

  const togglePlot = (id: string) => {
    setSelectedPlotIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]))
  }

  const toggleAll = () => {
    if (!selectedParent) return
    if (selectedPlotIds.length === selectedParent.plots.length) {
      setSelectedPlotIds([])
    } else {
      setSelectedPlotIds(selectedParent.plots.map((p) => p.schedule_id))
    }
  }

  // Mutation to create proposal
  const createMutation = useMutation({
    mutationFn: async (): Promise<CbaProposalCreated> => {
      if (!selectedParentId || selectedPlotIds.length === 0) {
        throw new Error('Please fill in all mandatory fields before creating the possession proposal.')
      }

      const res = await fetch('/api/possession', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'create_cba_possession_proposal',
          parent_proposal_id: selectedParentId,
          purpose_justification: purpose.trim(),
          schedule_ids: selectedPlotIds.map((id) => Number(id)),
          target_possession_date: targetDate || undefined,
          proj_cd: selectedParent?.proj_cd,
          mine_cd: selectedParent?.mine_cd,
          area_cd: selectedParent?.area_cd,
        }),
      })

      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Failed to create CBA possession proposal')
      return data.data
    },
    onSuccess: (data: CbaProposalCreated) => {
      const warnings = data.unlock_gate_warnings || []
      toast.success('CBA Possession Proposal Created!', {
        description: `Canonical ref ${data.poss_proposal_ref} allocated for ${selectedPlots.length} plot(s).${warnings.length > 0 ? ` ${warnings.length} gate precondition(s) pending — verify the checklist before dispatch.` : ''}`,
      })
      qc.invalidateQueries({ queryKey: ['possession_list'] })
      qc.invalidateQueries({ queryKey: ['cba_parent_proposals'] })
      onOpenChange(false)
      if (onCreated) {
        onCreated(data.proposal_id)
      } else {
        router.push(`/possession/${data.proposal_id}`)
      }
    },
    onError: (err: any) => {
      toast.error('Proposal Creation Failed', { description: err.message })
    },
  })

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader className="border-b pb-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <div className="p-2 rounded-md bg-primary/10 text-primary">
                <ListChecks className="h-5 w-5" />
              </div>
              <div>
                <DialogTitle className="text-base font-bold flex items-center gap-2">
                  Create CBA Possession Proposal
                  <Badge variant="outline" className="text-xs uppercase font-mono bg-primary/5 text-primary border-primary/20">
                    CBA Act 1957 (Mode 1)
                  </Badge>
                </DialogTitle>
                <DialogDescription className="text-xs text-muted-foreground">
                  Initiate a formal possession proposal with a scheduled plot parcel and statutory checklist verification.
                </DialogDescription>
              </div>
            </div>
            <span className="text-xs font-mono font-semibold px-2.5 py-1 rounded bg-muted">
              Step {step} of 3
            </span>
          </div>

          <div className="mt-3 grid grid-cols-1 sm:grid-cols-3 gap-2 text-center text-xs font-medium">
            <div className={`p-1.5 rounded border transition-colors ${step === 1 ? 'border-primary bg-primary/10 text-primary font-bold' : step > 1 ? 'border-success bg-success-soft text-success' : 'border-border text-muted-foreground'}`}>
              1. Parent Acquisition
            </div>
            <div className={`p-1.5 rounded border transition-colors ${step === 2 ? 'border-primary bg-primary/10 text-primary font-bold' : step > 2 ? 'border-success bg-success-soft text-success' : 'border-border text-muted-foreground'}`}>
              2. Schedule of Plots
            </div>
            <div className={`p-1.5 rounded border transition-colors ${step === 3 ? 'border-primary bg-primary/10 text-primary font-bold' : 'border-border text-muted-foreground'}`}>
              3. Proposal Details
            </div>
          </div>
        </DialogHeader>

        {/* ── STEP 1: SELECT PARENT CBA PROPOSAL ─────────────── */}
        {step === 1 && (
          <div className="space-y-4 py-2">
            <div>
              <h3 className="text-xs font-bold uppercase tracking-wider text-foreground">
                Select CBA Notified Acquisition Area / Proposal
              </h3>
              <p className="text-xs text-muted-foreground">
                Choose the base CBA acquisition notification from which plots will be taken over.
              </p>
            </div>

            {parentsLoading ? (
              <div className="flex items-center justify-center p-8 text-xs text-muted-foreground gap-2">
                <Loader2 className="h-4 w-4 animate-spin text-primary" /> Loading CBA acquisition proposals...
              </div>
            ) : parents.length === 0 ? (
              <div className="p-6 text-center text-xs text-muted-foreground border rounded-lg bg-muted/20">
                No CBA acquisition proposals available.
              </div>
            ) : (
              <div className="space-y-2 max-h-[340px] overflow-y-auto">
                {parents.map((p) => {
                  const isSelected = selectedParentId === p.proposal_id
                  return (
                    <div
                      key={p.proposal_id}
                      onClick={() => handleSelectParent(p)}
                      className={`p-3 rounded-lg border cursor-pointer transition-all ${
                        isSelected
                          ? 'border-primary bg-primary/5 shadow-sm'
                          : 'border-border hover:border-primary/50 hover:bg-muted/30'
                      }`}
                    >
                      <div className="flex items-start justify-between">
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="font-mono font-bold text-xs text-primary">{p.proposal_no}</span>
                            <Badge variant="outline" className="text-xs font-mono">
                              Mine: {p.mine_cd}
                            </Badge>
                          </div>
                          <p className="text-xs text-foreground font-medium mt-1 line-clamp-1">{p.title}</p>
                          <span className="text-xs text-muted-foreground mt-0.5 block">
                            Area Code: {p.area_cd} • Project: {p.proj_cd}
                          </span>
                        </div>
                        <div className="text-right shrink-0">
                          <span className="text-xs font-mono font-semibold text-foreground block">
                            {p.pending_plots_count} / {p.total_plots} plots pending
                          </span>
                          <span className="text-xs text-muted-foreground">Available for possession</span>
                        </div>
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        )}

        {/* ── STEP 2: SELECT SCHEDULE OF PLOTS ────────────────── */}
        {step === 2 && selectedParent && (
          <div className="space-y-4 py-2">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-xs font-bold uppercase tracking-wider text-foreground">
                  Select Schedule of Plots for this Possession Stage
                </h3>
                <p className="text-xs text-muted-foreground">
                  Pick the individual plots to bundle into this statutory possession proposal.
                </p>
              </div>
              <Badge variant="secondary" className="font-mono text-xs">
                {selectedPlots.length} plot(s) • {selectedTotalArea.toFixed(2)} acres
              </Badge>
            </div>

            <div className="max-h-[320px] overflow-y-auto rounded-md border">
              <table className="w-full text-xs">
                <thead className="bg-muted text-muted-foreground font-semibold sticky top-0 border-b">
                  <tr>
                    <th className="p-2.5 text-left w-8">
                      <Checkbox
                        checked={selectedPlotIds.length === selectedParent.plots.length}
                        onCheckedChange={toggleAll}
                      />
                    </th>
                    <th className="p-2.5 text-left">Plot No</th>
                    <th className="p-2.5 text-right">Area (Acres)</th>
                    <th className="p-2.5 text-center">Current Status</th>
                    <th className="p-2.5 text-left">Proposal Link</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {selectedParent.plots.map((plot) => {
                    const isSelected = selectedPlotIds.includes(plot.schedule_id)
                    const isTaken = plot.poss_status === 'TAKEN'
                    return (
                      <tr
                        key={plot.schedule_id}
                        onClick={() => togglePlot(plot.schedule_id)}
                        className={`cursor-pointer hover:bg-muted/40 transition-colors ${
                          isSelected ? 'bg-primary/5' : ''
                        }`}
                      >
                        <td className="p-2.5" onClick={(e) => e.stopPropagation()}>
                          <Checkbox checked={isSelected} onCheckedChange={() => togglePlot(plot.schedule_id)} />
                        </td>
                        <td className="p-2.5 font-mono font-semibold text-primary">{plot.plot_no}</td>
                        <td className="p-2.5 text-right font-mono font-semibold">
                          {Number(plot.area_acres || 0).toFixed(2)} ac
                        </td>
                        <td className="p-2.5 text-center">
                          {isTaken ? (
                            <Badge variant="outline" className="border-success text-success bg-success-soft text-xs">
                              TAKEN
                            </Badge>
                          ) : (
                            <Badge variant="outline" className="border-warning text-warning bg-warning-soft text-xs">
                              PENDING
                            </Badge>
                          )}
                        </td>
                        <td className="p-2.5 text-muted-foreground text-xs">
                          {plot.already_in_proposal ? 'Scheduled in Proposal' : 'Unscheduled'}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* ── STEP 3: PROPOSAL DETAILS & CHECKLIST INIT ───────── */}
        {step === 3 && (
          <div className="space-y-4 py-2 text-xs">
            <div className="rounded-lg border p-3.5 bg-muted/20">
              <h3 className="text-xs font-bold uppercase tracking-wider text-foreground flex items-center gap-2">
                <Building2 className="h-4 w-4 text-primary" />
                CBA Possession Proposal Configuration
              </h3>
              <p className="text-xs text-muted-foreground mt-0.5">
                Configure proposal identification and initialize the 9 statutory verification rules.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label className="text-xs font-semibold">Canonical Possession Ref (System Allocated)</Label>
                <div className="h-8 rounded-md border bg-muted/40 px-2.5 flex items-center text-xs font-mono font-semibold text-primary">
                  PP/{selectedParent?.proj_cd || 'PROJ'}/&lt;auto-seq&gt;
                </div>
                <p className="text-[10px] text-muted-foreground">
                  Allocated atomically from the parent project code on creation — no manual numbering.
                </p>
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-semibold">Target Possession Handover Date</Label>
                <Input
                  type="date"
                  value={targetDate}
                  onChange={(e) => setTargetDate(e.target.value)}
                  className="h-8 text-xs font-mono"
                />
              </div>

              <div className="space-y-1 md:col-span-2">
                <Label className="text-xs font-semibold">Purpose & Mining Justification *</Label>
                <Textarea
                  value={purpose}
                  onChange={(e) => setPurpose(e.target.value)}
                  placeholder="Specify colliery expansion, surface excavation, haul road, or overburden dumping purpose."
                  className="text-xs h-16 resize-none"
                />
              </div>
            </div>

            {/* Checklist Preview Card */}
            <div className="rounded-lg border p-3 bg-card space-y-2">
              <span className="font-semibold text-foreground flex items-center gap-1.5">
                <ListChecks className="h-4 w-4 text-primary" />
                Statutory CBA Checklist (9 Standard Invariants)
              </span>
              <p className="text-muted-foreground text-xs">
                Upon creation, the workspace will initialize the statutory checklist: Section 9 Gazette, Section 10 Vesting, Section 11 Directive, Section 12 30-Day Notice, Revenue Demarcation, Boundary Pillars, PAF Demolition, Forest Clearance, and Legal Clearance.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="p-2.5 rounded border bg-card text-center">
                <span className="text-xs text-muted-foreground block uppercase font-semibold">Scheduled Plots</span>
                <span className="text-lg font-bold font-mono text-foreground">{selectedPlots.length}</span>
              </div>
              <div className="p-2.5 rounded border bg-card text-center">
                <span className="text-xs text-muted-foreground block uppercase font-semibold">Total Area</span>
                <span className="text-lg font-bold font-mono text-primary">{selectedTotalArea.toFixed(2)} ac</span>
              </div>
            </div>
          </div>
        )}

        {/* ── FOOTER ACTIONS ───────────────────────────────────── */}
        <DialogFooter className="flex items-center justify-between border-t pt-3 sm:justify-between">
          <div>
            {step > 1 && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => setStep((s) => (s - 1) as any)}
                className="gap-1 text-xs"
              >
                <ArrowLeft className="h-3.5 w-3.5" /> Back
              </Button>
            )}
          </div>

          <div className="flex items-center gap-2">
            <Button variant="ghost" size="sm" onClick={() => onOpenChange(false)} className="text-xs">
              Cancel
            </Button>

            {step < 3 ? (
              <Button
                size="sm"
                onClick={() => setStep((s) => (s + 1) as any)}
                disabled={(step === 1 && !selectedParentId) || (step === 2 && selectedPlotIds.length === 0)}
                className="gap-1.5 text-xs bg-primary hover:bg-primary/90"
              >
                Next <ArrowRight className="h-3.5 w-3.5" />
              </Button>
            ) : (
              <Button
                size="sm"
                onClick={() => createMutation.mutate()}
                disabled={createMutation.isPending || selectedPlotIds.length === 0 || purpose.trim().length < 5}
                className="gap-1.5 text-xs bg-primary hover:bg-primary/90 font-semibold"
              >
                {createMutation.isPending ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" /> Creating Proposal...
                  </>
                ) : (
                  <>
                    <Plus className="h-3.5 w-3.5" /> Create Proposal & Initialize Checklist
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
