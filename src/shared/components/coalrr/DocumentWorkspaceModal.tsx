"use client";

import React, { useState, useEffect, useReducer, useRef, useCallback } from "react";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
  DialogClose,
} from "@/shared/components/ui/dialog";
import { Button } from "@/shared/components/ui/button";
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from "@/shared/components/ui/card";
import { Badge } from "@/shared/components/ui/badge";
import { Separator } from "@/shared/components/ui/separator";
import { DynamicForm } from "./DynamicForm";
import { FilePreview } from "@/modules/file-management/components/FilePreview";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import { useQueryClient } from "@tanstack/react-query";
import { useAppTranslation } from "@/localization/hooks/useAppTranslation";
import { WizardShell } from "./WizardShell";
import { DocumentFieldControl, type DocumentFormField } from "./DocumentFieldControl";
import { DocumentFormStepper } from "./DocumentFormStepper";
import { DocumentSignatureTimeline, type DocumentSignatureRule } from "./DocumentSignatureTimeline";
import { Loader2, FileText, ChevronRight, ChevronLeft, PenTool, AlertCircle, X, Download, CheckCircle2, ShieldCheck } from "lucide-react";
import { useEffect as useUseEffect } from "react";

interface DocumentWorkspaceModalProps {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  templateCode: string;
  businessId: string;
  contextId?: string;
  extraData?: Record<string, any>;
}

/** Runtime phase of the workspace modal. */
type WorkspacePhase =
  | "loading"
  | "error"
  | "intro"
  | "filling" // user is answering questions
  | "submitting" // answers submitted, awaiting server response
  | "generating" // generation in progress
  | "ready" // generated, no signatures or already signed
  | "signing" // at least one pending signature
  | "signed"; // all signatures done

interface WorkspaceState {
  phase: WorkspacePhase;
  error?: string | null;
  isOpen: boolean;
  fileId?: string | null;
  instanceId?: string | null;
  instanceStatus?: string | null;
  generationStatus?: string | null;
  polledStatus?: "QUEUED" | "GENERATING" | "GENERATED" | "STALE" | null;
  formSubmittedAt?: string | null;
  isFormCollapsed?: boolean;
  sidebarOpen?: boolean;
  lastTemplateCode: string;
  savedAnswers?: Record<string, unknown>;
  pollRef?: ReturnType<typeof setTimeout>;
  alreadyInProgress?: boolean;
  signatureData?: Array<{ signatureText?: string; userName?: string; signedAt?: string }>;
  signatureRules?: DocumentSignatureRule[];
  userName?: string;
  userEmail?: string;
  userPermissions?: string[];
  userRoles?: string[];
  hasTemplateFields?: boolean;
  fields?: Array<Record<string, unknown>>;
}

type WorkspaceActionType =
  | "setPhase"
  | "setError"
  | "setFileId"
  | "setInstanceStatus"
  | "setGenerationStatus"
  | "setPolledStatus"
  | "setFormSubmittedAt"
  | "setIsFormCollapsed"
  | "setSidebarOpen"
  | "setLastTemplateCode"
  | "setSavedAnswers"
  | "setPollRef"
  | "setAlreadyInProgress"
  | "reset";

interface WorkspaceAction {
  type: WorkspaceActionType;
  payload: Partial<WorkspaceState>;
}

