"use client";

import * as React from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@/shared/components/ui/button";
import { DocumentUploader } from "@/shared/components/coalrr";
import type { UploadedDoc } from "@/shared/components/coalrr";
import { ClaimStatusBadge } from "./ClaimStatusBadge";
import type { Claim } from "./ClaimTypes";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { CHECKABLE_ENTITY_TYPES } from "@/core/config/module-codes.config";
import {
  FileText,
  CheckCircle2,
  Loader2,
  PenTool,
  UploadCloud,
  Paperclip,
  Download,
  Lock,
} from "lucide-react";

export function FormIUploadWorkspaceModal({
  claim,
  onClose,
}: {
  claim: Claim;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const [isGenerating, setIsGenerating] = React.useState(false);
  const [isDownloadingPdf, setIsDownloadingPdf] = React.useState(false);
  const [instanceId, setInstanceId] = React.useState<string | null>(null);
  const [fileId, setFileId] = React.useState<string | null>(null);
  const [submitting, setSubmitting] = React.useState(false);
  const [signedDoc, setSignedDoc] = React.useState<UploadedDoc[]>([]);

  // Pre-populate signed doc if already uploaded
  React.useEffect(() => {
    if (claim.signed_form_i_doc_id) {
      setSignedDoc([
        {
          id: claim.signed_form_i_doc_id,
          file_name: `Signed_Form_I_${claim.claim_code}.pdf`,
          file_size_kb: 512,
          mime_type: "application/pdf",
          virus_scan_status: "clean",
        },
      ]);
    }
  }, [claim.signed_form_i_doc_id, claim.claim_code]);

  // Check on mount if a generated Form-I document already exists (READ-ONLY instance check)
  React.useEffect(() => {
    if (!claim.id) return;
    fetch("/api/document-engine/workspace", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        templateCode: "FORM_I",
        applicationId: claim.id,
      }),
    })
      .then((res) => res.json())
      .then((res) => {
        if (res.success && res.instance) {
          setInstanceId(res.instance.id);
          if (res.instance.generated_docx_path) {
            setFileId(res.instance.generated_docx_path);
          }
        }
      })
      .catch(() => {});
  }, [claim.id]);

  // Real Document Engine Generation — ONLY on explicit user button click!
  const handleRealGenerate = async () => {
    try {
      setIsGenerating(true);
      let targetInstanceId = instanceId;

      if (!targetInstanceId) {
        const wsRes = await fetch("/api/document-engine/workspace", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            templateCode: "FORM_I",
            applicationId: claim.id,
          }),
        });
        const wsText = await wsRes.text();
        let wsData: any = {};
        try {
          wsData = wsText ? JSON.parse(wsText) : {};
        } catch {
          throw new Error(`Workspace server error (${wsRes.status})`);
        }
        if (wsRes.ok && wsData.instance) {
          targetInstanceId = wsData.instance.id;
          setInstanceId(targetInstanceId);
        } else {
          throw new Error(
            wsData.error ||
              `Failed to initialize document engine (${wsRes.status})`
          );
        }
      }

      const genRes = await fetch("/api/document-engine/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ instanceId: targetInstanceId }),
      });
      const genText = await genRes.text();
      let genData: any = {};
      try {
        genData = genText ? JSON.parse(genText) : {};
      } catch {
        throw new Error(`Generation server error (${genRes.status})`);
      }

      if (genRes.ok && (genData.success || genData.fileId)) {
        const generatedFileId =
          genData.fileId || genData.instance?.generated_docx_path;
        setFileId(generatedFileId);
        toast.success(
          `Form-I Statutory Document ${fileId ? "Re-Generated" : "Generated"} for ${claim.claim_code}`
        );
      } else {
        throw new Error(
          genData.error ||
            genData.details ||
            `Document generation failed (${genRes.status})`
        );
      }
    } catch (e: any) {
      toast.error("Document Engine Generation failed: " + e.message);
    } finally {
      setIsGenerating(false);
    }
  };

  // Real PDF Download
  const handleDownloadPdf = async () => {
    if (!fileId) {
      window.open(
        `/api/claims/${claim.id || claim.claim_code}/download?format=pdf`,
        "_blank"
      );
      return;
    }
    try {
      setIsDownloadingPdf(true);
      const response = await fetch(`/api/files/${fileId}/download?format=pdf`);
      if (!response.ok) {
        throw new Error("Failed to download PDF");
      }
      const blob = await response.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `Form-I_${claim.claim_code}.pdf`;
      document.body.appendChild(a);
      a.click();
      window.URL.revokeObjectURL(url);
      document.body.removeChild(a);
      toast.success("PDF downloaded successfully");
    } catch (err: any) {
      toast.error(err.message || "Failed to download PDF.");
    } finally {
      setIsDownloadingPdf(false);
    }
  };

  // Save/Submit Signed Document
  const handleSaveSignedDocument = async () => {
    const docIdToSave = signedDoc[0]?.id?.trim();
    if (!docIdToSave) {
      toast.error(
        signedDoc.length > 0
          ? "Uploaded file is missing a persisted file ID. Please re-upload the signed Form-I document."
          : "Please upload the signed Form-I document first"
      );
      return;
    }
    try {
      setSubmitting(true);
      const payload = {
        signed_form_i_doc_id: docIdToSave,
      };

      const res = await fetch(`/api/claims/${claim.id}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(errJson.error || "Failed to save signed document");
      }

      toast.success(
        `Signed Form-I document for ${claim.claim_code} saved successfully!`
      );
      qc.invalidateQueries({ queryKey: ["claims"] });
      qc.invalidateQueries({ queryKey: ["citizen-claims"] });
      onClose();
    } catch (e: any) {
      toast.error("Failed to save document", { description: e.message });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="border-b pb-3 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-base font-bold text-muted-900 flex items-center gap-2">
            <UploadCloud className="h-5 w-5 text-success-600" />
            Form-I Document Generation & Signed File Upload
          </h3>
          <p className="text-xs text-muted-foreground mt-0.5">
            Claim Code:{" "}
            <code className="font-mono bg-success-100 text-success-950 px-1.5 py-0.5 rounded font-bold text-xs">
              {claim.claim_code}
            </code>{" "}
            · Claimant:{" "}
            <span className="font-semibold text-muted-800">
              {claim.claimant_name}
            </span>
          </p>
        </div>
        <ClaimStatusBadge claim={claim} />
      </div>

      {/* Step 1: Official Statutory Form-I Generation & Download */}
      <div className="rounded-lg border bg-muted-50/70 p-4 space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <h4 className="text-xs font-bold uppercase tracking-wider text-muted-900 flex items-center gap-1.5">
              <FileText className="h-4 w-4 text-success-600" />
              1. Official Statutory Form-I Generation
            </h4>
            <p className="text-xs text-muted-foreground mt-0.5">
              Generate and download the official Form-I document for physical
              signature.
            </p>
          </div>

          <Button
            onClick={handleRealGenerate}
            disabled={isGenerating}
            className="h-8 gap-1.5 text-xs bg-success-600 hover:bg-success-700 font-bold shadow-2xs"
          >
            {isGenerating ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" /> Generating...
              </>
            ) : (
              <>
                <PenTool className="h-3.5 w-3.5" />{" "}
                {fileId ? "Regenerate Form-I" : "Generate Form-I"}
              </>
            )}
          </Button>
        </div>

        {/* Action Status & Download Form-I Button */}
        <div className="flex items-center justify-between bg-white p-3 rounded border border-muted-200 text-xs">
          <span className="font-bold text-muted-900 flex items-center gap-1.5 text-xs">
            {fileId ? (
              <span className="text-success-700 font-bold flex items-center gap-1">
                <CheckCircle2 className="h-4 w-4 text-success-600" /> Form-I Ready
                for Download
              </span>
            ) : (
              <span className="text-muted-500">Document not generated yet</span>
            )}
          </span>

          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={handleDownloadPdf}
              disabled={!fileId || isDownloadingPdf}
              className="h-8 text-xs gap-1.5 border-success-600 text-success-700 hover:bg-success-50 font-bold shadow-2xs"
            >
              {isDownloadingPdf ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Download className="h-3.5 w-3.5 text-success-600" />
              )}
              Download Form-I
            </Button>
          </div>
        </div>
      </div>

      {/* Step 2: Upload Signed & Self-Attested Form-I */}
      <div className="rounded-lg border bg-card p-4 space-y-3">
        <div>
          <h4 className="text-xs font-bold uppercase tracking-wider text-muted-900 flex items-center gap-1.5">
            <Paperclip className="h-4 w-4 text-success-600" />
            2. Upload Signed & Self-Attested Form-I Copy{" "}
            <span className="text-red-500">*</span>
          </h4>
          <p className="text-xs text-muted-foreground mt-0.5">
            Upload the physically signed & scanned copy of Form-I (PDF or Image).
          </p>
        </div>

        {claim.signed_form_i_doc_id && (
          <div className="flex items-center gap-2 p-3 bg-warning-50 border border-warning-200 text-warning-900 rounded-md text-xs font-semibold">
            <Lock className="h-4 w-4 text-warning-600 shrink-0" />
            Signed Form-I document has already been uploaded & submitted. Re-uploading is locked.
          </div>
        )}

        <div className="rounded-lg border-2 border-dashed border-success-400 bg-success-50/40 p-3">
          <DocumentUploader
            checklist_item_key="SIGNED_FORM_I"
            label="Signed Form-I Document (PDF/JPG)"
            mode="single"
            entity_type={CHECKABLE_ENTITY_TYPES.FORM_I_CLAIM}
            entity_id={claim.id}
            module="SIGNED_FORM_I"
            hideExisting={true}
            disabled={!!claim.signed_form_i_doc_id}
            documents={signedDoc}
            onChange={(docs: any) => {
              const docArr = Array.isArray(docs) ? docs : [docs];
              setSignedDoc(docArr);
              toast.success("Signed Form-I file uploaded & selected");
            }}
          />
        </div>
      </div>

      {/* Action Footer */}
      <div className="flex justify-end gap-2 pt-3 border-t">
        <Button
          variant="outline"
          size="sm"
          onClick={onClose}
          disabled={submitting}
        >
          Cancel
        </Button>
        <Button
          size="sm"
          onClick={handleSaveSignedDocument}
          disabled={submitting || !!claim.signed_form_i_doc_id}
          className={cn(
            "font-bold gap-1.5 text-xs shadow-2xs",
            claim.signed_form_i_doc_id
              ? "bg-muted-200 text-muted-500 cursor-not-allowed hover:bg-muted-200"
              : "bg-success-600 hover:bg-success-700 text-white"
          )}
        >
          {submitting ? (
            <>
              <Loader2 className="h-3.5 w-3.5 animate-spin" /> Saving...
            </>
          ) : claim.signed_form_i_doc_id ? (
            <>
              <Lock className="h-3.5 w-3.5" /> Signed Copy Submitted (Locked)
            </>
          ) : (
            <>
              <CheckCircle2 className="h-3.5 w-3.5" /> Submit Signed Document
            </>
          )}
        </Button>
      </div>
    </div>
  );
}
