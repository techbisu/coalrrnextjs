"use client";

import * as React from "react";
import Link from "next/link";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/shared/components/ui/button";
import { Badge } from "@/shared/components/ui/badge";
import { Input } from "@/shared/components/ui/input";
import { Label } from "@/shared/components/ui/label";
import { Dialog, DialogContent, DialogTitle } from "@/shared/components/ui/dialog";
import {
  Tabs,
  TabsList,
  TabsTrigger,
  TabsContent,
} from "@/shared/components/ui/tabs";
import {
  DataTable,
  SectionCard,
  DocumentWorkspaceModal,
} from "@/shared/components/coalrr";
import type { Column } from "@/shared/components/coalrr";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import {
  FileText,
  Plus,
  Pencil,
  UploadCloud,
  Eye,
  PenTool,
  ShieldCheck,
  FileCheck,
  Clock,
  Search,
  X,
  CheckSquare,
  CheckCircle2,
  Sparkles,
  FileDown,
  Loader2,
  Users,
  Layers,
  Megaphone,
  AlertTriangle,
} from "lucide-react";
// @ts-ignore — JSZip types missing; JSZip is imported as a runtime dependency only
import JSZip from "jszip";

// Modular Sub-Components
import type { Claim } from "../claims/ClaimTypes";
import { fetchClaims, fetchPlots, fetchProjects, fetchForm2Batches, fetchForm3Batches, getDisplayPlotNo } from "../claims/ClaimTypes";
import { ClaimStatusBadge } from "../claims/ClaimStatusBadge";
import { FormIUploadWorkspaceModal } from "../claims/FormIUploadWorkspaceModal";
import { FormISubmissionSuccessDialog } from "../claims/FormISubmissionSuccessDialog";
import { ClaimReviewCertifyView } from "../claims/ClaimReviewCertifyView";
import { ClaimECLView } from "../claims/ClaimECLView";
import { Wizard } from "../claims/FormIWizardForm";
import { formatFixedNumber } from "@/lib/utils/formatters";
import { WORKFLOW_STAGE, dbValueToWorkflowStage } from "@/core/config/workflow-stages";

export interface Form2BatchRecord {
  batchId: string;
  instanceId?: string;
  claimIds: string[];
  claimCodes: string[];
  claimantNames: string[];
  mouza: string;
  totalPlots: number;
  totalShareAcres: number;
  createdAt: string;
  status?: string;
  signatureInfo?: {
    signed: boolean;
    isFullySigned?: boolean;
    signedCount?: number;
    totalSignatures?: number;
    pendingRole?: string | null;
    role: string | null;
    signeeName: string | null;
    signedAt: string | null;
  };
}

export interface Form3BatchRecord {
  batchId: string;
  instanceId?: string;
  proposalRef?: string;
  boardSanctionNo?: string;
  employmentCategory?: string;
  nomineeName?: string;
  nomineeRelation?: string;
  compensationAmount?: string;
  claimIds: string[];
  claimCodes: string[];
  claimantNames: string[];
  mouza: string;
  totalPlots: number;
  totalShareAcres: number;
  createdAt: string;
  status?: string;
  signatureInfo?: {
    signed: boolean;
    role: string | null;
    signeeName: string | null;
    signedAt: string | null;
  };
}

export interface Form3RowItem {
  id: string;
  slNo: number;
  batchId: string;
  proposalRef: string;
  boardSanctionNo: string;
  claimCode: string;
  claimantName: string;
  fatherName: string;
  mouza: string;
  shareAcres: number;
  employmentCategory: string;
  nomineeName: string;
  nomineeRelation: string;
  createdAt: string;
}

export interface PublicNoticeRecord {
  id: string;
  claim_id: string;
  claim_code: string;
  claimant_name: string;
  mouza: string;
  state: string;
  notice_type: string;
  published_at: string;
  expires_at: string | null;
  days_remaining: number;
  is_window_active: boolean;
  freezes: Array<{
    freeze_id: string;
    freeze_type: string;
    status: string;
    reason: string;
  }>;
}

import { useAuth } from "@/core/authorization/providers/AuthProvider";
import { useRole } from "@/core/authorization/hooks/useRole";
import { usePermission } from "@/core/authorization/hooks/usePermission";
import { useAppTranslation } from "@/localization/hooks/useAppTranslation";

export { getDisplayPlotNo, ClaimStatusBadge };

export interface FormIWizardViewProps {
  initialMode?: "list" | "wizard" | "view" | "ecl_view";
  initialClaim?: Claim | null;
  citizenProfile?: any;
  onBack?: () => void;
  onClaimSubmitted?: (claim: Claim) => void;
  allowApply?: boolean;
}

function LandLoserAvatar({ photoDocId, name }: { photoDocId?: string | null; name: string }) {
  const [hasError, setHasError] = React.useState(false)
  const initial = (name?.[0] || 'U').toUpperCase()

  if (!photoDocId || hasError) {
    return (
      <div className="w-10 h-10 rounded-full bg-emerald-50 dark:bg-emerald-950/60 border border-emerald-300 dark:border-emerald-800 flex items-center justify-center text-xs font-bold text-emerald-800 dark:text-emerald-200 shrink-0">
        {initial}
      </div>
    )
  }

  return (
    <img
      src={`/api/files/${photoDocId}/download`}
      alt={name || 'Applicant'}
      className="w-10 h-10 rounded-full object-cover border-2 border-emerald-500/40 shadow-xs shrink-0 bg-slate-100 dark:bg-slate-800"
      onError={() => setHasError(true)}
    />
  )
}

