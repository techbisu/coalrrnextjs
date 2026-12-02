"use client";

import * as React from "react";
import { Button } from "@/shared/components/ui/button";
import { Badge } from "@/shared/components/ui/badge";
import { Alert, AlertDescription } from "@/shared/components/ui/alert";
import { ClaimStatusBadge } from "./ClaimStatusBadge";
import type { Claim } from "./ClaimTypes";
import {
  getDisplayPlotNo,
  formatPlotHumanReadable,
  formatKhatianHumanReadable,
  formatMouzaWithJl,
} from "@/shared/utils/plot.utils";
import { cn } from "@/lib/utils";
import {
  FileText,
  ShieldCheck,
  MapPin,
  IndianRupee,
  CheckCircle2,
  Clock,
  AlertCircle,
  Eye,
  Pencil,
  ArrowLeft,
  FileCheck,
  X,
} from "lucide-react";

export function ClaimReviewCertifyView({
  claim,
  onDone,
  onEdit,
}: {
  claim: Claim;
  onDone: () => void;
  onEdit?: () => void;
}) {
  const plotsList =
    claim.plots && claim.plots.length > 0
      ? claim.plots
      : claim.form_i_claim_plot && claim.form_i_claim_plot.length > 0
      ? claim.form_i_claim_plot
      : [
          {
            plot_id: claim.plot_id,
            plot_no: claim.plot_number,
            mouza_name: claim.mouza,
            khatian_no: claim.khatian_no,
            own_share_acres: claim.own_share_acres,
            total_ror_area: claim.own_share_acres,
            opted_monetary_in_lieu_of_employment:
              claim.opted_monetary_in_lieu_of_employment,
          },
        ];

  const totalAcres = plotsList.reduce(
    (sum: number, p: any) => sum + (Number(p.own_share_acres) || 0),
    0
  );

  const docItems = [
    { label: "Passport Size Photograph", docId: claim.photo_doc_id },
    { label: "Magistrate Affidavit", docId: claim.magistrate_affidavit_doc_id },
    { label: "Bank Passbook / Cancelled Cheque", docId: claim.passbook_doc_id },
    { label: "Title Deed / ROR Parcha", docId: claim.title_deed_doc_id },
    ...(claim.dispute_doc_id
      ? [{ label: `Q12 Legal Doc (${claim.dispute_doc_type || "Clearance"})`, docId: claim.dispute_doc_id }]
      : []),
    { label: "Signed Form-I Copy", docId: claim.signed_form_i_doc_id },
  ];

  return (
    <div className="space-y-6">
      {/* Top Header Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b pb-4">
        <div className="flex items-center gap-3">
          <Button
            variant="outline"
            size="sm"
            onClick={onDone}
            className="gap-1.5 text-xs font-semibold"
          >
            <ArrowLeft className="h-4 w-4" /> Back to Claims List
          </Button>
          <div>
            <h2 className="text-xl font-bold tracking-tight text-muted-900 dark:text-muted-100 flex items-center gap-2">
              Form-I Summary View —{" "}
              <code className="font-mono bg-success-100 text-success-950 px-2 py-0.5 rounded text-sm">
                {claim.claim_code}
              </code>
              <ClaimStatusBadge claim={claim} />
            </h2>
            <p className="text-xs text-muted-foreground mt-0.5">
              Land Loser:{" "}
              <span className="font-bold text-muted-900">
                {claim.claimant_name}
              </span>{" "}
              · Submitted:{" "}
              {claim.submitted_at
                ? new Date(claim.submitted_at).toLocaleDateString("en-IN")
                : "Draft"}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {onEdit && !claim.signed_form_i_doc_id && (
            <Button
              variant="outline"
              size="sm"
              onClick={onEdit}
              className="h-8 gap-1.5 text-xs border-warning-600 text-warning-700 hover:bg-warning-50 font-semibold shadow-2xs"
            >
              <Pencil className="h-3.5 w-3.5" /> Edit Claim
            </Button>
          )}
        </div>
      </div>

      <Alert className="border-success-200 bg-success-50 dark:bg-success-950/30 py-2">
        <ShieldCheck className="h-4 w-4 text-success-600" />
        <AlertDescription className="text-success-900 dark:text-success-200 text-xs">
          <strong>Review & Statutory Certification:</strong> Particulars recorded below for Form-I claim code <strong>{claim.claim_code}</strong>.
        </AlertDescription>
      </Alert>

      {/* 1. Land Loser Personal & Identity Profile */}
      <div className="rounded-lg border bg-card p-4 space-y-3 shadow-2xs">
        <div className="flex items-center justify-between border-b pb-2">
          <h4 className="text-xs font-bold uppercase tracking-wider text-muted-900 dark:text-muted-100 flex items-center gap-1.5">
            <FileText className="h-4 w-4 text-success-600" />
            1. Land Loser Personal & Identity Profile
          </h4>
        </div>

        <div className="flex flex-col sm:flex-row gap-4">
          {/* Passport Photo Frame */}
          <div className="shrink-0 flex sm:flex-col items-center justify-center p-2 rounded-lg border bg-muted/20 w-full sm:w-28 text-center space-y-1">
            {claim.photo_doc_id ? (
              <img
                src={`/api/files/${claim.photo_doc_id}/download`}
                alt="Land Loser Passport Photo"
                className="h-28 w-24 object-cover rounded-md border border-muted-300 dark:border-muted-700 shadow-2xs"
                onError={(e) => {
                  (e.target as HTMLElement).style.display = "none";
                }}
              />
            ) : (
              <div className="h-28 w-24 rounded-md border-2 border-dashed border-muted-300 dark:border-muted-700 flex flex-col items-center justify-center bg-muted-50 dark:bg-muted-900/50 text-muted-400">
                <span className="text-xs font-semibold text-center px-1">No Photo</span>
              </div>
            )}
            <span className="text-xs text-muted-foreground font-medium block">Passport Photo</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3 text-xs flex-1">
            <div>
              <span className="text-muted-foreground block text-xs">Full Name</span>
              <span className="font-semibold text-muted-900 dark:text-muted-100">
                {claim.claimant_name || "N/A"}
              </span>
            </div>
            <div>
              <span className="text-muted-foreground block text-xs">Father / Husband Name</span>
              <span className="font-medium text-muted-800 dark:text-muted-200">
                {claim.father_husband_name || "N/A"}
              </span>
            </div>
          <div>
            <span className="text-muted-foreground block text-xs">PAN</span>
            <span className="font-mono font-bold text-success-800 dark:text-success-300">
              {claim.pan_number || "N/A"}
            </span>
          </div>
          <div>
            <span className="text-muted-foreground block text-xs">Date of Birth (DOB)</span>
            <span className="font-semibold text-muted-800 dark:text-muted-200">
              {claim.date_of_birth || "N/A"}
            </span>
          </div>
          <div>
            <span className="text-muted-foreground block text-xs">EPIC (Voter ID)</span>
            <span className="font-mono font-bold text-muted-800 dark:text-muted-200">
              {claim.epic_no || "N/A"}
            </span>
          </div>
          <div>
            <span className="text-muted-foreground block text-xs">Occupation</span>
            <span className="font-medium">{claim.occupation || "N/A"}</span>
          </div>
          <div>
            <span className="text-muted-foreground block text-xs">Gender / Caste Category</span>
            <span className="font-medium">
              {(claim.gender === "M" ? "Male" : claim.gender === "F" ? "Female" : claim.gender) || "Male"} ({claim.caste_category || "General"})
            </span>
          </div>
          <div>
            <span className="text-muted-foreground block text-xs">Nationality / Religion</span>
            <span className="font-medium">
              {claim.nationality || "Indian"} / {claim.religion || "N/A"}
            </span>
          </div>
          <div className="sm:col-span-2 md:col-span-3 grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-dashed">
            <div>
              <span className="text-muted-foreground block text-xs">Present Address</span>
              <span className="font-medium text-muted-800 dark:text-muted-200">
                {claim.present_address || "N/A"}
              </span>
            </div>
            <div>
              <span className="text-muted-foreground block text-xs">Permanent Address</span>
              <span className="font-medium text-muted-800 dark:text-muted-200">
                {claim.permanent_address || "N/A"}
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>

      {/* 2. Land Acquisition Plot Schedule Table */}
      <div className="rounded-lg border bg-card p-4 space-y-3 shadow-2xs">
        <div className="flex items-center justify-between border-b pb-2">
          <h4 className="text-xs font-bold uppercase tracking-wider text-muted-900 dark:text-muted-100 flex items-center gap-1.5">
            <MapPin className="h-4 w-4 text-success-600" />
            2. Land Acquisition Plot Schedule ({plotsList.length} plot(s))
          </h4>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 p-2.5 bg-success-50/60 dark:bg-success-950/40 rounded border border-success-200 text-xs">
          <div>
            <span className="text-muted-foreground">Total Claimed Land Share: </span>
            <strong className="font-mono text-success-800 dark:text-success-300 font-bold text-sm">
              {totalAcres.toFixed(4)} acres
            </strong>
          </div>
          <div>
            <span className="text-muted-foreground">R&R Scheme Benefit: </span>
            <Badge
              variant="outline"
              className={cn(
                "text-xs font-bold font-mono ml-1",
                totalAcres >= 2.0
                  ? "border-success-600 bg-success-100 text-success-800"
                  : "border-warning-600 bg-warning-50 text-warning-900"
              )}
            >
              {totalAcres >= 2.0
                ? "Form-V Employment Eligible (2.0+ acres)"
                : "One-Time Cash Compensation (Under 2.0 acres)"}
            </Badge>
          </div>
        </div>

        <div className="overflow-x-auto rounded border border-border">
          <table className="w-full text-xs text-left border-collapse">
            <thead>
              <tr className="bg-muted/60 text-muted-foreground uppercase text-xs font-bold tracking-wider border-b">
                <th className="p-2">Sl</th>
                <th className="p-2">Mouza & J.L. No</th>
                <th className="p-2">Plot No</th>
                <th className="p-2">Khatian No</th>
                <th className="p-2">Total ROR Area</th>
                <th className="p-2">Own Share (Acres)</th>
                <th className="p-2">Compensation Preference</th>
                <th className="p-2 text-center">Title Scrutiny Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {plotsList.map((p: any, idx: number) => {
                const status = p.title_approval_status || "PENDING";
                return (
                  <tr key={idx} className="hover:bg-muted/20">
                    <td className="p-2 font-mono text-center">{idx + 1}</td>
                    <td className="p-2 font-medium">
                      {formatMouzaWithJl(
                        p.mouza_name || p.mouza || claim.mouza,
                        p.jl_no || (claim as any).jl_no
                      )}
                    </td>
                    <td className="p-2 font-bold font-mono text-muted-900 dark:text-muted-100">
                      {formatPlotHumanReadable({
                        plotNumber: p.plot_no || p.plot_number || claim.plot_number,
                        stateLgd: p.state_lgd || claim.state_lgd,
                        mouzaLgd: p.mouza_lgd || claim.mouza_lgd,
                        plotTy: p.plot_ty || (claim as any).plot_ty,
                      })}
                    </td>
                    <td className="p-2 font-mono">
                      {formatKhatianHumanReadable({
                        khatianNo: p.khatian_no || claim.khatian_no,
                        khatianType: p.khatian_type || claim.khatian_type,
                      })}
                    </td>
                    <td className="p-2 font-mono">
                      {p.total_ror_area || p.own_share_acres || claim.own_share_acres} ac
                    </td>
                    <td className="p-2 font-mono font-bold text-success-700 dark:text-success-300">
                      {p.own_share_acres || claim.own_share_acres} ac
                    </td>
                    <td className="p-2">
                      {(p.opted_monetary_in_lieu_of_employment ?? claim.opted_monetary_in_lieu_of_employment) ? (
                        <span className="text-xs text-warning-800 font-medium">
                          One-Time Cash Preferred
                        </span>
                      ) : (
                        <span className="text-xs text-success-800 font-medium">
                          Employment Nomination
                        </span>
                      )}
                    </td>
                    <td className="p-2 text-center">
                      {status === "APPROVED" ? (
                        <Badge
                          variant="outline"
                          className="bg-success-100 text-success-800 border-success-300 font-bold gap-1 text-xs"
                        >
                          <CheckCircle2 className="h-3 w-3 text-success-600" /> Approved
                        </Badge>
                      ) : status === "MODIFY_REQUIRED" ? (
                        <Badge
                          variant="outline"
                          className="bg-warning-100 text-warning-900 border-warning-300 font-bold gap-1 text-xs"
                          title={p.scrutiny_remarks}
                        >
                          <AlertCircle className="h-3 w-3 text-warning-600" /> Modify Required
                        </Badge>
                      ) : status === "REJECTED" ? (
                        <Badge
                          variant="outline"
                          className="bg-destructive-100 text-destructive-800 border-destructive-300 font-bold gap-1 text-xs"
                          title={p.scrutiny_remarks}
                        >
                          <X className="h-3 w-3 text-destructive-600" /> Rejected
                        </Badge>
                      ) : (
                        <Badge
                          variant="outline"
                          className="bg-info-50 text-info-800 border-info-200 font-semibold text-xs"
                        >
                          <Clock className="h-3 w-3 text-info-600" /> Under Review
                        </Badge>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* 3. Bank Account & Direct Disbursement Details */}
      <div className="rounded-lg border bg-card p-4 space-y-3 shadow-2xs">
        <div className="flex items-center justify-between border-b pb-2">
          <h4 className="text-xs font-bold uppercase tracking-wider text-muted-900 dark:text-muted-100 flex items-center gap-1.5">
            <IndianRupee className="h-4 w-4 text-success-600" />
            3. Bank Account for Cash Compensation & Direct Payments
          </h4>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3 text-xs">
          <div>
            <span className="text-muted-foreground block text-xs">Bank Name</span>
            <span className="font-semibold">{claim.bank_name || "N/A"}</span>
          </div>
          <div>
            <span className="text-muted-foreground block text-xs">Branch Name</span>
            <span className="font-medium">{claim.bank_branch || "N/A"}</span>
          </div>
          <div>
            <span className="text-muted-foreground block text-xs">Account Number</span>
            <span className="font-mono font-bold text-muted-900 dark:text-muted-100">
              {claim.bank_account_number || "N/A"}
            </span>
          </div>
          <div>
            <span className="text-muted-foreground block text-xs">IFSC Code</span>
            <span className="font-mono font-bold text-success-700 dark:text-success-300">
              {claim.bank_ifsc || "N/A"}
            </span>
          </div>
        </div>
      </div>

      {/* 4. Statutory Declarations (Questions 9 - 15) */}
      <div className="rounded-lg border bg-card p-4 space-y-3 shadow-2xs">
        <div className="flex items-center justify-between border-b pb-2">
          <h4 className="text-xs font-bold uppercase tracking-wider text-muted-900 dark:text-muted-100 flex items-center gap-1.5">
            <ShieldCheck className="h-4 w-4 text-success-600" />
            4. Statutory Declarations & Answers (Questions 9 - 15)
          </h4>
        </div>

        <div className="grid grid-cols-1 gap-2 text-xs">
          <div className="p-2.5 rounded bg-muted/30 border flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <span className="font-medium">
              9. Prior compensation received from ECL or other Authority?
            </span>
            <div className="shrink-0 font-bold font-mono">
              {claim.prior_compensation_received ? (
                <span className="text-destructive-700 bg-destructive-50 px-2 py-0.5 rounded border border-destructive-200">
                  YES ({claim.prior_compensation_details || "Details provided"})
                </span>
              ) : (
                <span className="text-success-700 bg-success-50 px-2 py-0.5 rounded border border-success-200">
                  NO
                </span>
              )}
            </div>
          </div>

          <div className="p-2.5 rounded bg-muted/30 border flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <span className="font-medium">
              11. Any part of plots included in another employment in ECL?
            </span>
            <div className="shrink-0 font-bold font-mono">
              {claim.prior_employment_linked ? (
                <span className="text-destructive-700 bg-destructive-50 px-2 py-0.5 rounded border border-destructive-200">
                  YES ({claim.prior_employment_details || "Details provided"})
                </span>
              ) : (
                <span className="text-success-700 bg-success-50 px-2 py-0.5 rounded border border-success-200">
                  NO
                </span>
              )}
            </div>
          </div>

          <div className="p-3 rounded-lg bg-muted/30 border space-y-2">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <span className="font-semibold text-xs text-muted-900 dark:text-muted-100">
                12. Plots free from any disputes / court cases with co-sharers or bargadars?
              </span>
              <div className="shrink-0 font-bold font-mono">
                {claim.is_free_from_disputes !== false ? (
                  <span className="text-success-700 bg-success-50 px-2 py-0.5 rounded border border-success-200 text-xs">
                    YES
                  </span>
                ) : (
                  <span className="text-destructive-700 bg-destructive-50 px-2 py-0.5 rounded border border-destructive-200 text-xs">
                    NO
                  </span>
                )}
              </div>
            </div>
            {claim.dispute_details && (
              <div className="text-xs bg-background/80 p-2 rounded border text-muted-800 dark:text-muted-200">
                <span className="font-semibold text-muted-foreground block text-xs">Case / Dispute Details:</span>
                <span className="mt-0.5 block">{claim.dispute_details}</span>
              </div>
            )}
            {claim.dispute_doc_id && (
              <div className="flex items-center justify-between gap-2 p-2 bg-success-50/60 dark:bg-success-950/20 border border-success-200 dark:border-success-800/60 rounded text-xs">
                <div className="flex items-center gap-1.5">
                  <FileText className="h-4 w-4 text-success-600 shrink-0" />
                  <div>
                    <span className="font-bold text-success-950 dark:text-success-200 block">
                      Dispute Clearance / Legal Doc ({claim.dispute_doc_type || "NOC / Court Order"})
                    </span>
                    <span className="text-xs font-mono text-muted-foreground block">
                      ID: {claim.dispute_doc_id}
                    </span>
                  </div>
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => window.open(`/api/files/${claim.dispute_doc_id}/download`, "_blank")}
                  className="h-7 text-xs gap-1 border-success-600 text-success-700 hover:bg-success-50 font-semibold cursor-pointer shrink-0"
                >
                  <Eye className="h-3.5 w-3.5" /> View / Download
                </Button>
              </div>
            )}
          </div>

          <div className="p-2.5 rounded bg-muted/30 border flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <span className="font-medium">
              13. Plots free from any encumbrances?
            </span>
            <div className="shrink-0 font-bold font-mono">
              {claim.is_free_from_encumbrances !== false ? (
                <span className="text-success-700 bg-success-50 px-2 py-0.5 rounded border border-success-200">
                  YES
                </span>
              ) : (
                <span className="text-destructive-700 bg-destructive-50 px-2 py-0.5 rounded border border-destructive-200">
                  NO ({claim.encumbrance_details || "Encumbrance exists"})
                </span>
              )}
            </div>
          </div>

          <div className="p-2.5 rounded bg-muted/30 border flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <span className="font-medium">
              14. Able to handover peaceful & encumbrance-free possession to ECL?
            </span>
            <div className="shrink-0 font-bold font-mono">
              {claim.can_handover_possession !== false ? (
                <span className="text-success-700 bg-success-50 px-2 py-0.5 rounded border border-success-200">
                  YES
                </span>
              ) : (
                <span className="text-destructive-700 bg-destructive-50 px-2 py-0.5 rounded border border-destructive-200">
                  NO ({claim.possession_reason || "Reason provided"})
                </span>
              )}
            </div>
          </div>

          <div className="p-2.5 rounded bg-muted/30 border flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <span className="font-medium">
              15. Agreed to accept One-Time Cash Compensation in lieu of employment?
            </span>
            <div className="shrink-0 font-bold font-mono">
              {Boolean(
                claim.opted_monetary_in_lieu_of_employment ??
                (Array.isArray(claim.statutory_declarations) &&
                  claim.statutory_declarations.find((d: any) => d.q_no === 15)?.answer_boolean) ??
                plotsList.some((p: any) => p.opted_monetary_in_lieu_of_employment)
              ) ? (
                <span className="text-warning-800 bg-warning-50 px-2 py-0.5 rounded border border-warning-200">
                  YES (Accept One-Time Cash)
                </span>
              ) : (
                <span className="text-success-700 bg-success-50 px-2 py-0.5 rounded border border-success-200">
                  NO (Prefer Employment Nomination via Form-V)
                </span>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* 5. Attached Self-Attested Mandatory Documents */}
      <div className="rounded-lg border bg-card p-4 space-y-3 shadow-2xs">
        <div className="flex items-center justify-between border-b pb-2">
          <h4 className="text-xs font-bold uppercase tracking-wider text-muted-900 dark:text-muted-100 flex items-center gap-1.5">
            <FileCheck className="h-4 w-4 text-success-600" />
            5. Attached Self-Attested Mandatory Documents
          </h4>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3 text-xs">
          {docItems.map((item, idx) => (
            <div
              key={idx}
              className="p-3 rounded border bg-muted/20 flex items-center justify-between"
            >
              <div className="flex items-center gap-2 truncate pr-2">
                <CheckCircle2
                  className={cn(
                    "h-4 w-4 shrink-0",
                    item.docId ? "text-success-600" : "text-muted-foreground"
                  )}
                />
                <span className="font-medium truncate">{item.label}</span>
              </div>
              {item.docId ? (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    window.open(`/api/files/${item.docId}/download`, "_blank")
                  }
                  className="h-6 text-xs font-mono border-success-600 text-success-700 hover:bg-success-50 gap-1 px-2 shrink-0"
                >
                  <Eye className="h-3 w-3" /> View
                </Button>
              ) : (
                <span className="text-xs text-destructive-600 font-mono italic shrink-0">
                  Not Attached
                </span>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* Statutory Certification Box */}
      <div className="rounded-lg border-2 border-success-600/40 bg-success-50/40 p-4 space-y-2">
        <div className="flex items-start gap-2.5">
          <CheckCircle2 className="mt-0.5 h-4 w-4 text-success-600 shrink-0" />
          <span className="text-xs text-muted-800 leading-relaxed font-medium">
            <strong>Statutory Certification Verified:</strong> The particulars mentioned above for Form-I claim code <strong>{claim.claim_code}</strong> have been certified as genuine & authentic under Coal Bearer's Areas (Acquisition and Development) Act 1957 and Coal India Ltd R&R Policy.
          </span>
        </div>
      </div>
    </div>
  );
}
