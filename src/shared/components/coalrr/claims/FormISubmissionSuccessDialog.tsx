"use client";

import * as React from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/shared/components/ui/dialog";
import { Button } from "@/shared/components/ui/button";
import { Badge } from "@/shared/components/ui/badge";
import { ClaimStatusBadge } from "./ClaimStatusBadge";
import type { Claim } from "./ClaimTypes";
import { formatFixedNumber } from "@/lib/utils/formatters";
import { useAppTranslation } from "@/localization/hooks/useAppTranslation";
import { toast } from "sonner";
import {
  CheckCircle2,
  UploadCloud,
  Copy,
  Check,
  FileText,
  PenTool,
  ArrowRight,
  ShieldCheck,
  Sparkles,
  Download,
} from "lucide-react";

export interface FormISubmissionSuccessDialogProps {
  claim: Claim | null;
  open?: boolean;
  onClose: () => void;
  onProceedToUpload: (claim: Claim) => void;
}

export function FormISubmissionSuccessDialog({
  claim,
  open,
  onClose,
  onProceedToUpload,
}: FormISubmissionSuccessDialogProps) {
  const t = useAppTranslation("form_i_claim");
  const [copied, setCopied] = React.useState(false);

  const isOpen = open !== undefined ? open : Boolean(claim);

  if (!claim) return null;

  const handleCopyCode = async (e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      await navigator.clipboard.writeText(claim.claim_code);
      setCopied(true);
      toast.success(t("success_dialog.code_copied", "Claim Code copied to clipboard!"));
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.info(claim.claim_code);
    }
  };

  const handleDownloadAcknowledgment = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!claim?.id) return;
    window.open(`/api/claims/${encodeURIComponent(claim.id)}/acknowledgment`, '_blank', 'noopener,noreferrer');
  };

  return (
    <Dialog open={isOpen} onOpenChange={(val) => !val && onClose()}>
      <DialogContent
        className="max-w-lg p-0 overflow-hidden bg-white dark:bg-slate-900 border border-emerald-200/80 dark:border-emerald-900/60 shadow-2xl rounded-2xl"
        showCloseButton={true}
      >
        {/* Top Decorative Header Banner */}
        <div className="relative bg-gradient-to-br from-emerald-600 via-teal-600 to-emerald-700 px-6 pt-7 pb-6 text-white text-center">
          <div className="absolute -top-12 -right-12 w-32 h-32 rounded-full bg-white/10 blur-xl pointer-events-none" />
          <div className="absolute -bottom-8 -left-8 w-24 h-24 rounded-full bg-emerald-400/20 blur-lg pointer-events-none" />

          {/* Icon Badge */}
          <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-white/20 backdrop-blur-md border border-white/30 shadow-lg text-white">
            <CheckCircle2 className="h-8 w-8 stroke-[2.2]" />
          </div>

          <DialogHeader className="space-y-1">
            <div className="inline-flex items-center gap-1.5 self-center rounded-full bg-white/15 px-3 py-0.5 text-[11px] font-semibold text-emerald-100 border border-white/20 backdrop-blur-xs mx-auto mb-1">
              <Sparkles className="h-3 w-3 text-amber-300" />
              <span>{t("success_dialog.badge", "CBA Act 1957 Statutory Claim")}</span>
            </div>

            <DialogTitle className="text-xl sm:text-2xl font-extrabold tracking-tight text-white text-center">
              {t("success_dialog.title", "Form 1 Submitted Successfully!")}
            </DialogTitle>

            <DialogDescription className="text-xs sm:text-sm text-emerald-100/90 max-w-sm mx-auto text-center font-normal">
              {t(
                "success_dialog.desc",
                "Your Form-I application has been officially recorded in the COALRR statutory claims repository."
              )}
            </DialogDescription>
          </DialogHeader>
        </div>

        {/* Modal Body */}
        <div className="p-5 sm:p-6 space-y-4">
          {/* Claim Summary Card */}
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 p-4 space-y-3">
            <div className="flex items-center justify-between gap-2 border-b border-slate-200/80 dark:border-slate-800 pb-2.5">
              <div>
                <span className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground block">
                  {t("success_dialog.claim_ref", "Official Claim Reference")}
                </span>
                <div className="flex items-center gap-2 mt-0.5">
                  <code className="font-mono text-base font-extrabold text-emerald-700 dark:text-emerald-400 tracking-wide">
                    {claim.claim_code}
                  </code>
                  <button
                    type="button"
                    onClick={handleCopyCode}
                    className="p-1 rounded-md text-slate-500 hover:text-emerald-600 hover:bg-emerald-50 dark:hover:bg-slate-800 transition-colors"
                    title={t("success_dialog.copy_tooltip", "Copy Claim Code")}
                  >
                    {copied ? (
                      <Check className="h-3.5 w-3.5 text-emerald-600" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                  </button>
                </div>
              </div>

              <ClaimStatusBadge claim={claim} />
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs">
              <div>
                <span className="text-[11px] text-muted-foreground block font-medium">
                  {t("success_dialog.claimant", "Land Loser (Applicant)")}
                </span>
                <span className="font-semibold text-slate-900 dark:text-slate-100 truncate block mt-0.5">
                  {claim.claimant_name || "Citizen Landowner"}
                </span>
              </div>

              <div>
                <span className="text-[11px] text-muted-foreground block font-medium">
                  {t("success_dialog.share_area", "Claimed Share Area")}
                </span>
                <span className="font-semibold text-slate-900 dark:text-slate-100 font-mono block mt-0.5">
                  {claim.own_share_acres
                    ? `${formatFixedNumber(claim.own_share_acres, 4)} Acres`
                    : "Recorded Area"}
                </span>
              </div>
            </div>
          </div>

          {/* Next Steps Guidance Banner */}
          <div className="rounded-xl border border-blue-200/80 dark:border-blue-900/50 bg-gradient-to-br from-blue-50/80 via-indigo-50/40 to-blue-50/60 dark:from-blue-950/30 dark:via-indigo-950/20 dark:to-blue-950/30 p-3.5 space-y-2">
            <div className="flex items-center gap-2 text-xs font-bold text-blue-900 dark:text-blue-200">
              <ShieldCheck className="h-4 w-4 text-blue-600 dark:text-blue-400 shrink-0" />
              <span>{t("success_dialog.next_steps_title", "Next Step: Statutory Document & Signed Copy Upload")}</span>
            </div>

            <p className="text-[11px] text-blue-800/90 dark:text-blue-300 leading-relaxed">
              {t(
                "success_dialog.next_steps_desc",
                "Proceed to the Form-I Upload Workspace to generate/download your pre-filled Form-I document, affix physical signature, and upload the signed scan."
              )}
            </p>

            <div className="grid grid-cols-3 gap-1.5 pt-1 text-[10px]">
              <div className="bg-white/80 dark:bg-slate-900/60 p-2 rounded-lg border border-blue-100 dark:border-blue-900 text-center">
                <span className="font-bold text-blue-700 dark:text-blue-300 block">1. Download</span>
                <span className="text-muted-foreground text-[9px]">Generated Form-I</span>
              </div>
              <div className="bg-white/80 dark:bg-slate-900/60 p-2 rounded-lg border border-blue-100 dark:border-blue-900 text-center">
                <span className="font-bold text-blue-700 dark:text-blue-300 block">2. Sign</span>
                <span className="text-muted-foreground text-[9px]">Physical copy</span>
              </div>
              <div className="bg-white/80 dark:bg-slate-900/60 p-2 rounded-lg border border-blue-100 dark:border-blue-900 text-center">
                <span className="font-bold text-blue-700 dark:text-blue-300 block">3. Upload</span>
                <span className="text-muted-foreground text-[9px]">Signed PDF / Scan</span>
              </div>
            </div>
          </div>

          {/* Action Buttons */}
          <div className="space-y-2 pt-1">
            <Button
              type="button"
              variant="outline"
              onClick={handleDownloadAcknowledgment}
              className="w-full h-9 text-xs font-semibold border-emerald-300 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 gap-2 cursor-pointer shadow-xs"
            >
              <FileText className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
              <span>{t("success_dialog.btn_download_ack", "Download Acknowledgment Receipt (PDF)")}</span>
            </Button>

            <Button
              type="button"
              onClick={() => onProceedToUpload(claim)}
              className="w-full h-10 text-xs sm:text-sm font-bold bg-emerald-600 hover:bg-emerald-700 text-white shadow-md gap-2 cursor-pointer transition-all"
            >
              <UploadCloud className="h-4 w-4" />
              <span>{t("success_dialog.btn_proceed", "Open Form-I Upload Workspace")}</span>
              <ArrowRight className="h-4 w-4 ml-auto" />
            </Button>

            <Button
              type="button"
              variant="outline"
              onClick={onClose}
              className="w-full h-9 text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              {t("success_dialog.btn_dashboard", "Go to Dashboard (Upload Later)")}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