export function FormIWizardView({
  initialMode = "list",
  initialClaim = null,
  citizenProfile,
  onBack,
  onClaimSubmitted,
  allowApply,
}: FormIWizardViewProps = {}) {
  const t = useAppTranslation("form_i_claim");
  const { user } = useAuth();
  const { hasRole, hasAnyRole } = useRole();
  const { hasPermission } = usePermission();
  const isCitizen = Boolean(citizenProfile) || allowApply === true || user?.tenant_id === "public" || hasRole("citizen");
  const isAdmin = hasAnyRole(["admin", "Super Administrator", "Super Admin"]);
  const canPublishNotice =
    isAdmin ||
    hasAnyRole(["AreaLandOfficer", "AreaGeneralManager", "Area Land Officer", "Area General Manager"]) ||
    hasPermission("claim.publish_form_iii") ||
    hasPermission("*");
  const canApply = allowApply !== undefined ? allowApply : isCitizen;
  const queryClient = useQueryClient();

  const [mode, setMode] = React.useState<
    "list" | "wizard" | "view" | "ecl_view"
  >(initialMode === "wizard" && !canApply ? "list" : initialMode);
  const [activeTab, setActiveTab] = React.useState("form_i");

  const [viewingClaim, setViewingClaim] = React.useState<Claim | null>(initialClaim);
  const [uploadingClaim, setUploadingClaim] = React.useState<Claim | null>(
    null
  );
  const [editingClaim, setEditingClaim] = React.useState<Claim | null>(initialClaim);
  const [submittedSuccessClaim, setSubmittedSuccessClaim] = React.useState<Claim | null>(null);

  // Synchronize mode to 'list' when apply is no longer available (canApply=false)
  // and we're in wizard mode without an editing claim. This is a legitimate
  // state synchronization, not a cascading render.
  React.useEffect(() => {
    if (!canApply && mode === "wizard" && !editingClaim) {
      // legitimate state sync, not cascading render
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setMode("list");
    }
  }, [canApply, mode, editingClaim]);

  // Filter & Search states for Form 1 Claims Card
  const [searchQuery, setSearchQuery] = React.useState("");
  const [statusFilter, setStatusFilter] = React.useState("ALL");
  const [projectFilter, setProjectFilter] = React.useState("ALL");
  const [selectedClaimIds, setSelectedClaimIds] = React.useState<string[]>([]);
  const [isBatchGenerating, setIsBatchGenerating] = React.useState(false);

  // Track combined Form 2 Batch entries in Tab 2
  const [form2Batches, setForm2Batches] = React.useState<Form2BatchRecord[]>([]);

  // Document Engine Workspace modal state
  const [isWorkspaceOpen, setIsWorkspaceOpen] = React.useState(false);
  const [workspaceTemplateCode, setWorkspaceTemplateCode] = React.useState("FORM_I");
  const [workspaceClaimId, setWorkspaceClaimId] = React.useState<string | null>(null);

  const { data: claims, isLoading } = useQuery({
    queryKey: ["claims"],
    queryFn: fetchClaims,
  });

  const { data: projects } = useQuery({
    queryKey: ["projects"],
    queryFn: fetchProjects,
  });

  // Query Form 2 Batch records from PostgreSQL DB for persistence across page refreshes!
  const { data: dbForm2Batches, refetch: refetchForm2Batches } = useQuery({
    queryKey: ["form2_batches"],
    queryFn: fetchForm2Batches,
  });

  // Query Form 3 Batch records from PostgreSQL DB for Tab 3 Allotment Registry
  const { data: dbForm3Batches } = useQuery({
    queryKey: ["form3_batches"],
    queryFn: fetchForm3Batches,
  });

  const form3BatchesList = React.useMemo(() => {
    return Array.isArray(dbForm3Batches) ? (dbForm3Batches as Form3BatchRecord[]) : [];
  }, [dbForm3Batches]);

  // Query Form-III Statutory 21-Day Public Notices from PostgreSQL DB (citizen safe fallback)
  const {
    data: dbNoticesData,
    refetch: refetchNotices,
    isLoading: isNoticesLoading,
  } = useQuery({
    queryKey: ["claims_public_notices"],
    queryFn: async () => {
      let res = await fetch("/api/citizen/claims/form-iii-batch");
      if (!res.ok) {
        res = await fetch("/api/claims/publish-form-iii");
      }
      if (!res.ok) return [];
      const json = await res.json();
      return Array.isArray(json.notices) ? (json.notices as PublicNoticeRecord[]) : [];
    },
  });

  const noticesList = React.useMemo(() => {
    return Array.isArray(dbNoticesData) ? dbNoticesData : [];
  }, [dbNoticesData]);

  const [isPublishingNotice, setIsPublishingNotice] = React.useState(false);

  const handlePublishNotice = async (batchOrClaimId: string) => {
    setIsPublishingNotice(true);
    try {
      const res = await fetch("/api/claims/publish-form-iii", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ batch_id: batchOrClaimId, window_days: 21 }),
      });
      const data = await res.json();
      if (data.success) {
        toast.success("Statutory 21-Day Form-III Public Notice published successfully!", {
          description: "21-day statutory countdown started (Dual freezes PAYOUT_FROZEN & POSSESSION_FROZEN active under BR-08).",
        });
        refetchNotices();
        queryClient.invalidateQueries({ queryKey: ["claims"] });
        setActiveTab("public_notices");
      } else {
        toast.error("Failed to publish notice: " + (data.error || "Unknown error"));
      }
    } catch (err: any) {
      toast.error("Failed to publish notice: " + err.message);
    } finally {
      setIsPublishingNotice(false);
    }
  };

  const form2BatchesList = React.useMemo(() => {
    const dbList = Array.isArray(dbForm2Batches) ? dbForm2Batches : [];
    const map = new Map<string, Form2BatchRecord>();
    dbList.forEach((b: any) => map.set(b.batchId, b));
    form2Batches.forEach((b: any) => map.set(b.batchId, b));
    return Array.from(map.values());
  }, [dbForm2Batches, form2Batches]);

  const generatedForm2ClaimIds = React.useMemo(() => {
    const set = new Set<string>();
    form2BatchesList.forEach((b) => {
      if (Array.isArray(b.claimIds)) {
        b.claimIds.forEach((id) => set.add(id));
      }
    });
    return Array.from(set);
  }, [form2BatchesList]);

  const generatedForm3ClaimIds = React.useMemo(() => {
    const set = new Set<string>();
    form3BatchesList.forEach((b) => {
      if (Array.isArray(b.claimIds)) {
        b.claimIds.forEach((id) => set.add(id));
      }
    });
    return Array.from(set);
  }, [form3BatchesList]);

  // Filtered Claims calculation for Tab 1
  const filteredClaims = React.useMemo(() => {
    if (!claims) return [];
    return claims.filter((c: any) => {
      // 0. Citizen Privacy Isolation Guard
      if (isCitizen && !isAdmin) {
        const uId = ((citizenProfile as any)?.id || user?.id || "").toLowerCase().trim();
        const uPanHash = ((citizenProfile as any)?.pan_hash || (user as any)?.pan_hash || (user as any)?.aadhaar_hash || "").toLowerCase().trim();
        const uPanNo = ((citizenProfile as any)?.pan_number || (user as any)?.pan_number || "").toUpperCase().trim();
        const uOwnerId = ((citizenProfile as any)?.owner_id || (citizenProfile as any)?.land_owner_id || (user as any)?.owner_id || "").toLowerCase().trim();

        const cCitizenId = (c.citizen_id || "").toLowerCase().trim();
        const cEntryBy = (c.entry_by || "").toLowerCase().trim();
        const cOwnerId = (c.owner_id || "").toLowerCase().trim();
        const cPanHash = (c.citizen_id_hash || "").toLowerCase().trim();
        const cMetaStr = typeof c.meta === "string" ? c.meta.toLowerCase() : JSON.stringify(c.meta || {}).toLowerCase();

        const matchesCitizenId = Boolean(uId && cCitizenId && cCitizenId === uId);
        const matchesEntryBy = Boolean(uId && cEntryBy && cEntryBy === uId);
        const matchesOwnerId = Boolean(uOwnerId && cOwnerId && cOwnerId === uOwnerId);

        let matchesPanHash = false;
        if (uPanHash) {
          if (cPanHash && (cPanHash === uPanHash || uPanHash.includes(cPanHash) || cPanHash.includes(uPanHash))) {
            matchesPanHash = true;
          }
          if (cMetaStr && cMetaStr.includes(uPanHash)) {
            matchesPanHash = true;
          }
        }
        if (uPanNo) {
          if (cMetaStr && cMetaStr.includes(uPanNo.toLowerCase())) {
            matchesPanHash = true;
          }
          if (c.pan_number && c.pan_number.toUpperCase().trim() === uPanNo) {
            matchesPanHash = true;
          }
        }

        if (!matchesCitizenId && !matchesEntryBy && !matchesOwnerId && !matchesPanHash) {
          return false;
        }
      }

      // 1. Unified Search (Claim Code, Land Loser Name, EPIC, Father Name)
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        const matchCode = c.claim_code?.toLowerCase().includes(q);
        const matchName = c.claimant_name?.toLowerCase().includes(q);
        const matchEpic = c.epic_no?.toLowerCase().includes(q);
        const matchFather = c.father_husband_name?.toLowerCase().includes(q);
        if (!matchCode && !matchName && !matchEpic && !matchFather) return false;
      }

      // 2. Status Filter
      if (statusFilter !== "ALL") {
        const hasForm3 = generatedForm3ClaimIds.includes(c.id) || !!c.is_form3_generated || !!c.form3_generated;
        const hasForm2 = generatedForm2ClaimIds.includes(c.id) || !!c.is_form2_generated;
        const isApproved =
          dbValueToWorkflowStage(c.ecl_approval_status) === WORKFLOW_STAGE.APPROVED || dbValueToWorkflowStage(c.state) === WORKFLOW_STAGE.APPROVED;
        const isRejected = dbValueToWorkflowStage(c.state) === WORKFLOW_STAGE.REJECTED;
        const hasSignedDoc = !!c.signed_form_i_doc_id;
        const isSubmitted = c.submitted_at || dbValueToWorkflowStage(c.state) === WORKFLOW_STAGE.SUBMITTED;

        if (statusFilter === "FORM_III_GENERATED" && !hasForm3) return false;
        if (statusFilter === "FORM_II_GENERATED" && (!hasForm2 || hasForm3)) return false;
        if (statusFilter === "APPROVED" && (!isApproved || hasForm2 || hasForm3)) return false;
        if (statusFilter === "REJECTED" && !isRejected) return false;
        if (statusFilter === "SUBMITTED" && (!hasSignedDoc || isApproved || isRejected)) return false;
        if (statusFilter === "PENDING_UPLOAD" && (hasSignedDoc || isApproved || isRejected || !isSubmitted)) return false;
        if (statusFilter === "DRAFT" && (isSubmitted || isApproved || isRejected)) return false;
      }

      // 3. Project Filter
      if (projectFilter !== "ALL") {
        const selectedProj = projects?.find((p: any) => p.id === projectFilter);
        const targetId = projectFilter.toLowerCase();
        const targetName = selectedProj?.name?.toLowerCase() || selectedProj?.title?.toLowerCase() || "";
        const targetCode = selectedProj?.project_code?.toLowerCase() || "";

        const claimProjId = (c.project_id || c.proposal_id || "")?.toLowerCase();
        const claimProjName = (c.project_name || "")?.toLowerCase();
        const claimProjCode = (c.project_code || "")?.toLowerCase();

        const plotsList = c.plots || c.form_i_claim_plot || [];
        const plotMatch = Array.isArray(plotsList) && plotsList.some((p: any) =>
          p.project_id === projectFilter ||
          p.proposal_id === projectFilter ||
          (targetName && p.project_name?.toLowerCase().includes(targetName))
        );

        const isMatch =
          claimProjId === targetId ||
          (targetName && claimProjName.includes(targetName)) ||
          (targetCode && claimProjCode.includes(targetCode)) ||
          plotMatch;

        if (!isMatch) return false;
      }

      return true;
    });
  }, [claims, searchQuery, statusFilter, projectFilter, projects, isCitizen, user]);

  // Handler for Batch Form 2 Generation (Generates 1 Single Combined Form 2 for all selected claims together!)
  const handleGenerateForm2Batch = async () => {
    if (selectedClaimIds.length === 0) return;

    const selectedClaimsList = claims?.filter((c) => selectedClaimIds.includes(c.id)) || [];
    const unapproved = selectedClaimsList.filter(
      (c) => !(c.ecl_approval_status === "APPROVED" || c.state === "APPROVED")
    );

    if (unapproved.length > 0) {
      toast.error("Form 2 can only be generated for Approved Form-1 Claims.", {
        description: `${unapproved.length} selected claim(s) are not approved yet. Select approved claims only.`,
      });
      return;
    }

    const batchId = selectedClaimIds.join(",");
    const claimCodes = selectedClaimsList.map((c) => c.claim_code);
    const claimantNames = selectedClaimsList.map((c) => c.claimant_name);
    const mouzas = Array.from(new Set(selectedClaimsList.map((c) => c.mouza || "N/A")));

    let sumPlots = 0;
    let sumAcres = 0;
    selectedClaimsList.forEach((c: any) => {
      const plotsArr =
        Array.isArray(c.form_i_claim_plot) && c.form_i_claim_plot.length > 0
          ? c.form_i_claim_plot
          : Array.isArray(c.plots) && c.plots.length > 0
          ? c.plots
          : [];

      const pCount = plotsArr.length > 0 ? plotsArr.length : Number(c.plot_count || 1);
      sumPlots += pCount;

      const claimAcresFromPlots = plotsArr.reduce((acc: number, p: any) => {
        const val = Number(
          p.own_share_acres ?? p.share_area_acres ?? p.share_acres ?? p.acquired_area_acres ?? 0
        );
        return acc + val;
      }, 0);

      const claimAcres = claimAcresFromPlots > 0 ? claimAcresFromPlots : Number(c.own_share_acres || 0);
      sumAcres += claimAcres;
    });

    const newBatch: Form2BatchRecord = {
      batchId,
      claimIds: selectedClaimIds,
      claimCodes,
      claimantNames,
      mouza: mouzas.join(", "),
      totalPlots: sumPlots,
      totalShareAcres: sumAcres,
      createdAt: new Date().toLocaleDateString("en-IN"),
    };

    // 1. Add single combined batch entry into Tab 2 Registry state
    setForm2Batches((prev) => [newBatch, ...prev]);

    // 2. Open 1 SINGLE UNIFIED Form 2 Document Engine Workspace Modal for ALL selected claims together!
    setWorkspaceTemplateCode("FORM_II");
    setWorkspaceClaimId(batchId);
    setIsWorkspaceOpen(true);
    refetchForm2Batches();

    toast.success(`Generated Single Combined Form 2 for ${selectedClaimIds.length} selected land loser(s)!`, {
      description: "Opening unified Form 2 Workspace Modal and Form 2 Inquiry Registry tab.",
    });

    setSelectedClaimIds([]);
    setActiveTab("form_ii");
  };

  // Batch Form 1 PDF Download Handler (Bundles existing/generated PDFs into a single ZIP for 1 Save Prompt!)
  const handleBatchDownloadForm1 = async () => {
    if (selectedClaimIds.length === 0) return;
    setIsBatchGenerating(true);
    toast.info(`Preparing Form-1 PDFs for ${selectedClaimIds.length} selected claim(s)...`, {
      description: "Fetching generated statutory Form-1 documents.",
    });

    try {
      const zip = new JSZip();
      let filesAddedCount = 0;
      let singleFileId: string | null = null;
      let singleClaimCode: string | null = null;

      const uniqueClaimIds = Array.from(new Set(selectedClaimIds));
      const addedFileNames = new Set<string>();

      for (const claimId of uniqueClaimIds) {
        try {
          const targetClaim = claims?.find((c) => c.id === claimId);
          let targetFileId = targetClaim?.signed_form_i_doc_id || null;

          // If no uploaded signed_form_i_doc_id, check workspace instance for generated doc
          if (!targetFileId) {
            const wsRes = await fetch("/api/document-engine/workspace", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                templateCode: "FORM_I",
                applicationId: claimId,
              }),
            });
            const wsData = await wsRes.json();
            if (wsData.success && wsData.instance?.id) {
              // Always trigger fresh document generation for the specific claim's data
              const genRes = await fetch("/api/document-engine/generate", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ instanceId: wsData.instance.id }),
              });
              const genData = await genRes.json();
              if (genData.fileId) {
                targetFileId = genData.fileId;
              } else if (wsData.instance?.generated_docx_path) {
                targetFileId = wsData.instance.generated_docx_path;
              }
            }
          }

          if (targetFileId) {
            const claimCode = targetClaim?.claim_code || claimId;
            const claimantName = (targetClaim?.claimant_name || "")
              .trim()
              .replace(/[^a-zA-Z0-9_-]/g, "_");
            const fileName = `Form_I_${claimCode}${claimantName ? "_" + claimantName : ""}.pdf`;

            // Skip if this file name has already been added to the ZIP
            if (addedFileNames.has(fileName)) continue;

            // Fetch PDF file blob (with ?format=pdf conversion) and add to ZIP
            const dlRes = await fetch(`/api/files/${targetFileId}/download?format=pdf`);
            if (dlRes.ok) {
              const blob = await dlRes.blob();
              zip.file(fileName, blob);
              addedFileNames.add(fileName);
              filesAddedCount++;
              singleFileId = targetFileId;
              singleClaimCode = claimCode;
            }
          }
        } catch (err) {
          console.error(`Error fetching Form 1 for claim ${claimId}:`, err);
        }
      }

      if (filesAddedCount === 0) {
        toast.error("No generated Form-1 PDFs found for the selected claims.");
        return;
      }

      if (filesAddedCount === 1 && singleFileId) {
        // Only 1 file: direct download single PDF with ?format=pdf
        const link = document.createElement("a");
        link.href = `/api/files/${singleFileId}/download?format=pdf`;
        link.download = `Form_I_${singleClaimCode}.pdf`;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        toast.success("Downloaded 1 Form-1 PDF successfully!");
      } else {
        // Multiple files: Bundle into a single ZIP archive for ONE single Save prompt!
        toast.info(`Bundling ${filesAddedCount} PDFs into ZIP archive...`);
        const zipBlob = await zip.generateAsync({ type: "blob" });
        const url = URL.createObjectURL(zipBlob);
        const link = document.createElement("a");
        link.href = url;
        link.download = `Form1_Claims_Batch_${new Date().toISOString().slice(0, 10)}.zip`;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        setTimeout(() => URL.revokeObjectURL(url), 2000);
        toast.success(`Downloaded ${filesAddedCount} Form-1 PDFs in 1 ZIP bundle!`);
      }
    } catch (error) {
      toast.error("Batch Form-1 ZIP export error");
    } finally {
      setIsBatchGenerating(false);
    }
  };

  return (
    <div className="space-y-3 max-w-7xl mx-auto pb-8">
      {/* List View */}
      {mode === "list" && (
        <div className="space-y-3">
          {/* Dedicated Header Bar Above Tabs for Share Register (M3 Bridge) */}
          {!isCitizen && (
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 bg-muted/40 border rounded-lg p-2.5 px-3">
              <div className="flex items-center gap-2.5">
                <div className="p-1.5 bg-primary/10 text-primary rounded-md">
                  <Layers className="h-4 w-4" />
                </div>
                <div>
                  <h4 className="text-xs font-semibold text-foreground flex items-center gap-1.5">
                    <span>Proposal Share Register (M3 Statutory Bridge)</span>
                    <Badge variant="outline" className="text-[10px] px-1 py-0 font-normal">Internal</Badge>
                  </h4>
                  <p className="text-[11px] text-muted-foreground">
                    Pre-populated land parcel shares, RoR ingestion &amp; statutory locking
                  </p>
                </div>
              </div>
              <Link href="/claims/share-register">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="h-7 text-xs font-semibold gap-1.5 border-primary/30 text-primary hover:bg-primary/5"
                >
                  <Layers className="h-3.5 w-3.5 text-primary" />
                  <span>Open Share Register →</span>
                </Button>
              </Link>
            </div>
          )}

          <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full space-y-3">
            {!isCitizen && (
              <TabsList className="w-full grid grid-cols-4 h-10 bg-slate-100 dark:bg-slate-900 p-1 border rounded-lg">
                <TabsTrigger
                  value="form_i"
                  className="gap-2 text-xs font-bold data-[state=active]:bg-white dark:data-[state=active]:bg-slate-950 data-[state=active]:text-emerald-700 dark:data-[state=active]:text-emerald-400 shadow-2xs rounded-md"
                >
                  <FileText className="h-3.5 w-3.5 text-emerald-600" />
                  {t("registry.tab_form_i", "Form 1 Claims")}
                  <Badge variant="secondary" className="ml-1 text-[10px] px-1.5 py-0 h-4 bg-emerald-100 text-emerald-800 font-bold border border-emerald-200">
                    {claims?.length || 0}
                  </Badge>
                </TabsTrigger>

                <TabsTrigger
                  value="form_ii"
                  className="gap-2 text-xs font-bold data-[state=active]:bg-white dark:data-[state=active]:bg-slate-950 data-[state=active]:text-teal-700 dark:data-[state=active]:text-teal-400 shadow-2xs rounded-md"
                >
                  <ShieldCheck className="h-3.5 w-3.5 text-teal-600" />
                  {t("registry.tab_form_ii", "Form 2 Inquiry Registry")}
                  <Badge variant="secondary" className="ml-1 text-[10px] px-1.5 py-0 h-4 bg-teal-100 text-teal-800 font-bold border border-teal-200">
                    {form2BatchesList.length}
                  </Badge>
                </TabsTrigger>

                <TabsTrigger
                  value="form_iii"
                  className="gap-2 text-xs font-bold data-[state=active]:bg-white dark:data-[state=active]:bg-slate-950 data-[state=active]:text-indigo-700 dark:data-[state=active]:text-indigo-400 shadow-2xs rounded-md"
                >
                  <FileCheck className="h-3.5 w-3.5 text-indigo-600" />
                  {t("registry.tab_form_iii", "Form 3 Allotment")}
                  <Badge variant="secondary" className="ml-1 text-[10px] px-1.5 py-0 h-4 bg-indigo-100 text-indigo-800 font-bold border border-indigo-200">
                    {form3BatchesList.length}
                  </Badge>
                </TabsTrigger>

                <TabsTrigger
                  value="public_notices"
                  className="gap-2 text-xs font-bold data-[state=active]:bg-white dark:data-[state=active]:bg-slate-950 data-[state=active]:text-amber-700 dark:data-[state=active]:text-amber-400 shadow-2xs rounded-md"
                >
                  <Megaphone className="h-3.5 w-3.5 text-amber-600" />
                  {t("registry.tab_public_notices", "Public Notices (21-Day)")}
                  <Badge variant="secondary" className="ml-1 text-[10px] px-1.5 py-0 h-4 bg-amber-100 text-amber-800 font-bold border border-amber-200">
                    {noticesList.length}
                  </Badge>
                </TabsTrigger>
              </TabsList>
            )}

          {/* Tab 1: Form-I Claims */}
          <TabsContent value="form_i" className="mt-0 space-y-3">
            <SectionCard
              title={t("registry.title", "Form-I Claims Registry")}
              icon={FileText}
              description={t("registry.description", "Manage landowner claims, statutory Form-I sheets & Document Engine Workspace")}
              contentClassName="pt-0 -mt-2"
            >
              <div className="space-y-2">
                {/* Compact Control & Filter Bar */}
                <div className="flex flex-wrap items-end justify-between gap-2 pb-2 border-b border-slate-200 dark:border-slate-800">
                  <div className="flex flex-wrap items-end gap-2 flex-1 min-w-[300px]">
                    {/* Top Select All Checkbox Badge (Officers/Admin only) */}
                    {!isCitizen && (
                      <div className="self-end">
                        <label className="flex items-center gap-1.5 text-xs font-bold text-slate-800 dark:text-slate-200 cursor-pointer bg-slate-100 dark:bg-slate-900 border border-slate-300 dark:border-slate-800 px-2.5 h-8 rounded-md hover:bg-slate-200 transition-colors">
                          <input
                            type="checkbox"
                            checked={
                              filteredClaims.length > 0 &&
                              filteredClaims.every((c) =>
                                selectedClaimIds.includes(c.id)
                              )
                            }
                            onChange={(e) => {
                              if (e.target.checked) {
                                setSelectedClaimIds(filteredClaims.map((c) => c.id));
                              } else {
                                setSelectedClaimIds([]);
                              }
                            }}
                            className="h-3.5 w-3.5 rounded border-slate-300 text-teal-600 accent-teal-600 cursor-pointer"
                          />
                          <span>{t("registry.select_all", "Select All")} ({filteredClaims.length})</span>
                        </label>
                      </div>
                    )}

                    {/* Search Input (Claim Code / Land Loser Name / EPIC) */}
                    <div className="flex-1 min-w-[180px]">
                      <Label className="text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1 block">
                        {t("registry.search_label", "Search Claim Code / Land Loser")}
                      </Label>
                      <div className="relative">
                        <Search className="absolute left-2 top-2 h-3.5 w-3.5 text-muted-foreground" />
                        <Input
                          placeholder={t("registry.search_placeholder", "Search Claim Code, Name, EPIC...")}
                          value={searchQuery}
                          onChange={(e) => setSearchQuery(e.target.value)}
                          className="pl-7 text-xs h-8 bg-white dark:bg-slate-950 border-slate-300"
                        />
                        {searchQuery && (
                          <button
                            onClick={() => setSearchQuery("")}
                            className="absolute right-2 top-2 text-xs text-muted-foreground hover:text-foreground"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Project Filter Select */}
                    <div className="w-[170px]">
                      <Label className="text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1 block">
                        {t("registry.filter_project", "Filter by Project")}
                      </Label>
                      <select
                        value={projectFilter}
                        onChange={(e) => setProjectFilter(e.target.value)}
                        className="w-full text-xs font-semibold p-1.5 h-8 rounded-md border border-slate-300 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 cursor-pointer"
                      >
                        <option value="ALL">{t("registry.all_projects", "All Active Projects")}</option>
                        {Array.isArray(projects) &&
                          projects.map((p: any) => (
                            <option key={p.id} value={p.id}>
                              {p.name || p.project_code || p.title || p.id}
                            </option>
                          ))}
                      </select>
                    </div>

                    {/* Status Filter Select */}
                    <div className="w-[170px]">
                      <Label className="text-[11px] font-bold text-slate-700 dark:text-slate-300 mb-1 block">
                        {t("registry.filter_status", "Filter by Status")}
                      </Label>
                      <select
                        value={statusFilter}
                        onChange={(e) => setStatusFilter(e.target.value)}
                        className="w-full text-xs font-semibold p-1.5 h-8 rounded-md border border-slate-300 bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 cursor-pointer"
                      >
                        <option value="ALL">{t("registry.all_statuses", "All Statuses")}</option>
                        <option value="FORM_III_GENERATED">{t("registry.status_form3", "Form III Generated")}</option>
                        <option value="FORM_II_GENERATED">{t("registry.status_form2", "Form II Generated")}</option>
                        <option value="PENDING_UPLOAD">{t("registry.status_pending_upload", "Pending Signed Form-1 Upload")}</option>
                        <option value="SUBMITTED">{t("registry.status_submitted", "Submitted Form 1")}</option>
                        <option value="APPROVED">{t("registry.status_approved", "Form I Approved")}</option>
                        <option value="REJECTED"
                          // UI option value, not a workflow stage comparison
                          // eslint-disable-next-line no-restricted-syntax
                        >{t("registry.status_rejected", "Rejected")}</option>
                        <option value="DRAFT"
                          // UI option value, not a workflow stage comparison
                          // eslint-disable-next-line no-restricted-syntax
                        >{t("registry.status_draft", "Draft")}</option>
                      </select>
                    </div>

                    {(searchQuery || statusFilter !== "ALL" || projectFilter !== "ALL") && (
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => {
                          setSearchQuery("");
                          setStatusFilter("ALL");
                          setProjectFilter("ALL");
                        }}
                        className="h-8 px-2 text-xs text-muted-foreground hover:text-rose-600 self-end"
                        title="Reset Filters"
                      >
                        {t("registry.reset", "Reset")}
                      </Button>
                    )}
                  </div>

                  {/* Action Button: New Form-I Claim (Citizen Portal only) */}
                  {canApply && (
                    <div className="flex items-center gap-2 self-end">
                      <Button
                        size="sm"
                        onClick={() => {
                          setEditingClaim(null);
                          setMode("wizard");
                        }}
                        className="h-8 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs gap-1 shadow-2xs cursor-pointer px-3"
                      >
                        <Plus className="h-3.5 w-3.5" /> {t("registry.new_claim", "New Form-I Claim")}
                      </Button>
                    </div>
                  )}
                </div>

                {/* Compact Batch Action Bar (Officer/Admin only) */}
                {!isCitizen && selectedClaimIds.length > 0 && (
                  <div className="flex items-center justify-between p-2 bg-teal-50 dark:bg-teal-950/60 border border-teal-200 dark:border-teal-800 rounded-md animate-in fade-in duration-200">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-teal-900 dark:text-teal-200">
                      <CheckSquare className="h-3.5 w-3.5 text-teal-600 dark:text-teal-400" />
                      <span>{selectedClaimIds.length} {t("registry.claims_selected", "Claim(s) Selected")}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <Button
                        size="sm"
                        disabled={isBatchGenerating}
                        onClick={handleBatchDownloadForm1}
                        className="h-7 bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs gap-1 cursor-pointer"
                        title="Download statutory Form-1 PDF for selected claims"
                      >
                        {isBatchGenerating ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <FileDown className="h-3.5 w-3.5" />
                        )}
                        {t("registry.download_pdfs", "Download Form 1 PDFs")} ({selectedClaimIds.length})
                      </Button>

                      <Button
                        size="sm"
                        onClick={handleGenerateForm2Batch}
                        className="h-7 bg-teal-600 hover:bg-teal-700 text-white font-bold text-xs gap-1 cursor-pointer"
                        title="Generate 1 Single Combined Form 2 Inquiry sheet for all selected claims together"
                      >
                        <Sparkles className="h-3.5 w-3.5" /> {t("registry.generate_form2", "Generate Form 2")}
                      </Button>

                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => setSelectedClaimIds([])}
                        className="h-7 text-xs text-teal-700 hover:bg-teal-100"
                      >
                        {t("registry.deselect", "Deselect")}
                      </Button>
                    </div>
                  </div>
                )}

                <DataTable
                  loading={isLoading}
                  searchable={false}
                  columns={
                    [
                      ...(!isCitizen
                        ? [
                            {
                              key: "select",
                              header: (
                                <input
                                  type="checkbox"
                                  checked={
                                    filteredClaims.length > 0 &&
                                    filteredClaims.every((c) =>
                                      selectedClaimIds.includes(c.id)
                                    )
                                  }
                                  onChange={(e: any) => {
                                    if (e.target.checked) {
                                      setSelectedClaimIds(filteredClaims.map((c) => c.id));
                                    } else {
                                      setSelectedClaimIds([]);
                                    }
                                  }}
                                  className="h-3.5 w-3.5 rounded border-slate-300 text-teal-600 accent-teal-600 cursor-pointer"
                                />
                              ),
                              align: "center" as const,
                              render: (r: any) => (
                                <input
                                  type="checkbox"
                                  checked={selectedClaimIds.includes(r.id)}
                                  onChange={(e) => {
                                    if (e.target.checked) {
                                      setSelectedClaimIds((prev) => [...prev, r.id]);
                                    } else {
                                      setSelectedClaimIds((prev) =>
                                        prev.filter((id) => id !== r.id)
                                      );
                                    }
                                  }}
                                  className="h-3.5 w-3.5 rounded border-slate-300 text-teal-600 accent-teal-600 cursor-pointer"
                                />
                              ),
                            },
                          ]
                        : []),
                      {
                        key: "claim_code",
                        header: t("registry.col_code", "Code"),
                        sortable: true,
                        render: (r) => (
                          <span className="font-mono text-xs font-bold text-slate-900 dark:text-slate-100">
                            {r.claim_code}
                          </span>
                        ),
                      },
                      {
                        key: "claimant_name",
                        header: t("registry.col_land_loser", "Land Loser"),
                        sortable: true,
                        render: (r) => (
                          <div className="flex items-center gap-2.5">
                            <LandLoserAvatar
                              photoDocId={r.photo_doc_id}
                              name={r.claimant_name}
                            />
                            <div className="space-y-0.5">
                              <div className="font-bold text-xs text-slate-900 dark:text-slate-100 flex items-center gap-1.5 flex-wrap">
                                <span>{r.claimant_name}</span>
                                {r.gender && (
                                  <span className="text-[10px] text-muted-foreground font-normal">
                                    ({r.gender === "M" ? "Male" : r.gender === "F" ? "Female" : r.gender})
                                  </span>
                                )}
                              </div>
                              {r.father_husband_name && (
                                <div className="text-[10px] text-slate-600 dark:text-slate-400">
                                  <span className="text-muted-foreground font-medium">S/o, D/o, W/o:</span> {r.father_husband_name}
                                </div>
                              )}
                              <div className="flex items-center gap-1.5 flex-wrap">
                                {r.pan_number ? (
                                  <span className="text-[10px] font-mono font-semibold text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950/40 px-1 py-0.2 rounded border border-emerald-200 dark:border-emerald-900">
                                    PAN: {r.pan_number}
                                  </span>
                                ) : r.pan_number_masked ? (
                                  <span className="text-[10px] font-mono text-muted-foreground">
                                    PAN: {r.pan_number_masked}
                                  </span>
                                ) : null}
                                {r.date_of_birth && (
                                  <span className="text-[10px] text-slate-500 dark:text-slate-400">
                                    DOB: {r.date_of_birth}
                                  </span>
                                )}
                              </div>
                              {r.epic_no ? (
                                <div className="text-[10px] text-muted-foreground font-mono">
                                  EPIC: {r.epic_no}
                                </div>
                              ) : null}
                            </div>
                          </div>
                        ),
                      },
                      {
                        key: "plot_count",
                        header: t("registry.col_plots", "Plots"),
                        align: "center",
                        sortable: true,
                        render: (r) => {
                          const count =
                            r.plot_count ||
                            (Array.isArray(r.plots) && r.plots.length > 0
                              ? r.plots.length
                              : Array.isArray(r.form_i_claim_plot) && r.form_i_claim_plot.length > 0
                              ? r.form_i_claim_plot.length
                              : 1);
                          return (
                            <Badge
                              variant="outline"
                              className="font-mono font-bold text-[10px] bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 border-slate-300 py-0 h-5"
                            >
                              {count} plot(s)
                            </Badge>
                          );
                        },
                      },
                      {
                        key: "own_share_acres",
                        header: t("registry.col_share", "Share (ac)"),
                        align: "right",
                        sortable: true,
                        render: (r) => (
                          <span className="tabular-nums font-semibold text-xs">
                            {formatFixedNumber(r.own_share_acres, 4)}
                          </span>
                        ),
                      },
                      {
                        key: "state",
                        header: t("registry.col_status", "Status"),
                        sortable: true,
                        render: (r) => (
                          <ClaimStatusBadge
                            claim={r}
                            isForm3Generated={generatedForm3ClaimIds.includes(r.id)}
                            isForm2Generated={generatedForm2ClaimIds.includes(r.id)}
                          />
                        ),
                      },
                      {
                        key: "sla",
                        header: "21-day SLA",
                        align: "right",
                        render: (r) => {
                          const twEnds = r.transparency_window_ends_at
                            ? new Date(r.transparency_window_ends_at).getTime()
                            : (r.submitted_at ? new Date(r.submitted_at).getTime() + 21 * 86400000 : (r.entry_ts ? new Date(r.entry_ts).getTime() + 21 * 86400000 : null));
                          if (!twEnds)
                            return (
                              <span className="text-[10px] text-muted-foreground">—</span>
                            );
                          const days = r.daysRemaining !== null && r.daysRemaining !== undefined
                            ? r.daysRemaining
                            : Math.ceil((twEnds - Date.now()) / 86400000);
                          return (
                            <Badge
                              variant="outline"
                              className={
                                days < 0
                                  ? "border-rose-300 bg-rose-100 text-rose-700 text-[10px] py-0 h-5"
                                  : days < 5
                                    ? "border-amber-300 bg-amber-100 text-amber-700 text-[10px] py-0 h-5"
                                    : "border-emerald-300 bg-emerald-50 text-emerald-700 text-[10px] py-0 h-5"
                              }
                            >
                              <Clock className="mr-1 h-2.5 w-2.5" />
                              {days < 0 ? `expired ${-days}d ago` : `${days}d left`}
                            </Badge>
                          );
                        },
                      },
                      {
                        key: "actions",
                        header: t("registry.col_actions", "Action"),
                        align: "center",
                        render: (r) => {
                          const isSignedSubmitted = !!r.signed_form_i_doc_id;
                          return (
                            <div className="flex items-center justify-center gap-1 flex-wrap">
                              {canApply && !isSignedSubmitted && (
                                <Button
                                  variant="outline"
                                  size="sm"
                                  onClick={() => {
                                    setEditingClaim(r);
                                    setMode("wizard");
                                  }}
                                  className="h-7 px-2 gap-1 text-[11px] border-amber-600 text-amber-700 hover:bg-amber-50 shadow-2xs font-semibold"
                                >
                                  <Pencil className="h-3 w-3" /> Edit
                                </Button>
                              )}

                              {!isSignedSubmitted && (
                                <Button
                                  variant="outline"
                                  size="sm"
                                  onClick={() => setUploadingClaim(r)}
                                  className="h-7 px-2 gap-1 text-[11px] border-emerald-600 text-emerald-700 hover:bg-emerald-50 shadow-2xs font-semibold"
                                >
                                  <UploadCloud className="h-3 w-3" /> Upload
                                </Button>
                              )}

                              <Button
                                variant="outline"
                                size="sm"
                                onClick={() => {
                                  setViewingClaim(r);
                                  setMode("view");
                                }}
                                className="h-7 px-2 gap-1 text-[11px] border-indigo-600 text-indigo-700 hover:bg-indigo-50 shadow-2xs font-medium"
                                title="Normal View (Review & Certify Summary)"
                              >
                                <Eye className="h-3 w-3" /> View
                              </Button>

                              <Button
                                variant="outline"
                                size="sm"
                                onClick={() => {
                                  setViewingClaim(r);
                                  setMode("ecl_view");
                                }}
                                className="h-7 px-2 gap-1 text-[11px] border-purple-600 text-purple-700 hover:bg-purple-50 shadow-2xs font-medium"
                                title="ECL View (Detailed 5-Section Profile)"
                              >
                                <FileText className="h-3 w-3" /> ECL View
                              </Button>

                              <Button
                                variant="outline"
                                size="sm"
                                onClick={() => {
                                  setWorkspaceTemplateCode("FORM_I");
                                  setWorkspaceClaimId(r.id);
                                  setIsWorkspaceOpen(true);
                                }}
                                className="h-7 px-2 gap-1 text-[11px] border-blue-600 text-blue-700 hover:bg-blue-50 shadow-2xs font-medium"
                                title="Form 1 Document Engine Workspace"
                              >
                                <PenTool className="h-3 w-3" /> Form 1
                              </Button>
                            </div>
                          );
                        },
                      },
                    ] as Column<Claim>[]
                  }
                  data={filteredClaims}
                  getRowId={(r) => r.id}
                  pageSize={10}
                />
              </div>
            </SectionCard>
          </TabsContent>

          {/* Tab 2: Form-II Inquiry */}
          <TabsContent value="form_ii" className="mt-0 space-y-3">
            <SectionCard
              title="Form-II Inquiry & Joint Verification Registry"
              icon={ShieldCheck}
              description="Statutory Form-II Joint Verification & Land Parcel Assessment Reports"
            >
              <div className="space-y-3">
                <DataTable
                  loading={isLoading}
                  searchable={true}
                  searchPlaceholder="Search Form 2 Inquiry Registry..."
                  emptyMessage="No Form 2 inquiry batch generated yet. Select approved claims from Form 1 tab and click Generate Form 2."
                  columns={
                    [
                      {
                        key: "claim_codes",
                        header: "Claim Codes in Batch",
                        sortable: true,
                        render: (r) => (
                          <div className="space-y-1">
                            <span className="font-mono text-xs font-bold text-slate-900 dark:text-slate-100 block">
                              {r.claimCodes.slice(0, 2).join(", ")}
                              {r.claimCodes.length > 2 && ` (+${r.claimCodes.length - 2} more)`}
                            </span>
                            <div className="text-[10px] text-muted-foreground">
                              Generated: {r.createdAt}
                            </div>
                          </div>
                        ),
                      },
                      {
                        key: "claimants",
                        header: "Attached Land Losers",
                        sortable: true,
                        render: (r) => (
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <Users className="h-3.5 w-3.5 text-teal-600" />
                            <span className="font-semibold text-xs text-slate-900 dark:text-slate-100">
                              {r.claimantNames.slice(0, 3).join(", ")}
                              {r.claimantNames.length > 3 && ` (+${r.claimantNames.length - 3} more)`}
                            </span>
                          </div>
                        ),
                      },
                      {
                        key: "mouza",
                        header: "Mouza / Area",
                        sortable: true,
                        render: (r) => (
                          <span className="text-xs font-medium text-slate-800 dark:text-slate-200">
                            {r.mouza || "N/A"}
                          </span>
                        ),
                      },
                      {
                        key: "totalPlots",
                        header: "Total Plots",
                        align: "center",
                        render: (r) => (
                          <Badge
                            variant="outline"
                            className="font-mono font-bold text-[10px] bg-slate-100 dark:bg-slate-800 border-slate-300 py-0 h-5"
                          >
                            {r.totalPlots} plot(s)
                          </Badge>
                        ),
                      },
                      {
                        key: "totalShareAcres",
                        header: "Total Share (ac)",
                        align: "right",
                        sortable: true,
                        render: (r) => (
                          <span className="tabular-nums font-bold text-xs text-slate-900 dark:text-slate-100">
                            {formatFixedNumber(r.totalShareAcres, 4)}
                          </span>
                        ),
                      },
                      {
                        key: "inquiry_status",
                        header: "Status",
                        render: (r) => {
                          const hasForm3 = form3BatchesList.some(
                            (f3) => f3.batchId === r.batchId || (Array.isArray(f3.claimIds) && f3.claimIds.some((cid) => r.claimIds?.includes(cid)))
                          );

                          if (hasForm3) {
                            return (
                              <Badge className="bg-purple-100 dark:bg-purple-950/60 text-purple-900 dark:text-purple-200 border-purple-300 dark:border-purple-700 text-[10px] font-semibold px-2 py-0.5 gap-1 whitespace-nowrap">
                                <CheckCircle2 className="h-3 w-3 text-purple-600 dark:text-purple-400" />
                                Form-III Created
                              </Badge>
                            );
                          }

                          if (r.signatureInfo?.isFullySigned) {
                            return (
                              <Badge className="bg-emerald-100 dark:bg-emerald-950/60 text-emerald-900 dark:text-emerald-200 border-emerald-300 dark:border-emerald-700 text-[10px] font-semibold px-2 py-0.5 gap-1 whitespace-nowrap">
                                <CheckCircle2 className="h-3 w-3 text-emerald-600 dark:text-emerald-400" />
                                Fully Signed (4/4)
                              </Badge>
                            );
                          }

                          const pendingRole = r.signatureInfo?.pendingRole || "Land Clerk";
                          const signedCount = r.signatureInfo?.signedCount || 0;

                          return (
                            <Badge className="bg-amber-100 dark:bg-amber-950/60 text-amber-900 dark:text-amber-200 border-amber-300 dark:border-amber-700 text-[10px] font-semibold px-2 py-0.5 gap-1 whitespace-nowrap">
                              <Clock className="h-3 w-3 text-amber-600" />
                              Pending: {pendingRole} ({signedCount}/4)
                            </Badge>
                          );
                        },
                      },
                      {
                        key: "actions",
                        header: "Action",
                        align: "center",
                        render: (r) => (
                          <div className="flex items-center justify-center gap-1.5 flex-wrap">
                            <Button
                              size="sm"
                              onClick={() => {
                                setWorkspaceTemplateCode("FORM_II");
                                setWorkspaceClaimId(r.batchId);
                                setIsWorkspaceOpen(true);
                              }}
                              className="h-7 px-2 gap-1 text-[11px] bg-teal-600 hover:bg-teal-700 text-white font-bold shadow-2xs cursor-pointer"
                            >
                              <PenTool className="h-3 w-3" /> Form 2 Workspace
                            </Button>

                            <Button
                              size="sm"
                              onClick={() => {
                                setWorkspaceTemplateCode("FORM_III");
                                setWorkspaceClaimId(r.batchId);
                                setIsWorkspaceOpen(true);
                              }}
                              className="h-7 px-2 gap-1 text-[11px] bg-indigo-600 hover:bg-indigo-700 text-white font-bold shadow-2xs cursor-pointer"
                            >
                              <FileCheck className="h-3 w-3" /> Generate Form 3
                            </Button>
                          </div>
                        ),
                      },
                    ] as Column<Form2BatchRecord>[]
                  }
                  data={form2BatchesList}
                  getRowId={(r) => r.batchId}
                  pageSize={10}
                />
              </div>
            </SectionCard>
          </TabsContent>

          {/* Tab 3: Form-III Allotment */}
          <TabsContent value="form_iii" className="mt-0 space-y-3">
            <SectionCard
              title="Form-III Employment & Compensation Allotment Registry"
              icon={FileCheck}
              description="Statutory Form-III Employment Proposals & Board Sanction Register"
            >
              <div className="space-y-3">
                <DataTable
                  loading={isLoading}
                  searchable={true}
                  searchPlaceholder="Search Form 3 Allotment Registry..."
                  emptyMessage="No Form 3 allotment proposal generated yet. Open Form 2 tab and click Generate Form 3."
                  columns={
                    [
                      {
                        key: "claim_codes",
                        header: "Proposal Ref & Claim Codes",
                        sortable: true,
                        render: (r) => (
                          <div className="space-y-1">
                            <span className="font-mono text-xs font-bold text-indigo-900 dark:text-indigo-200 block">
                              {r.proposalRef || `PROP/FORM-III/${r.batchId}`}
                            </span>
                            <div className="text-[10px] text-muted-foreground font-mono font-semibold">
                              Claims: {r.claimCodes.slice(0, 2).join(", ")}
                              {r.claimCodes.length > 2 && ` (+${r.claimCodes.length - 2} more)`}
                            </div>
                          </div>
                        ),
                      },
                      {
                        key: "claimants",
                        header: "Attached Land Losers",
                        sortable: true,
                        render: (r) => (
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <Users className="h-3.5 w-3.5 text-indigo-600" />
                            <span className="font-semibold text-xs text-slate-900 dark:text-slate-100">
                              {r.claimantNames.slice(0, 3).join(", ")}
                              {r.claimantNames.length > 3 && ` (+${r.claimantNames.length - 3} more)`}
                            </span>
                          </div>
                        ),
                      },
                      {
                        key: "mouza",
                        header: "Mouza / Area",
                        sortable: true,
                        render: (r) => (
                          <span className="text-xs font-medium text-slate-800 dark:text-slate-200">
                            {r.mouza || "N/A"}
                          </span>
                        ),
                      },
                      {
                        key: "totalPlots",
                        header: "Total Plots",
                        align: "center",
                        render: (r) => (
                          <Badge
                            variant="outline"
                            className="font-mono font-bold text-[10px] bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border-indigo-200 py-0 h-5"
                          >
                            {r.totalPlots} plot(s)
                          </Badge>
                        ),
                      },
                      {
                        key: "totalShareAcres",
                        header: "Total Share (ac)",
                        align: "right",
                        sortable: true,
                        render: (r) => (
                          <span className="tabular-nums font-bold text-xs text-slate-900 dark:text-slate-100">
                            {formatFixedNumber(r.totalShareAcres, 4)}
                          </span>
                        ),
                      },
                      {
                        key: "status",
                        header: "Status",
                        render: (r) => (
                          <div className="space-y-1">
                            <Badge className="bg-emerald-600 text-white border-none text-[10px] font-bold px-2 py-0.5 gap-1">
                              <CheckCircle2 className="h-3 w-3 text-white" />
                              GENERATED
                            </Badge>
                            <div className="text-[10px] text-muted-foreground font-medium">
                              Created: {r.createdAt}
                            </div>
                          </div>
                        ),
                      },
                      {
                        key: "actions",
                        header: "Action",
                        align: "center",
                        render: (r) => {
                          const isAlreadyPublished = noticesList.some((n) =>
                            r.claimIds?.includes(n.claim_id) || r.batchId === n.claim_id
                          );
                          return (
                            <div className="flex items-center justify-center gap-1.5 flex-wrap">
                              <Button
                                size="sm"
                                onClick={() => {
                                  setWorkspaceTemplateCode("FORM_III");
                                  setWorkspaceClaimId(r.batchId);
                                  setIsWorkspaceOpen(true);
                                }}
                                className="h-7 px-2.5 gap-1 text-xs bg-indigo-600 hover:bg-indigo-700 text-white font-bold shadow-2xs cursor-pointer"
                              >
                                <PenTool className="h-3.5 w-3.5" /> Form 3 Workspace
                              </Button>

                              {isAlreadyPublished ? (
                                <Button
                                  size="sm"
                                  variant="outline"
                                  onClick={() => setActiveTab("public_notices")}
                                  className="h-7 px-2.5 gap-1 text-xs border-amber-400 text-amber-800 bg-amber-50 hover:bg-amber-100 font-bold shadow-2xs cursor-pointer"
                                >
                                  <Megaphone className="h-3.5 w-3.5 text-amber-600" /> View Notice
                                </Button>
                              ) : canPublishNotice ? (
                                <Button
                                  size="sm"
                                  disabled={isPublishingNotice}
                                  onClick={() => handlePublishNotice(r.batchId)}
                                  className="h-7 px-2.5 gap-1 text-xs bg-purple-700 hover:bg-purple-800 text-white font-bold shadow-2xs cursor-pointer"
                                >
                                  {isPublishingNotice ? (
                                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                  ) : (
                                    <Megaphone className="h-3.5 w-3.5" />
                                  )}
                                  Publish 21-Day Notice
                                </Button>
                              ) : null}
                            </div>
                          );
                        },
                      },
                    ] as Column<Form3BatchRecord>[]
                  }
                  data={form3BatchesList}
                  getRowId={(r) => r.instanceId || r.batchId}
                  pageSize={10}
                />
              </div>
            </SectionCard>
          </TabsContent>

          {/* Tab 4: Statutory 21-Day Public Notices */}
          <TabsContent value="public_notices" className="mt-0 space-y-3">
            <SectionCard
              title="Statutory 21-Day Public Notice Registry (BR-08)"
              icon={Megaphone}
              description="Form-III Public Domain Publication & Statutory 21-Day Objection Window (Dual Freezes: PAYOUT_FROZEN & POSSESSION_FROZEN active)"
            >
              <div className="space-y-4">
                {/* Statutory Notice Banner (BR-08) */}
                <div className="rounded-xl border border-amber-300 bg-amber-50/80 p-4 text-xs text-amber-950 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-200 flex items-start gap-3 shadow-xs">
                  <Megaphone className="h-5 w-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                  <div className="space-y-1">
                    <div className="font-bold text-sm text-amber-900 dark:text-amber-100 flex items-center gap-2">
                      <span>Statutory 21-Day Notice Invariant (BR-08)</span>
                      <Badge variant="outline" className="text-[10px] bg-amber-200 text-amber-900 font-mono font-semibold">
                        Dual Freeze Guard
                      </Badge>
                    </div>
                    <p className="text-amber-800 dark:text-amber-300 leading-relaxed">
                      All land acquisition compensation awards and employment allotment proposals must remain published in the public domain for a statutory notice period of 21 days before award execution. During this window, dual workflow freezes (<code>PAYOUT_FROZEN</code> and <code>POSSESSION_FROZEN</code>) block premature payout or possession. Once the 21-day countdown concludes with zero objections, the window is cleared and claims unlock for Module 04 (Compensation Payroll).
                    </p>
                  </div>
                </div>

                {/* Quick Publish Action if batches available */}
                {canPublishNotice && form2BatchesList.length > 0 && (
                  <div className="flex items-center justify-between p-3 bg-slate-50 dark:bg-slate-900 rounded-lg border border-slate-200 dark:border-slate-800 flex-wrap gap-2">
                    <div className="text-xs text-slate-700 dark:text-slate-300">
                      <span className="font-semibold">Ready to Publish Form-III Notice?</span> Select an inquiry-verified batch to initiate the 21-day public countdown.
                    </div>
                    <div className="flex items-center gap-2 flex-wrap">
                      {form2BatchesList.slice(0, 3).map((b) => {
                        const isPub = noticesList.some((n) => b.claimIds?.includes(n.claim_id) || b.batchId === n.claim_id);
                        if (isPub) return null;
                        return (
                          <Button
                            key={b.batchId}
                            size="sm"
                            disabled={isPublishingNotice}
                            onClick={() => handlePublishNotice(b.batchId)}
                            className="h-7 text-xs bg-purple-700 hover:bg-purple-800 text-white font-bold cursor-pointer gap-1"
                          >
                            <Megaphone className="h-3 w-3" /> Publish Notice ({b.claimCodes.slice(0, 1).join("")})
                          </Button>
                        );
                      })}
                    </div>
                  </div>
                )}

                <DataTable
                  loading={isNoticesLoading}
                  searchable={true}
                  searchPlaceholder="Search Public Notices..."
                  emptyMessage="No statutory public notice published yet. Generate Form-III proposal and click 'Publish 21-Day Form-III Notice'."
                  columns={
                    [
                      {
                        key: "claim_code",
                        header: "Claim Code / Ref",
                        sortable: true,
                        render: (r) => (
                          <div className="space-y-1">
                            <span className="font-mono text-xs font-bold text-amber-900 dark:text-amber-200 block">
                              {r.claim_code}
                            </span>
                            <div className="text-[10px] text-muted-foreground font-mono">
                              ID: {r.claim_id.slice(0, 12)}...
                            </div>
                          </div>
                        ),
                      },
                      {
                        key: "claimant_name",
                        header: "Claimant / Land Loser",
                        sortable: true,
                        render: (r) => (
                          <div className="flex items-center gap-1.5">
                            <Users className="h-3.5 w-3.5 text-slate-500" />
                            <span className="font-semibold text-xs text-slate-900 dark:text-slate-100">
                              {r.claimant_name}
                            </span>
                          </div>
                        ),
                      },
                      {
                        key: "mouza",
                        header: "Mouza",
                        sortable: true,
                        render: (r) => (
                          <span className="text-xs font-medium text-slate-800 dark:text-slate-200">
                            {r.mouza || "N/A"}
                          </span>
                        ),
                      },
                      {
                        key: "published_at",
                        header: "Publication Date",
                        sortable: true,
                        render: (r) => (
                          <span className="text-xs font-mono text-slate-700 dark:text-slate-300">
                            {r.published_at ? new Date(r.published_at).toLocaleDateString("en-IN") : "N/A"}
                          </span>
                        ),
                      },
                      {
                        key: "countdown",
                        header: "BR-08 Statutory Countdown",
                        sortable: true,
                        render: (r) => {
                          if (r.is_window_active) {
                            return (
                              <Badge className="bg-amber-100 dark:bg-amber-950/60 text-amber-900 dark:text-amber-200 border-amber-300 dark:border-amber-700 text-xs font-bold px-2 py-0.5 gap-1 shadow-2xs whitespace-nowrap animate-pulse">
                                <Clock className="h-3.5 w-3.5 text-amber-600" />
                                {r.days_remaining} Days Remaining
                              </Badge>
                            );
                          }
                          return (
                            <Badge className="bg-emerald-100 dark:bg-emerald-950/60 text-emerald-900 dark:text-emerald-200 border-emerald-300 dark:border-emerald-700 text-xs font-bold px-2 py-0.5 gap-1 shadow-2xs whitespace-nowrap">
                              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                              Window Cleared (Unlocked for M4)
                            </Badge>
                          );
                        },
                      },
                      {
                        key: "freezes",
                        header: "Active Dual Freezes",
                        render: (r) => {
                          const hasFreezes = Array.isArray(r.freezes) && r.freezes.length > 0;
                          if (!hasFreezes) {
                            return (
                              <span className="text-[11px] text-muted-foreground italic">None (Unfrozen)</span>
                            );
                          }
                          return (
                            <div className="flex items-center gap-1 flex-wrap">
                              {r.freezes.map((f: any) => (
                                <Badge
                                  key={f.freeze_id || f.freeze_type}
                                  variant="outline"
                                  className="text-[10px] font-mono font-semibold bg-rose-50 text-rose-800 border-rose-300 py-0 h-4"
                                >
                                  {f.freeze_type}
                                </Badge>
                              ))}
                            </div>
                          );
                        },
                      },
                      {
                        key: "actions",
                        header: "Action",
                        align: "center",
                        render: (r) => (
                          <div className="flex items-center justify-center gap-1.5">
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => {
                                setWorkspaceTemplateCode("FORM_III");
                                setWorkspaceClaimId(r.claim_id);
                                setIsWorkspaceOpen(true);
                              }}
                              className="h-7 px-2 text-xs gap-1 border-indigo-300 text-indigo-700 hover:bg-indigo-50 font-semibold cursor-pointer"
                            >
                              <FileText className="h-3 w-3" /> Form 3
                            </Button>
                          </div>
                        ),
                      },
                    ] as Column<PublicNoticeRecord>[]
                  }
                  data={noticesList}
                  getRowId={(r) => r.id || r.claim_id}
                  pageSize={10}
                />
              </div>
            </SectionCard>
          </TabsContent>
        </Tabs>
        </div>
      )}

      {/* Upload Workspace Dialog */}
      <Dialog
        open={!!uploadingClaim}
        onOpenChange={(open) => !open && setUploadingClaim(null)}
      >
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto p-4">
          <DialogTitle className="sr-only">Form-I Document Upload Workspace</DialogTitle>
          {uploadingClaim && (
            <FormIUploadWorkspaceModal
              claim={uploadingClaim}
              onClose={() => setUploadingClaim(null)}
            />
          )}
        </DialogContent>
      </Dialog>

      {/* Form-I Submission Success Dialog */}
      <FormISubmissionSuccessDialog
        claim={submittedSuccessClaim}
        onClose={() => setSubmittedSuccessClaim(null)}
        onProceedToUpload={(claim) => {
          setSubmittedSuccessClaim(null);
          setUploadingClaim(claim);
        }}
      />

      {/* Document Engine Workspace Modal */}
      <DocumentWorkspaceModal
        isOpen={isWorkspaceOpen}
        onOpenChange={setIsWorkspaceOpen}
        templateCode={workspaceTemplateCode}
        businessId={workspaceClaimId || ""}
      />

      {/* Mode Views: Wizard / Review / ECL */}
      {mode === "wizard" && (
        <Wizard
          citizenProfile={citizenProfile}
          initialClaim={editingClaim}
          onDone={() => {
            setEditingClaim(null);
            if (onBack) {
              onBack();
            } else {
              setMode("list");
            }
          }}
          onClaimSubmitted={(newClaim) => {
            setEditingClaim(null);
            if (onClaimSubmitted) {
              onClaimSubmitted(newClaim);
            } else {
              setMode("list");
              setSubmittedSuccessClaim(newClaim);
            }
          }}
          onOpenWorkspace={(claimId, claimData) => {
            setEditingClaim(null);
            if (onClaimSubmitted && claimData) {
              onClaimSubmitted(claimData);
            } else if (claimData) {
              setMode("list");
              setSubmittedSuccessClaim(claimData);
            } else {
              if (onBack) {
                onBack();
              } else {
                setMode("list");
              }
              setWorkspaceTemplateCode("FORM_I");
              setWorkspaceClaimId(claimId);
              setIsWorkspaceOpen(true);
            }
          }}
        />
      )}

      {mode === "view" && viewingClaim && (
        <ClaimReviewCertifyView
          claim={viewingClaim}
          onDone={() => {
            if (onBack) {
              onBack();
            } else {
              setMode("list");
            }
          }}
          onEdit={canApply ? () => {
            setEditingClaim(viewingClaim);
            setMode("wizard");
          } : undefined}
        />
      )}

      {mode === "ecl_view" && viewingClaim && (
        <ClaimECLView
          claim={viewingClaim}
          onDone={() => {
            if (onBack) {
              onBack();
            } else {
              setMode("list");
            }
          }}
          onEdit={canApply ? () => {
            setEditingClaim(viewingClaim);
            setMode("wizard");
          } : undefined}
          onOpenForm2={(claimId) => {
            setWorkspaceTemplateCode("FORM_II");
            setWorkspaceClaimId(claimId);
            setIsWorkspaceOpen(true);
          }}
        />
      )}
    </div>
  );
}

export default FormIWizardView;
