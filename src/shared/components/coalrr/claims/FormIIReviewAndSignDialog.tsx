"use client"

import * as React from "react"
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/shared/components/ui/dialog"
import { Button } from "@/shared/components/ui/button"
import { Badge } from "@/shared/components/ui/badge"
import { Textarea } from "@/shared/components/ui/textarea"
import { Label } from "@/shared/components/ui/label"
import { Alert, AlertDescription } from "@/shared/components/ui/alert"
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/shared/components/ui/table"
import { formatINR, formatFixedNumber } from "@/lib/utils/formatters"
import { toast } from "sonner"
import {
  CLAIM_STATES } from '@/core/config/claims.config'
import {
  FileSignature,
  ShieldCheck,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Building2,
  UserCheck,
  MapPin,
  IndianRupee,
  Calendar,
  FileCheck,
} from "lucide-react"

export interface FormIIReviewAndSignDialogProps {
  claimId: string
  claimCode: string
  claimantName: string
  open: boolean
  onOpenChange: (open: boolean) => void
  onSuccess: () => void
}

interface ResolvedParcel {
  LandLoserName?: string
  Mouza?: string
  PlotNo?: string
  TotalArea?: string
  ApprovedArea?: string
  KhatianNo?: string
  OwnershipDate?: string
  PurposeOfPossession?: string
  DirectPurchaseArea?: string
  CBAArea?: string
}

interface FormIIData {
  claim_id: string
  claim_code: string
  claimant_name: string
  state: string
  total_acres: number
  recommended_compensation: number | null
  resolved_data?: {
    fields?: Record<string, any>
    tables?: {
      LandParcels?: ResolvedParcel[]
    }
  }
  instance?: {
    document_instance_id: string
    status: string
    signature_data_json?: Array<{
      signer: string
      signer_id: string
      role: string
      signed_at: string
      remarks: string
    }>
  } | null
  is_signed: boolean
}