function workspaceReducer(state: WorkspaceState, action: WorkspaceAction): WorkspaceState {
  switch (action.type) {
    case "setPhase":
      return { ...state, phase: action.payload.phase ?? state.phase };
    case "setError":
      return { ...state, error: action.payload.error, phase: action.payload.phase ?? "error" };
    case "setFileId":
      return { ...state, fileId: action.payload.fileId };
    case "setInstanceStatus":
      return { ...state, instanceStatus: action.payload.instanceStatus };
    case "setGenerationStatus":
      return { ...state, generationStatus: action.payload.generationStatus ?? null };
    case "setPolledStatus":
      return { ...state, polledStatus: action.payload.polledStatus };
    case "setFormSubmittedAt":
      return { ...state, formSubmittedAt: action.payload.formSubmittedAt };
    case "setIsFormCollapsed":
      return { ...state, isFormCollapsed: action.payload.isFormCollapsed };
    case "setSidebarOpen":
      return { ...state, sidebarOpen: action.payload.sidebarOpen };
    case "setLastTemplateCode":
      return { ...state, lastTemplateCode: action.payload.lastTemplateCode ?? state.lastTemplateCode };
    case "setSavedAnswers":
      return { ...state, savedAnswers: action.payload.savedAnswers ?? state.savedAnswers };
    case "setPollRef":
      if (state.pollRef) clearTimeout(state.pollRef);
      return { ...state, pollRef: action.payload.pollRef };
    case "setAlreadyInProgress":
      return { ...state, alreadyInProgress: action.payload.alreadyInProgress };
    case "reset":
      return initialState;
    default:
      return state;
  }
}

const initialState: WorkspaceState = {
  phase: "loading",
  error: null,
  isOpen: false,
  fileId: null,
  instanceStatus: null,
  generationStatus: null,
  polledStatus: null,
  formSubmittedAt: null,
  isFormCollapsed: false,
  sidebarOpen: true,
  lastTemplateCode: "",
  savedAnswers: undefined,
  pollRef: undefined,
  alreadyInProgress: false,
};

