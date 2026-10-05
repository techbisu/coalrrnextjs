'use client'

import * as React from 'react'
import { useState } from 'react'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/shared/components/ui/dialog'
import { Button } from '@/shared/components/ui/button'
import { ACQ_MODE_ID } from '@/core/config/module-codes.config'
import { Input } from '@/shared/components/ui/input'
import { Label } from '@/shared/components/ui/label'
import { Checkbox } from '@/shared/components/ui/checkbox'
import { Badge } from '@/shared/components/ui/badge'
import { Card, CardHeader, CardTitle, CardContent } from '@/shared/components/ui/card'
import { toast } from 'sonner'
import {
  Lock,
  FileCheck,
  ShieldCheck,
  AlertTriangle,
  Loader2,
  Building2,
  UserCheck,
  PenTool,
  CheckCircle2,
  FileText,
} from 'lucide-react'

interface SignLockPossessionModalProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  possessionId: string
  proposalId: string
  acqModeId?: number
  onLocked?: () => void
}

export function SignLockPossessionModal({
  open,
  onOpenChange,
  possessionId,
  proposalId,
  acqModeId = 1,
  onLocked,
}: SignLockPossessionModalProps) {
  const [submitting, setSubmitting] = useState(false)

  // Universal: Mine Manager signature (required for all modes)
  const [managerSignature, setManagerSignature] = useState('')

  // CBA (1) & RFCTLARR (2): District Collector offline return
  const [collectorSigned, setCollectorSigned] = useState(true)
  const [collectorName, setCollectorName] = useState('')
  const [collectorDesignation, setCollectorDesignation] = useState('Collector & District Magistrate')
  const [collectorDate, setCollectorDate] = useState(new Date().toISOString().split('T')[0])
  const [collectorProofFileId, setCollectorProofFileId] = useState('')

  // Direct Purchase (6): Seller Handover
  const [sellerAcknowledged, setSellerAcknowledged] = useState(false)
  const [sellerName, setSellerName] = useState('')
  const [sellerDate, setSellerDate] = useState(new Date().toISOString().split('T')[0])
  const [sellerProofFileId, setSellerProofFileId] = useState('')

  // Validation errors
  const [errors, setErrors] = useState<Record<string, string>>({})

  const isCbaOrRfctlarr = acqModeId === ACQ_MODE_ID.CBA || acqModeId === ACQ_MODE_ID.RFCTLARR
  const isDirectPurchase = acqModeId === ACQ_MODE_ID.DIRECT_PURCHASE
  const isGovtOrForest = [ACQ_MODE_ID.GOVT_TRANSFER, ACQ_MODE_ID.LEASE_GOVT, ACQ_MODE_ID.FOREST_DIVERSION].includes(acqModeId as any)

  const modeBadgeText = (() => {
    switch (acqModeId) {
      case ACQ_MODE_ID.CBA:
        return 'CBA (A&D) Act (Mode 1)'
      case ACQ_MODE_ID.RFCTLARR:
        return 'RFCTLARR Act (Mode 2)'
      case ACQ_MODE_ID.GOVT_TRANSFER:
        return 'Govt Transfer (Mode 3)'
      case ACQ_MODE_ID.LEASE_GOVT:
        return 'Govt Lease (Mode 4)'
      case ACQ_MODE_ID.FOREST_DIVERSION:
        return 'Forest Diversion (Mode 5)'
      case ACQ_MODE_ID.DIRECT_PURCHASE:
        return 'Direct Purchase (Mode 6)'
      default:
        return `Acquisition Mode ${acqModeId}`
    }
  })()

  const validate = (): boolean => {
    const errs: Record<string, string> = {}

    if (!managerSignature.trim()) {
      errs.managerSignature = 'Mine Manager digital signature text is required'
    }

    if (isCbaOrRfctlarr) {
      if (!collectorName.trim()) {
        errs.collectorName = 'District Collector name is required'
      }
      if (!collectorProofFileId.trim()) {
        errs.collectorProofFileId = 'Collector scanned proof file ID is required'
      }
    }

    if (isDirectPurchase) {
      if (!sellerAcknowledged) {
        errs.sellerAcknowledged = 'Seller handover acknowledgment checkbox must be confirmed'
      }
      if (!sellerName.trim()) {
        errs.sellerName = 'Seller name is required'
      }
    }

    setErrors(errs)
    return Object.keys(errs).length === 0
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()

    if (!validate()) {
      toast.error('Please fix validation errors before locking possession')
      return
    }

    setSubmitting(true)
    try {
      const payload: Record<string, any> = {
        action: 'lock',
        possession_id: possessionId,
        manager_signature_text: managerSignature.trim(),
      }

      if (isCbaOrRfctlarr) {
        payload.collector_signed = collectorSigned
        payload.collector_signed_name = collectorName.trim()
        payload.collector_signed_designation = collectorDesignation.trim() || undefined
        payload.collector_signed_date = collectorDate || undefined
        payload.collector_proof_file_id = collectorProofFileId.trim()
      }

      if (isDirectPurchase) {
        payload.seller_acknowledged = sellerAcknowledged
        payload.seller_signed_name = sellerName.trim()
        payload.seller_signed_date = sellerDate || undefined
        payload.seller_proof_file_id = sellerProofFileId.trim() || undefined
      }

      const res = await fetch('/api/possession', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })

      const data = await res.json()

      if (!res.ok) {
        throw new Error(data.error || 'Failed to lock possession record')
      }

      toast.success('Physical Possession Signed & Locked', {
        description: 'Plot schedule poss_status updated to TAKEN. Form-IV generated and record is now immutable.',
      })

      onLocked?.()
      onOpenChange(false)
    } catch (err: any) {
      toast.error('Sign & Lock Failed', { description: err.message })
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <div className="flex items-center gap-2">
            <div className="h-8 w-8 rounded-full bg-primary/10 flex items-center justify-center text-primary">
              <Lock className="h-4 w-4" />
            </div>
            <div>
              <DialogTitle className="text-base font-bold flex items-center gap-2">
                Sign & Lock Physical Possession
                <Badge variant="outline" className="text-xs font-mono">
                  {modeBadgeText}
                </Badge>
              </DialogTitle>
              <DialogDescription className="text-xs">
                Executes Form-IV (Possession Certificate) and transitions possession to SIGNED_LOCKED.
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4 py-2">
          {/* Possession Record Context */}
          <div className="p-3 rounded-lg border bg-muted/20 flex items-center justify-between text-xs">
            <div>
              <span className="text-muted-foreground block text-xs ">Record Identifier</span>
              <span className="font-mono font-semibold">{possessionId}</span>
            </div>
            <Badge variant="outline" className="border-warning text-brand-foreground-strong bg-warning-soft text-xs ">
              <AlertTriangle className="h-3 w-3 mr-1" />
              Final & Immutable
            </Badge>
          </div>

          {/* Section 1: Universal Mine Manager Digital Signature */}
          <Card className="border-border">
            <CardHeader className="py-2.5 px-3">
              <CardTitle className="text-xs font-semibold flex items-center gap-1.5">
                <PenTool className="h-3.5 w-3.5 text-primary" />
                Mine Manager Digital Execution (Mandatory for All Modes)
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 pt-0 px-3 pb-3">
              <div className="space-y-1">
                <Label htmlFor="manager_sig" className="text-xs font-medium">
                  Mine Manager Signature Text / Designation <span className="text-destructive">*</span>
                </Label>
                <Input
                  id="manager_sig"
                  placeholder="e.g. Er. Sunil Kumar, Agent / Mine Manager, Salanpur Colliery"
                  value={managerSignature}
                  onChange={(e) => setManagerSignature(e.target.value)}
                  className="text-xs h-8"
                  aria-invalid={!!errors.managerSignature}
                />
                <div className="min-h-[1.25rem] text-xs text-destructive">
                  {errors.managerSignature}
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Section 2: Mode-Specific Statutory Attestations */}
          {isCbaOrRfctlarr && (
            <Card className="border-border">
              <CardHeader className="py-2.5 px-3">
                <CardTitle className="text-xs font-semibold flex items-center gap-1.5">
                  <UserCheck className="h-3.5 w-3.5 text-info" />
                  District Collector Paper Sign-Off (EXTERNAL_OFFLINE)
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-3 pt-0 px-3 pb-3">
                <p className="text-xs text-muted-foreground">
                  Under statutory land acquisition (CBA / RFCTLARR), the District Collector signs Form-IV on physical paper. Enter the verified details from the returned paper copy.
                </p>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <Label htmlFor="collector_name" className="text-xs font-medium">
                      Collector Name <span className="text-destructive">*</span>
                    </Label>
                    <Input
                      id="collector_name"
                      placeholder="e.g. Shri A.K. Sen, IAS"
                      value={collectorName}
                      onChange={(e) => setCollectorName(e.target.value)}
                      className="text-xs h-8"
                      aria-invalid={!!errors.collectorName}
                    />
                    <div className="min-h-[1.25rem] text-xs text-destructive">
                      {errors.collectorName}
                    </div>
                  </div>

                  <div className="space-y-1">
                    <Label htmlFor="collector_desig" className="text-xs font-medium">
                      Collector Designation
                    </Label>
                    <Input
                      id="collector_desig"
                      placeholder="e.g. District Magistrate & Collector"
                      value={collectorDesignation}
                      onChange={(e) => setCollectorDesignation(e.target.value)}
                      className="text-xs h-8"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <Label htmlFor="collector_date" className="text-xs font-medium">
                      Signing Date
                    </Label>
                    <Input
                      id="collector_date"
                      type="date"
                      value={collectorDate}
                      onChange={(e) => setCollectorDate(e.target.value)}
                      className="text-xs h-8"
                    />
                  </div>

                  <div className="space-y-1">
                    <Label htmlFor="collector_proof" className="text-xs font-medium">
                      Signed Paper Proof File ID <span className="text-destructive">*</span>
                    </Label>
                    <Input
                      id="collector_proof"
                      placeholder="e.g. file-collector-signed-pdf-001"
                      value={collectorProofFileId}
                      onChange={(e) => setCollectorProofFileId(e.target.value)}
                      className="text-xs h-8 font-mono"
                      aria-invalid={!!errors.collectorProofFileId}
                    />
                    <div className="min-h-[1.25rem] text-xs text-destructive">
                      {errors.collectorProofFileId}
                    </div>
                  </div>
                </div>
              </CardContent>
            </Card>
          )}

          {isDirectPurchase && (
            <Card className="border-border">
              <CardHeader className="py-2.5 px-3">
                <CardTitle className="text-xs font-semibold flex items-center gap-1.5">
                  <UserCheck className="h-3.5 w-3.5 text-success" />
                  Direct Purchase — Seller Physical Handover
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-3 pt-0 px-3 pb-3">
                <p className="text-xs text-muted-foreground">
                  For Direct Purchase plots, the seller executes a bilateral handover certificate acknowledging full payment receipt and peaceful physical surrender.
                </p>

                <div className="flex items-start space-x-2 pt-1">
                  <Checkbox
                    id="seller_ack"
                    checked={sellerAcknowledged}
                    onCheckedChange={(checked) => setSellerAcknowledged(Boolean(checked))}
                  />
                  <div className="grid gap-1 leading-none">
                    <Label
                      htmlFor="seller_ack"
                      className="text-xs font-medium leading-none peer-disabled:cursor-not-allowed peer-disabled:opacity-70 cursor-pointer"
                    >
                      Seller Physical Surrender Acknowledged <span className="text-destructive">*</span>
                    </Label>
                    <p className="text-xs text-muted-foreground">
                      Seller has voluntarily handed over vacant physical possession without encumbrances.
                    </p>
                  </div>
                </div>
                <div className="min-h-[1.25rem] text-xs text-destructive">
                  {errors.sellerAcknowledged}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <Label htmlFor="seller_name" className="text-xs font-medium">
                      Seller Name <span className="text-destructive">*</span>
                    </Label>
                    <Input
                      id="seller_name"
                      placeholder="e.g. Biren Mondal (Landowner)"
                      value={sellerName}
                      onChange={(e) => setSellerName(e.target.value)}
                      className="text-xs h-8"
                      aria-invalid={!!errors.sellerName}
                    />
                    <div className="min-h-[1.25rem] text-xs text-destructive">
                      {errors.sellerName}
                    </div>
                  </div>

                  <div className="space-y-1">
                    <Label htmlFor="seller_date" className="text-xs font-medium">
                      Handover Date
                    </Label>
                    <Input
                      id="seller_date"
                      type="date"
                      value={sellerDate}
                      onChange={(e) => setSellerDate(e.target.value)}
                      className="text-xs h-8"
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <Label htmlFor="seller_proof" className="text-xs font-medium">
                    Handover Deed / Proof File ID
                  </Label>
                  <Input
                    id="seller_proof"
                    placeholder="e.g. file-seller-deed-001"
                    value={sellerProofFileId}
                    onChange={(e) => setSellerProofFileId(e.target.value)}
                    className="text-xs h-8 font-mono"
                  />
                </div>
              </CardContent>
            </Card>
          )}

          {isGovtOrForest && (
            <div className="p-3 rounded-lg border bg-info-soft/50 border-info text-xs text-info space-y-1">
              <div className="font-semibold flex items-center gap-1.5">
                <Building2 className="h-3.5 w-3.5 text-info-soft-foreground" />
                Inter-Departmental Handover Certification
              </div>
              <p className="text-xs text-info">
                Government Transfer, Lease, and Forest Diversion acquisitions do not require District Collector paper sign-off. Mine Manager certification constitutes final statutory possession.
              </p>
            </div>
          )}

          {/* Immutability Notice */}
          <div className="text-xs text-muted-foreground flex items-center gap-1.5 px-1">
            <CheckCircle2 className="h-3.5 w-3.5 text-success flex-shrink-0" />
            Upon locking, plot schedule status will automatically update to TAKEN.
          </div>

          <DialogFooter className="pt-3">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => onOpenChange(false)}
              disabled={submitting}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              size="sm"
              className="bg-primary text-primary-foreground font-semibold"
              disabled={submitting}
            >
              {submitting ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />
                  Executing Form-IV...
                </>
              ) : (
                <>
                  <Lock className="h-3.5 w-3.5 mr-1.5" />
                  Sign & Lock Possession
                </>
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
