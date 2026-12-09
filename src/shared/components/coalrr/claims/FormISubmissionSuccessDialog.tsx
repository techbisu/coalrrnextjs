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
  ArrowRight,
  ShieldCheck,
  Sparkles,
  Loader2,
} from "lucide-react";

/**
 * Props for {@link FormISubmissionSuccessDialog}.
 *
 * @remarks
 * Shared between the citizen portal (`isCitizenPortal={true}`) and authorized
 * counter-assisted intake (`isCitizenPortal={false}`). Uses safe claim ID URL
 * encoding and visible error feedback for acknowledgment downloads.
 */
export interface FormISubmissionSuccessDialogProps {
  claim: Claim | null;
  open?: boolean;
  onClose: () => void;
  onProceedToUpload: (claim: Claim) => void;
  /** Marks whether the dialog is rendered inside the public citizen portal (`/citizen`). */
  isCitizenPortal?: boolean;
  /** Optional override handler for downloading the statutory acknowledgment receipt. */
  onDownloadAcknowledgment?: (claim: Claim) => Promise<void> | void;
}

/**
 * Displays statutory confirmation after Form-I submission with safe acknowledgment
 * PDF download and transition into the signed Form-I upload workspace.
 */
export function FormISubmissionSuccessDialog({
  claim,
  open,
  onClose,
  onProceedToUpload,
  isCitizenPortal = false,
  onDownloadAcknowledgment,
}: FormISubmissionSuccessDialogProps) {
  const t = useAppTranslation("form_i_claim");
  const [copied, setCopied] = React.useState(false);
  const [isDownloadingAck, setIsDownloadingAck] = React.useState(false);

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

  const handleDownloadAcknowledgment = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!claim?.id) {
      toast.error(
        t(
          "success_dialog.ack_missing_id",
          "Unable to download acknowledgment: claim identifier is missing."
        )
      );
      return;
    }

    try {
      setIsDownloadingAck(true);
      if (onDownloadAcknowledgment) {
        await onDownloadAcknowledgment(claim);
        return;
      }

      const url = `/api/claims/${encodeURIComponent(claim.id)}/acknowledgment`;
      const res = await fetch(url);
      if (!res.ok) {
        const errBody = await res.json().catch(() => ({}));
        throw new Error(
          errBody?.error ||
            errBody?.message ||
            `Failed to download acknowledgment receipt (${res.status})`
        );
      }

      const blob = await res.blob();
      const objectUrl = window.URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = objectUrl;
      anchor.download = `Claim_Acknowledgment_${claim.claim_code || claim.id}.pdf`;
      document.body.appendChild(anchor);
      anchor.click();
      document.body.removeChild(anchor);
      window.URL.revokeObjectURL(objectUrl);
    } catch (err: any) {
      toast.error(
        err?.message ||
          t(
            "success_dialog.ack_download_failed",
            "Failed to download acknowledgment receipt. Please try again."
          )
      );
    } finally {
      setIsDownloadingAck(false);
    }
  };

  return (
    <Dialog open={isOpen} onOpenChange={(val) => !val && onClose()}>
      <DialogContent
        className="max-w-lg max-h-[90vh] overflow-y-auto overflow-x-hidden p-0 bg-white dark:bg-muted-900 border border-success-200/80 dark:border-success-900/60 shadow-2xl rounded-2xl"
        showCloseButton={true}
      >
        {/* Top Decorative Header Banner */}
        <div className="relative bg-gradient-to-br from-success-700 via-success-600 to-success-700 px-6 pt-7 pb-6 text-white text-center">
          <div className="absolute -top-12 -right-12 w-32 h-32 rounded-full bg-white/10 blur-xl pointer-events-none" />
          <div className="absolute -bottom-8 -left-8 w-24 h-24 rounded-full bg-success-400/20 blur-lg pointer-events-none" />

          {/* Icon Badge */}
          <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-white/20 backdrop-blur-md border border-white/30 shadow-lg text-white">
            <CheckCircle2 className="h-8 w-8 stroke-[2.2]" />
          </div>

          <DialogHeader className="space-y-1">
            <div className="inline-flex items-center gap-1.5 self-center rounded-full bg-white/15 px-3 py-0.5 text-xs font-semibold text-success-100 border border-white/20 backdrop-blur-xs mx-auto mb-1">
              <Sparkles className="h-3 w-3 text-warning-300" />
              <span>{t("success_dialog.badge", "CBA Act 1957 Statutory Claim")}</span>
            </div>

            <DialogTitle className="text-xl sm:text-2xl font-extrabold tracking-tight text-white text-center">
              {t("success_dialog.title", "Form 1 Submitted Successfully!")}
            </DialogTitle>

            <DialogDescription className="text-xs sm:text-sm text-success-100/90 max-w-sm mx-auto text-center font-normal">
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
          <div className="rounded-xl border border-muted-200 dark:border-muted-800 bg-muted-50/70 dark:bg-muted-950/50 p-4 space-y-3">
            <div className="flex items-center justify-between gap-2 border-b border-muted-200/80 dark:border-muted-800 pb-2.5">
              <div>
                <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground block">
                  {t("success_dialog.claim_ref", "Official Claim Reference")}
                </span>
                <div className="flex items-center gap-2 mt-0.5">
                  <code className="font-mono text-base font-extrabold text-success-700 dark:text-success-400 tracking-wide">
                    {claim.claim_code}
                  </code>
                  <button
                    type="button"
                    onClick={handleCopyCode}
                    className="p-1 rounded-md text-muted-500 hover:text-success-600 hover:bg-success-50 dark:hover:bg-muted-800 transition-colors"
                    title={t("success_dialog.copy_tooltip", "Copy Claim Code")}
                  >
                    {copied ? (
                      <Check className="h-3.5 w-3.5 text-success-600" />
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
                <span className="text-xs text-muted-foreground block font-medium">
                  {t("success_dialog.claimant", "Land Loser (Applicant)")}
                </span>
                <span className="font-semibold text-muted-900 dark:text-muted-100 truncate block mt-0.5">
                  {claim.claimant_name || "Citizen Landowner"}
                </span>
              </div>

              <div>
                <span className="text-xs text-muted-foreground block font-medium">
                  {t("success_dialog.share_area", "Claimed Share Area")}
                </span>
                <span className="font-semibold text-muted-900 dark:text-muted-100 font-mono block mt-0.5">
                  {claim.own_share_acres
                    ? `${formatFixedNumber(claim.own_share_acres, 4)} Acres`
                    : "Recorded Area"}
                </span>
              </div>
            </div>
          </div>

          {/* Next Steps Guidance Banner */}
          <div className="rounded-xl border border-info-200/80 dark:border-info-900/50 bg-gradient-to-br from-info-soft/80 via-info-soft/40 to-info-soft/60 dark:from-info-strong/30 dark:via-info-strong/20 dark:to-info-strong/30 p-3.5 space-y-2">
            <div className="flex items-center gap-2 text-xs font-bold text-info-900 dark:text-info-200">
              <ShieldCheck className="h-4 w-4 text-info-600 dark:text-info-400 shrink-0" />
              <span>{t("success_dialog.next_steps_title", "Next Step: Statutory Document & Signed Copy Upload")}</span>
            </div>

            <p className="text-xs text-info-800/90 dark:text-info-300 leading-relaxed">
              {t(
                "success_dialog.next_steps_desc",
                "Proceed to the Form-I Upload Workspace to generate/download your pre-filled Form-I document, affix physical signature, and upload the signed scan."
              )}
            </p>

            <div className="grid grid-cols-3 gap-1.5 pt-1 text-xs">
              <div className="bg-white/80 dark:bg-muted-900/60 p-2 rounded-lg border border-info-100 dark:border-info-900 text-center">
                <span className="font-bold text-info-700 dark:text-info-300 block">1. Download</span>
                <span className="text-muted-foreground text-xs">Generated Form-I</span>
              </div>
              <div className="bg-white/80 dark:bg-muted-900/60 p-2 rounded-lg border border-info-100 dark:border-info-900 text-center">
                <span className="font-bold text-info-700 dark:text-info-300 block">2. Sign</span>
                <span className="text-muted-foreground text-xs">Physical copy</span>
              </div>
              <div className="bg-white/80 dark:bg-muted-900/60 p-2 rounded-lg border border-info-100 dark:border-info-900 text-center">
                <span className="font-bold text-info-700 dark:text-info-300 block">3. Upload</span>
                <span className="text-muted-foreground text-xs">Signed PDF / Scan</span>
              </div>
            </div>
          </div>

          {/* Action Buttons */}
          <div className="space-y-2 pt-1">
            <Button
              type="button"
              variant="outline"
              disabled={isDownloadingAck}
              onClick={handleDownloadAcknowledgment}
              className="w-full h-9 text-xs font-semibold border-success-300 dark:border-success-800 text-success-800 dark:text-success-200 hover:bg-success-50 dark:hover:bg-success-950/40 gap-2 cursor-pointer shadow-xs"
            >
              {isDownloadingAck ? (
                <Loader2 className="h-4 w-4 animate-spin text-success-600 dark:text-success-400" />
              ) : (
                <FileText className="h-4 w-4 text-success-600 dark:text-success-400" />
              )}
              <span>{t("success_dialog.btn_download_ack", "Download Acknowledgment Receipt (PDF)")}</span>
            </Button>

            <Button
              type="button"
              onClick={() => onProceedToUpload(claim)}
              className="w-full min-h-10 h-auto py-2.5 text-xs sm:text-sm font-bold bg-success-600 hover:bg-success-700 text-white shadow-md gap-2 cursor-pointer transition-all"
            >
              <UploadCloud className="h-4 w-4" />
              <span>{t("success_dialog.btn_proceed", "Open Form-I Upload Workspace")}</span>
              <ArrowRight className="h-4 w-4 ml-auto" />
            </Button>

            <Button
              type="button"
              variant="outline"
              onClick={onClose}
              className="w-full h-9 text-xs font-semibold text-muted-700 dark:text-muted-300 hover:bg-muted-100 dark:hover:bg-muted-800 cursor-pointer"
            >
              {isCitizenPortal
                ? t("success_dialog.btn_citizen_dashboard", "Return to Citizen Dashboard (Upload Later)")
                : t("success_dialog.btn_dashboard", "Go to Dashboard (Upload Later)")}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
