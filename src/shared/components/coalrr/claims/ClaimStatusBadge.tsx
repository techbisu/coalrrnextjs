import * as React from "react";
import { Badge } from "@/shared/components/ui/badge";
import { CheckCircle2, Clock, AlertCircle, FileCheck } from "lucide-react";
import type { Claim } from "./ClaimTypes";

export function ClaimStatusBadge({
  claim,
  isForm2Generated,
  isForm3Generated,
}: {
  claim: Claim;
  isForm2Generated?: boolean;
  isForm3Generated?: boolean;
}) {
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
        className="bg-purple-100 dark:bg-purple-950/60 text-purple-950 dark:text-purple-200 border-purple-300 dark:border-purple-700 font-bold px-2.5 py-0.5 text-xs gap-1 shadow-2xs"
      >
        <CheckCircle2 className="h-3.5 w-3.5 text-purple-600 dark:text-purple-400" />
        FORM III GENERATED
      </Badge>
    );
  }

  if (hasForm2) {
    return (
      <Badge
        variant="outline"
        className="bg-teal-100 dark:bg-teal-950/60 text-teal-950 dark:text-teal-200 border-teal-300 dark:border-teal-700 font-bold px-2.5 py-0.5 text-xs gap-1 shadow-2xs"
      >
        <CheckCircle2 className="h-3.5 w-3.5 text-teal-600 dark:text-teal-400" />
        FORM II GENERATED
      </Badge>
    );
  }

  if (isApproved) {
    return (
      <Badge
        variant="outline"
        className="bg-emerald-100 dark:bg-emerald-950/60 text-emerald-950 dark:text-emerald-200 border-emerald-300 dark:border-emerald-700 font-bold px-2.5 py-0.5 text-xs gap-1 shadow-2xs"
      >
        <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
        FORM I APPROVED
      </Badge>
    );
  }

  if (isRejected) {
    return (
      <Badge
        variant="outline"
        className="bg-rose-100 dark:bg-rose-950/60 text-rose-950 dark:text-rose-200 border-rose-300 dark:border-rose-700 font-bold px-2.5 py-0.5 text-xs gap-1 shadow-2xs"
      >
        <AlertCircle className="h-3.5 w-3.5 text-rose-600 dark:text-rose-400" />
        REJECTED
      </Badge>
    );
  }

  // 1. Signed Form-I is uploaded -> Full Submission (Transparency Window active)
  if (hasSignedDoc) {
    return (
      <Badge
        variant="outline"
        className="bg-blue-50 dark:bg-blue-950/50 text-blue-900 dark:text-blue-200 border-blue-300 dark:border-blue-700 font-semibold px-2.5 py-0.5 text-xs gap-1 shadow-2xs"
      >
        <FileCheck className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" />
        SUBMITTED FORM 1
      </Badge>
    );
  }

  // 2. Claim applied online, but signed Form-I is NOT yet uploaded
  if (isSubmittedOrApplied) {
    return (
      <Badge
        variant="outline"
        className="bg-amber-50 dark:bg-amber-950/40 text-amber-900 dark:text-amber-300 border-amber-300 dark:border-amber-700 font-semibold px-2.5 py-0.5 text-xs gap-1 shadow-2xs"
      >
        <Clock className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400 animate-pulse" />
        PENDING SIGNED FORM-I UPLOAD
      </Badge>
    );
  }

  return (
    <Badge
      variant="outline"
      className="bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 border-slate-300 font-medium px-2 py-0.5 text-xs"
    >
      DRAFT
    </Badge>
  );
}
