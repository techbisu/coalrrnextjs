import * as React from "react";
import { Badge } from "@/shared/components/ui/badge";
import { CheckCircle2, Clock, AlertCircle, FileCheck } from "lucide-react";
import { useAppTranslation } from "@/localization/hooks/useAppTranslation";
import type { Claim } from "./ClaimTypes";

export function ClaimStatusBadge({
  claim,
  isForm2Generated,
  isForm3Generated,
  paymentStatus,
}: {
  claim: Claim;
  isForm2Generated?: boolean;
  isForm3Generated?: boolean;
  paymentStatus?: {
    disbursement_status?: string | null;
    total_award?: number | null;
  } | null;
}) {
  const t = useAppTranslation("form_i_claim");
  const hasForm3 = isForm3Generated || (claim as any).is_form3_generated || (claim as any).form3_generated;
  const hasForm2 = isForm2Generated || (claim as any).is_form2_generated;
  const isApproved =
    claim.ecl_approval_status === "APPROVED" || claim.state === "APPROVED";
  const isRejected = claim.state === "REJECTED";
  const hasSignedDoc = !!claim.signed_form_i_doc_id;
  const isSubmittedOrApplied = claim.submitted_at || claim.state === "SUBMITTED" || claim.claim_code;

  if (hasForm3) {
    return (
      <Badge
        variant="outline"
        className="bg-brand-soft dark:bg-brand-foreground-strong/60 text-brand-foreground-strong dark:text-brand-soft border-brand-soft-ring dark:border-brand-foreground-strong font-bold px-2.5 py-0.5 text-xs gap-1 shadow-2xs uppercase"
      >
        <CheckCircle2 className="h-3.5 w-3.5 text-brand dark:text-brand-foreground-strong" />
        {t("registry.status_form3", "FORM III GENERATED")}
      </Badge>
    );
  }

  if (hasForm2) {
    return (
      <Badge
        variant="outline"
        className="bg-brand-100 dark:bg-brand-950/60 text-brand-950 dark:text-brand-200 border-brand-300 dark:border-brand-700 font-bold px-2.5 py-0.5 text-xs gap-1 shadow-2xs uppercase"
      >
        <CheckCircle2 className="h-3.5 w-3.5 text-brand-600 dark:text-brand-400" />
        {t("registry.status_form2", "FORM II GENERATED")}
      </Badge>
    );
  }

  if (isApproved) {
    const disbStatus = paymentStatus?.disbursement_status?.toUpperCase();
    if (disbStatus === "PAID") {
      return (
        <Badge
          variant="outline"
          className="bg-brand-soft dark:bg-brand-foreground-strong/60 text-brand-foreground-strong dark:text-brand-soft border-brand-soft-ring dark:border-brand-foreground-strong font-bold px-2.5 py-0.5 text-xs gap-1 shadow-2xs uppercase"
        >
          <CheckCircle2 className="h-3.5 w-3.5 text-brand dark:text-brand-foreground-strong" />
          {t("registry.status_paid", "COMPENSATION PAID")}
        </Badge>
      );
    }
    if (disbStatus === "SETTLED") {
      return (
        <Badge
          variant="outline"
          className="bg-brand-soft/50 dark:bg-brand-foreground-strong/40 text-brand-foreground-strong dark:text-brand-soft border-brand-soft-ring dark:border-brand-foreground-strong font-bold px-2.5 py-0.5 text-xs gap-1 shadow-2xs uppercase"
        >
          <CheckCircle2 className="h-3.5 w-3.5 text-brand dark:text-brand-foreground-strong" />
          {t("registry.status_settled", "PAYMENT SETTLED")}
        </Badge>
      );
    }
    if (disbStatus === "RELEASED") {
      return (
        <Badge
          variant="outline"
          className="bg-info-50 dark:bg-info-950/40 text-info-900 dark:text-info-300 border-info-300 dark:border-info-700 font-semibold px-2.5 py-0.5 text-xs gap-1 shadow-2xs uppercase"
        >
          <CheckCircle2 className="h-3.5 w-3.5 text-info-600 dark:text-info-400" />
          {t("registry.status_released", "PAYMENT RELEASED")}
        </Badge>
      );
    }
    if (disbStatus === "APPROVED") {
      return (
        <Badge
          variant="outline"
          className="bg-info-50 dark:bg-info-950/40 text-info-900 dark:text-info-300 border-info-300 dark:border-info-700 font-semibold px-2.5 py-0.5 text-xs gap-1 shadow-2xs uppercase"
        >
          <CheckCircle2 className="h-3.5 w-3.5 text-info-600 dark:text-info-400" />
          {t("registry.status_payment_approved", "PAYMENT APPROVED")}
        </Badge>
      );
    }

    return (
      <Badge
        variant="outline"
        className="bg-success-100 dark:bg-success-950/60 text-success-950 dark:text-success-200 border-success-300 dark:border-success-700 font-bold px-2.5 py-0.5 text-xs gap-1 shadow-2xs uppercase"
      >
        <CheckCircle2 className="h-3.5 w-3.5 text-success-600 dark:text-success-400" />
        {t("registry.status_approved", "FORM I APPROVED")}
      </Badge>
    );
  }

  if (isRejected) {
    return (
      <Badge
        variant="outline"
        className="bg-destructive-100 dark:bg-destructive-950/60 text-destructive-950 dark:text-destructive-200 border-destructive-300 dark:border-destructive-700 font-bold px-2.5 py-0.5 text-xs gap-1 shadow-2xs uppercase"
      >
        <AlertCircle className="h-3.5 w-3.5 text-destructive-600 dark:text-destructive-400" />
        {t("registry.status_rejected", "REJECTED")}
      </Badge>
    );
  }

  // 1. Signed Form-I is uploaded -> Full Submission (Transparency Window active)
  if (hasSignedDoc) {
    return (
      <Badge
        variant="outline"
        className="bg-info-50 dark:bg-info-950/50 text-info-900 dark:text-info-200 border-info-300 dark:border-info-700 font-semibold px-2.5 py-0.5 text-xs gap-1 shadow-2xs uppercase"
      >
        <FileCheck className="h-3.5 w-3.5 text-info-600 dark:text-info-400" />
        {t("registry.status_submitted", "SUBMITTED FORM 1")}
      </Badge>
    );
  }

  // 2. Claim applied online, but signed Form-I is NOT yet uploaded
  if (isSubmittedOrApplied) {
    return (
      <Badge
        variant="outline"
        className="bg-warning-50 dark:bg-warning-950/40 text-warning-900 dark:text-warning-300 border-warning-300 dark:border-warning-700 font-semibold px-2.5 py-0.5 text-xs gap-1 shadow-2xs uppercase"
      >
        <Clock className="h-3.5 w-3.5 text-warning-600 dark:text-warning-400 animate-pulse" />
        {t("registry.status_pending_upload", "PENDING SIGNED FORM-I UPLOAD")}
      </Badge>
    );
  }

  return (
    <Badge
      variant="outline"
      className="bg-muted-100 dark:bg-muted-800 text-muted-800 dark:text-muted-200 border-muted-300 font-medium px-2 py-0.5 text-xs uppercase"
    >
      {t("registry.status_draft", "DRAFT")}
    </Badge>
  );
}