export function FormIIReviewAndSignDialog({
  claimId,
  claimCode,
  claimantName,
  open,
  onOpenChange,
  onSuccess,
}: FormIIReviewAndSignDialogProps) {
  const [loading, setLoading] = React.useState<boolean>(false)
  const [submitting, setSubmitting] = React.useState<boolean>(false)
  const [error, setError] = React.useState<string | null>(null)
  const [data, setData] = React.useState<FormIIData | null>(null)
  const [remarks, setRemarks] = React.useState<string>("")
  const [acknowledged, setAcknowledged] = React.useState<boolean>(false)

  // Fetch Form-II preview data on dialog open
  React.useEffect(() => {
    if (!open || !claimId) return

    let isMounted = true
    setLoading(true)
    setError(null)

    async function fetchFormII() {
      try {
        const res = await fetch(`/api/claims/form-ii?claim_id=${encodeURIComponent(claimId)}`)
        if (!res.ok) {
          const errBody = await res.json().catch(() => null)
          throw new Error(errBody?.error || `Failed to load Form-II details (HTTP ${res.status})`)
        }
        const json = await res.json()
        if (isMounted) {
          setData(json)
          if (json.instance?.signature_data_json?.[0]?.remarks) {
            setRemarks(json.instance.signature_data_json[0].remarks)
          }
        }
      } catch (err) {
        if (isMounted) {
          setError(err instanceof Error ? err.message : String(err))
        }
      } finally {
        if (isMounted) {
          setLoading(false)
        }
      }
    }

    fetchFormII()

    return () => {
      isMounted = false
    }
  }, [open, claimId])

  const fields = data?.resolved_data?.fields || {}
  const parcels = data?.resolved_data?.tables?.LandParcels || []
  const isAlreadySigned = Boolean(data?.is_signed)
  const trimmedRemarks = remarks.trim()
  const isRemarksValid = trimmedRemarks.length >= 20

  const handleSign = async () => {
    if (!isRemarksValid) {
      toast.error("Justification remarks must contain at least 20 non-whitespace characters (BR-29)")
      return
    }

    setSubmitting(true)
    setError(null)

    try {
      const res = await fetch("/api/claims/form-ii", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          claim_id: claimId,
          remarks: trimmedRemarks,
        }),
      })

      const json = await res.json()
      if (!res.ok) {
        throw new Error(json.error || "Failed to digitally sign Form-II")
      }

      toast.success("Form-II digitally signed and certified successfully (state: FormIISigned)")
      onSuccess()
      onOpenChange(false)
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      setError(msg)
      toast.error(msg)
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto p-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-2xl rounded-2xl">
        <DialogHeader className="space-y-2 border-b pb-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <div className="p-2 bg-indigo-50 dark:bg-indigo-950/50 rounded-lg text-indigo-600 dark:text-indigo-400">
                <FileSignature className="w-5 h-5" />
              </div>
              <div>
                <DialogTitle className="text-xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
                  Form-II Statutory Verification & Endorsement
                </DialogTitle>
                <DialogDescription className="text-xs text-slate-500 dark:text-slate-400">
                  Colliery / Unit Manager digital certification and preliminary award recommendation (CBA / Direct Purchase)
                </DialogDescription>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <Badge variant="outline" className="font-mono text-xs">
                {claimCode}
              </Badge>
              {data?.state && (
                <Badge
                  className={
                    data.state === CLAIM_STATES.FORM_II_SIGNED
                      ? "bg-emerald-600 text-white"
                      : data.state === CLAIM_STATES.TITLE_CLEARED
                      ? "bg-blue-600 text-white"
                      : "bg-amber-600 text-white"
                  }
                >
                  {data.state}
                </Badge>
              )}
            </div>
          </div>
        </DialogHeader>

        {loading ? (
          <div className="flex flex-col items-center justify-center py-16 gap-3">
            <Loader2 className="w-8 h-8 animate-spin text-indigo-600" />
            <p className="text-sm text-slate-500 font-medium">Resolving Form-II statutory particulars...</p>
          </div>
        ) : error && !data ? (
          <Alert variant="destructive" className="my-4">
            <AlertCircle className="w-4 h-4" />
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        ) : (
          <div className="space-y-6 py-4">
            {/* Claimant & Land Schedule Summary */}
            <div className="grid grid-cols-1 md:grid-cols-4 gap-4 p-4 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200/80 dark:border-slate-700/60 text-xs">
              <div className="space-y-1">
                <div className="text-slate-400 flex items-center gap-1 font-medium">
                  <UserCheck className="w-3.5 h-3.5" /> Claimant Name
                </div>
                <div className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                  {claimantName || data?.claimant_name || "N/A"}
                </div>
              </div>

              <div className="space-y-1">
                <div className="text-slate-400 flex items-center gap-1 font-medium">
                  <Building2 className="w-3.5 h-3.5" /> Colliery / Unit
                </div>
                <div className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                  {fields.UnitName || "ECL Colliery Unit"}
                </div>
              </div>

              <div className="space-y-1">
                <div className="text-slate-400 flex items-center gap-1 font-medium">
                  <MapPin className="w-3.5 h-3.5" /> Total Approved Acreage
                </div>
                <div className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                  {formatFixedNumber(fields.CombinedApprovedArea || data?.total_acres || 0, 4)} Acres
                </div>
              </div>

              <div className="space-y-1">
                <div className="text-slate-400 flex items-center gap-1 font-medium">
                  <IndianRupee className="w-3.5 h-3.5" /> Recommended Award
                </div>
                <div className="text-sm font-semibold text-emerald-600 dark:text-emerald-400">
                  {data?.recommended_compensation != null
                    ? formatINR(data.recommended_compensation)
                    : "Assessed at Publication"}
                </div>
              </div>
            </div>

            {/* Land Parcels Table */}
            <div className="space-y-2">
              <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
                <MapPin className="w-4 h-4 text-slate-400" />
                Scheduled Land Parcels ({parcels.length})
              </h4>
              <div className="border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
                <Table>
                  <TableHeader className="bg-slate-50 dark:bg-slate-800/50">
                    <TableRow>
                      <TableHead className="text-xs font-semibold">Mouza</TableHead>
                      <TableHead className="text-xs font-semibold">Plot No</TableHead>
                      <TableHead className="text-xs font-semibold">Khatian No</TableHead>
                      <TableHead className="text-xs font-semibold text-right">Total Area (Ac)</TableHead>
                      <TableHead className="text-xs font-semibold text-right">Approved Share (Ac)</TableHead>
                      <TableHead className="text-xs font-semibold">Purpose of Possession</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {parcels.length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={6} className="text-center py-4 text-xs text-slate-400">
                          No plot parcels resolved
                        </TableCell>
                      </TableRow>
                    ) : (
                      parcels.map((p, idx) => (
                        <TableRow key={idx} className="text-xs hover:bg-slate-50/50 dark:hover:bg-slate-800/30">
                          <TableCell className="font-medium text-slate-800 dark:text-slate-200">
                            {p.Mouza || "N/A"}
                          </TableCell>
                          <TableCell className="font-mono">{p.PlotNo || "N/A"}</TableCell>
                          <TableCell className="font-mono">{p.KhatianNo || "N/A"}</TableCell>
                          <TableCell className="text-right font-mono">
                            {formatFixedNumber(p.TotalArea || 0, 4)}
                          </TableCell>
                          <TableCell className="text-right font-mono font-semibold text-indigo-600 dark:text-indigo-400">
                            {formatFixedNumber(p.ApprovedArea || 0, 4)}
                          </TableCell>
                          <TableCell className="text-slate-600 dark:text-slate-400">
                            {p.PurposeOfPossession || "Mining / Coal Extraction"}
                          </TableCell>
                        </TableRow>
                      ))
                    )}
                  </TableBody>
                </Table>
              </div>
            </div>

            {/* Questions 3 to 13 Verification Abstract */}
            <div className="space-y-2">
              <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
                <FileCheck className="w-4 h-4 text-slate-400" />
                Statutory 13-Point Tenancy Inquest Abstract
              </h4>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2 text-xs">
                <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-800/30 border border-slate-200/60 dark:border-slate-800">
                  <span className="text-slate-500 font-medium">Q3/Q4. Possession & Prior Ownership:</span>{" "}
                  <span className="font-semibold text-slate-800 dark:text-slate-200">
                    {fields.OwnershipBeforeUse || fields.PurposeOfPossession || "Verified Tenancy Land"}
                  </span>
                </div>
                <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-800/30 border border-slate-200/60 dark:border-slate-800">
                  <span className="text-slate-500 font-medium">Q5. Approved Project Area:</span>{" "}
                  <span className="font-semibold text-slate-800 dark:text-slate-200">
                    {fields.WithinApprovedWorkingArea || "Yes (Inside Mining Boundary)"}
                  </span>
                </div>
                <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-800/30 border border-slate-200/60 dark:border-slate-800">
                  <span className="text-slate-500 font-medium">Q6. Competent Authority Sanction:</span>{" "}
                  <span className="font-semibold text-slate-800 dark:text-slate-200">
                    {fields.CompetentApprovalStatus || "Approved (Form-I / Form-VII)"}
                  </span>
                </div>
                <div className="p-2.5 rounded-lg bg-slate-50 dark:bg-slate-800/30 border border-slate-200/60 dark:border-slate-800">
                  <span className="text-slate-500 font-medium">Q13. Revenue Plan / Trace Map:</span>{" "}
                  <span className="font-semibold text-slate-800 dark:text-slate-200">
                    {fields.RevenuePlanAttachment || "Attached & Certified"}
                  </span>
                </div>
              </div>
            </div>

            {/* Existing Signature or Signature Input */}
            {isAlreadySigned ? (
              <Alert className="bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-800">
                <CheckCircle2 className="w-5 h-5 text-emerald-600" />
                <AlertDescription className="space-y-1 text-xs">
                  <div className="font-semibold text-emerald-900 dark:text-emerald-200">
                    Form-II Digitally Signed & Certified
                  </div>
                  <div className="text-emerald-700 dark:text-emerald-300">
                    Signer: {data?.instance?.signature_data_json?.[0]?.signer} (
                    {data?.instance?.signature_data_json?.[0]?.role}) •{" "}
                    {data?.instance?.signature_data_json?.[0]?.signed_at &&
                      new Date(data.instance.signature_data_json[0].signed_at).toLocaleString("en-IN")}
                  </div>
                  {data?.instance?.signature_data_json?.[0]?.remarks && (
                    <div className="italic text-emerald-800 dark:text-emerald-200 mt-1">
                      &quot;{data.instance.signature_data_json[0].remarks}&quot;
                    </div>
                  )}
                </AlertDescription>
              </Alert>
            ) : (
              <div className="space-y-4 pt-2 border-t">
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <Label htmlFor="remarks" className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Unit Manager Certification Remarks (min. 20 chars per BR-29) *
                    </Label>
                    <span
                      className={`text-[11px] font-mono ${
                        isRemarksValid ? "text-emerald-600 font-medium" : "text-amber-600"
                      }`}
                    >
                      {trimmedRemarks.length}/20 characters
                    </span>
                  </div>
                  <Textarea
                    id="remarks"
                    value={remarks}
                    onChange={(e) => setRemarks(e.target.value)}
                    placeholder="Enter detailed statutory certification endorsement (e.g. 'Certified that tenant ownership and plot acreage have been thoroughly verified against land revenue records and found fit for Form-III publication.')"
                    rows={3}
                    className="text-xs resize-none"
                  />
                  {!isRemarksValid && trimmedRemarks.length > 0 && (
                    <p className="text-[11px] text-amber-600 dark:text-amber-400">
                      Please enter at least {20 - trimmedRemarks.length} more character(s).
                    </p>
                  )}
                </div>

                <div className="flex items-start gap-2 p-3 bg-slate-50 dark:bg-slate-800/40 rounded-lg border text-xs text-slate-600 dark:text-slate-300">
                  <input
                    type="checkbox"
                    id="ack"
                    checked={acknowledged}
                    onChange={(e) => setAcknowledged(e.target.checked)}
                    className="mt-0.5 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500 cursor-pointer"
                  />
                  <label htmlFor="ack" className="cursor-pointer select-none">
                    I, as the designated Unit / Colliery Manager, certify under statutory authority that the tenancy
                    particulars and land schedules compiled herein have been verified against official records and
                    are hereby recommended for Form-III 21-day public notice publication.
                  </label>
                </div>
              </div>
            )}
          </div>
        )}

        <DialogFooter className="border-t pt-4 flex items-center justify-between">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => onOpenChange(false)}
            disabled={submitting}
          >
            Close
          </Button>

          {!isAlreadySigned && (
            <Button
              type="button"
              size="sm"
              onClick={handleSign}
              disabled={submitting || !isRemarksValid || !acknowledged || loading}
              className="bg-indigo-600 hover:bg-indigo-700 text-white font-medium"
            >
              {submitting ? (
                <>
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                  Signing & Certifying...
                </>
              ) : (
                <>
                  <ShieldCheck className="w-4 h-4 mr-1.5" />
                  Digitally Sign & Certify Form-II
                </>
              )}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
