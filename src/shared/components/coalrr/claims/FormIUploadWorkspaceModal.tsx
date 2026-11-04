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

  const isPollingRef = React.useRef(false);
  const pollTimerRef = React.useRef<NodeJS.Timeout | null>(null);

  const stopPolling = React.useCallback(() => {
    isPollingRef.current = false;
    if (pollTimerRef.current) {
      clearTimeout(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  }, []);

  const pollWorkspace = React.useCallback(
    async (targetInstanceId?: string | null) => {
      if (!claim.id) return;
      stopPolling();
      isPollingRef.current = true;
      setIsGenerating(true);
      let attempts = 0;
      const maxAttempts = 20; // 20 * 1500ms = 30s

      const check = async () => {
        if (!isPollingRef.current) return;
        attempts++;
        try {
          const params: Record<string, string> = {
            templateCode: "FORM_I",
            applicationId: claim.id,
          };
          if (targetInstanceId) {
            params.instanceId = targetInstanceId;
          }
          const queryParams = new URLSearchParams(params);
          const res = await fetch(`/api/document-engine/workspace?${queryParams.toString()}`);
          if (!res.ok) {
            throw new Error(`Workspace poll error (${res.status})`);
          }
          const data = await res.json();
          const instance = data.instance;
          if (instance) {
            if (instance.id) {
              setInstanceId(instance.id);
            }
            const readyFile =
              instance.pdf_file_id ||
              instance.generated_pdf_path ||
              instance.generated_docx_path;
            const isReady =
              instance.pdf_status === "READY" ||
              instance.status === "READY" ||
              (readyFile && !["QUEUED", "GENERATING"].includes(instance.status));
            const isFailed =
              instance.status === "FAILED" ||
              instance.pdf_status === "FAILED" ||
              instance.status === "ERROR";

            if (isReady) {
              if (readyFile) setFileId(readyFile);
              setIsGenerating(false);
              stopPolling();
              toast.success(`Form-I document is ready for download (${claim.claim_code})`);
              return;
            }
            if (isFailed) {
              setIsGenerating(false);
              stopPolling();
              toast.error(
                "Document generation failed: " +
                  (instance.pdf_error_details || instance.error_message || "Unknown error")
              );
              return;
            }
          }
        } catch (err) {
          console.warn("[pollWorkspace] Poll attempt error:", err);
        }

        if (attempts >= maxAttempts) {
          setIsGenerating(false);
          stopPolling();
          toast.error("Document generation timed out. Please try again.");
          return;
        }

        if (isPollingRef.current) {
          pollTimerRef.current = setTimeout(check, 1500);
        }
      };

      check();
    },
    [claim.id, claim.claim_code, stopPolling]
  );

  // Check on mount if a generated Form-I document already exists (READ-ONLY instance check)
  React.useEffect(() => {
    if (!claim.id) return;
    const queryParams = new URLSearchParams({
      templateCode: "FORM_I",
      applicationId: claim.id,
    });
    fetch(`/api/document-engine/workspace?${queryParams.toString()}`)
      .then((res) => res.json())
      .then((res) => {
        if (res.success && res.instance) {
          setInstanceId(res.instance.id);
          const readyFile =
            res.instance.pdf_file_id ||
            res.instance.generated_pdf_path ||
            res.instance.generated_docx_path;
          if (readyFile) {
            setFileId(readyFile);
          }
          const isReady =
            res.instance.pdf_status === "READY" ||
            res.instance.status === "READY" ||
            (readyFile && !["QUEUED", "GENERATING"].includes(res.instance.status));
          if (!isReady && ["QUEUED", "GENERATING"].includes(res.instance.status)) {
            pollWorkspace(res.instance.id);
          }
        }
      })
      .catch(() => {});

    return () => {
      stopPolling();
    };
  }, [claim.id, pollWorkspace, stopPolling]);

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

      if (genRes.ok) {
        if (genData.alreadyInProgress) {
          toast.info("Document generation is in progress. Waiting for completion...");
          pollWorkspace(targetInstanceId);
          return;
        }

        // Do NOT overwrite fileId with undefined when genData.fileId is absent
        const immediateFileId =
          genData.fileId ||
          genData.instance?.pdf_file_id ||
          genData.instance?.generated_pdf_path ||
          genData.instance?.generated_docx_path;
        if (immediateFileId) {
          setFileId(immediateFileId);
        }

        const isReadyImmediately =
          genData.pdfStatus === "READY" ||
          genData.status === "READY" ||
          (immediateFileId && !["QUEUED", "GENERATING"].includes(genData.status));

        if (isReadyImmediately) {
          setIsGenerating(false);
          toast.success(
            `Form-I Statutory Document ${fileId ? "Re-Generated" : "Generated"} for ${claim.claim_code}`
          );
        } else {
          // Status is genuinely QUEUED or GENERATING -> start polling
          toast.info(`Generating Form-I for ${claim.claim_code}...`);
          pollWorkspace(genData.instanceId || targetInstanceId);
        }
      } else {
        throw new Error(
          genData.error ||
            genData.details ||
            `Document generation failed (${genRes.status})`
        );
      }
    } catch (e: any) {
      toast.error("Document Engine Generation failed: " + e.message);
      setIsGenerating(false);
    }
  };

  // Real PDF Download
  const handleDownloadPdf = async () => {
    try {
      setIsDownloadingPdf(true);
      if (!fileId) {
        // Fallback: claim download endpoint
        const downloadUrl = `/api/claims/${claim.id || claim.claim_code}/download?format=pdf`;
        const res = await fetch(downloadUrl);
        if (!res.ok) {
          const errText = await res.text().catch(() => "");
          throw new Error(errText || `Failed to download Form-I PDF (${res.status})`);
        }
        const blob = await res.blob();
        if (!blob || blob.size === 0) {
          throw new Error("Downloaded PDF is empty. Please generate Form-I first.");
        }
        const url = window.URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `Form-I_${claim.claim_code}.pdf`;
        document.body.appendChild(a);
        a.click();
        window.URL.revokeObjectURL(url);
        document.body.removeChild(a);
        toast.success("PDF downloaded successfully");
        return;
      }

      const response = await fetch(`/api/files/${encodeURIComponent(fileId)}/download?format=pdf`);
      if (!response.ok) {
        const errorText = await response.text().catch(() => "");
        throw new Error(errorText || `Failed to download PDF (${response.status})`);
      }
      const blob = await response.blob();
      if (!blob || blob.size === 0) {
        throw new Error("Downloaded PDF is empty. Please regenerate the document.");
      }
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
    const docIdToSave = signedDoc[0]?.id || signedDoc[0]?.file_name;
    if (!docIdToSave) {
      toast.error("Please upload the signed Form-I document first");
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
          <h3 className="text-base font-bold text-slate-900 flex items-center gap-2">
            <UploadCloud className="h-5 w-5 text-emerald-600" />
            Form-I Document Generation & Signed File Upload
          </h3>
          <p className="text-xs text-muted-foreground mt-0.5">
            Claim Code:{" "}
            <code className="font-mono bg-emerald-100 text-emerald-950 px-1.5 py-0.5 rounded font-bold text-xs">
              {claim.claim_code}
            </code>{" "}
            · Claimant:{" "}
            <span className="font-semibold text-slate-800">
              {claim.claimant_name}
            </span>
          </p>
        </div>
        <ClaimStatusBadge claim={claim} />
      </div>

      {/* Step 1: Official Statutory Form-I Generation & Download */}
      <div className="rounded-lg border bg-slate-50/70 p-4 space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <h4 className="text-xs font-bold uppercase tracking-wider text-slate-900 flex items-center gap-1.5">
              <FileText className="h-4 w-4 text-emerald-600" />
              1. Official Statutory Form-I Generation
            </h4>
            <p className="text-[11px] text-muted-foreground mt-0.5">
              Generate and download the official Form-I document for physical
              signature.
            </p>
          </div>

          <Button
            onClick={handleRealGenerate}
            disabled={isGenerating || isDownloadingPdf}
            className="h-8 gap-1.5 text-xs bg-emerald-600 hover:bg-emerald-700 font-bold shadow-2xs"
          >
            {isGenerating ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" /> Generating Form-I...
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
        <div className="flex items-center justify-between bg-white p-3 rounded border border-slate-200 text-xs">
          <span className="font-bold text-slate-900 flex items-center gap-1.5 text-[11px]">
            {isGenerating ? (
              <span className="text-amber-600 font-bold flex items-center gap-1.5">
                <Loader2 className="h-3.5 w-3.5 animate-spin text-amber-600" />
                Generating Form-I Document...
              </span>
            ) : fileId ? (
              <span className="text-emerald-700 font-bold flex items-center gap-1">
                <CheckCircle2 className="h-4 w-4 text-emerald-600" /> Form-I Ready
                for Download
              </span>
            ) : (
              <span className="text-slate-500">Document not generated yet</span>
            )}
          </span>

          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={handleDownloadPdf}
              disabled={isGenerating || isDownloadingPdf}
              className="h-8 text-xs gap-1.5 border-emerald-600 text-emerald-700 hover:bg-emerald-50 font-bold shadow-2xs"
            >
              {isDownloadingPdf ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Download className="h-3.5 w-3.5 text-emerald-600" />
              )}
              Download Form-I
            </Button>
          </div>
        </div>
      </div>

      {/* Step 2: Upload Signed & Self-Attested Form-I */}
      <div className="rounded-lg border bg-card p-4 space-y-3">
        <div>
          <h4 className="text-xs font-bold uppercase tracking-wider text-slate-900 flex items-center gap-1.5">
            <Paperclip className="h-4 w-4 text-emerald-600" />
            2. Upload Signed & Self-Attested Form-I Copy{" "}
            <span className="text-red-500">*</span>
          </h4>
          <p className="text-[11px] text-muted-foreground mt-0.5">
            Upload the physically signed & scanned copy of Form-I (PDF or Image).
          </p>
        </div>

        {claim.signed_form_i_doc_id && (
          <div className="flex items-center gap-2 p-3 bg-amber-50 border border-amber-200 text-amber-900 rounded-md text-xs font-semibold">
            <Lock className="h-4 w-4 text-amber-600 shrink-0" />
            Signed Form-I document has already been uploaded & submitted. Re-uploading is locked.
          </div>
        )}

        <div className="rounded-lg border-2 border-dashed border-emerald-400 bg-emerald-50/40 p-3">
          <DocumentUploader
            checklist_item_key="SIGNED_FORM_I"
            label="Signed Form-I Document (PDF/JPG)"
            mode="single"
            entity_type="form_i_claim"
            entity_id={claim.id}
            module="SIGNED_FORM_I"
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
              ? "bg-slate-200 text-slate-500 cursor-not-allowed hover:bg-slate-200"
              : "bg-emerald-600 hover:bg-emerald-700 text-white"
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
