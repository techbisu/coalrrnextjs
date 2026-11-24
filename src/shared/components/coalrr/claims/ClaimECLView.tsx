"use client";

import * as React from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@/shared/components/ui/button";
import { Badge } from "@/shared/components/ui/badge";
import { Dialog, DialogContent, DialogTitle } from "@/shared/components/ui/dialog";
import { Label } from "@/shared/components/ui/label";
import { DocumentUploader, DocumentWorkspaceModal } from "@/shared/components/coalrr";
import type { UploadedDoc } from "@/shared/components/coalrr";
import { ClaimStatusBadge } from "./ClaimStatusBadge";
import type { Claim } from "./ClaimTypes";
import {
  getDisplayPlotNo,
  formatPlotHumanReadable,
  formatKhatianHumanReadable,
  formatMouzaWithJl,
} from "@/shared/utils/plot.utils";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import {
  FileText,
  ShieldCheck,
  MapPin,
  IndianRupee,
  CheckCircle2,
  Clock,
  AlertCircle,
  Loader2,
  Eye,
  Pencil,
  ArrowLeft,
  FileCheck,
  UploadCloud,
  X,
  Paperclip,
  Download,
} from "lucide-react";

export function ClaimECLView({
  claim,
  onDone,
  onEdit,
  onOpenForm2,
}: {
  claim: Claim;
  onDone: () => void;
  onEdit?: () => void;
  onOpenForm2?: (claimId: string) => void;
}) {
  const qc = useQueryClient();
  const [selectedPlotIds, setSelectedPlotIds] = React.useState<string[]>([]);
  const [certifyingPlots, setCertifyingPlots] = React.useState<any[] | null>(null);
  const [decision, setDecision] = React.useState<"Approved" | "Modify Required" | "Rejected">("Approved");
  const [remarks, setRemarks] = React.useState("");
  const [legalSearchingDocs, setLegalSearchingDocs] = React.useState<UploadedDoc[]>([]);
  const [savingCert, setSavingCert] = React.useState(false);
  const [isWorkspaceOpen, setIsWorkspaceOpen] = React.useState(false);
  const [workspaceTemplateCode, setWorkspaceTemplateCode] = React.useState("FORM_II");

  const initialPlotsList = React.useMemo(() => {
    return Array.isArray(claim.plots) && claim.plots.length > 0
      ? claim.plots
      : Array.isArray(claim.form_i_claim_plot) && claim.form_i_claim_plot.length > 0
        ? claim.form_i_claim_plot
        : [
          {
            id: claim.id + "_plot",
            plot_id: claim.plot_id,
            plot_no: claim.plot_number,
            mouza: claim.mouza,
            khatian_no: claim.khatian_no,
            own_share_acres: claim.own_share_acres,
            title_approval_status: "PENDING",
          },
        ];
  }, [claim]);

  const [rawPlotsList, setRawPlotsList] = React.useState<any[]>(initialPlotsList);

  React.useEffect(() => {
    setRawPlotsList(initialPlotsList);
  }, [initialPlotsList]);

  const toggleSelectAll = () => {
    if (selectedPlotIds.length === rawPlotsList.length) {
      setSelectedPlotIds([]);
    } else {
      setSelectedPlotIds(rawPlotsList.map((p: any) => p.id || p.plot_id));
    }
  };

  const toggleSelectPlot = (id: string) => {
    setSelectedPlotIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleOpenBatchCertification = () => {
    const selectedPlots = rawPlotsList.filter((p: any) =>
      selectedPlotIds.includes(p.id || p.plot_id)
    );
    if (selectedPlots.length === 0) {
      toast.error("Please select at least one plot using the checkboxes");
      return;
    }
    setCertifyingPlots(selectedPlots);
    setDecision("Approved");
    setRemarks("");
    setLegalSearchingDocs([]);
  };

  const handleOpenSingleCertification = (plot: any) => {
    setCertifyingPlots([plot]);
    const rawStatus = plot.title_approval_status || "APPROVED";
    const mappedDecision =
      rawStatus === "APPROVED"
        ? "Approved"
        : rawStatus === "MODIFY_REQUIRED"
          ? "Modify Required"
          : rawStatus === "REJECTED"
            ? "Rejected"
            : "Approved";

    setDecision(mappedDecision);
    setRemarks(plot.scrutiny_remarks || "");
    if (plot.legal_searching_doc_id) {
      setLegalSearchingDocs([
        {
          id: plot.legal_searching_doc_id,
          file_name: `Legal_Searching_Certificate_${plot.plot_no || "Plot"}.pdf`,
          file_size_kb: 1024,
          mime_type: "application/pdf",
          virus_scan_status: "clean",
        },
      ]);
    } else {
      setLegalSearchingDocs([]);
    }
  };

  const handleSaveCertification = async () => {
    if (!certifyingPlots || certifyingPlots.length === 0) return;
    if (decision === "Approved" && legalSearchingDocs.length === 0) {
      toast.error("Please upload the Legal Searching Certificate (PDF) before approving.");
      return;
    }
    if ((decision === "Modify Required" || decision === "Rejected") && !remarks.trim()) {
      toast.error(`Please enter ${decision === "Modify Required" ? "modification remarks" : "rejection reasons"}.`);
      return;
    }

    setSavingCert(true);
    try {
      const plotIds = certifyingPlots.map((p) => p.id || p.plot_id);
      const newStatus = decision === "Approved" ? "APPROVED" : decision === "Modify Required" ? "MODIFY_REQUIRED" : "REJECTED";
      const docId = legalSearchingDocs[0]?.id || legalSearchingDocs[0]?.file_name || null;

      const res = await fetch(`/api/claims/${claim.id}/certify-plot`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          plot_ids: plotIds,
          title_approval_status: newStatus,
          legal_searching_doc_id: docId,
          scrutiny_remarks: remarks,
        }),
      });

      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson.error || "Failed to update title certification");
      }

      toast.success(`Title Certification updated to ${decision} for ${plotIds.length} plot(s)!`);

      setRawPlotsList((prev) =>
        prev.map((p: any) =>
          plotIds.includes(p.id || p.plot_id)
            ? {
              ...p,
              title_approval_status: newStatus,
              legal_searching_doc_id: docId,
              scrutiny_remarks: remarks,
            }
            : p
        )
      );

      qc.invalidateQueries({ queryKey: ["claims"] });
      setCertifyingPlots(null);
    } catch (e: any) {
      toast.error(e.message || "Failed to save title certification");
    } finally {
      setSavingCert(false);
    }
  };

  const [approvingClaim, setApprovingClaim] = React.useState(false);
  const [claimApproved, setClaimApproved] = React.useState(
    claim.ecl_approval_status === "APPROVED" || claim.state === "APPROVED"
  );

  const allPlotsApproved =
    rawPlotsList.length > 0 &&
    rawPlotsList.every((p: any) => p.title_approval_status === "APPROVED");

  const handleApproveEntireClaim = async () => {
    setApprovingClaim(true);
    try {
      const res = await fetch(`/api/claims/${claim.id}/approve-claim`, {
        method: "POST",
      });
      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson.error || "Failed to approve Form-I claim");
      }
      toast.success(`Form-I Claim ${claim.claim_code} has been successfully APPROVED!`);
      setClaimApproved(true);
      qc.invalidateQueries({ queryKey: ["claims"] });
    } catch (e: any) {
      toast.error(e.message || "Failed to approve claim");
    } finally {
      setApprovingClaim(false);
    }
  };

  const totalAcres = rawPlotsList.reduce(
    (sum: number, p: any) => sum + (Number(p.own_share_acres) || 0),
    0
  );

  const approvedCount = rawPlotsList.filter(
    (p: any) => p.title_approval_status === "APPROVED"
  ).length;

  return (
    <div className="space-y-3">
      {/* Top Navigation Bar */}
      <div className="flex items-center justify-between">
        <Button
          variant="outline"
          size="sm"
          onClick={onDone}
          className="gap-1.5 text-xs font-semibold h-8 cursor-pointer"
        >
          <ArrowLeft className="h-4 w-4" /> Back to Claims List
        </Button>
      </div>

      {/* Header Info & Stats Summary Card */}
      <div className="rounded-lg border bg-card p-3 shadow-2xs space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-2.5">
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-lg font-bold tracking-tight text-slate-900 dark:text-slate-100 flex items-center gap-2">
                ECL Scrutiny View —{" "}
                <code className="font-mono bg-emerald-100 dark:bg-emerald-950 text-emerald-950 dark:text-emerald-200 border border-emerald-300 dark:border-emerald-800 px-2 py-0.5 rounded text-xs font-bold">
                  {claim.claim_code}
                </code>
              </h2>
              <ClaimStatusBadge claim={claim} />
            </div>
            <p className="text-xs text-muted-foreground mt-0.5 flex items-center gap-2">
              <span>Land Loser: <strong className="text-slate-900 dark:text-slate-100">{claim.claimant_name}</strong></span>
              <span>·</span>
              <span>Submitted: {claim.submitted_at ? new Date(claim.submitted_at).toLocaleDateString("en-IN") : "Draft"}</span>
            </p>
          </div>

          {onEdit && (
            <div className="flex items-center gap-2">
              <Button
                variant="outline"
                size="sm"
                onClick={onEdit}
                className="h-7 gap-1.5 text-xs border-amber-600 text-amber-700 hover:bg-amber-50 font-semibold cursor-pointer shadow-2xs"
              >
                <Pencil className="h-3.5 w-3.5" /> Edit Claim
              </Button>
            </div>
          )}
        </div>

        {/* Quick Executive Metric Chips */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
          <div className="p-2 rounded border bg-muted/20">
            <span className="text-muted-foreground block text-[10px] uppercase font-bold tracking-wider">Total Schedule Plots</span>
            <span className="text-sm font-bold font-mono text-emerald-800 dark:text-emerald-300">{rawPlotsList.length} plot(s)</span>
          </div>
          <div className="p-2 rounded border bg-muted/20">
            <span className="text-muted-foreground block text-[10px] uppercase font-bold tracking-wider">Total Claim Share</span>
            <span className="text-sm font-bold font-mono text-emerald-800 dark:text-emerald-300">{totalAcres.toFixed(4)} acres</span>
          </div>
          <div className="p-2 rounded border bg-muted/20">
            <span className="text-muted-foreground block text-[10px] uppercase font-bold tracking-wider">Title Certification</span>
            <span className="text-sm font-bold font-mono text-amber-800 dark:text-amber-300">
              {approvedCount} / {rawPlotsList.length} Approved
            </span>
          </div>
          <div className="p-2 rounded border bg-muted/20">
            <span className="text-muted-foreground block text-[10px] uppercase font-bold tracking-wider">R&R Policy Benefit</span>
            <span className={cn("text-xs font-bold block mt-0.5", totalAcres >= 2.0 ? "text-emerald-700 dark:text-emerald-300" : "text-amber-800 dark:text-amber-300")}>
              {totalAcres >= 2.0 ? "Form-V Employment Eligible" : "Cash Compensation"}
            </span>
          </div>
        </div>
      </div>

      {/* Section 1: Citizen Profile & Demographics */}
      <div className="rounded-lg border border-border bg-card p-3 space-y-2.5 shadow-2xs border-l-4 border-l-emerald-600">
        <div className="flex items-center justify-between border-b pb-1.5">
          <h4 className="text-xs font-bold uppercase tracking-wider text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <div className="p-1 rounded bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300">
              <ShieldCheck className="h-3.5 w-3.5" />
            </div>
            1. Land Loser Profile & Demographics (Q1 - Q7)
          </h4>
        </div>

        <div className="flex flex-col sm:flex-row gap-3">
          {/* Passport Photo Frame */}
          <div className="shrink-0 flex sm:flex-col items-center justify-center p-2 rounded-lg border bg-muted/20 w-full sm:w-28 text-center space-y-1">
            {claim.photo_doc_id ? (
              <img
                src={`/api/files/${claim.photo_doc_id}/download`}
                alt="Land Loser Photo"
                className="h-24 w-20 object-cover rounded-md border border-slate-300 dark:border-slate-700 shadow-2xs"
                onError={(e) => {
                  (e.target as HTMLElement).style.display = "none";
                }}
              />
            ) : (
              <div className="h-24 w-20 rounded-md border-2 border-dashed border-slate-300 dark:border-slate-700 flex flex-col items-center justify-center bg-slate-50 dark:bg-slate-900/50 text-slate-400">
                <span className="text-[10px] font-semibold text-center px-1">No Photo</span>
              </div>
            )}
            <span className="text-[9px] text-muted-foreground font-medium block">Passport Photo</span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-2 text-xs flex-1">
            <div className="p-2 rounded border bg-muted/20">
              <span className="text-muted-foreground font-medium block text-[10px]">Full Name</span>
              <span className="font-bold text-slate-900 dark:text-slate-100 text-xs">{claim.claimant_name}</span>
            </div>
            <div className="p-2 rounded border bg-muted/20">
              <span className="text-muted-foreground font-medium block text-[10px]">Father / Husband Name</span>
              <span className="font-bold text-slate-900 dark:text-slate-100 text-xs">{claim.father_husband_name || "—"}</span>
            </div>
            <div className="p-2 rounded border bg-muted/20">
              <span className="text-muted-foreground font-medium block text-[10px]">PAN</span>
              <span className="font-mono font-bold text-emerald-700 dark:text-emerald-300 text-xs">{claim.pan_number || "—"}</span>
            </div>
            <div className="p-2 rounded border bg-muted/20">
              <span className="text-muted-foreground font-medium block text-[10px]">Date of Birth (DOB)</span>
              <span className="font-semibold text-slate-900 dark:text-slate-100 text-xs">{claim.date_of_birth || "—"}</span>
            </div>
            <div className="p-2 rounded border bg-muted/20">
              <span className="text-muted-foreground font-medium block text-[10px]">EPIC (Voter ID)</span>
              <span className="font-mono font-bold text-slate-800 dark:text-slate-200 text-xs">{claim.epic_no || "—"}</span>
            </div>
            <div className="p-2 rounded border bg-muted/20">
              <span className="text-muted-foreground font-medium block text-[10px]">Gender & Category</span>
              <span className="font-semibold text-slate-900 dark:text-slate-100 text-xs">{(claim.gender === "M" ? "Male" : claim.gender === "F" ? "Female" : claim.gender) || "Male"} · {claim.caste_category || "General"}</span>
            </div>
            <div className="p-2 rounded border bg-muted/20 md:col-span-2">
              <span className="text-muted-foreground font-medium block text-[10px]">Present Address</span>
              <span className="font-medium text-slate-900 dark:text-slate-100 text-xs">{claim.present_address || "—"}</span>
            </div>
            <div className="p-2 rounded border bg-muted/20 md:col-span-2">
              <span className="text-muted-foreground font-medium block text-[10px]">Permanent Address</span>
              <span className="font-medium text-slate-900 dark:text-slate-100 text-xs">{claim.permanent_address || "—"}</span>
            </div>
          </div>
        </div>
      </div>

      {/* Section 2: Land & Plot Schedule */}
      <div className="rounded-lg border border-border bg-card p-3 space-y-2.5 shadow-2xs border-l-4 border-l-blue-600">
        <div className="flex items-center justify-between border-b pb-1.5">
          <h4 className="text-xs font-bold uppercase tracking-wider text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <div className="p-1 rounded bg-blue-100 dark:bg-blue-950 text-blue-700 dark:text-blue-300">
              <MapPin className="h-3.5 w-3.5" />
            </div>
            2. Land & Plot Schedule (Q8 Multi-Plot Table)
          </h4>
        </div>

        <div className="space-y-3">
          {selectedPlotIds.length >= 2 && (
            <div className="flex flex-wrap items-center justify-between gap-3 p-3 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-300 rounded-lg shadow-2xs">
              <div className="flex items-center gap-2 text-xs text-emerald-950 dark:text-emerald-200 font-semibold">
                <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
                <span>{selectedPlotIds.length} Plot(s) Selected for Title Certification</span>
              </div>
              <Button
                size="sm"
                onClick={handleOpenBatchCertification}
                className="h-8 gap-1.5 text-xs bg-emerald-600 hover:bg-emerald-700 text-white font-bold shadow-2xs cursor-pointer"
              >
                <UploadCloud className="h-3.5 w-3.5" /> Upload Legal Searching & Certification →
              </Button>
            </div>
          )}

          <div className="overflow-x-auto rounded-lg border">
            <table className="w-full text-xs">
              <thead className="bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border-b font-bold">
                <tr>
                  <th className="p-2.5 text-center w-10">
                    <input
                      type="checkbox"
                      checked={
                        rawPlotsList.length > 0 &&
                        selectedPlotIds.length === rawPlotsList.length
                      }
                      onChange={toggleSelectAll}
                      className="h-3.5 w-3.5 rounded border-border text-emerald-600 accent-emerald-600 cursor-pointer"
                    />
                  </th>
                  <th className="p-2.5 text-left">#</th>
                  <th className="p-2.5 text-left">Mouza</th>
                  <th className="p-2.5 text-left">Plot No</th>
                  <th className="p-2.5 text-left">Khatian No</th>
                  <th className="p-2.5 text-right">Own Share (Acres)</th>
                  <th className="p-2.5 text-center">Title Scrutiny Status</th>
                  <th className="p-2.5 text-center">Title Certification</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {rawPlotsList.map((p: any, idx: number) => {
                  const pId = p.id || p.plot_id || `plot_${idx}`;
                  const isChecked = selectedPlotIds.includes(pId);
                  const status = p.title_approval_status || "PENDING";
                  return (
                    <tr
                      key={idx}
                      className={cn(
                        "hover:bg-muted/30 transition-colors",
                        isChecked && "bg-emerald-50/40"
                      )}
                    >
                      <td className="p-2.5 text-center">
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={() => toggleSelectPlot(pId)}
                          className="h-3.5 w-3.5 rounded border-border text-emerald-600 accent-emerald-600 cursor-pointer"
                        />
                      </td>
                      <td className="p-2.5 font-mono">{idx + 1}</td>
                      <td className="p-2.5 font-semibold">
                        {formatMouzaWithJl(
                          p.mouza_name || p.mouza || claim.mouza,
                          p.jl_no || (claim as any).jl_no
                        )}
                      </td>
                      <td className="p-2.5 font-mono font-bold text-emerald-800 dark:text-emerald-300">
                        {formatPlotHumanReadable({
                          plotNumber: p.plot_no || p.display_plot_no || claim.plot_number,
                          stateLgd: p.state_lgd || claim.state_lgd,
                          mouzaLgd: p.mouza_lgd || claim.mouza_lgd,
                          plotTy: p.plot_ty || (claim as any).plot_ty,
                        })}
                      </td>
                      <td className="p-2.5 font-mono">
                        {formatKhatianHumanReadable({
                          khatianNo: p.khatian_no || claim.khatian_no,
                          khatianType: p.khatian_type || claim.khatian_type,
                        })}
                      </td>
                      <td className="p-2.5 text-right font-mono font-bold text-slate-900 dark:text-slate-100">
                        {p.own_share_acres || claim.own_share_acres} ac
                      </td>
                      <td className="p-2.5 text-center">
                        {status === "APPROVED" ? (
                          <Badge
                            variant="outline"
                            className="bg-emerald-100 text-emerald-800 border-emerald-300 font-bold gap-1 text-[10px]"
                          >
                            <CheckCircle2 className="h-3 w-3 text-emerald-600" /> Approved
                          </Badge>
                        ) : status === "MODIFY_REQUIRED" ? (
                          <Badge
                            variant="outline"
                            className="bg-amber-100 text-amber-900 border-amber-300 font-bold gap-1 text-[10px]"
                            title={p.scrutiny_remarks}
                          >
                            <AlertCircle className="h-3 w-3 text-amber-600" /> Modify Required
                          </Badge>
                        ) : status === "REJECTED" ? (
                          <Badge
                            variant="outline"
                            className="bg-rose-100 text-rose-800 border-rose-300 font-bold gap-1 text-[10px]"
                            title={p.scrutiny_remarks}
                          >
                            <X className="h-3 w-3 text-rose-600" /> Rejected
                          </Badge>
                        ) : (
                          <Badge
                            variant="outline"
                            className="bg-blue-50 text-blue-800 border-blue-200 font-semibold text-[10px]"
                          >
                            <Clock className="h-3 w-3 text-blue-600" /> Under Review
                          </Badge>
                        )}
                      </td>
                      <td className="p-2.5 text-center">
                        {p.legal_searching_doc_id || status === "APPROVED" ? (
                          <div className="flex items-center justify-center gap-1">
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={() => {
                                if (p.legal_searching_doc_id) {
                                  window.open(`/api/files/${p.legal_searching_doc_id}/download`, "_blank");
                                } else {
                                  toast.info("No certificate file attached.");
                                }
                              }}
                              className="h-7 text-[11px] gap-1 border-blue-600 text-blue-700 hover:bg-blue-50 font-semibold cursor-pointer"
                            >
                              <Download className="h-3.5 w-3.5" /> Download
                            </Button>
                            <Button
                              variant="ghost"
                              size="sm"
                              title="Edit Certification / Re-upload"
                              onClick={() => handleOpenSingleCertification(p)}
                              className="h-7 w-7 p-0 text-slate-500 hover:text-slate-900 cursor-pointer"
                            >
                              <Pencil className="h-3.5 w-3.5" />
                            </Button>
                          </div>
                        ) : (
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() => handleOpenSingleCertification(p)}
                            className="h-7 text-[11px] gap-1 border-emerald-600 text-emerald-700 hover:bg-emerald-50 font-semibold cursor-pointer"
                          >
                            <UploadCloud className="h-3.5 w-3.5" /> Upload
                          </Button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Title Certification Dialog */}
      <Dialog
        open={!!certifyingPlots}
        onOpenChange={(open) => !open && setCertifyingPlots(null)}
      >
        <DialogContent className="max-w-xl max-h-[85vh] overflow-y-auto p-5 space-y-4">
          <DialogTitle className="sr-only">Title Certification & Legal Searching</DialogTitle>
          {certifyingPlots && (
            <div className="space-y-4">
              <div>
                <h3 className="text-base font-bold flex items-center gap-2 text-slate-900 dark:text-slate-100">
                  <ShieldCheck className="h-5 w-5 text-emerald-600" />
                  Title Certification & Legal Searching
                </h3>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Certifying {certifyingPlots.length} plot(s) for Claim Code{" "}
                  <strong>{claim.claim_code}</strong>
                </p>
              </div>

              <div className="p-2.5 bg-muted/30 border rounded-md text-xs space-y-1">
                <span className="font-semibold text-slate-700 block">Plots to Certify:</span>
                <div className="flex flex-wrap gap-1.5">
                  {certifyingPlots.map((p, idx) => (
                    <Badge key={idx} variant="secondary" className="font-mono text-[11px]">
                      {getDisplayPlotNo(
                        p.plot_no || p.display_plot_no || claim.plot_number,
                        p.state_lgd || claim.state_lgd,
                        p.mouza_lgd || claim.mouza_lgd
                      )}{" "}
                      ({p.mouza || claim.mouza})
                    </Badge>
                  ))}
                </div>
              </div>

              <div className="space-y-2">
                <Label className="text-xs font-bold text-slate-900 block">
                  Select Title Certification Decision:
                </Label>
                <select
                  value={decision}
                  onChange={(e) => setDecision(e.target.value as any)}
                  className="w-full text-xs font-semibold p-2.5 rounded-lg border-2 border-slate-300 bg-background text-slate-900 focus:outline-hidden focus:ring-2 focus:ring-emerald-500 cursor-pointer"
                >
                  <option value="Approved">🟢 Approved (Clear Title & Upload Legal Searching Certificate)</option>
                  <option value="Modify Required">🟠 Modify Required (Request Correction / Additional Documents)</option>
                  <option value="Rejected">🔴 Rejected (Legal Title Encumbered / Dispute Found)</option>
                </select>
              </div>

              {decision === "Approved" ? (
                <div className="space-y-2 p-3 bg-emerald-50/50 border border-emerald-200 rounded-lg">
                  <Label className="text-xs font-bold text-emerald-950 block">
                    Upload Legal Searching Certificate (PDF):
                  </Label>
                  <DocumentUploader
                    checklist_item_key="LEGAL_SEARCHING_CERT"
                    label="Legal Searching Certificate (PDF)"
                    module="LEGAL_SEARCHING_CERT"
                    documents={legalSearchingDocs}
                    onChange={(docs: any) => {
                      const docArr = Array.isArray(docs) ? docs : [docs];
                      setLegalSearchingDocs(docArr);
                    }}
                  />
                  <p className="text-[11px] text-emerald-800 italic">
                    Upload the formally signed Legal Searching Certificate issued by the advocate clearing the title.
                  </p>
                </div>
              ) : (
                <div className="space-y-2 p-3 bg-amber-50/50 border border-amber-200 rounded-lg">
                  <Label className="text-xs font-bold text-slate-900 block">
                    {decision === "Modify Required" ? "Modification Remarks / Rectification Instructions:" : "Rejection Reasons:"}
                  </Label>
                  <textarea
                    rows={3}
                    value={remarks}
                    onChange={(e) => setRemarks(e.target.value)}
                    placeholder={
                      decision === "Modify Required"
                        ? "Specify missing documents or unrecorded mutation required from applicant..."
                        : "Specify legal title encumbrance or dispute rationale..."
                    }
                    className="w-full text-xs p-2 rounded-md border border-slate-300 bg-background font-sans focus:outline-hidden focus:ring-2 focus:ring-emerald-500"
                  />
                </div>
              )}

              <div className="flex items-center justify-end gap-2 border-t pt-3">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setCertifyingPlots(null)}
                >
                  Cancel
                </Button>
                <Button
                  size="sm"
                  onClick={handleSaveCertification}
                  disabled={savingCert}
                  className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold"
                >
                  {savingCert ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin mr-1" /> Saving...
                    </>
                  ) : (
                    "Save & Update Title Certification"
                  )}
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Section 3: Financial & Bank Details */}
      <div className="rounded-lg border border-border bg-card p-3 space-y-2.5 shadow-2xs border-l-4 border-l-amber-600">
        <div className="flex items-center justify-between border-b pb-1.5">
          <h4 className="text-xs font-bold uppercase tracking-wider text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <div className="p-1 rounded bg-amber-100 dark:bg-amber-950 text-amber-700 dark:text-amber-300">
              <IndianRupee className="h-3.5 w-3.5" />
            </div>
            3. Financial & Bank RTGS Details (Q10)
          </h4>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-4 gap-2 text-xs">
          <div className="p-2 rounded border bg-muted/20">
            <span className="text-muted-foreground font-medium block text-[10px]">Bank Name</span>
            <span className="font-bold text-slate-900 dark:text-slate-100 text-xs">{claim.bank_name || "—"}</span>
          </div>
          <div className="p-2 rounded border bg-muted/20">
            <span className="text-muted-foreground font-medium block text-[10px]">Branch Name</span>
            <span className="font-semibold text-slate-900 dark:text-slate-100 text-xs">{claim.bank_branch || "—"}</span>
          </div>
          <div className="p-2 rounded border bg-muted/20">
            <span className="text-muted-foreground font-medium block text-[10px]">Account Number</span>
            <span className="font-mono font-bold text-slate-900 dark:text-slate-100 text-xs">{claim.bank_account_number || "—"}</span>
          </div>
          <div className="p-2 rounded border bg-muted/20">
            <span className="text-muted-foreground font-medium block text-[10px]">IFSC Code</span>
            <span className="font-mono font-bold text-emerald-700 dark:text-emerald-300 text-xs">{claim.bank_ifsc || "—"}</span>
          </div>
        </div>
      </div>

      {/* Section 4: Statutory Declarations */}
      <div className="rounded-lg border border-border bg-card p-3 space-y-2.5 shadow-2xs border-l-4 border-l-purple-600">
        <div className="flex items-center justify-between border-b pb-1.5">
          <h4 className="text-xs font-bold uppercase tracking-wider text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <div className="p-1 rounded bg-purple-100 dark:bg-purple-950 text-purple-700 dark:text-purple-300">
              <FileCheck className="h-3.5 w-3.5" />
            </div>
            4. Statutory Declarations (Questions 9, 11 - 15)
          </h4>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2 text-xs">
          <div className="p-2 rounded border bg-muted/20 flex flex-col justify-between">
            <div className="font-semibold text-slate-800 dark:text-slate-200 text-[11px]">Q9. Prior Compensation Received</div>
            <div className="mt-1 font-bold text-emerald-700 dark:text-emerald-300 text-xs">{claim.prior_compensation_received ? "YES" : "NO"}</div>
            {claim.prior_compensation_details && <p className="text-muted-foreground text-[10px] mt-0.5">{claim.prior_compensation_details}</p>}
          </div>
          <div className="p-2 rounded border bg-muted/20 flex flex-col justify-between">
            <div className="font-semibold text-slate-800 dark:text-slate-200 text-[11px]">Q11. Prior Employment Linked</div>
            <div className="mt-1 font-bold text-emerald-700 dark:text-emerald-300 text-xs">{claim.prior_employment_linked ? "YES" : "NO"}</div>
          </div>
          <div className="p-2 rounded border bg-muted/20 flex flex-col justify-between col-span-1 md:col-span-2 lg:col-span-1 space-y-1">
            <div>
              <div className="font-semibold text-slate-800 dark:text-slate-200 text-[11px]">Q12. Free from Disputes</div>
              <div className="mt-1 font-bold text-emerald-700 dark:text-emerald-300 text-xs">{claim.is_free_from_disputes !== false ? "YES" : "NO"}</div>
              {claim.dispute_details && (
                <div className="mt-1 bg-background/80 p-1.5 rounded border text-[11px] text-slate-800 dark:text-slate-200">
                  <span className="font-semibold text-muted-foreground block text-[10px]">Case / Dispute Details:</span>
                  <span className="mt-0.5 block">{claim.dispute_details}</span>
                </div>
              )}
            </div>
            {claim.dispute_doc_id && (
              <div className="mt-1 pt-1.5 border-t flex items-center justify-between gap-1">
                <div className="truncate">
                  <span className="text-[10px] font-bold text-emerald-800 dark:text-emerald-300 block truncate">
                    {claim.dispute_doc_type || "Clearance Doc"}
                  </span>
                  <span className="text-[9px] font-mono text-muted-foreground block truncate">
                    ID: {claim.dispute_doc_id}
                  </span>
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => window.open(`/api/files/${claim.dispute_doc_id}/download`, "_blank")}
                  className="h-6 px-2 text-[10px] gap-1 border-emerald-600 text-emerald-700 hover:bg-emerald-50 font-semibold cursor-pointer shrink-0"
                >
                  <Eye className="h-3 w-3" /> View
                </Button>
              </div>
            )}
          </div>
          <div className="p-2 rounded border bg-muted/20 flex flex-col justify-between">
            <div className="font-semibold text-slate-800 dark:text-slate-200 text-[11px]">Q13. Free from Encumbrances</div>
            <div className="mt-1 font-bold text-emerald-700 dark:text-emerald-300 text-xs">{claim.is_free_from_encumbrances !== false ? "YES" : "NO"}</div>
          </div>
          <div className="p-2 rounded border bg-muted/20 flex flex-col justify-between">
            <div className="font-semibold text-slate-800 dark:text-slate-200 text-[11px]">Q14. Peaceful Possession Handover</div>
            <div className="mt-1 font-bold text-emerald-700 dark:text-emerald-300 text-xs">{claim.can_handover_possession !== false ? "YES" : "NO"}</div>
          </div>
          <div className="p-2 rounded border bg-muted/20 flex flex-col justify-between">
            <div className="font-semibold text-slate-800 dark:text-slate-200 text-[11px]">Q15. Opted Monetary Compensation</div>
            <div className="mt-1 font-bold text-emerald-700 dark:text-emerald-300 text-xs">{claim.opted_monetary_in_lieu_of_employment ? "YES" : "NO"}</div>
          </div>
        </div>
      </div>

      {/* Section 5: Submitted Proof Documents */}
      <div className="rounded-lg border border-border bg-card p-3 space-y-2.5 shadow-2xs border-l-4 border-l-rose-600">
        <div className="flex items-center justify-between border-b pb-1.5">
          <h4 className="text-xs font-bold uppercase tracking-wider text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <div className="p-1 rounded bg-rose-100 dark:bg-rose-950 text-rose-700 dark:text-rose-300">
              <Paperclip className="h-3.5 w-3.5" />
            </div>
            5. Submitted Proof Documents (Read-Only File Viewer)
          </h4>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2 text-xs">
          {[
            { label: "Passport Size Photo", docId: claim.photo_doc_id },
            { label: "Magistrate Affidavit", docId: claim.magistrate_affidavit_doc_id },
            { label: "Bank Passbook / Cheque", docId: claim.passbook_doc_id },
            { label: "Title Deed / Parcha", docId: claim.title_deed_doc_id },
            ...(claim.dispute_doc_id
              ? [{ label: `Q12 Legal Doc (${claim.dispute_doc_type || "Clearance"})`, docId: claim.dispute_doc_id }]
              : []),
            { label: "Signed Form-I Copy", docId: claim.signed_form_i_doc_id },
          ].map((item, idx) => (
            <div
              key={idx}
              className="p-2.5 rounded-lg border bg-muted/20 shadow-2xs flex flex-col justify-between gap-2"
            >
              <div>
                <span className="font-bold text-slate-900 dark:text-slate-100 block text-xs truncate">
                  {item.label}
                </span>
                <span className="text-[10px] font-mono text-muted-foreground block truncate mt-0.5">
                  {item.docId ? `ID: ${item.docId}` : "Not Uploaded"}
                </span>
              </div>
              {item.docId ? (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    window.open(`/api/files/${item.docId}/download`, "_blank")
                  }
                  className="h-7 text-[11px] gap-1 border-emerald-600 text-emerald-700 hover:bg-emerald-50 font-semibold w-full cursor-pointer"
                >
                  <Eye className="h-3.5 w-3.5" /> View / Download
                </Button>
              ) : (
                <Badge
                  variant="outline"
                  className="text-[10px] text-slate-400 border-slate-300 w-fit"
                >
                  Missing File
                </Badge>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* Section 6: Overall ECL Claim Final Approval */}
      <div className="rounded-lg border border-border bg-card p-3.5 space-y-3 shadow-2xs border-l-4 border-l-emerald-600">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <div className="p-1 rounded bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300">
                <ShieldCheck className="h-4 w-4" />
              </div>
              6. Overall Form-I Claim Approval & Legal Finalization
            </h4>
            <p className="text-xs text-muted-foreground mt-1">
              {claimApproved
                ? `Form-I Claim Code ${claim.claim_code} is APPROVED and legally finalized.`
                : allPlotsApproved
                  ? `All ${rawPlotsList.length} plot(s) have been verified & Title-Certified. Click below to approve the entire claim.`
                  : `Currently ${approvedCount} of ${rawPlotsList.length} plot(s) are Title-Approved. Approve all plots to unlock overall claim approval.`}
            </p>
          </div>

          <div className="flex items-center gap-3">
            {claimApproved ? (
              <div className="flex items-center gap-2">
                <Badge variant="outline" className="bg-emerald-100 text-emerald-950 border-emerald-300 font-bold px-3 py-1.5 text-xs gap-1.5 shadow-2xs">
                  <CheckCircle2 className="h-4 w-4 text-emerald-600" /> Form-I Claim Approved
                </Badge>
              </div>
            ) : allPlotsApproved ? (
              <Button
                onClick={handleApproveEntireClaim}
                disabled={approvingClaim}
                className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs gap-2 px-4 py-2 shadow-2xs cursor-pointer"
              >
                {approvingClaim ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" /> Approving Claim...
                  </>
                ) : (
                  <>
                    <CheckCircle2 className="h-4 w-4" /> Approve & Finalize Form-I Claim
                  </>
                )}
              </Button>
            ) : (
              <Badge variant="outline" className="bg-amber-50 text-amber-900 border-amber-300 font-semibold px-3 py-1 text-xs gap-1">
                <Clock className="h-3.5 w-3.5 text-amber-600 animate-pulse" /> Pending All Plot Title Certifications ({approvedCount}/{rawPlotsList.length})
              </Badge>
            )}
          </div>
        </div>
      </div>

      {/* Document Engine Workspace Modal inside ECL View */}
      <DocumentWorkspaceModal
        isOpen={isWorkspaceOpen}
        onOpenChange={setIsWorkspaceOpen}
        templateCode={workspaceTemplateCode}
        businessId={claim.id}
      />
    </div>
  );
}