export function DocumentWorkspaceModal({
  isOpen,
  onOpenChange,
  templateCode,
  businessId,
  contextId,
  extraData,
}: DocumentWorkspaceModalProps) {
  const queryClient = useQueryClient();
  const t = useAppTranslation("document_engine");

  const [state, dispatch] = useReducer(workspaceReducer, initialState);

  // Sync phase with open/close
  useUseEffect(() => {
    if (!isOpen && state.phase !== "loading") {
      dispatch({ type: "reset", payload: {} });
    }
    if (isOpen) {
      dispatch({ type: "setPhase", payload: { phase: "loading" } });
      dispatch({ type: "setLastTemplateCode", payload: { lastTemplateCode: templateCode } });
    }
  }, [isOpen]);

  const invalidateParentCaches = () => {
    queryClient.invalidateQueries({ queryKey: ["checklist"] });
    queryClient.invalidateQueries({ queryKey: ["proposal-section-status"] });
    queryClient.invalidateQueries({ queryKey: ["workflow-snapshot"] });
    queryClient.invalidateQueries({ queryKey: ["proposal-detail"] });
    queryClient.invalidateQueries({ queryKey: ["proposal"] });
  };

  // -------------------------------------------------------------------------
  // Fetch workspace — single place, with AbortController + catch
  // -------------------------------------------------------------------------
  const abortControllerRef = useRef<AbortController | null>(null);
  const fetchWorkspace = useCallback(async () => {
    if (abortControllerRef.current) abortControllerRef.current.abort();
    abortControllerRef.current = new AbortController();

    try {
      const res = await fetch("/api/document-engine/workspace", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          templateCode,
          applicationId: businessId,
          extraData,
          contextId: contextId || undefined,
        }),
        signal: abortControllerRef.current.signal,
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      return {
        success: data.success,
        instance: data.instance ?? null,
        fields: data.fields ?? [],
        signatures: data.signatures ?? [],
        userRoles: data.userRoles ?? [],
        userPermissions: data.userPermissions ?? [],
        userName: data.userName ?? "",
        userEmail: data.userEmail ?? "",
        instanceId: data.instance?.id ?? null,
        pdfFileId: data.instance?.pdf_file_id ?? data.instance?.generated_docx_path ?? null,
        status: data.instance?.status ?? "DRAFT",
        formSubmittedAt: data.instance?.form_submitted_at ?? null,
        signatureData: data.instance?.signature_data ?? [],
        signatureRules: data.signatures ?? [],
      };
    } catch (e: any) {
      return {
        success: false,
        error: e?.message ?? t("workspace.fetchError", "Failed to load workspace"),
        instance: null,
        fields: [],
        signatures: [],
        userRoles: [],
        userPermissions: [],
        userName: "",
        userEmail: "",
        instanceId: null,
        pdfFileId: null,
        status: "DRAFT",
        formSubmittedAt: null,
        signatureData: [],
        signatureRules: [],
      };
    }
  }, [templateCode, businessId, extraData, contextId, t]);

  // -------------------------------------------------------------------------
  // Poll workspace (bounded interval, stopped on unmount)
  // -------------------------------------------------------------------------
  useUseEffect(() => {
    let cancelled = false;
    const poll = async () => {
      try {
        const data = await fetchWorkspace();
        if (cancelled) return;
        if (!data.success) {
          dispatch({ type: "setError", payload: { error: data.error, phase: "error" } });
          return;
        }
        const { instanceId, pdfFileId, status, formSubmittedAt, signatureData, generationStatus } =
          data.instance ?? data;
        const signatureRules = data.signatures ?? [];

        dispatch({ type: "setFileId", payload: { fileId: pdfFileId } });
        dispatch({ type: "setInstanceStatus", payload: { instanceStatus: status } });
        dispatch({ type: "setGenerationStatus", payload: { generationStatus } });
        dispatch({ type: "setFormSubmittedAt", payload: { formSubmittedAt } });

        // Polled status for the pipeline strip
        let polled: "QUEUED" | "GENERATING" | "GENERATED" | "STALE" = "STALE";
        if (status === "QUEUED") polled = "QUEUED";
        else if (status === "GENERATING") polled = "GENERATING";
        else if (status === "GENERATED") polled = "GENERATED";
        else if (status === "STALE") polled = "STALE";
        dispatch({ type: "setPolledStatus", payload: { polledStatus: polled } });

        // Signature data
        dispatch({
          type: "setSavedAnswers",
          payload: {
            savedAnswers:
              signatureData?.reduce(
                (acc, sig) => {
                  const perm = sig.sig_permission || sig.role || "";
                  acc[perm] = {
                    signatureText: sig.signatureText,
                    userName: sig.userName,
                    signedAt: sig.signedAt,
                  };
                  return acc;
                },
                {} as Record<string, { signatureText?: string; userName?: string; signedAt?: string }>
              ) ?? {},
          },
        });
        dispatch({ type: "setSavedAnswers", payload: { signatureRules } });

        // Phase logic
        if (!pdfFileId && formSubmittedAt) {
          // submitted but not generated yet
        } else if (pdfFileId && !formSubmittedAt) {
          dispatch({ type: "setPhase", payload: { phase: "generating" } });
        } else if (pdfFileId && formSubmittedAt) {
          if (signatureData && signatureData.length > 0) {
            dispatch({ type: "setPhase", payload: { phase: "signing" } });
          } else {
            dispatch({ type: "setPhase", payload: { phase: "ready" } });
          }
        } else if (!pdfFileId && !formSubmittedAt) {
          dispatch({ type: "setPhase", payload: { phase: "filling" } });
        }
      } catch (_) {
        // expected when aborted
      }
    };
    const id = setInterval(poll, 1200);
    poll();
    return () => {
      cancelled = true;
      clearInterval(id);
    };
  }, [fetchWorkspace]);

  // cleanup
  useUseEffect(() => {
    return () => {
      if (abortControllerRef.current) abortControllerRef.current.abort();
      if (state.pollRef) clearTimeout(state.pollRef);
    };
  }, []);

  // -------------------------------------------------------------------------
  // Handle generate
  // -------------------------------------------------------------------------
  const handleGenerate = async (idToUse = state.fileId ?? state.instanceId) => {
    if (!idToUse) {
      toast.error(t("workspace.noInstance", "No document instance to generate."));
      return;
    }
    if (state.alreadyInProgress) {
      toast.info(t("workspace.generationInProgress", "Document generation is already in progress."));
      return;
    }
    dispatch({ type: "setPhase", payload: { phase: "generating" } });
    try {
      const res = await fetch("/api/document-engine/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ instanceId: idToUse }),
      });
      const data = await res.json();
      if (data.success) {
        toast.success(t("workspace.genQueued", "Document generation queued."));
      } else {
        toast.error(t("workspace.genFailed", "Failed to queue document: ") + (data.error || "Unknown error"));
        dispatch({ type: "setPhase", payload: { phase: "ready" } });
      }
    } catch (err: any) {
      toast.error(t("workspace.genError", "Failed to queue document generation: ") + err.message);
      dispatch({ type: "setPhase", payload: { phase: "ready" } });
    }
  };

  // -------------------------------------------------------------------------
  // Handle signature
  // -------------------------------------------------------------------------
  const handleSignDocument = async (permission: string) => {
    try {
      const res = await fetch("/api/document-engine/sign", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          instanceId: state.instanceId ?? "",
          role: permission,
          sig_permission: permission,
          signatureText:
            (state.savedAnswers?.[permission] as { signatureText?: string } | undefined)
              ?.signatureText ??
            state.userName ??
            "Signed & Vetted",
        }),
      });
      const data = await res.json();
      if (data.success) {
        toast.success(t("workspace.signSuccess", "Document signed successfully!"));
        dispatch({
          type: "setPhase",
          payload: {
            phase:
              state.savedAnswers && Object.keys(state.savedAnswers).length > 0 ? "signing" : "signed",
          },
        });
      } else {
        toast.error(data.error || t("workspace.signFailed", "Failed to sign document"));
      }
    } catch (err: any) {
      toast.error(t("workspace.signError", "Failed to sign document: ") + err.message);
    }
  };

  // -------------------------------------------------------------------------
  // Derived state — defined BEFORE render so it's available in JSX
  // -------------------------------------------------------------------------
  const {
    phase,
    error,
    fileId,
    instanceStatus,
    generationStatus,
    polledStatus,
    formSubmittedAt,
    isFormCollapsed,
    sidebarOpen,
    lastTemplateCode,
    savedAnswers,
    hasTemplateFields,
    fields,
  } = state;

  const totalSigned = React.useMemo(() => {
    if (!savedAnswers) return 0;
    let count = 0;
    for (const key of Object.keys(savedAnswers)) {
      const entry = savedAnswers[key] as { signatureText?: string } | undefined;
      if (entry?.signatureText) count++;
    }
    return count;
  }, [savedAnswers]);

  // Pipeline strip labels
  const pipeline = React.useMemo(() => {
    return {
      fill: t("pipeline.fill", "Fill"),
      submit: t("pipeline.submit", "Submit"),
      generate: t("pipeline.generate", "Generate"),
      sign: t("pipeline.sign", "Sign"),
      download: t("pipeline.download", "Download"),
    };
  }, [t]);

  // -------------------------------------------------------------------------
  // Render
  // -------------------------------------------------------------------------
  return (
    <Dialog open={isOpen} onOpenChange={onOpenChange}>
      <DialogContent
        showCloseButton={false}
        max-w-none
        max-h-none
        rounded-none
        p-0
        gap-0
        overflow-hidden
        bg-muted-50
        className="inset-0 translate-x-0 translate-y-0 h-[100dvh] max-h-[100dvh] w-screen max-w-none rounded-none border-0 p-0 sm:p-0 gap-0 overflow-hidden flex flex-col"
      >
        {/* Header */}
        <header className="h-16 bg-white/95 backdrop-blur border-b flex items-center justify-between px-6 shrink-0 shadow-sm print:hidden">
          <div className="flex items-center gap-4">
            <div className="bg-primary/10 p-2 rounded-lg shadow-sm">
              <FileText className="w-5 h-5 text-primary" />
            </div>
            <div>
              <DialogTitle className="font-semibold text-lg tracking-tight text-muted-900 leading-tight">
                {t("modal.title", "Document Workspace")}
              </DialogTitle>
              <DialogDescription className="flex items-center gap-1 mt-0.5">
                <span className="text-xs text-muted-foreground">Editing</span>
                <Badge
                  variant="secondary"
                  className="font-mono text-xs px-1.5 py-0 shadow-none h-4 bg-muted-100 text-muted-600"
                >
                  {templateCode}
                </Badge>
              </DialogDescription>
            </div>
          </div>

          {/* Close button – only one */}
          <Button
            variant="ghost"
            size="icon"
            onClick={() => onOpenChange(false)}
            title={t("common.close", "Close")}
            className="text-muted-500 hover:text-destructive hover:bg-destructive/10 transition-colors"
          >
            <X className="w-5 h-5" />
          </Button>
        </header>

        {/* Body */}
        <div className="flex-1 flex overflow-hidden relative">
          {/* Left: Preview */}
          <div className="flex-1 h-full overflow-hidden bg-muted-100/50 flex flex-col relative">
            {phase === "loading" ? (
              <div className="flex-1 flex items-center justify-center">
                <Loader2 className="w-8 h-8 animate-spin text-muted-foreground" />
              </div>
            ) : error ? (
              <div className="flex-1 flex items-center justify-center p-8">
                <Card className="max-w-md w-full border-destructive/20 shadow-sm">
                  <CardHeader className="text-center pb-4">
                    <div className="mx-auto bg-destructive/10 p-3 rounded-full w-12 h-12 flex items-center justify-center mb-2">
                      <AlertCircle className="w-6 h-6 text-destructive" />
                    </div>
                    <CardTitle className="text-destructive">
                      {t("modal.errorTitle", "Workspace Error")}
                    </CardTitle>
                    <CardDescription>
                      {error ?? t("modal.errorBody", "Failed to start workspace")}
                    </CardDescription>
                  </CardHeader>
                </Card>
              </div>
            ) : fileId ? (
              <FilePreview
                key={`${fileId}_${Date.now()}`}
                file_id={fileId}
                mime_type="application/pdf"
                original_name={`${templateCode}.pdf`}
                className="flex-1 w-full h-full overflow-hidden"
              />
            ) : phase === "intro" && !hasTemplateFields ? (
              // No fields for this template – show "no additional info required"
              <div className="flex-1 flex items-center justify-center p-8">
                <Card className="max-w-md w-full shadow-sm text-center border-muted-200/60 bg-white/50 backdrop-blur">
                  <CardContent className="pt-10 pb-8 flex flex-col items-center">
                    <div className="bg-primary/5 p-4 rounded-full mb-4">
                      <FileText className="w-10 h-10 text-primary/40" />
                    </div>
                    <h3 className="font-semibold text-xl mb-2 text-muted-800">
                      {t("modal.noFieldsTitle", "No additional information required")}
                    </h3>
                    <p className="text-sm text-muted-foreground mb-6">
                      {t(
                        "modal.noFieldsBody",
                        "This template does not have any required information fields. Click Generate to create the document.",
                        "This template does not have any required information fields. Click Generate to create the document.",
                      )}
                    </p>
                    <Button
                      onClick={() => handleGenerate()}
                      disabled={false}
                      className="shadow-sm"
                    >
                      {t("modal.noFieldsGenerate", "Generate Document")}
                    </Button>
                  </CardContent>
                </Card>
              </div>
            ) : (
              <div className="flex-1 flex items-center justify-center p-8">
                <Card className="max-w-md w-full shadow-sm text-center border-muted-200/60 bg-white/50 backdrop-blur">
                  <CardContent className="pt-10 pb-8 flex flex-col items-center">
                    <div className="bg-primary/5 p-4 rounded-full mb-4">
                      <FileText className="w-10 h-10 text-primary/40" />
                    </div>
                    <h3 className="font-semibold text-xl mb-2 text-muted-800">
                      {t("modal.noDocTitle", "No Document Generated Yet")}
                    </h3>
                    <p className="text-sm text-muted-foreground mb-6">
                      {t(
                        "modal.noDocBody",
                        "Please fill out the required information in the stepper and click Generate when ready.",
                        "Please fill out the required information in the stepper and click Generate when ready.",
                      )}
                    </p>
                    <Button
                      onClick={() => handleGenerate()}
                      disabled={false}
                      className="shadow-sm"
                    >
                      {t("modal.generateBtn", "Generate Document")}
                    </Button>
                  </CardContent>
                </Card>
              </div>
            )}
          </div>

          {/* Right: Stepper + Signatures */}
          <div
            className={cn(
              "h-full bg-muted-50/30 border-l shadow-[inset_1px_0_0_0_rgba(0,0,0,0.05)] transition-all duration-300 ease-in-out shrink-0 z-10 flex flex-col relative overflow-hidden",
              sidebarOpen ? "w-[450px]" : "w-0 overflow-hidden opacity-0",
            )}
          >
            <div className="flex-1 overflow-y-auto p-6 space-y-6 max-h-full [&::-webkit-scrollbar]:w-1.5 [&::-webkit-scrollbar-thumb]:bg-muted-300 [&::-webkit-scrollbar-thumb]:rounded">

              {/* Additional Information Stepper */}
              {hasTemplateFields && !fileId && phase !== "generating" && phase !== "signed" ? (
                <DocumentFormStepper
                  fields={(fields ?? []) as unknown as DocumentFormField[]}
                  templateLabel={templateCode}
                  initialAnswers={savedAnswers ?? {}}
                  submitting={phase === "submitting"}
                  submitLabel={t("form.submit", "Submit & Generate")}
                  onSubmit={async (answers: Record<string, unknown>) => {
                    dispatch({ type: "setPhase", payload: { phase: "submitting" } });
                    try {
                      const saveRes = await fetch("/api/document-engine/save-form", {
                        method: "POST",
                        headers: { "Content-Type": "application/json" },
                        body: JSON.stringify({
                          instanceId: state.instanceId ?? "",
                          formData: answers,
                        }),
                      });
                      const saveData = await saveRes.json();
                      if (!saveData.success) {
                        toast.error(
                          t("workspace.saveFailed", "Failed to save form data: ") + (saveData.error || "Unknown error"),
                        );
                        dispatch({ type: "setPhase", payload: { phase: "filling" } });
                        return;
                      }
                      await handleGenerate(state.instanceId ?? undefined);
                      dispatch({ type: "setPhase", payload: { phase: "generating" } });
                    } catch (err: any) {
                      toast.error(t("workspace.saveError", "Error saving form data: ") + err.message);
      dispatch({ type: "setPhase", payload: { phase: "filling" } });
                    }
                  }}
                />
              ) : null}

              {/* Signatures */}
              {state.instanceStatus && state.instanceStatus !== "DRAFT" && (
                <DocumentSignatureTimeline
                  rules={state.signatureRules ?? []}
                  appliedSignatures={
                    Object.entries(savedAnswers ?? {}).map(([perm, sig]) => {
                      const s = sig as { signatureText?: string; userName?: string; signedAt?: string } | undefined;
                      return ({
                        sig_permission: perm,
                        signatureText: s?.signatureText,
                        userName: s?.userName,
                        signedAt: s?.signedAt,
                      });
                    })
                  }
                  userPermissions={state.userPermissions ?? []}
                  userRoles={state.userRoles ?? []}
                  userName={state.userName ?? state.userEmail ?? "Authorized Signee"}
                  currentState={instanceStatus ?? "DRAFT"}
                  isSigning={phase === "signing"}
                  onSign={handleSignDocument}
                />
              )}
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}


