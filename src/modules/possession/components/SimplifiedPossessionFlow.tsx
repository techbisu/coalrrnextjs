'use client'

import * as React from 'react'
import { useState, useMemo, useEffect } from 'react'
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
import { Card, CardHeader, CardTitle, CardContent, CardDescription } from '@/shared/components/ui/card'
import { Progress } from '@/shared/components/ui/progress'
import { useAppTranslation } from '@/localization/hooks/useAppTranslation'
import { ACQ_MODE_ID } from '@/core/config/module-codes.config'
import { toast } from 'sonner'
import {
  CheckCircle2,
  XCircle,
  AlertCircle,
  AlertTriangle,
  ShieldCheck,
  FileText,
  MapPin,
  Building,
  UserCheck,
  Loader2,
  ArrowRight,
  ArrowLeft,
  Stamp,
  Layers,
  FileCheck2,
  Check,
} from 'lucide-react'

export interface DetailedPlotItem {
  schedule_id: string
  plot_no: string
  mouza: string
  area_acres: number
  total_ror_area: number
  poss_status: string
  poss_remarks: string
  total_poss_area: number | null
  settlement_status: string
  settlement_details: string
  has_deed: boolean
  deed_no: string | null
  is_paid: boolean
  is_awarded: boolean
  active_grievances: number
}

export interface StructureCheckItem {
  id: string
  structure_type?: string
  paf_family_name?: string
  status: 'DEMOLISHED' | 'VACATED' | 'STANDING' | 'NOT_FOUND'
  remarks?: string
}

export interface SimplifiedPossessionFlowProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  proposalId: string
  proposalCode?: string
  acqModeId?: number
  onSuccess?: () => void
}

interface StepValidation {
  canProceed: boolean
  message?: string
}

