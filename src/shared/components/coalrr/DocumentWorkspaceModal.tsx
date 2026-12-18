"use client";

import React, { useState, useEffect, useRef, useCallback } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/shared/components/ui/dialog";
import { Button } from "@/shared/components/ui/button";
import {
  Loader2,
  FileText,
  ChevronRight,
  ChevronLeft,
  PenTool,
  AlertCircle,
  X,
  Download,
  CheckCircle2,
  ChevronDown,
  ShieldCheck,
  Lock,
} from "lucide-react";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/shared/components/ui/card";
import { Badge } from "@/shared/components/ui/badge";
import { Separator } from "@/shared/components/ui/separator";
import { DynamicForm } from "./DynamicForm";
import { FilePreview } from "@/modules/file-management/components/FilePreview";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import { useQueryClient } from "@tanstack/react-query";

interface DocumentWorkspaceModalProps {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  templateCode: string;
  businessId: string;
  contextId?: string;
  extraData?: Record<string, any>;
  readOnly?: boolean;
  readOnlyReason?: string;
}

export function DocumentWorkspaceModal({
  isOpen,
  onOpenChange,
  templateCode,
  businessId,
  contextId,
  extraData,
  readOnly = false,
  readOnlyReason,
}: DocumentWorkspaceModalProps) {
  const queryClient = useQueryClient();

  const invalidateParentCaches = useCallback(() => {
    queryClient.invalidateQueries({ queryKey: ["checklist"] });
    queryClient.invalidateQueries({ queryKey: ["proposal-section-status"] });
    queryClient.invalidateQueries({ queryKey: ["workflow-snapshot"] });
    queryClient.invalidateQueries({ queryKey: ["proposal-detail"] });
    queryClient.invalidateQueries({ queryKey: ["proposal"] });
  }, [queryClient]);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [instanceId, setInstanceId] = useState<string | null>(null);
  const [fileId, setFileId] = useState<string | null>(null);
  const [fields, setFields] = useState<any[]>([]);
  const [savedValues, setSavedValues] = useState<Record<string, any>>({});

  const [signatureRules, setSignatureRules] = useState<any[]>([]);
  const [appliedSignatures, setAppliedSignatures] = useState<any[]>([]);
  const [userRoles, setUserRoles] = useState<string[]>([]);
  const [userPermissions, setUserPermissions] = useState<string[]>([]);
  const [userName, setUserName] = useState<string>("");
  const [signatureInput, setSignatureInput] = useState<string>("");
  const [isSigning, setIsSigning] = useState<boolean>(false);
  const [currentState, setCurrentState] = useState<string>("Drafting");

  const [isFormCollapsed, setIsFormCollapsed] = useState<boolean>(false);
  const [formSubmittedAt, setFormSubmittedAt] = useState<string | null>(null);
  const [instanceStatus, setInstanceStatus] = useState<string>("DRAFT");
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [isGenerating, setIsGenerating] = useState(false);
  const [isDownloadingPdf, setIsDownloadingPdf] = useState(false);
  const [refreshKey, setRefreshKey] = useState<number>(Date.now());
  const [workspaceFrozen, setWorkspaceFrozen] = useState(false);
  const [workspaceFreezeReason, setWorkspaceFreezeReason] = useState<string | null>(null);

  const isReadOnly = Boolean(readOnly || workspaceFrozen);
  const effectiveReadOnlyReason = readOnlyReason || workspaceFreezeReason;

  const pollTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pollAbortRef = useRef<AbortController | null>(null);

  const clearScheduledPoll = useCallback(() => {
    if (pollTimeoutRef.current !== null) {
      clearTimeout(pollTimeoutRef.current);
      pollTimeoutRef.current = null;
    }
    if (pollAbortRef.current) {
      pollAbortRef.current.abort();
      pollAbortRef.current = null;
    }
  }, []);

  useEffect(() => {
    if (!isOpen) {
      clearScheduledPoll();
      invalidateParentCaches();
      setInstanceId(null);
      setFileId(null);
      setFields([]);
      setSavedValues({});
      setSignatureRules([]);
      setAppliedSignatures([]);
      setUserRoles([]);
      setUserPermissions([]);
      setSignatureInput("");
      setIsFormCollapsed(false);
      setFormSubmittedAt(null);
      setInstanceStatus("DRAFT");
      setWorkspaceFrozen(false);
      setWorkspaceFreezeReason(null);
      setError(null);
    }
  }, [isOpen, clearScheduledPoll, invalidateParentCaches]);

  const pollWorkspace = useCallback(
    (instId: string, attempts = 0) => {
      if (pollAbortRef.current) {
        pollAbortRef.current.abort();
      }
      const controller = new AbortController();
      pollAbortRef.current = controller;

      fetch(
        `/api/document-engine/workspace?document_instance_id=${encodeURIComponent(instId)}&application_id=${encodeURIComponent(businessId)}`,
        { signal: controller.signal },
      )
        .then(async (res) => {
          const data = await res.json();
          if (!res.ok || !data?.success) {
            setError(data?.error || `Failed to check document status (${res.status})`);
            return;
          }
          if (data.instance) {
            const nextFile =
              (data.instance as any).pdf_file_id ||
              data.instance.generated_docx_path;
            if (nextFile) {
              setFileId(nextFile);
              setRefreshKey(Date.now());
            }
            if (data.instance.signature_data) {
              setAppliedSignatures(data.instance.signature_data);
            }
            if (data.instance.form_submitted_at !== undefined) {
              setFormSubmittedAt(data.instance.form_submitted_at);
            }
            if (data.instance.status) {
              setInstanceStatus(data.instance.status);
            }
            if (data.isFrozen !== undefined || data.instance.isFrozen !== undefined) {
              setWorkspaceFrozen(Boolean(data.isFrozen || data.instance.isFrozen));
              setWorkspaceFreezeReason(
                data.freezeReason ?? data.instance.freezeReason ?? null,
              );
            }
            const statusUpper = String(data.instance.status ?? "").toUpperCase();
            if (
              (statusUpper === "QUEUED" || statusUpper === "GENERATING") &&
              attempts < 8
            ) {
              pollTimeoutRef.current = setTimeout(
                () => pollWorkspace(instId, attempts + 1),
                1200,
              );
            } else {
              invalidateParentCaches();
            }
          }
        })
        .catch((err: unknown) => {
          if (
            (err instanceof DOMException && err.name === "AbortError") ||
            (err &&
              typeof err === "object" &&
              "name" in err &&
              (err as { name?: string }).name === "AbortError")
          ) {
            return;
          }
          setError(
            err instanceof Error
              ? err.message
              : "Failed to check document status",
          );
        });
    },
    [businessId, invalidateParentCaches],
  );

  useEffect(() => {
    if (!isOpen || !templateCode || !businessId) {
      return;
    }

    const controller = new AbortController();
    let cancelled = false;
    clearScheduledPoll();
    setLoading(true);
    setError(null);
    setWorkspaceFrozen(false);
    setWorkspaceFreezeReason(null);

    fetch("/api/document-engine/workspace", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: controller.signal,
      body: JSON.stringify({
        templateCode,
        applicationId: businessId,
        extraData,
        contextId: contextId || undefined,
      }),
    })
      .then(async (res) => {
        const data = await res.json();
        if (cancelled) return;
        if (!res.ok || !data?.success || !data?.instance) {
          setError(data?.error || "Failed to start workspace");
          return;
        }

        const existingFileId =
          (data.instance as any).pdf_file_id ||
          data.instance.generated_docx_path ||
          null;
        const statusUpper = String(data.instance.status ?? "DRAFT").toUpperCase();
        const isQueuedOrGenerating =
          statusUpper === "QUEUED" || statusUpper === "GENERATING";
        const isServerFrozen = Boolean(data.isFrozen || data.instance?.isFrozen);
        const serverFreezeReason =
          data.freezeReason ?? data.instance?.freezeReason ?? null;
        const effectiveReadOnly = Boolean(readOnly || isServerFrozen);

        setWorkspaceFrozen(isServerFrozen);
        setWorkspaceFreezeReason(serverFreezeReason);
        setInstanceId(data.instance.id);
        setFileId(existingFileId);
        setFields(data.fields || []);
        setSavedValues((data.instance.form_data as Record<string, any>) || {});
        setSignatureRules(data.signatures || []);
        setAppliedSignatures(data.instance.signature_data || []);
        setFormSubmittedAt(data.instance.form_submitted_at ?? null);
        setInstanceStatus(data.instance.status ?? "DRAFT");
        if (
          data.instance.form_submitted_at ||
          (data.instance.signature_data?.length ?? 0) > 0
        ) {
          setIsFormCollapsed(true);
        }
        setUserRoles(data.userRoles || []);
        setUserPermissions(data.userPermissions || []);
        setUserName(data.userName || data.userEmail || "Authorized Signee");
        if (data.currentState) setCurrentState(data.currentState);

        const noFields = !data.fields || data.fields.length === 0;
        const hasSignatures = (data.signatures?.length ?? 0) > 0;
        setSidebarOpen(!noFields || hasSignatures);

        if (isQueuedOrGenerating) {
          pollTimeoutRef.current = setTimeout(
            () => pollWorkspace(data.instance.id, 0),
            1200,
          );
        } else if (
          !effectiveReadOnly &&
          noFields &&
          !existingFileId &&
          statusUpper !== "GENERATED" &&
          statusUpper !== "SIGNED"
        ) {
          handleGenerate(data.instance.id);
        }
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        if (
          (err instanceof DOMException && err.name === "AbortError") ||
          (err &&
            typeof err === "object" &&
            "name" in err &&
            (err as { name?: string }).name === "AbortError")
        ) {
          return;
        }
        setError(
          err instanceof Error ? err.message : "Failed to start workspace",
        );
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
      controller.abort();
      clearScheduledPoll();
    };
  }, [isOpen, templateCode, businessId, contextId, readOnly, clearScheduledPoll, pollWorkspace]);

  const handleGenerate = async (idToUse = instanceId) => {
    if (!idToUse || isReadOnly) return;
    setIsGenerating(true);
    try {
      const res = await fetch("/api/document-engine/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ instanceId: idToUse }),
      });
      const data = await res.json();
      if (data.success) {
        const genFile = data.pdfFileId || data.fileId;
        if (genFile) {
          setFileId(genFile);
          setRefreshKey(Date.now());
          toast.success("Document generated successfully");
          invalidateParentCaches();
        } else {
          toast.info("Document generation queued in background...");
          pollTimeoutRef.current = setTimeout(() => pollWorkspace(idToUse), 1000);
        }
      } else {
        toast.error(
          "Failed to generate document: " + (data.error || "Unknown error"),
        );
      }
    } catch (err: any) {
      toast.error("Failed to generate document: " + err.message);
    } finally {
      setIsGenerating(false);
    }
  };

  const handleSignDocument = async (roleToSign: string) => {
    if (!instanceId || isReadOnly) return;
    const signText = signatureInput.trim() || userName || "Signed & Vetted";
    setIsSigning(true);
    try {
      const res = await fetch("/api/document-engine/sign", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          instanceId,
          role: roleToSign,
          sig_permission: roleToSign,
          signatureText: signText,
        }),
      });
      const data = await res.json();
      if (data.success) {
        toast.success("Document signed successfully!");
        if (Array.isArray(data.signatures) && data.signatures.length > 0) {
          setAppliedSignatures(data.signatures);
        }
        setSignatureInput("");
        const signFile = data.pdfFileId || data.fileId;
        if (signFile) {
          setFileId(signFile);
          setRefreshKey(Date.now());
          invalidateParentCaches();
        } else {
          pollTimeoutRef.current = setTimeout(
            () => pollWorkspace(instanceId),
            800,
          );
        }
      } else {
        toast.error(data.error || "Failed to sign document");
      }
    } catch (err: any) {
      toast.error("Failed to sign document: " + err.message);
    } finally {
      setIsSigning(false);
    }
  };

  const handleDownloadDocx = () => {
    if (!fileId) return;
    window.open(`/api/files/${fileId}/download`, "_blank");
    toast.success("Word document (.docx) download started");
  };

  const handleDownloadPdf = async () => {
    if (!fileId) return;
    setIsDownloadingPdf(true);
    try {
      const response = await fetch(`/api/files/${fileId}/download?format=pdf`);
      if (!response.ok) {
        let errMessage = "Failed to download PDF.";
        try {
          const errJson = await response.json();
          if (errJson.error) errMessage = errJson.error;
        } catch (_) {}
        throw new Error(errMessage);
      }
      const blob = await response.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${templateCode}.pdf`;
      document.body.appendChild(a);
      a.click();
      window.URL.revokeObjectURL(url);
      document.body.removeChild(a);
      toast.success("PDF downloaded successfully");
    } catch (err: any) {
      console.error(err);
      toast.error(err.message || "Failed to download PDF.");
    } finally {
      setIsDownloadingPdf(false);
    }
  };

  return (
    <Dialog open={isOpen} onOpenChange={onOpenChange}>
      <DialogContent
        size="screen"
        showCloseButton={false}
        className="bg-background text-foreground"
      >
        {/* Header */}
        <header className="min-h-14 sm:min-h-16 bg-card/95 backdrop-blur border-b border-border flex flex-wrap sm:flex-nowrap items-center justify-between gap-2 sm:gap-3 px-3 sm:px-6 py-2 shrink-0 z-10 shadow-xs print:hidden">
          <div className="flex items-center gap-3 min-w-0 flex-1">
            <div className="bg-brand-soft text-brand-soft-foreground p-2 rounded-lg shrink-0">
              <FileText className="w-5 h-5" />
            </div>
            <div className="min-w-0 flex-1">
              <DialogTitle className="font-semibold text-sm sm:text-lg tracking-tight text-foreground leading-tight truncate">
                Document Workspace
              </DialogTitle>
              <DialogDescription className="sr-only">
                Preview, edit form fields, and complete sequential workflow signatures for {templateCode}
              </DialogDescription>
              <div className="flex items-center gap-1.5 mt-0.5 min-w-0">
                <span className="text-xs text-muted-foreground shrink-0">
                  Editing
                </span>
                <Badge
                  variant="secondary"
                  className="font-mono text-xs px-1.5 py-0 shadow-none h-4 truncate max-w-[160px] sm:max-w-none"
                >
                  {templateCode}
                </Badge>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0 flex-wrap justify-end">
            {fileId && (
              <>
                <div className="flex items-center gap-1.5 sm:gap-2 flex-wrap">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={handleDownloadDocx}
                    className="h-8 px-2.5 sm:px-3 text-xs font-medium"
                  >
                    <Download className="w-3.5 h-3.5 text-info shrink-0" />
                    <span>Word (.docx)</span>
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={handleDownloadPdf}
                    disabled={isDownloadingPdf}
                    className="h-8 px-2.5 sm:px-3 text-xs font-medium border-success/40 text-success-soft-foreground hover:bg-success-soft/60"
                  >
                    {isDownloadingPdf ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                    ) : (
                      <FileText className="w-3.5 h-3.5 text-success shrink-0" />
                    )}
                    <span>PDF</span>
                  </Button>
                  {!isReadOnly && (
                    <Button
                      type="button"
                      variant="brand"
                      size="sm"
                      onClick={() => handleGenerate()}
                      disabled={isGenerating}
                      className="h-8 px-2.5 sm:px-3 text-xs font-medium"
                    >
                      {isGenerating ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                      ) : (
                        <PenTool className="w-3.5 h-3.5 shrink-0" />
                      )}
                      <span>Regenerate</span>
                    </Button>
                  )}
                </div>

                <Separator
                  orientation="vertical"
                  className="h-6 hidden sm:block mx-0.5"
                />
              </>
            )}

            <Button
              type="button"
              variant="outline"
              size="icon"
              onClick={() => setSidebarOpen(!sidebarOpen)}
              aria-label={sidebarOpen ? "Collapse Sidebar" : "Expand Sidebar"}
              aria-expanded={sidebarOpen}
              title={sidebarOpen ? "Collapse Sidebar" : "Expand Sidebar"}
              className="size-8 text-muted-foreground hover:text-foreground"
            >
              {sidebarOpen ? (
                <ChevronRight className="w-4 h-4 rotate-90 lg:rotate-0 transition-transform" />
              ) : (
                <ChevronLeft className="w-4 h-4 -rotate-90 lg:rotate-0 transition-transform" />
              )}
            </Button>

            <Separator orientation="vertical" className="h-6 mx-0.5" />

            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={() => onOpenChange(false)}
              aria-label="Close"
              title="Close"
              className="size-8 text-muted-foreground hover:text-destructive hover:bg-destructive/10 transition-colors"
            >
              <X className="w-5 h-5" />
            </Button>
          </div>
        </header>

        {isReadOnly && (
          <div
            role="status"
            data-testid="workspace-readonly-banner"
            className="bg-warning-soft text-warning-soft-foreground border-b border-warning/30 px-3 sm:px-6 py-2 flex items-center gap-2 text-xs font-medium shrink-0 print:hidden"
          >
            <Lock className="w-3.5 h-3.5 shrink-0" />
            <span>
              {effectiveReadOnlyReason ||
                "Read-only preview — mutations are locked while the entity is frozen or finalized."}
            </span>
          </div>
        )}

        {/* Body */}
        <div className="flex-1 min-h-0 flex flex-col lg:flex-row overflow-hidden relative">
          {/* Left Area: Document Preview */}
          <div
            className={cn(
              "min-w-0 min-h-0 overflow-hidden bg-muted/20 flex flex-col relative transition-all duration-300",
              sidebarOpen
                ? "h-[42dvh] shrink-0 lg:shrink lg:h-full lg:flex-1"
                : "flex-1 h-full",
            )}
          >
            {loading ? (
              <div className="flex-1 flex items-center justify-center">
                <Loader2 className="w-8 h-8 animate-spin text-muted-foreground" />
              </div>
            ) : error ? (
              <div className="flex-1 flex items-center justify-center p-4 sm:p-8 overflow-y-auto">
                <Card className="max-w-md w-full border-destructive/30 bg-card shadow-sm py-0 gap-0">
                  <CardHeader className="text-center p-6">
                    <div className="mx-auto bg-destructive-soft p-3 rounded-full w-12 h-12 flex items-center justify-center mb-2">
                      <AlertCircle className="w-6 h-6 text-destructive" />
                    </div>
                    <CardTitle className="text-destructive">
                      Workspace Error
                    </CardTitle>
                    <CardDescription>{error}</CardDescription>
                  </CardHeader>
                </Card>
              </div>
            ) : fileId ? (
              <FilePreview
                key={`${fileId}_${refreshKey}`}
                file_id={fileId}
                mime_type="application/pdf"
                original_name={`${templateCode}.pdf`}
                className="flex-1 w-full h-full overflow-hidden"
              />
            ) : (
              <div className="flex-1 flex items-center justify-center p-4 sm:p-8 overflow-y-auto">
                <Card className="max-w-md w-full shadow-sm text-center border-border bg-card py-0 gap-0">
                  <CardContent className="p-6 sm:p-8 flex flex-col items-center">
                    <div className="bg-brand-soft p-3.5 rounded-full mb-4">
                      <FileText className="w-8 h-8 text-brand-soft-foreground" />
                    </div>
                    <h3 className="font-semibold text-lg sm:text-xl mb-2 text-foreground">
                      No Document Generated Yet
                    </h3>
                    <p className="text-sm text-muted-foreground mb-5">
                      {isReadOnly
                        ? effectiveReadOnlyReason ||
                          "No document has been generated yet. Generation is disabled in read-only mode."
                        : fields.length > 0
                          ? "Please fill out the required information in the sidebar and click Generate when ready."
                          : "Click the generate button below to create your document."}
                    </p>
                    {!isReadOnly && (
                      <Button
                        type="button"
                        variant="brand"
                        onClick={() => handleGenerate()}
                        disabled={isGenerating}
                        className="shadow-xs"
                      >
                        {isGenerating ? (
                          <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                        ) : (
                          <PenTool className="w-4 h-4 mr-2" />
                        )}
                        Generate Document
                      </Button>
                    )}
                  </CardContent>
                </Card>
              </div>
            )}
          </div>

          {/* Right Area: Form & Signatures */}
          <aside
            aria-hidden={!sidebarOpen}
            inert={!sidebarOpen ? true : undefined}
            className={cn(
              "bg-muted/30 transition-all duration-300 ease-in-out shrink-0 z-10 flex flex-col relative overflow-hidden min-h-0",
              sidebarOpen
                ? "flex-1 lg:flex-none lg:h-full w-full lg:w-[420px] xl:w-[450px] border-t lg:border-t-0 lg:border-l border-border opacity-100"
                : "h-0 lg:h-full w-full lg:w-0 border-0 opacity-0 pointer-events-none",
            )}
          >
            <div className="flex-1 min-h-0 overflow-y-auto p-4 sm:p-5 space-y-5 w-full lg:w-[420px] xl:w-[450px]">
              {/* Dynamic Form Section (Collapsible) */}
              {fields.length > 0 && instanceId && (() => {
                const isFormLocked =
                  Boolean(formSubmittedAt) ||
                  appliedSignatures.length > 0 ||
                  String(instanceStatus).toUpperCase() === "SIGNED" ||
                  isReadOnly;
                const lockReason =
                  isReadOnly
                    ? effectiveReadOnlyReason || "Document workspace is in read-only mode."
                    : appliedSignatures.length > 0 || String(instanceStatus).toUpperCase() === "SIGNED"
                      ? "Document is digitally signed and immutable. Form fields are locked."
                      : undefined;
                return (
                <Card className="shadow-xs overflow-hidden border-border bg-card py-0 gap-0 transition-all duration-200">
                  <CardHeader
                    className={cn(
                      "p-0 gap-0",
                      !isFormCollapsed && "border-b border-border [.border-b]:pb-0",
                    )}
                  >
                    <button
                      type="button"
                      onClick={() => setIsFormCollapsed(!isFormCollapsed)}
                      aria-expanded={!isFormCollapsed}
                      className="w-full text-left px-4 py-3 bg-muted/40 hover:bg-muted/70 transition-colors flex items-center justify-between gap-3 cursor-pointer"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="text-sm sm:text-base font-semibold text-foreground flex items-center flex-wrap gap-2">
                          <span>Additional Information</span>
                          {(isFormCollapsed || isFormLocked) && (
                            <Badge
                              variant="outline"
                              className="text-xs text-success-soft-foreground bg-success-soft border-success/30 font-normal"
                            >
                              {isFormLocked ? "Submitted & Locked" : "Submitted"}
                            </Badge>
                          )}
                        </div>
                        <p className="text-xs text-muted-foreground mt-0.5">
                          {isFormLocked
                            ? "Form submitted and locked against post-submission edits"
                            : isFormCollapsed
                              ? "Click to expand and modify form fields"
                              : "Required inputs for generating document placeholders"}
                        </p>
                      </div>
                      <span className="size-7 inline-flex items-center justify-center rounded-md text-muted-foreground shrink-0">
                        {isFormCollapsed ? (
                          <ChevronDown className="w-4 h-4" />
                        ) : (
                          <ChevronRight className="w-4 h-4 rotate-90" />
                        )}
                      </span>
                    </button>
                  </CardHeader>

                  {!isFormCollapsed && (
                    <CardContent className="p-4 sm:p-5">
                      <DynamicForm
                        instanceId={instanceId}
                        fields={fields}
                        defaultValues={savedValues}
                        isLocked={isFormLocked}
                        submittedAt={formSubmittedAt}
                        lockReason={lockReason}
                        onSuccess={() => {
                          toast.success(
                            "Form submitted and locked. Auto-collapsing section…",
                          );
                          setFormSubmittedAt(new Date().toISOString());
                          setIsFormCollapsed(true);
                          handleGenerate();
                          invalidateParentCaches();
                        }}
                      />
                    </CardContent>
                  )}
                </Card>
                );
              })()}

              {/* Authorized Signatures & Vetting Section (Sequential Role-Based Execution) */}
              {signatureRules.length > 0 && (
                <Card className="shadow-xs overflow-hidden border-info/30 bg-card py-0 gap-0">
                  <CardHeader className="px-4 py-3 bg-info-soft/50 border-b border-info/20 [.border-b]:pb-3 gap-1">
                    <CardTitle className="text-sm sm:text-base font-semibold text-foreground flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <ShieldCheck className="w-4 h-4 text-info shrink-0" />
                        <span className="truncate">Workflow Signatures</span>
                      </div>
                      <Badge
                        variant="outline"
                        className="bg-card text-info-soft-foreground border-info/30 text-xs font-mono shrink-0"
                      >
                        {appliedSignatures.length}/{signatureRules.length}{" "}
                        Signed
                      </Badge>
                    </CardTitle>
                    <CardDescription className="text-xs text-muted-foreground">
                      Sequential approval workflow ({templateCode}). Previous
                      signatures must be completed before next role can sign.
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="p-4 space-y-3">
                    {(() => {
                      // Sort rules by display_order sequentially
                      const sortedRules = [...signatureRules].sort(
                        (a, b) =>
                          (a.display_order || 0) - (b.display_order || 0),
                      );

                      return sortedRules.map((rule: any, index: number) => {
                        const rulePerm = rule.sig_permission || rule.role;
                        const isSigned = appliedSignatures.some(
                          (s: any) =>
                            (s.sig_permission || s.role) === rulePerm ||
                            s.role === rule.sig_permission ||
                            s.sig_permission === rule.role
                        );
                        const signedEntry = appliedSignatures.find(
                          (s: any) =>
                            (s.sig_permission || s.role) === rulePerm ||
                            s.role === rule.sig_permission ||
                            s.sig_permission === rule.role
                        );

                        // Check if all previous required steps are completed
                        let isUnlocked = true;
                        let blockedByRole = "";
                        let blockedByStepNumber: number | null = null;
                        const isDraftingOrPrep =
                          (currentState && currentState.toLowerCase() === 'drafting') ||
                          (rule.workflow_state && String(rule.workflow_state).toUpperCase().includes('PREPARATION'));
                        for (let k = 0; k < index; k++) {
                          const prev = sortedRules[k];
                          const prevPerm = prev.sig_permission || prev.role;
                          const isPrevPrep =
                            prev.workflow_state && String(prev.workflow_state).toUpperCase().includes('PREPARATION');
                          // In Drafting / Preparation, co-equal unit roles (e.g. Land Clerk and Surveyor for Form-VII and Form-II) can sign in any order
                          if (
                            isDraftingOrPrep &&
                            (isPrevPrep || String(prev.workflow_state).toLowerCase() === 'drafting') &&
                            (String(rule.sig_permission).includes('form_vii') ||
                              String(prevPerm).includes('form_vii') ||
                              String(rule.sig_permission).includes('form_ii') ||
                              String(prevPerm).includes('form_ii'))
                          ) {
                            continue;
                          }
                          if (
                            prev.is_required &&
                            !appliedSignatures.some(
                              (s: any) =>
                                (s.sig_permission || s.role) === prevPerm ||
                                s.role === prev.sig_permission ||
                                s.sig_permission === prev.role,
                            )
                          ) {
                            isUnlocked = false;
                            blockedByRole = prevPerm;
                            blockedByStepNumber = k + 1;
                            break;
                          }
                        }

                        const blockedByLabel = blockedByRole
                          ? blockedByRole.includes(".sign.")
                            ? blockedByRole.split(".sign.")[1].replace(/_/g, " ")
                            : blockedByRole.replace(/_/g, " ")
                          : "";

                        // rule.sig_permission maintains the exact permission name (e.g. form_xxii.sign.area_land_cell_member)
                        const permName = rule.sig_permission || rule.role;
                        const labelText = permName.includes(".sign.")
                          ? permName.split(".sign.")[1].replace(/_/g, " ")
                          : permName.replace(/_/g, " ");

                        const canCurrentUserSign =
                          userPermissions.includes(permName) ||
                          userPermissions.includes("document.sign") ||
                          userPermissions.includes("*") ||
                          userRoles.some((ur: string) => {
                            const urClean = ur
                              .toLowerCase()
                              .replace(/[^a-z0-9]/g, "");
                            return (
                              urClean.includes("admin") ||
                              urClean.includes("super")
                            );
                          });

                        return (
                          <div
                            key={rule.id || rule.role}
                            className={cn(
                              "rounded-xl border p-3.5 transition-all flex flex-col gap-2.5 overflow-hidden shadow-2xs relative",
                              isSigned
                                ? "border-success/40 bg-success-soft/30"
                                : isUnlocked && canCurrentUserSign
                                  ? "border-brand/40 bg-brand-soft/25 ring-2 ring-brand/20"
                                  : isUnlocked
                                    ? "border-border bg-muted/30"
                                    : "border-border/70 bg-muted/50 opacity-80",
                            )}
                          >
                            {/* Card Box Header */}
                            <div className="flex items-start justify-between border-b pb-2 gap-2 border-border/80">
                              <div className="flex items-start gap-2 min-w-0">
                                <span
                                  className={cn(
                                    "w-5 h-5 rounded-full font-mono text-xs flex items-center justify-center font-bold shrink-0 mt-0.5",
                                    isSigned
                                      ? "bg-success-solid text-success-foreground"
                                      : isUnlocked && canCurrentUserSign
                                        ? "bg-brand text-brand-foreground"
                                        : "bg-muted-foreground text-background",
                                  )}
                                >
                                  {index + 1}
                                </span>
                                <span className="font-bold text-xs text-foreground break-words uppercase tracking-wide leading-snug">
                                  {labelText}
                                </span>
                              </div>

                              {isSigned ? (
                                <Badge className="bg-success-solid text-success-foreground hover:bg-success-solid text-xs gap-1 font-semibold shrink-0 shadow-2xs">
                                  <CheckCircle2 className="w-3 h-3" /> Signed
                                </Badge>
                              ) : isReadOnly ? (
                                <Badge
                                  variant="outline"
                                  className="text-xs text-warning-soft-foreground border-warning/30 bg-warning-soft shrink-0 font-normal gap-1"
                                >
                                  <Lock className="w-3 h-3" /> Locked
                                </Badge>
                              ) : !isUnlocked ? (
                                <Badge
                                  variant="outline"
                                  className="text-xs text-muted-foreground border-border bg-muted shrink-0 font-normal"
                                >
                                  Step {blockedByStepNumber ?? index} Pending
                                </Badge>
                              ) : canCurrentUserSign ? (
                                <Badge className="bg-brand text-brand-foreground text-xs font-semibold shrink-0">
                                  Action Required
                                </Badge>
                              ) : (
                                <Badge
                                  variant="outline"
                                  className="text-xs text-warning-soft-foreground border-warning/40 bg-warning-soft/60 shrink-0 font-normal"
                                >
                                  Awaiting Signee
                                </Badge>
                              )}
                            </div>

                            {/* Card Box Content Body */}
                            {isSigned && signedEntry ? (
                              <div className="bg-card p-2.5 rounded-lg border border-success/30 shadow-2xs space-y-1 overflow-hidden">
                                <div className="flex items-center justify-between text-xs gap-2">
                                  <span className="text-muted-foreground text-xs font-medium shrink-0">
                                    Signed By:
                                  </span>
                                  <span className="font-semibold text-foreground truncate text-right">
                                    {signedEntry.signatureText ||
                                      signedEntry.userName}
                                  </span>
                                </div>
                                <div className="flex items-center justify-between text-xs text-muted-foreground pt-1 border-t border-border gap-2">
                                  <span className="shrink-0">Timestamp:</span>
                                  <span className="font-mono font-medium text-success-soft-foreground truncate">
                                    {new Date(
                                      signedEntry.signedAt,
                                    ).toLocaleString("en-IN")}
                                  </span>
                                </div>
                              </div>
                            ) : isReadOnly ? (
                              <div className="p-2.5 rounded-lg bg-warning-soft border border-warning/30 text-xs text-warning-soft-foreground flex items-start gap-2">
                                <Lock className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                                <span>
                                  {effectiveReadOnlyReason ||
                                    "Signing is disabled in read-only mode."}
                                </span>
                              </div>
                            ) : !isUnlocked ? (
                              <div className="p-2.5 rounded-lg bg-muted/60 border border-border text-xs text-muted-foreground italic flex items-start gap-2">
                                <Lock className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                                <span>
                                  Unlocks after Step {blockedByStepNumber ?? index}
                                  {blockedByLabel ? ` (${blockedByLabel})` : ""} signature completion.
                                </span>
                              </div>
                            ) : canCurrentUserSign ? (
                              <div className="space-y-2">
                                <div className="text-xs bg-card p-2 rounded-md border border-border flex items-center justify-between gap-2">
                                  <span className="text-muted-foreground text-xs shrink-0">
                                    Authenticated Signee:
                                  </span>
                                  <span className="font-semibold text-foreground text-xs truncate">
                                    {userName}
                                  </span>
                                </div>
                                <Button
                                  type="button"
                                  variant="info"
                                  size="sm"
                                  className="w-full text-xs h-auto min-h-8 py-2 px-3 whitespace-normal text-left justify-center shadow-xs font-semibold cursor-pointer gap-1.5"
                                  disabled={isSigning || !isUnlocked}
                                  onClick={() => handleSignDocument(rulePerm)}
                                >
                                  {isSigning ? (
                                    <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0" />
                                  ) : (
                                    <PenTool className="w-3.5 h-3.5 shrink-0" />
                                  )}
                                  <span className="break-words">
                                    Sign Document as {labelText}
                                  </span>
                                </Button>
                              </div>
                            ) : (
                              <div className="p-2.5 rounded-lg bg-warning-soft/70 border border-warning/30 text-xs text-warning-soft-foreground leading-relaxed break-words">
                                Requires permission{" "}
                                <code className="bg-background/80 text-foreground px-1.5 py-0.5 rounded font-mono text-xs font-semibold break-all border border-warning/20">
                                  {permName}
                                </code>{" "}
                                to sign this step.
                              </div>
                            )}
                          </div>
                        );
                      });
                    })()}
                  </CardContent>
                </Card>
              )}
            </div>
          </aside>
        </div>
      </DialogContent>
    </Dialog>
  );
}
