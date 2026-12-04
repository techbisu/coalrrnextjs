"use client";

import * as React from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/shared/components/ui/dialog";
import { Button } from "@/shared/components/ui/button";
import { Badge } from "@/shared/components/ui/badge";
import { formatFixedNumber } from "@/lib/utils/formatters";
import { useAppTranslation } from "@/localization/hooks/useAppTranslation";
import { toast } from "sonner";
import {
  CheckCircle2,
  UploadCloud,
  Copy,
  Check,
  FileText,
  FileCheck2,
  ArrowRight,
  ShieldCheck,
  Sparkles,
  Download,
  Printer,
  PenTool,
  Building2,
  User,
  Scale,
} from "lucide-react";

export interface NomineeSubmissionSuccessDialogProps {
  open: boolean;
  onClose: () => void;
  application: {
    application_id: string;
    application_code: string;
    nominee_name: string;
    pooled_acreage?: number | string;
    project_name?: string;
    state?: string;
    pool_id?: string;
  } | null;
  onProceedToUpload: (application: any) => void;
}

export function NomineeSubmissionSuccessDialog({
  open,
  onClose,
  application,
  onProceedToUpload,
}: NomineeSubmissionSuccessDialogProps) {
  const t = useAppTranslation("employment");
  const [copied, setCopied] = React.useState(false);

  if (!application) return null;

  const handleCopyCode = async (e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      await navigator.clipboard.writeText(application.application_code);
      setCopied(true);
      toast.success(
        t(
          "success_dialog.code_copied",
          "Application Reference Code copied to clipboard!"
        )
      );
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.info(application.application_code);
    }
  };

  const handleDownloadDoc = (type: "form-v" | "form-vi") => {
    const targetId = application.pool_id || application.application_id || "";
    if (!targetId) {
      toast.error(
        t(
          "success_dialog.missing_target",
          "Cannot download: Missing pool or application ID"
        )
      );
      return;
    }
    const url = `/api/employment/documents/download-${type}?pool_id=${encodeURIComponent(
      targetId
    )}`;
    window.open(url, "_blank");
  };

  const handleDownloadAcknowledgment = () => {
    const targetId = application.application_id || application.pool_id || "";
    if (!targetId) {
      toast.error(
        t(
          "success_dialog.missing_target",
          "Cannot download: Missing pool or application ID"
        )
      );
      return;
    }
    const url = `/api/employment/documents/download-acknowledgment?application_id=${encodeURIComponent(
      targetId
    )}&pool_id=${encodeURIComponent(application.pool_id || '')}`;
    window.open(url, "_blank");
  };

  return (
    <Dialog open={open} onOpenChange={(val) => !val && onClose()}>
      <DialogContent
        className="max-w-xl p-0 max-h-[90vh] overflow-y-auto bg-white dark:bg-muted-900 border border-brand-soft-ring/80 dark:border-brand-foreground-strong/60 shadow-2xl rounded-2xl"
        showCloseButton={true}
      >
        {/* Top Decorative Header Banner */}
        <div className="relative bg-gradient-to-br from-brand via-brand-foreground-strong to-brand-foreground-strong px-6 pt-7 pb-6 text-white text-center overflow-hidden">
          <div className="absolute -top-12 -right-12 w-32 h-32 rounded-full bg-white/10 blur-xl pointer-events-none" />
          <div className="absolute -bottom-8 -left-8 w-24 h-24 rounded-full bg-brand/20 blur-lg pointer-events-none" />

          {/* Hero Icon Badge */}
          <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-white/20 backdrop-blur-md border border-white/30 shadow-lg text-white">
            <CheckCircle2 className="h-8 w-8 stroke-[2.2]" />
          </div>

          <DialogHeader className="space-y-1">
            <div className="inline-flex items-center gap-1.5 self-center rounded-full bg-white/15 px-3 py-0.5 text-xs font-semibold text-brand-soft border border-white/20 backdrop-blur-xs mx-auto mb-1">
              <Sparkles className="h-3 w-3 text-warning-300" />
              <span>
                {t(
                  "success_dialog.statutory_badge",
                  "Coal India R&R Policy 2012 §164.04 (Form-V & Form-VI Intake)"
                )}
              </span>
            </div>

            <DialogTitle className="text-xl sm:text-2xl font-extrabold tracking-tight text-white text-center">
              {t(
                "success_dialog.title",
                "Form-V Employment Application Submitted!"
              )}
            </DialogTitle>

            <DialogDescription className="text-xs sm:text-sm text-brand-soft/90 max-w-md mx-auto text-center font-normal">
              {t(
                "success_dialog.desc",
                "Your application has been officially recorded in the ECL Land Loser Employment repository."
              )}
            </DialogDescription>
          </DialogHeader>
        </div>

        {/* Modal Body */}
        <div className="p-5 sm:p-6 space-y-4">
          {/* Application Reference Card */}
          <div className="rounded-xl border border-muted-200 dark:border-muted-800 bg-muted-50/70 dark:bg-muted-950/50 p-4 space-y-3">
            <div className="flex items-center justify-between gap-2 border-b border-muted-200/80 dark:border-muted-800 pb-2.5">
              <div>
                <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground block">
                  {t(
                    "success_dialog.app_ref",
                    "Official Application Reference"
                  )}
                </span>
                <div className="flex items-center gap-2 mt-0.5">
                  <code className="font-mono text-base font-extrabold text-brand-foreground-strong dark:text-brand tracking-wide">
                    {application.application_code}
                  </code>
                  <button
                    type="button"
                    onClick={handleCopyCode}
                    className="p-1 rounded-md text-muted-500 hover:text-brand hover:bg-brand-soft dark:hover:bg-muted-800 transition-colors cursor-pointer"
                    title={t("success_dialog.copy_tooltip", "Copy Application Code")}
                  >
                    {copied ? (
                      <Check className="h-3.5 w-3.5 text-brand" />
                    ) : (
                      <Copy className="h-3.5 w-3.5" />
                    )}
                  </button>
                </div>
              </div>

              <Badge
                variant="outline"
                className="bg-brand-soft dark:bg-brand-foreground-strong/60 text-brand-foreground-strong dark:text-brand-soft border-brand-soft-ring dark:border-brand-foreground-strong font-bold px-2.5 py-0.5 text-xs gap-1 uppercase"
              >
                <CheckCircle2 className="h-3.5 w-3.5 text-brand dark:text-brand-foreground-strong" />
                <span>
                  {t(
                    `state.${application.state || "SUBMITTED"}`,
                    application.state || "SUBMITTED"
                  )}
                </span>
              </Badge>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              <div>
                <span className="text-xs text-muted-foreground block font-medium flex items-center gap-1">
                  <User className="h-3 w-3" />
                  {t("success_dialog.candidate_name", "Nominee Candidate")}
                </span>
                <span className="font-semibold text-muted-900 dark:text-muted-100 truncate block mt-0.5">
                  {application.nominee_name || t("common.candidate", "Nominee Candidate")}
                </span>
              </div>

              <div>
                <span className="text-xs text-muted-foreground block font-medium flex items-center gap-1">
                  <Building2 className="h-3 w-3" />
                  {t("success_dialog.colliery_project", "Colliery Project")}
                </span>
                <span className="font-semibold text-muted-900 dark:text-muted-100 truncate block mt-0.5">
                  {application.project_name || t("success_dialog.default_project", "ECL Project Area")}
                </span>
              </div>

              <div>
                <span className="text-xs text-muted-foreground block font-medium flex items-center gap-1">
                  <Scale className="h-3 w-3" />
                  {t("success_dialog.pooled_acreage", "Pooled Acreage")}
                </span>
                <span className="font-semibold text-muted-900 dark:text-muted-100 font-mono block mt-0.5">
                  {application.pooled_acreage !== undefined && application.pooled_acreage !== null
                    ? `${formatFixedNumber(Number(application.pooled_acreage), 4)} Acres`
                    : t("success_dialog.threshold_met", "Threshold Met")}
                </span>
              </div>
            </div>
          </div>

          {/* 4-Step Statutory Action Guide */}
          <div className="rounded-xl border border-info-200/80 dark:border-info-900/50 bg-gradient-to-br from-info-soft/80 via-brand-soft/40 to-info-soft/60 dark:from-info-strong/30 dark:via-brand-foreground-strong/20 dark:to-info-strong/30 p-3.5 space-y-2.5">
            <div className="flex items-center gap-2 text-xs font-bold text-info-950 dark:text-info-200">
              <ShieldCheck className="h-4 w-4 text-info-600 dark:text-info-400 shrink-0" />
              <span>
                {t(
                  "success_dialog.action_guide_title",
                  "4-Step Statutory Execution Guide (Mandatory Action Required)"
                )}
              </span>
            </div>

            <p className="text-xs text-info-900/90 dark:text-info-300 leading-relaxed">
              {t(
                "success_dialog.action_guide_desc",
                "Under ECL employment intake norms, download your pre-filled statutory forms, execute physical wet-ink signatures along with two permanent ECL employee witnesses, and upload scanned copies."
              )}
            </p>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1 text-xs">
              <div className="bg-white/90 dark:bg-muted-900/70 p-2.5 rounded-lg border border-info-100 dark:border-info-900/60 text-center flex flex-col justify-between space-y-1">
                <div className="flex items-center justify-center text-info-600 dark:text-info-400">
                  <Download className="h-4 w-4" />
                </div>
                <div>
                  <span className="font-bold text-info-900 dark:text-info-200 block">
                    {t("success_dialog.step1_title", "1. Download")}
                  </span>
                  <span className="text-muted-foreground text-xs line-clamp-2">
                    {t(
                      "success_dialog.step1_desc",
                      "Pre-filled Form-V & Form-VI (PDF via DocxEngine)"
                    )}
                  </span>
                </div>
              </div>

              <div className="bg-white/90 dark:bg-muted-900/70 p-2.5 rounded-lg border border-info-100 dark:border-info-900/60 text-center flex flex-col justify-between space-y-1">
                <div className="flex items-center justify-center text-info-600 dark:text-info-400">
                  <Printer className="h-4 w-4" />
                </div>
                <div>
                  <span className="font-bold text-info-900 dark:text-info-200 block">
                    {t("success_dialog.step2_title", "2. Print")}
                  </span>
                  <span className="text-muted-foreground text-xs line-clamp-2">
                    {t("success_dialog.step2_desc", "Print on legal bond paper")}
                  </span>
                </div>
              </div>

              <div className="bg-white/90 dark:bg-muted-900/70 p-2.5 rounded-lg border border-info-100 dark:border-info-900/60 text-center flex flex-col justify-between space-y-1">
                <div className="flex items-center justify-center text-info-600 dark:text-info-400">
                  <PenTool className="h-4 w-4" />
                </div>
                <div>
                  <span className="font-bold text-info-900 dark:text-info-200 block">
                    {t("success_dialog.step3_title", "3. Wet-Ink Sign")}
                  </span>
                  <span className="text-muted-foreground text-xs line-clamp-2">
                    {t(
                      "success_dialog.step3_desc",
                      "Candidate sign + 2 ECL witnesses (with UM & stamp)"
                    )}
                  </span>
                </div>
              </div>

              <div className="bg-white/90 dark:bg-muted-900/70 p-2.5 rounded-lg border border-info-100 dark:border-info-900/60 text-center flex flex-col justify-between space-y-1">
                <div className="flex items-center justify-center text-info-600 dark:text-info-400">
                  <UploadCloud className="h-4 w-4" />
                </div>
                <div>
                  <span className="font-bold text-info-900 dark:text-info-200 block">
                    {t("success_dialog.step4_title", "4. Upload")}
                  </span>
                  <span className="text-muted-foreground text-xs line-clamp-2">
                    {t(
                      "success_dialog.step4_desc",
                      "Upload signed scans in Document Center"
                    )}
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Official Acknowledgment Receipt */}
          <Button
            type="button"
            variant="outline"
            onClick={handleDownloadAcknowledgment}
            className="w-full h-9 text-xs font-semibold border-brand-soft-ring dark:border-brand-foreground-strong text-brand-foreground-strong dark:text-brand-soft hover:bg-brand-soft dark:hover:bg-brand-foreground-strong/40 gap-2 cursor-pointer shadow-xs mb-1"
          >
            <FileText className="h-4 w-4 text-brand dark:text-brand-foreground-strong" />
            <span>{t("success_dialog.btn_download_ack", "Download Acknowledgment Slip (PDF)")}</span>
          </Button>

          {/* Quick PDF Download Buttons */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => handleDownloadDoc("form-v")}
              className="w-full h-9 text-xs font-medium border-brand-soft-ring dark:border-brand-foreground-strong text-brand-foreground-strong dark:text-brand-soft hover:bg-brand-soft dark:hover:bg-brand-foreground-strong/40 gap-1.5 cursor-pointer"
            >
              <FileText className="h-3.5 w-3.5 text-brand" />
              <span>{t("success_dialog.btn_download_form_v", "Download Pre-filled Form-V (PDF)")}</span>
            </Button>

            <Button
              type="button"
              variant="outline"
              onClick={() => handleDownloadDoc("form-vi")}
              className="w-full h-9 text-xs font-medium border-info-200 dark:border-info-800 text-info-900 dark:text-info-200 hover:bg-info-50 dark:hover:bg-info-950/40 gap-1.5 cursor-pointer"
            >
              <FileCheck2 className="h-3.5 w-3.5 text-info-600" />
              <span>{t("success_dialog.btn_download_form_vi", "Download Pre-filled Form-VI (PDF)")}</span>
            </Button>
          </div>

          {/* Primary & Secondary Navigation Actions */}
          <div className="space-y-2 pt-1 border-t border-muted-200/80 dark:border-muted-800">
            <Button
              type="button"
              onClick={() => onProceedToUpload(application)}
              className="w-full h-10 text-xs sm:text-sm font-bold bg-gradient-to-r from-brand via-brand-foreground-strong hover:from-brand-foreground-strong hover:to-brand-foreground-strong text-white shadow-md gap-2 cursor-pointer transition-all"
            >
              <UploadCloud className="h-4 w-4" />
              <span>
                {t(
                  "success_dialog.btn_proceed_upload",
                  "Proceed to Statutory Document Center"
                )}
              </span>
              <ArrowRight className="h-4 w-4 ml-auto" />
            </Button>

            <Button
              type="button"
              variant="ghost"
              onClick={onClose}
              className="w-full h-9 text-xs font-semibold text-muted-700 dark:text-muted-300 hover:bg-muted-100 dark:hover:bg-muted-800 cursor-pointer"
            >
              {t("success_dialog.btn_dashboard", "Go to Dashboard (Upload Later)")}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