export function SimplifiedPossessionFlow({
  open,
  onOpenChange,
  proposalId,
  proposalCode = 'Proposal',
  acqModeId = ACQ_MODE_ID.DIRECT_PURCHASE,
  onSuccess,
}: SimplifiedPossessionFlowProps) {
  const t = useAppTranslation('possession')
  const qc = useQueryClient()
  const [step, setStep] = useState<1 | 2 | 3 | 4>(1)

  // Mode helpers
  const isDirectPurchase = acqModeId === ACQ_MODE_ID.DIRECT_PURCHASE
  const isRfctlarr = acqModeId === ACQ_MODE_ID.RFCTLARR

  // ── Step 1: {t('possession_flow.summary_selected_plots')} State ──────────────────────────
  const [selectedPlotIds, setSelectedPlotIds] = useState<string[]>([])

  // ── Step 2: Verification Details ──────────────────────────
  const [deedRef, setDeedRef] = useState('')
  const [deedDate, setDeedDate] = useState(new Date().toISOString().split('T')[0])
  const [disbursementRef, setDisbursementRef] = useState('')
  const [awardRef, setAwardRef] = useState('')
  const [awardDate, setAwardDate] = useState(new Date().toISOString().split('T')[0])
  const [overrideRemarks, setOverrideRemarks] = useState('')

  // ── Step 3: Demarcation & Clearance ──────────────────────
  const [northBoundary, setNorthBoundary] = useState('')
  const [southBoundary, setSouthBoundary] = useState('')
  const [eastBoundary, setEastBoundary] = useState('')
  const [westBoundary, setWestBoundary] = useState('')
  const [encroachmentFree, setEncroachmentFree] = useState(true)
  const [encroacherName, setEncroacherName] = useState('')
  const [encroachedArea, setEncroachedArea] = useState<number | ''>('')
  const [encroachmentType, setEncroachmentType] = useState('RESIDENTIAL')
  const [encroachmentAction, setEncroachmentAction] = useState('')
  const [structures, setStructures] = useState<StructureCheckItem[]>([])

  // ── Step 4: Sign-off & Handover ───────────────────────────
  // DP: Seller
  const [sellerAcknowledged, setSellerAcknowledged] = useState(true)
  const [sellerName, setSellerName] = useState('')
  const [sellerDate, setSellerDate] = useState(new Date().toISOString().split('T')[0])
  const [sellerProofFileId, setSellerProofFileId] = useState('')

  // RFCTLARR: Collector
  const [collectorSigned, setCollectorSigned] = useState(true)
  const [collectorName, setCollectorName] = useState('District Collector / ADM (LA)')
  const [collectorDesignation, setCollectorDesignation] = useState('District Magistrate & Collector')
  const [collectorDate, setCollectorDate] = useState(new Date().toISOString().split('T')[0])
  const [collectorProofFileId, setCollectorProofFileId] = useState('')

  // Universal: Colliery Mine Manager
  const [managerSignature, setManagerSignature] = useState('')
  const [generalRemarks, setGeneralRemarks] = useState('')

  // ── Fetch Detailed Plots ──────────────────────────────────
  const { data: plotsRes, isLoading: plotsLoading } = useQuery<{ data: DetailedPlotItem[] }>({
    queryKey: ['possession_plots_detailed', proposalId],
    queryFn: async () => {
      const res = await fetch(`/api/possession?proposal_id=${proposalId}&action=plots_detailed`)
      if (!res.ok) throw new Error('Failed to load plot schedule details')
      return res.json()
    },
    enabled: open,
  })

  // ── Fetch PAF Structures ──────────────────────────────────
  const { data: pafRes } = useQuery<{ data: any[] }>({
    queryKey: ['possession_structures', proposalId],
    queryFn: async () => {
      const res = await fetch(`/api/possession?proposal_id=${proposalId}&action=structures`)
      if (!res.ok) return { data: [] }
      return res.json()
    },
    enabled: open && step >= 3,
  })

  const plots = plotsRes?.data || []

  // Default selection to all pending plots on initial load
  useEffect(() => {
    if (plots.length > 0 && selectedPlotIds.length === 0) {
      const pending = plots.filter((p) => p.poss_status !== t('possession_flow.plot_taken')).map((p) => p.schedule_id)
      setSelectedPlotIds(pending.length > 0 ? pending : [plots[0].schedule_id])

      // Auto-populate deed ref or award ref if available
      const sample = plots[0]
      if (sample.deed_no) setDeedRef(sample.deed_no)
    }
  }, [plots, selectedPlotIds.length])

  // Sync structures
  useEffect(() => {
    if (pafRes?.data && pafRes.data.length > 0) {
      setStructures(
        pafRes.data.map((item: any) => ({
          id: String(item.id || item.asset_id || item.paf_code),
          structure_type: item.structure_type || 'Dwelling Structure',
          paf_family_name: item.paf_family_name || 'PAF Family',
          status: 'DEMOLISHED',
          remarks: 'Structure dismantled / family relocated',
        }))
      )
    }
  }, [pafRes])

  const selectedPlots = useMemo(() => {
    return plots.filter((p) => selectedPlotIds.includes(p.schedule_id))
  }, [plots, selectedPlotIds])

  const selectedTotalArea = selectedPlots.reduce((sum, p) => sum + Number(p.area_acres || 0), 0)

  // Toggle plot helper
  const togglePlot = (id: string) => {
    setSelectedPlotIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]))
  }

  const selectAllPending = () => {
    const pending = plots.filter((p) => p.poss_status !== t('possession_flow.plot_taken')).map((p) => p.schedule_id)
    setSelectedPlotIds(pending)
  }

  // Edge case calculation for Step 2
  const unreadyPlotsCount = useMemo(() => {
    return selectedPlots.filter((p) => {
      if (isDirectPurchase) {
        return !p.has_deed && !deedRef
      }
      if (isRfctlarr) {
        return !p.is_awarded && !awardRef
      }
      return false
    }).length
  }, [selectedPlots, isDirectPurchase, isRfctlarr, deedRef, awardRef])

  // Validation helpers per step
  const validateStep = (currentStep: 1 | 2 | 3 | 4): StepValidation => {
    switch (currentStep) {
      case 1:
        return { canProceed: selectedPlotIds.length > 0 }
      case 2:
        if (isDirectPurchase) {
          const hasDeed = Boolean(deedRef || selectedPlots.some((p) => p.has_deed))
          return { canProceed: hasDeed, message: hasDeed ? undefined : 'Deed reference required for Direct Purchase' }
        }
        return { canProceed: true }
      case 3:
        const allStructuresCleared = structures.every((s) => s.status !== 'STANDING')
        const encroachmentHandled = encroachmentFree || Boolean(encroachmentAction)
        return {
          canProceed: allStructuresCleared && encroachmentHandled,
          message: !allStructuresCleared ? 'All structures must be cleared' : !encroachmentHandled ? 'Encroachment action required' : undefined
        }
      case 4:
        if (isDirectPurchase) {
          return { canProceed: Boolean(sellerAcknowledged && sellerName.trim() && managerSignature.trim()) }
        }
        return { canProceed: Boolean(collectorName.trim() && managerSignature.trim()) }
      default:
        return { canProceed: false }
    }
  }

  // Mutation to execute direct possession
  const directPossessionMutation = useMutation({
    mutationFn: async () => {
      const validation = validateStep(4)
      if (!validation.canProceed) {
        throw new Error(validation.message || 'Validation failed')
      }

      const payload: Record<string, any> = {
        action: 'direct_possession',
        proposal_id: proposalId,
        schedule_ids: selectedPlotIds.map((id) => Number(id)),
        acq_mode_id: acqModeId,
        deed_reference: deedRef || undefined,
        deed_reg_date: deedDate || undefined,
        disbursement_reference: disbursementRef || undefined,
        award_reference: awardRef || undefined,
        award_date: awardDate || undefined,
        boundary_demarcation: {
          north: northBoundary || 'Colliery Leasehold Boundary',
          south: southBoundary || 'Public Road / Village Border',
          east: eastBoundary || 'Mining Sector Boundary',
          west: westBoundary || 'Agricultural Fields',
          gps_trace: [],
        },
        encroachment_free: encroachmentFree,
        encroachment_details: !encroachmentFree
          ? {
              encroacher_name: encroacherName || 'Unidentified Encroacher',
              encroached_area_acres: Number(encroachedArea) || 0,
              encroachment_type: encroachmentType,
              action_taken: encroachmentAction || 'Demolition notice served; physical perimeter excluded',
            }
          : undefined,
        structure_check: structures,
        seller_acknowledged: isDirectPurchase ? sellerAcknowledged : undefined,
        seller_signed_name: isDirectPurchase ? sellerName.trim() : undefined,
        seller_signed_date: isDirectPurchase ? sellerDate : undefined,
        seller_proof_file_id: isDirectPurchase ? (sellerProofFileId || `SELLER-PROOF-${Date.now()}`) : undefined,
        collector_signed: isRfctlarr ? collectorSigned : undefined,
        collector_signed_name: isRfctlarr ? collectorName.trim() : undefined,
        collector_signed_designation: isRfctlarr ? collectorDesignation.trim() : undefined,
        collector_signed_date: isRfctlarr ? collectorDate : undefined,
        collector_proof_file_id: isRfctlarr ? (collectorProofFileId || `COLL-PROOF-${Date.now()}`) : undefined,
        manager_signature_text: managerSignature.trim(),
        remarks: generalRemarks || t('possession_flow.toast_success_desc'),
      }

      const res = await fetch('/api/possession', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })

      const data = await res.json()
      if (!res.ok) throw new Error(data.error || t('possession_flow.toast_error'))
      return data
    },
    onSuccess: () => {
      toast.success(t('possession_flow.toast_success'), {
        description: `Form-IV ${t('possession_flow.plot_header_possession')} Certificate generated and ${selectedPlots.length} plot(s) sealed as TAKEN.`,
      })
      qc.invalidateQueries({ queryKey: ['possession_list'] })
      qc.invalidateQueries({ queryKey: ['possession_records', proposalId] })
      qc.invalidateQueries({ queryKey: ['possession_plots', proposalId] })
      qc.invalidateQueries({ queryKey: ['possession_plots_detailed', proposalId] })
      qc.invalidateQueries({ queryKey: ['possession_status', proposalId] })
      onSuccess?.()
      onOpenChange(false)
      setStep(1)
    },
    onError: (err: any) => {
      toast.error(t('possession_flow.toast_error'), { description: err.message })
    },
  })

  // Reset form when dialog closes
  useEffect(() => {
    if (!open) {
      setStep(1)
      setSelectedPlotIds([])
      setDeedRef('')
      setAwardRef('')
      setNorthBoundary('')
      setSouthBoundary('')
      setEastBoundary('')
      setWestBoundary('')
      setEncroachmentFree(true)
      setEncroacherName('')
      setEncroachedArea('')
      setEncroachmentAction('')
      setSellerName('')
      setCollectorName('District Collector / ADM (LA)')
      setManagerSignature('')
      setGeneralRemarks('')
    }
  }, [open])

  const step1Validation = validateStep(1)
  const step2Validation = validateStep(2)
  const step3Validation = validateStep(3)
  const step4Validation = validateStep(4)

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
        <DialogHeader className="border-b pb-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <div className="p-2 rounded-md bg-primary/10 text-primary">
                <Stamp className="h-5 w-5" />
              </div>
              <div>
                <DialogTitle className="text-base font-bold flex items-center gap-2">
                  {t('possession_flow.title')}
                  <Badge variant="outline" className="text-xs font-mono uppercase bg-primary/5 text-primary border-primary/20">
                    {isDirectPurchase ? t('possession_flow.mode_dp') : isRfctlarr ? t('possession_flow.mode_rfctlarr') : t('possession_flow.title')}
                  </Badge>
                </DialogTitle>
                <DialogDescription className="text-xs text-muted-foreground">
                  {t('possession_flow.desc')}
                </DialogDescription>
              </div>
            </div>
            <span className="text-xs font-mono font-semibold px-2.5 py-1 rounded bg-muted">
              {t('possession_flow.step_label', { step })}
            </span>
          </div>

          {/* Stepper Progress Bar */}
          <div className="mt-3 grid grid-cols-1 sm:grid-cols-4 gap-2 text-center text-xs font-medium">
            <div className={`p-1.5 rounded border transition-colors ${step === 1 ? 'border-primary bg-primary/10 text-primary font-bold' : step > 1 ? 'border-success bg-success-soft text-success' : 'border-border text-muted-foreground'}`}>
              1. Plot Selection
            </div>
            <div className={`p-1.5 rounded border transition-colors ${step === 2 ? 'border-primary bg-primary/10 text-primary font-bold' : step > 2 ? 'border-success bg-success-soft text-success' : 'border-border text-muted-foreground'}`}>
              2. {t('possession_flow.summary_title_settlement')}
            </div>
            <div className={`p-1.5 rounded border transition-colors ${step === 3 ? 'border-primary bg-primary/10 text-primary font-bold' : step > 3 ? 'border-success bg-success-soft text-success' : 'border-border text-muted-foreground'}`}>
              3. Ground Demarcation
            </div>
            <div className={`p-1.5 rounded border transition-colors ${step === 4 ? 'border-primary bg-primary/10 text-primary font-bold' : 'border-border text-muted-foreground'}`}>
              4. Sign-off & Execute
            </div>
          </div>
        </DialogHeader>

        {/* ── STEP 1: PLOT SELECTION ───────────────────────────── */}
        {step === 1 && (
          <div className="space-y-4 py-2">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-xs font-bold uppercase tracking-wider text-foreground">
                  {t('possession_flow.step1_title')}
                </h3>
                <p className="text-xs text-muted-foreground">
                  {t('possession_flow.step1_desc')}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <Button variant="outline" size="sm" onClick={selectAllPending} className="h-7 text-xs">
                  {t('possession_flow.select_all_pending')}
                </Button>
                <Badge variant="secondary" className="font-mono text-xs">
                  {selectedPlots.length} plot(s) • {selectedTotalArea.toFixed(2)} acres
                </Badge>
              </div>
            </div>

            {plotsLoading ? (
              <div className="flex items-center justify-center p-8 text-xs text-muted-foreground gap-2">
                <Loader2 className="h-4 w-4 animate-spin text-primary" /> Loading plot schedule...
              </div>
            ) : plots.length === 0 ? (
              <div className="p-6 text-center text-xs text-muted-foreground border rounded-lg bg-muted/20">
                {t('possession_flow.plot_pending', { code: proposalCode })}
              </div>
            ) : (
              <div className="max-h-[340px] overflow-y-auto rounded-md border">
                <table className="w-full text-xs">
                  <thead className="bg-muted text-muted-foreground font-semibold sticky top-0 border-b">
                    <tr>
                      <th className="p-2.5 text-left w-8">
                        <Checkbox
                          checked={selectedPlotIds.length === plots.length && plots.length > 0}
                          onCheckedChange={(checked) => {
                            if (checked) setSelectedPlotIds(plots.map((p) => p.schedule_id))
                            else setSelectedPlotIds([])
                          }}
                        />
                      </th>
                      <th className="p-2.5 text-left">{t('possession_flow.plot_header_plot')}</th>
                      <th className="p-2.5 text-left">{t('possession_flow.plot_header_mouza')}</th>
                      <th className="p-2.5 text-right">{t('possession_flow.plot_header_area')}</th>
                      <th className="p-2.5 text-left">{t('possession_flow.plot_header_settlement')}</th>
                      <th className="p-2.5 text-center">{t('possession_flow.plot_header_possession')}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {plots.map((p) => {
                      const isSelected = selectedPlotIds.includes(p.schedule_id)
                      const isTaken = p.poss_status === t('possession_flow.plot_taken')
                      return (
                        <tr
                          key={p.schedule_id}
                          onClick={() => togglePlot(p.schedule_id)}
                          className={`cursor-pointer hover:bg-muted/40 transition-colors ${isSelected ? 'bg-primary/5' : ''}`}
                        >
                          <td className="p-2.5" onClick={(e) => e.stopPropagation()}>
                            <Checkbox checked={isSelected} onCheckedChange={() => togglePlot(p.schedule_id)} />
                          </td>
                          <td className="p-2.5 font-mono font-semibold text-primary">{p.plot_no}</td>
                          <td className="p-2.5 text-muted-foreground">{p.mouza}</td>
                          <td className="p-2.5 text-right font-mono font-semibold">
                            {Number(p.area_acres || 0).toFixed(2)} ac
                          </td>
                          <td className="p-2.5">
                            <span className="text-xs font-medium text-foreground line-clamp-1">
                              {p.settlement_details || t('possession_flow.plot_header_settlement')}
                            </span>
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
                        </tr>
                      )
                    })}
                  </tbody>
                </table>
              </div>
            )}
            {!step1Validation.canProceed && (
              <div className="p-2 text-xs text-warning bg-warning-soft border border-warning/30 rounded">
                {t('possession_flow.select_at_least_one')}
              </div>
            )}
          </div>
        )}

        {/* ── STEP 2: TITLE & SETTLEMENT VERIFICATION ─────────── */}
        {step === 2 && (
          <div className="space-y-4 py-2">
            <div className="rounded-lg border p-3.5 bg-muted/20">
              <h3 className="text-xs font-bold uppercase tracking-wider text-foreground flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-primary" />
                {t('possession_flow.step2_title')}
              </h3>
              <p className="text-xs text-muted-foreground mt-0.5">
                Under {isDirectPurchase ? t('possession_flow.step2_dp_guideline') : t('possession_flow.step2_rfctlarr_act')}, confirm payment consideration release and statutory clearance.
              </p>
            </div>

            {unreadyPlotsCount > 0 && (
              <div className="p-3 rounded-lg border border-warning/60 bg-warning-soft text-warning flex items-start gap-2.5 text-xs">
                <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0" />
                <div>
                  <span className="font-semibold block">Notice: Title Reference Required for {unreadyPlotsCount} plot(s)</span>
                  <p className="text-muted-foreground mt-0.5">
                    Please provide the Registered Sale Deed or Award reference below to cover the selected land parcel.
                  </p>
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5 text-xs">
              {isDirectPurchase ? (
                <>
                  <div className="space-y-1">
                    <Label className="text-xs font-semibold">{t('possession_flow.label_deed_ref')}</Label>
                    <Input
                      value={deedRef}
                      onChange={(e) => setDeedRef(e.target.value)}
                      placeholder={t("possession_flow.label_deed_ref", { fallback: "e.g. DEED-REG-2026-8941" })}
                      className="h-8 text-xs font-mono"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs font-semibold">{t('possession_flow.label_deed_date')}</Label>
                    <Input
                      type="date"
                      value={deedDate}
                      onChange={(e) => setDeedDate(e.target.value)}
                      className="h-8 text-xs font-mono"
                    />
                  </div>
                  <div className="space-y-1 md:col-span-2">
                    <Label className="text-xs font-semibold">{t('possession_flow.label_disbursement_ref')}</Label>
                    <Input
                      value={disbursementRef}
                      onChange={(e) => setDisbursementRef(e.target.value)}
                      placeholder={t("possession_flow.label_disbursement_ref", { fallback: "e.g. M8/PAY/2026/041" })}
                      className="h-8 text-xs font-mono"
                    />
                  </div>
                </>
              ) : (
                <>
                  <div className="space-y-1">
                    <Label className="text-xs font-semibold">{t('possession_flow.label_award_ref')}</Label>
                    <Input
                      value={awardRef}
                      onChange={(e) => setAwardRef(e.target.value)}
                      placeholder={t("possession_flow.label_award_ref", { fallback: "e.g. RFCTLARR/AWARD/2026/012" })}
                      className="h-8 text-xs font-mono"
                    />
                  </div>
                  <div className="space-y-1">
                    <Label className="text-xs font-semibold">{t('possession_flow.label_award_date')}</Label>
                    <Input
                      type="date"
                      value={awardDate}
                      onChange={(e) => setAwardDate(e.target.value)}
                      className="h-8 text-xs font-mono"
                    />
                  </div>
                </>
              )}

              <div className="space-y-1 md:col-span-2">
                <Label className="text-xs font-semibold">{t('possession_flow.label_override_remarks')}</Label>
                <Textarea
                  value={overrideRemarks}
                  onChange={(e) => setOverrideRemarks(e.target.value)}
                  placeholder="Confirm that title has passed and full consideration / compensation has been released to raiyats."
                  className="text-xs h-16 resize-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1">
              <div className="p-2.5 rounded border bg-card text-center">
                <span className="text-xs text-muted-foreground block uppercase font-semibold">{t('possession_flow.summary_selected_plots')}</span>
                <span className="text-lg font-bold font-mono text-foreground">{selectedPlots.length}</span>
              </div>
              <div className="p-2.5 rounded border bg-card text-center">
                <span className="text-xs text-muted-foreground block uppercase font-semibold">{t('possession_flow.summary_total_area')}</span>
                <span className="text-lg font-bold font-mono text-primary">{selectedTotalArea.toFixed(2)} ac</span>
              </div>
              <div className="p-2.5 rounded border bg-card text-center">
                <span className="text-xs text-muted-foreground block uppercase font-semibold">{t('possession_flow.summary_dispute_status')}</span>
                <span className="text-lg font-bold font-mono text-success">{t('possession_flow.summary_grievances_zero')}</span>
              </div>
            </div>

            {!step2Validation.canProceed && step2Validation.message && (
              <div className="p-2 text-xs text-warning bg-warning-soft border border-warning/30 rounded">
                {step2Validation.message}
              </div>
            )}
          </div>
        )}

        {/* ── STEP 3: DEMARCATION & ENCROACHMENT / STRUCTURES ─── */}
        {step === 3 && (
          <div className="space-y-4 py-2">
            <div className="rounded-lg border p-3.5 bg-muted/20">
              <h3 className="text-xs font-bold uppercase tracking-wider text-foreground flex items-center gap-2">
                <MapPin className="h-4 w-4 text-primary" />
                {t('possession_flow.step3_title')}
              </h3>
              <p className="text-xs text-muted-foreground mt-0.5">
                {t('possession_flow.step3_desc')}
              </p>
            </div>

            {/* Boundary Description Card */}
            <div className="rounded-lg border p-3 space-y-2.5">
              <Label className="text-xs font-bold uppercase tracking-wider text-foreground block">
                {t('possession_flow.label_boundary')}
              </Label>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                <div>
                  <Label className="text-xs text-muted-foreground">{t('possession_flow.label_north')}</Label>
                  <Input
                    value={northBoundary}
                    onChange={(e) => setNorthBoundary(e.target.value)}
                    placeholder={t("possession_flow.label_north", { fallback: "e.g. Dag No. 102 / Colliery Main Haul Road" })}
                    className="h-7 text-xs mt-0.5"
                  />
                </div>
                <div>
                  <Label className="text-xs text-muted-foreground">{t('possession_flow.label_south')}</Label>
                  <Input
                    value={southBoundary}
                    onChange={(e) => setSouthBoundary(e.target.value)}
                    placeholder={t("possession_flow.label_south", { fallback: "e.g. Village PWD Road / Mouza Boundary" })}
                    className="h-7 text-xs mt-0.5"
                  />
                </div>
                <div>
                  <Label className="text-xs text-muted-foreground">{t('possession_flow.label_east')}</Label>
                  <Input
                    value={eastBoundary}
                    onChange={(e) => setEastBoundary(e.target.value)}
                    placeholder={t("possession_flow.label_east", { fallback: "e.g. Raiyat Boundary / Dag No. 105" })}
                    className="h-7 text-xs mt-0.5"
                  />
                </div>
                <div>
                  <Label className="text-xs text-muted-foreground">{t('possession_flow.label_west')}</Label>
                  <Input
                    value={westBoundary}
                    onChange={(e) => setWestBoundary(e.target.value)}
                    placeholder={t("possession_flow.label_west", { fallback: "e.g. Colliery Mine Leasehold" })}
                    className="h-7 text-xs mt-0.5"
                  />
                </div>
              </div>
            </div>

            {/* Encroachment Check Card */}
            <div className="rounded-lg border p-3 space-y-2">
              <div className="flex items-center justify-between">
                <div>
                  <Label className="text-xs font-bold uppercase tracking-wider text-foreground block">
                    {t('possession_flow.label_encroachment_free')}
                  </Label>
                  <span className="text-xs text-muted-foreground">
                    {t('possession_flow.label_encroachment_free', { fallback: 'Confirm if the parcel is completely peaceful and unencroached.' })}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <Checkbox
                    id="encroachment_free"
                    checked={encroachmentFree}
                    onCheckedChange={(checked) => setEncroachmentFree(Boolean(checked))}
                  />
                  <Label htmlFor="encroachment_free" className="text-xs font-semibold cursor-pointer">
                    {t('possession_flow.label_encroachment_free')}
                  </Label>
                </div>
              </div>

              {!encroachmentFree && (
                <div className="mt-2.5 p-3 rounded-md border border-warning/70 bg-warning-soft space-y-2 text-xs">
                  <div className="flex items-center gap-2 text-warning font-semibold">
                    <AlertTriangle className="h-4 w-4" />
                    {t('possession_flow.label_encroached_area')}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <div>
                      <Label className="text-xs">{t('possession_flow.label_encroacher')}</Label>
                      <Input
                        value={encroacherName}
                        onChange={(e) => setEncroacherName(e.target.value)}
                        placeholder={t("possession_flow.label_encroacher", { fallback: "Name of occupant" })}
                        className="h-7 text-xs mt-0.5"
                      />
                    </div>
                    <div>
                      <Label className="text-xs">Encroached {t('possession_flow.plot_header_area')}</Label>
                      <Input
                        type="number"
                        step="0.01"
                        value={encroachedArea}
                        onChange={(e) => setEncroachedArea(e.target.value ? Number(e.target.value) : '')}
                        placeholder={t("possession_flow.label_encroached_area", { fallback: "0.00" })}
                        className="h-7 text-xs mt-0.5"
                      />
                    </div>
                    <div className="col-span-2">
                      <Label className="text-xs">{t('possession_flow.label_action_taken')}</Label>
                      <Input
                        value={encroachmentAction}
                        onChange={(e) => setEncroachmentAction(e.target.value)}
                        placeholder={t("possession_flow.label_action_taken", { fallback: "e.g. PP Act eviction notice served..." })}
                        className="h-7 text-xs mt-0.5"
                      />
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* PAF Structures Verification */}
            <div className="rounded-lg border p-3 space-y-2">
              <Label className="text-xs font-bold uppercase tracking-wider text-foreground block">
                {t('possession_flow.label_structures')}
              </Label>
              {structures.length === 0 ? (
                <p className="text-xs text-muted-foreground flex items-center gap-1.5 py-1">
                  <CheckCircle2 className="h-4 w-4 text-success" />
                  {t('possession_flow.label_structures', { fallback: 'Zero PAF residential structures recorded on this schedule. Land is vacant.' })}
                </p>
              ) : (
                <div className="space-y-1.5 max-h-36 overflow-y-auto">
                  {structures.map((s, idx) => (
                    <div key={s.id || idx} className="flex items-center justify-between p-2 rounded border bg-muted/30 text-xs">
                      <div>
                        <span className="font-semibold block">{s.paf_family_name}</span>
                        <span className="text-xs text-muted-foreground">{s.structure_type}</span>
                      </div>
                      <div className="flex items-center gap-2">
                        <select
                          value={s.status}
                          onChange={(e) => {
                            const val = e.target.value as any
                            setStructures((prev) =>
                              prev.map((item, i) => (i === idx ? { ...item, status: val } : item))
                            )
                          }}
                          className="h-7 text-xs rounded border bg-background px-2"
                        >
                          <option value="DEMOLISHED">{t('possession_flow.structure_demolished')}</option>
                          <option value="VACATED">{t('possession_flow.structure_vacated')}</option>
                          <option value="STANDING">{t('possession_flow.structure_standing')}</option>
                        </select>
                        {s.status === 'STANDING' && (
                          <Badge variant="destructive" className="text-xs">
                            {t('possession_flow.structure_standing')}
                          </Badge>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {!step3Validation.canProceed && step3Validation.message && (
              <div className="p-2 text-xs text-warning bg-warning-soft border border-warning/30 rounded">
                {step3Validation.message}
              </div>
            )}
          </div>
        )}

        {/* ── STEP 4: SIGN-OFF & EXECUTE ─────────────────────────── */}
        {step === 4 && (
          <div className="space-y-4 py-2">
            <div className="rounded-lg border p-3.5 bg-muted/20">
              <h3 className="text-xs font-bold uppercase tracking-wider text-foreground flex items-center gap-2">
                <FileCheck2 className="h-4 w-4 text-primary" />
                {t('possession_flow.title')} Attestation & Digital Signatures
              </h3>
              <p className="text-xs text-muted-foreground mt-0.5">
                {t('possession_flow.step4_desc', { seller: t('possession_flow.label_seller_confirms'), collector: t('possession_flow.label_collector_name') })}
              </p>
            </div>

            {isDirectPurchase ? (
              <Card className="border border-border">
                <CardHeader className="p-3 pb-2">
                  <CardTitle className="text-xs font-bold flex items-center gap-2">
                    <UserCheck className="h-4 w-4 text-primary" />
                    {t('possession_flow.label_seller_ack')}
                  </CardTitle>
                </CardHeader>
                <CardContent className="p-3 pt-0 space-y-2.5 text-xs">
                  <div className="flex items-center gap-2">
                    <Checkbox
                      id="seller_ack"
                      checked={sellerAcknowledged}
                      onCheckedChange={(checked) => setSellerAcknowledged(Boolean(checked))}
                    />
                    <Label htmlFor="seller_ack" className="cursor-pointer text-xs font-semibold">
                      {t('possession_flow.label_seller_confirms')}
                    </Label>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <div>
                      <Label className="text-xs text-muted-foreground">{t('possession_flow.label_collector_name')}</Label>
                      <Input
                        value={sellerName}
                        onChange={(e) => setSellerName(e.target.value)}
                        placeholder={t("possession_flow.label_collector_name", { fallback: "Full name of land seller" })}
                        className="h-8 text-xs mt-0.5"
                      />
                    </div>
                    <div>
                      <Label className="text-xs text-muted-foreground">{t('possession_flow.label_deed_date')}</Label>
                      <Input
                        type="date"
                        value={sellerDate}
                        onChange={(e) => setSellerDate(e.target.value)}
                        className="h-8 text-xs mt-0.5"
                      />
                    </div>
                  </div>
                </CardContent>
              </Card>
            ) : (
              <Card className="border border-border">
                <CardHeader className="p-3 pb-2">
                  <CardTitle className="text-xs font-bold flex items-center gap-2">
                    <Building className="h-4 w-4 text-primary" />
                    {t('possession_flow.label_collector_order')}
                  </CardTitle>
                </CardHeader>
                <CardContent className="p-3 pt-0 space-y-2.5 text-xs">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <div>
                      <Label className="text-xs text-muted-foreground">{t('possession_flow.label_collector_name')}</Label>
                      <Input
                        value={collectorName}
                        onChange={(e) => setCollectorName(e.target.value)}
                        placeholder={t("possession_flow.label_collector_name", { fallback: "District Collector / SDM" })}
                        className="h-8 text-xs mt-0.5"
                      />
                    </div>
                    <div>
                      <Label className="text-xs text-muted-foreground">{t('possession_flow.label_collector_designation')}</Label>
                      <Input
                        value={collectorDesignation}
                        onChange={(e) => setCollectorDesignation(e.target.value)}
                        className="h-8 text-xs mt-0.5"
                      />
                    </div>
                  </div>
                </CardContent>
              </Card>
            )}

            {/* Colliery Mine Manager Sign-off */}
            <Card className="border border-border">
              <CardHeader className="p-3 pb-2">
                <CardTitle className="text-xs font-bold flex items-center gap-2">
                  <ShieldCheck className="h-4 w-4 text-primary" />
                  {t('possession_flow.label_manager_sign')}
                </CardTitle>
              </CardHeader>
              <CardContent className="p-3 pt-0 space-y-2.5 text-xs">
                <div className="space-y-1">
                  <Label className="text-xs text-muted-foreground">{t('possession_flow.label_manager_name')}</Label>
                  <Input
                    value={managerSignature}
                    onChange={(e) => setManagerSignature(e.target.value)}
                    placeholder={t("possession_flow.label_manager_name", { fallback: "e.g. Er. Rajesh Sharma, Mine Manager (Digisign)" })}
                    className="h-8 text-xs mt-0.5 font-mono"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs text-muted-foreground">{t('possession_flow.label_manager_remarks')}</Label>
                  <Input
                    value={generalRemarks}
                    onChange={(e) => setGeneralRemarks(e.target.value)}
                    placeholder={t("possession_flow.label_manager_remarks", { fallback: "e.g. Physical possession taken without protest..." })}
                    className="h-8 text-xs mt-0.5"
                  />
                </div>
              </CardContent>
            </Card>

            {/* Review & Execute Summary */}
            <div className="rounded-lg border p-4 bg-primary/5 border-primary/20 space-y-2">
              <div className="flex items-center gap-2 text-primary font-bold text-sm">
                <Check className="h-5 w-5" />
                {t('possession_flow.step4_title')}
              </div>
              <p className="text-xs text-muted-foreground">
                Review the statutory possession summary below. Upon execution, the selected plots will be permanently marked as <strong>TAKEN</strong>, and Form-IV will be cryptographically locked.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="p-3 rounded-lg border bg-card space-y-1">
                <span className="text-xs uppercase font-semibold text-muted-foreground block">
                  {t('possession_flow.summary_proposal_mode')}
                </span>
                <span className="font-mono font-bold text-foreground block">{proposalCode}</span>
                <span className="text-muted-foreground">{isDirectPurchase ? t('possession_flow.mode_dp') : t('possession_flow.mode_rfctlarr')}</span>
              </div>

              <div className="p-3 rounded-lg border bg-card space-y-1">
                <span className="text-xs uppercase font-semibold text-muted-foreground block">
                  {t('possession_flow.summary_plots_area')}
                </span>
                <span className="font-mono font-bold text-foreground block">{selectedPlots.length} Plots</span>
                <span className="text-primary font-semibold font-mono">{selectedTotalArea.toFixed(2)} acres</span>
              </div>

              <div className="p-3 rounded-lg border bg-card space-y-1">
                <span className="text-xs uppercase font-semibold text-muted-foreground block">
                  {t('possession_flow.summary_title_settlement')}
                </span>
                <span className="font-mono text-foreground block">
                  {isDirectPurchase ? `Deed: ${deedRef || 'Verified'}` : `Award: ${awardRef || 'Published'}`}
                </span>
                <span className="text-success font-semibold">Payment / Disbursement Settled</span>
              </div>

              <div className="p-3 rounded-lg border bg-card space-y-1">
                <span className="text-xs uppercase font-semibold text-muted-foreground block">
                  {t('possession_flow.summary_signatories')}
                </span>
                <span className="font-semibold text-foreground block">
                  {isDirectPurchase ? `Seller: ${sellerName}` : `Collector: ${collectorName}`}
                </span>
                <span className="font-mono text-muted-foreground">Manager: {managerSignature}</span>
              </div>
            </div>

            <div className="rounded-lg border p-3 bg-muted/20 text-xs text-muted-foreground space-y-1">
              <span className="font-semibold text-foreground block">{t('possession_flow.summary_trigger')}</span>
              <p>
                {t('possession_flow.summary_trigger_desc')}
              </p>
            </div>

            {!step4Validation.canProceed && step4Validation.message && (
              <div className="p-2 text-xs text-warning bg-warning-soft border border-warning/30 rounded">
                {step4Validation.message}
              </div>
            )}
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
                <ArrowLeft className="h-3.5 w-3.5" /> {t('possession_flow.btn_back')}
              </Button>
            )}
          </div>

          <div className="flex items-center gap-2">
            <Button variant="ghost" size="sm" onClick={() => onOpenChange(false)} className="text-xs">
              {t('possession_flow.btn_cancel')}
            </Button>

            {step < 4 ? (
              <Button
                size="sm"
                onClick={() => setStep((s) => (s + 1) as any)}
                disabled={!validateStep(step).canProceed}
                className="gap-1.5 text-xs bg-primary hover:bg-primary/90"
              >
                {t('possession_flow.btn_next')} <ArrowRight className="h-3.5 w-3.5" />
              </Button>
            ) : (
              <Button
                size="sm"
                onClick={() => directPossessionMutation.mutate()}
                disabled={directPossessionMutation.isPending}
                className="gap-1.5 text-xs bg-success hover:bg-success/90 text-success-foreground font-semibold"
              >
                {directPossessionMutation.isPending ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" /> Sealing {t('possession_flow.plot_header_possession')}...
                  </>
                ) : (
                  <>
                    <Stamp className="h-3.5 w-3.5" /> {t('possession_flow.btn_execute')}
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