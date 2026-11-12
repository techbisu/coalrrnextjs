"use client";

import * as React from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/shared/components/ui/button";
import { Badge } from "@/shared/components/ui/badge";
import { Input } from "@/shared/components/ui/input";
import { Label } from "@/shared/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/shared/components/ui/select";
import { SectionCard } from "@/shared/components/coalrr";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import {
  Users,
  Layers,
  Lock,
  Unlock,
  Plus,
  Search,
  CheckCircle2,
  AlertCircle,
  Building2,
  Trash2,
  Loader2,
  Sparkles,
  FileText,
  MapPin,
  ArrowLeft,
  Save,
  X,
} from "lucide-react";
import { useAppTranslation } from "@/localization/hooks/useAppTranslation";

interface ShareRegisterEntry {
  share_reg_id: string;
  proposal_id: string;
  schedule_id: string;
  plot_id: string;
  plot_no: string;
  mouza_name: string;
  khatian_id: string | null;
  khatian_no: string;
  owner_id: string | null;
  owner_name: string;
  pan_last4: string | null;
  owner_code: string | null;
  owner_type: string;
  dept_code: string | null;
  dept_name: string | null;
  share_acres: number;
  total_ror_area: number;
  share_status: string;
  claim_id: string | null;
  claim_code: string | null;
  claim_state: string | null;
  register_locked_ts: number | null;
  entry_ts: number;
}

interface ShareRegisterData {
  selected_proposal_id: string;
  proposals: Array<{
    proposal_id: string;
    proposal_no: string;
    proj_cd: string;
    tot_acq_area: number;
    status: string;
  }>;
  plot_schedules?: Array<{
    schedule_id: string;
    plot_id: string;
    plot_no: string;
    khatian_no: string;
    area: number;
    mouza_name: string;
  }>;
  entries: ShareRegisterEntry[];
  kpi: {
    totalPlots: number;
    totalShares: number;
    totalAcres: number;
    claimedShares: number;
    unclaimedShares: number;
    autoClaimedShares: number;
    isLocked: boolean;
    lockedAt: string | null;
  };
}

interface ShareRegisterPanelProps {
  onViewClaim?: (claimId: string) => void;
}

export function ShareRegisterPanel({ onViewClaim }: ShareRegisterPanelProps) {
  const t = useAppTranslation("form_i_claim");
  const queryClient = useQueryClient();

  const [selectedProposalId, setSelectedProposalId] = React.useState<string>("");
  const [searchQuery, setSearchQuery] = React.useState("");
  const [statusFilter, setStatusFilter] = React.useState("ALL");
  const [viewMode, setViewMode] = React.useState<"list" | "add">("list");

  // Form states for manual entry (Proper Form View, NO MODAL)
  const [newOwnerName, setNewOwnerName] = React.useState("");
  const [newPanNo, setNewPanNo] = React.useState("");
  const [newOwnerType, setNewOwnerType] = React.useState("CITIZEN");
  const [newPlotNo, setNewPlotNo] = React.useState("");
  const [newKhatianNo, setNewKhatianNo] = React.useState("");
  const [newDeptCode, setNewDeptCode] = React.useState("");
  const [newShareAcres, setNewShareAcres] = React.useState("");
  const [newScheduleId, setNewScheduleId] = React.useState("");

  const { data, isLoading } = useQuery<ShareRegisterData>({
    queryKey: ["share_register", selectedProposalId],
    queryFn: async () => {
      const url = selectedProposalId
        ? `/api/claims/share-register?proposal_id=${encodeURIComponent(selectedProposalId)}`
        : "/api/claims/share-register";
      const res = await fetch(url);
      if (!res.ok) throw new Error("Failed to load share register");
      return res.json();
    },
  });

  // Sync selected proposal on initial load
  React.useEffect(() => {
    if (data?.selected_proposal_id && !selectedProposalId) {
      setSelectedProposalId(data.selected_proposal_id);
    }
  }, [data?.selected_proposal_id, selectedProposalId]);

  // Mutation: Populate from schedule
  const populateMutation = useMutation({
    mutationFn: async (proposalId: string) => {
      const res = await fetch("/api/claims/share-register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "populate", proposal_id: proposalId }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to populate");
      return json;
    },
    onSuccess: (res) => {
      toast.success(res.message || "Populated share register entries");
      queryClient.invalidateQueries({ queryKey: ["share_register"] });
    },
    onError: (err: any) => {
      toast.error(err.message || "Populate failed");
    },
  });

  // Mutation: Lock Register
  const lockMutation = useMutation({
    mutationFn: async (proposalId: string) => {
      const res = await fetch("/api/claims/share-register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "lock", proposal_id: proposalId }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to lock");
      return json;
    },
    onSuccess: (res) => {
      toast.success(res.message || "Share register locked successfully!");
      queryClient.invalidateQueries({ queryKey: ["share_register"] });
    },
    onError: (err: any) => {
      toast.error(err.message || "Lock failed");
    },
  });

  // Mutation: Add manual share entry
  const addEntryMutation = useMutation({
    mutationFn: async (payload: any) => {
      const res = await fetch("/api/claims/share-register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "add_entry", ...payload }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to add entry");
      return json;
    },
    onSuccess: () => {
      toast.success("Share entry registered successfully");
      resetAddForm();
      setViewMode("list");
      queryClient.invalidateQueries({ queryKey: ["share_register"] });
    },
    onError: (err: any) => {
      toast.error(err.message || "Failed to add share entry");
    },
  });

  // Mutation: Delete entry
  const deleteMutation = useMutation({
    mutationFn: async (shareRegId: string) => {
      const res = await fetch("/api/claims/share-register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "delete", share_reg_id: shareRegId }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to delete");
      return json;
    },
    onSuccess: () => {
      toast.success("Share entry removed");
      queryClient.invalidateQueries({ queryKey: ["share_register"] });
    },
    onError: (err: any) => {
      toast.error(err.message || "Delete failed");
    },
  });

  const resetAddForm = () => {
    setNewOwnerName("");
    setNewPanNo("");
    setNewOwnerType("CITIZEN");
    setNewPlotNo("");
    setNewKhatianNo("");
    setNewDeptCode("");
    setNewShareAcres("");
    setNewScheduleId("");
  };

  const handleAddSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newOwnerName.trim()) {
      toast.error("Owner/Department name is required");
      return;
    }
    addEntryMutation.mutate({
      proposal_id: selectedProposalId || data?.selected_proposal_id,
      schedule_id: newScheduleId || undefined,
      owner_name: newOwnerName.trim(),
      pan_no: newPanNo.trim(),
      owner_type: newOwnerType,
      plot_no: newPlotNo.trim(),
      khatian_no: newKhatianNo.trim(),
      dept_code: newDeptCode.trim(),
      share_acres: newShareAcres.trim(),
    });
  };

  const filteredEntries = React.useMemo(() => {
    if (!data?.entries) return [];
    return data.entries.filter((entry) => {
      if (statusFilter !== "ALL" && entry.share_status !== statusFilter) {
        return false;
      }
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        const matchesOwner = entry.owner_name.toLowerCase().includes(q);
        const matchesPlot = entry.plot_no.toLowerCase().includes(q);
        const matchesKhatian = entry.khatian_no.toLowerCase().includes(q);
        const matchesPan = entry.pan_last4?.toLowerCase().includes(q);
        const matchesClaim = entry.claim_code?.toLowerCase().includes(q);
        if (!matchesOwner && !matchesPlot && !matchesKhatian && !matchesPan && !matchesClaim) {
          return false;
        }
      }
      return true;
    });
  }, [data?.entries, statusFilter, searchQuery]);

  const kpi = data?.kpi || {
    totalPlots: 0,
    totalShares: 0,
    totalAcres: 0,
    claimedShares: 0,
    unclaimedShares: 0,
    autoClaimedShares: 0,
    isLocked: false,
    lockedAt: null,
  };

  // ═══════════════════════════════════════════════════════════════════
  // MODE 1: PROPER FORM VIEW (NO MODAL) FOR REGISTERING SHARE ENTRIES
  // ═══════════════════════════════════════════════════════════════════
  if (viewMode === "add") {
    const currentProposal = data?.proposals?.find(
      (p) => p.proposal_id === (selectedProposalId || data?.selected_proposal_id)
    );

    return (
      <div className="space-y-4">
        {/* Navigation Bar */}
        <div className="flex items-center justify-between gap-2 pb-2">
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => {
              resetAddForm();
              setViewMode("list");
            }}
            className="h-8 gap-1.5 text-xs text-muted-foreground hover:text-foreground"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Cancel &amp; Back to Share Register</span>
          </Button>

          <Badge variant="outline" className="text-xs font-mono px-2 py-0.5">
            Proposal: {currentProposal?.proposal_no || selectedProposalId}
          </Badge>
        </div>

        <SectionCard
          title="Register Land Share Entry"
          icon={Plus}
          description="Register a landowner or government department parcel share for this acquisition proposal (M3 Bridge)."
          contentClassName="pt-4"
        >
          <form onSubmit={handleAddSubmit} className="space-y-6">
            {/* Form Section 1: Entitlement & Owner Category */}
            <div className="space-y-3">
              <h4 className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                <Users className="w-3.5 h-3.5 text-primary" />
                <span>1. Ownership Category &amp; Identity</span>
              </h4>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 p-4 rounded-lg border bg-muted/20">
                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold">Owner Type *</Label>
                  <Select value={newOwnerType} onValueChange={setNewOwnerType}>
                    <SelectTrigger className="h-9 text-xs bg-background">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="CITIZEN" className="text-xs">Citizen (Land Loser)</SelectItem>
                      <SelectItem value="PATTA_HOLDER" className="text-xs">Patta Holder (FRA / Tribal Rights)</SelectItem>
                      <SelectItem value="GOVT_DEPARTMENT" className="text-xs">Government Department (Auto-Claim)</SelectItem>
                      <SelectItem value="FOREST_DEPARTMENT" className="text-xs">Forest Department (CAMPA)</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-1.5 md:col-span-2">
                  <Label className="text-xs font-semibold">Full Name / Department Name *</Label>
                  <Input
                    type="text"
                    placeholder="e.g. Ramesh Mahato or State Land Authority, WB"
                    value={newOwnerName}
                    onChange={(e) => setNewOwnerName(e.target.value)}
                    className="h-9 text-xs bg-background"
                    required
                  />
                </div>

                {newOwnerType === "CITIZEN" || newOwnerType === "PATTA_HOLDER" ? (
                  <div className="space-y-1.5">
                    <Label className="text-xs font-semibold">PAN Number (Optional)</Label>
                    <Input
                      type="text"
                      placeholder="ABCDE1234F"
                      value={newPanNo}
                      onChange={(e) => setNewPanNo(e.target.value.toUpperCase())}
                      className="h-9 text-xs font-mono bg-background uppercase"
                      maxLength={10}
                    />
                    <p className="text-[11px] text-muted-foreground">Used for automated portal pre-filling &amp; KYC linkage</p>
                  </div>
                ) : (
                  <div className="space-y-1.5">
                    <Label className="text-xs font-semibold">Department Code *</Label>
                    <Input
                      type="text"
                      placeholder="e.g. STATE_LA_WB or CAMPA"
                      value={newDeptCode}
                      onChange={(e) => setNewDeptCode(e.target.value.toUpperCase())}
                      className="h-9 text-xs font-mono bg-background uppercase"
                      required
                    />
                    <p className="text-[11px] text-muted-foreground">Statutory authority code for auto-claim payroll</p>
                  </div>
                )}
              </div>
            </div>

            {/* Form Section 2: Parcel & Schedule Reference */}
            <div className="space-y-3">
              <h4 className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                <MapPin className="w-3.5 h-3.5 text-primary" />
                <span>2. Land Parcel &amp; RoR Schedule Reference</span>
              </h4>

              {data?.plot_schedules && data.plot_schedules.length === 0 && (
                <div className="p-3.5 rounded-lg border border-amber-500/40 bg-amber-50/60 dark:bg-amber-950/20 text-amber-900 dark:text-amber-200 space-y-1">
                  <div className="flex items-center gap-2 font-semibold text-xs text-amber-800 dark:text-amber-300">
                    <AlertCircle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                    <span>No Plot Schedule in this Proposal</span>
                  </div>
                  <p className="text-[12px] text-amber-700 dark:text-amber-300/90 leading-relaxed">
                    This acquisition proposal does not have any plots registered in its Land Schedule (<code>plot_schedule</code>). 
                    A share cannot be registered without an underlying plot. Please select a proposal with land plots from the top dropdown or register plots in the <strong>Land Schedule</strong> module first.
                  </p>
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 p-4 rounded-lg border bg-muted/20">
                {data?.plot_schedules && data.plot_schedules.length > 0 && (
                  <div className="space-y-1.5 md:col-span-3">
                    <Label className="text-xs font-semibold">Select Plot from Land Schedule *</Label>
                    <Select
                      value={newScheduleId}
                      onValueChange={(val) => {
                        setNewScheduleId(val);
                        const plot = data?.plot_schedules?.find((p) => p.schedule_id === val);
                        if (plot) {
                          setNewPlotNo(plot.plot_no);
                          setNewKhatianNo(plot.khatian_no || "");
                          setNewShareAcres(plot.area ? plot.area.toString() : "");
                        }
                      }}
                    >
                      <SelectTrigger className="h-9 text-xs bg-background">
                        <SelectValue placeholder="Choose plot from proposal schedule…" />
                      </SelectTrigger>
                      <SelectContent>
                        {data.plot_schedules.map((p) => (
                          <SelectItem key={p.schedule_id} value={p.schedule_id} className="text-xs">
                            Plot No: {p.plot_no} {p.mouza_name ? `• Mouza: ${p.mouza_name}` : ""} {p.area ? `• Total Area: ${p.area} Acres` : ""}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                )}

                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold">Plot Number *</Label>
                  <Input
                    type="text"
                    placeholder="e.g. 104"
                    value={newPlotNo}
                    onChange={(e) => setNewPlotNo(e.target.value)}
                    className="h-9 text-xs font-mono bg-background"
                    required
                  />
                </div>

                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold">Khatian Number</Label>
                  <Input
                    type="text"
                    placeholder="e.g. 215 (Optional for DP)"
                    value={newKhatianNo}
                    onChange={(e) => setNewKhatianNo(e.target.value)}
                    className="h-9 text-xs font-mono bg-background"
                  />
                </div>

                <div className="space-y-1.5">
                  <Label className="text-xs font-semibold">Share Area (Acres)</Label>
                  <Input
                    type="number"
                    step="0.0001"
                    placeholder="e.g. 0.5000"
                    value={newShareAcres}
                    onChange={(e) => setNewShareAcres(e.target.value)}
                    className="h-9 text-xs font-mono bg-background"
                  />
                </div>
              </div>
            </div>

            {/* Form Actions Footer */}
            <div className="flex items-center justify-end gap-2.5 pt-4 border-t">
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  resetAddForm();
                  setViewMode("list");
                }}
                className="h-9 text-xs"
              >
                Cancel
              </Button>
              <Button
                type="submit"
                disabled={addEntryMutation.isPending || Boolean(data?.plot_schedules && data.plot_schedules.length === 0)}
                className="h-9 text-xs font-semibold gap-1.5 bg-primary text-primary-foreground shadow-sm"
              >
                {addEntryMutation.isPending ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Save className="w-4 h-4" />
                )}
                <span>Save Share Entry</span>
              </Button>
            </div>
          </form>
        </SectionCard>
      </div>
    );
  }

  // ═══════════════════════════════════════════════════════════════════
  // MODE 2: LIST VIEW
  // ═══════════════════════════════════════════════════════════════════
  return (
    <div className="space-y-4">
      {/* Top Banner & Proposal Selector */}
      <SectionCard
        title={t("share_register.title", "Proposal Share Register (M3 Statutory Bridge)")}
        icon={Layers}
        description={t(
          "share_register.description",
          "Connects Land Acquisition plot schedules to Citizen Form-I claims, Compensation Payroll, and Nominee Pooling."
        )}
        contentClassName="pt-2"
      >
        <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-3 pb-3 border-b">
          <div className="flex items-center gap-3 w-full md:w-auto">
            <Label className="text-xs font-semibold whitespace-nowrap text-muted-foreground">
              Select Acquisition Proposal:
            </Label>
            <div className="w-full md:w-80">
              <Select
                value={selectedProposalId || data?.selected_proposal_id || ""}
                onValueChange={(val) => setSelectedProposalId(val)}
              >
                <SelectTrigger className="h-8 text-xs font-medium">
                  <SelectValue placeholder="Choose proposal…" />
                </SelectTrigger>
                <SelectContent>
                  {data?.proposals?.map((p) => (
                    <SelectItem key={p.proposal_id} value={p.proposal_id} className="text-xs">
                      <span className="font-semibold">{p.proposal_no}</span>
                      <span className="text-muted-foreground ml-1.5">
                        ({p.proj_cd} · {p.tot_acq_area} Ac)
                      </span>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          {/* Lock Status Indicator */}
          <div className="flex items-center gap-2">
            {kpi.isLocked ? (
              <Badge className="bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border border-emerald-500/30 gap-1.5 py-1 px-2.5 text-xs font-semibold">
                <Lock className="w-3.5 h-3.5 text-emerald-600" />
                <span>Locked &amp; Claim Window Open</span>
              </Badge>
            ) : (
              <Badge variant="outline" className="bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-500/30 gap-1.5 py-1 px-2.5 text-xs font-semibold">
                <Unlock className="w-3.5 h-3.5 text-amber-600" />
                <span>Drafting (Citizen Claim Closed)</span>
              </Badge>
            )}
          </div>
        </div>

        {/* 4 Stat KPI Cards */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 my-4">
          <div className="p-3 rounded-lg border bg-card text-card-foreground shadow-2xs">
            <div className="flex items-center justify-between text-muted-foreground mb-1">
              <span className="text-xs font-medium">Registered Plots</span>
              <MapPin className="w-3.5 h-3.5 text-primary" />
            </div>
            <div className="text-xl font-bold font-mono tracking-tight">{kpi.totalPlots}</div>
            <div className="text-[11px] text-muted-foreground">Unique land parcels</div>
          </div>

          <div className="p-3 rounded-lg border bg-card text-card-foreground shadow-2xs">
            <div className="flex items-center justify-between text-muted-foreground mb-1">
              <span className="text-xs font-medium">Total Share Entries</span>
              <Users className="w-3.5 h-3.5 text-primary" />
            </div>
            <div className="text-xl font-bold font-mono tracking-tight">{kpi.totalShares}</div>
            <div className="text-[11px] text-muted-foreground">{kpi.totalAcres} Acres combined</div>
          </div>

          <div className="p-3 rounded-lg border bg-card text-card-foreground shadow-2xs">
            <div className="flex items-center justify-between text-muted-foreground mb-1">
              <span className="text-xs font-medium">Claimed / Auto-Claimed</span>
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
            </div>
            <div className="text-xl font-bold font-mono text-emerald-600 tracking-tight">
              {kpi.claimedShares + kpi.autoClaimedShares}
            </div>
            <div className="text-[11px] text-muted-foreground">
              {kpi.autoClaimedShares} Govt · {kpi.claimedShares} Citizen
            </div>
          </div>

          <div className="p-3 rounded-lg border bg-card text-card-foreground shadow-2xs">
            <div className="flex items-center justify-between text-muted-foreground mb-1">
              <span className="text-xs font-medium">Unclaimed Shares</span>
              <AlertCircle className="w-3.5 h-3.5 text-amber-600" />
            </div>
            <div className="text-xl font-bold font-mono text-amber-600 tracking-tight">
              {kpi.unclaimedShares}
            </div>
            <div className="text-[11px] text-muted-foreground">Awaiting citizen Form-I</div>
          </div>
        </div>

        {/* Action Controls & Filters Bar */}
        <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-2.5 pt-2">
          <div className="flex items-center gap-2 flex-1 max-w-md">
            <div className="relative w-full">
              <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
              <Input
                type="text"
                placeholder="Search owner, plot, khatian, PAN..."
                aria-label="Search owner, plot, khatian, PAN"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="h-8 pl-8 text-xs font-medium"
              />
            </div>

            <Select value={statusFilter} onValueChange={setStatusFilter}>
              <SelectTrigger className="h-8 w-36 text-xs font-medium">
                <SelectValue placeholder="All Status" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL" className="text-xs">All Status</SelectItem>
                <SelectItem value="UNCLAIMED" className="text-xs">Unclaimed</SelectItem>
                <SelectItem value="CLAIMED" className="text-xs">Claimed</SelectItem>
                <SelectItem value="AUTO_CLAIMED" className="text-xs">Auto Claimed (Govt)</SelectItem>
                <SelectItem value="CONFIRMED" className="text-xs">Confirmed</SelectItem>
              </SelectContent>
            </Select>
          </div>

          {/* Action Buttons */}
          <div className="flex items-center gap-2 shrink-0">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                const pId = selectedProposalId || data?.selected_proposal_id;
                if (!pId) {
                  toast.error("Please select a proposal first");
                  return;
                }
                populateMutation.mutate(pId);
              }}
              disabled={populateMutation.isPending || !selectedProposalId}
              className="h-8 text-xs font-semibold gap-1.5 text-primary border-primary/30 hover:bg-primary/5"
            >
              {populateMutation.isPending ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Sparkles className="w-3.5 h-3.5 text-amber-500" />
              )}
              <span>Fetch RoR &amp; Populate</span>
            </Button>

            {/* PROPER FORM VIEW TRIGGER (NO MODAL) */}
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                if (!selectedProposalId && !data?.selected_proposal_id) {
                  toast.error("Please select a proposal first");
                  return;
                }
                setViewMode("add");
              }}
              className="h-8 text-xs font-semibold gap-1.5"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Share Entry</span>
            </Button>

            {!kpi.isLocked && (
              <Button
                type="button"
                variant="default"
                size="sm"
                onClick={() => {
                  const pId = selectedProposalId || data?.selected_proposal_id;
                  if (!pId) return;
                  if (confirm("Lock this share register? This will validate all shares and officially open the citizen claim window.")) {
                    lockMutation.mutate(pId);
                  }
                }}
                disabled={lockMutation.isPending || kpi.totalShares === 0}
                className="h-8 text-xs font-semibold gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white"
              >
                {lockMutation.isPending ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Lock className="w-3.5 h-3.5" />
                )}
                <span>Lock Share Register</span>
              </Button>
            )}
          </div>
        </div>

        {/* Table of Share Register Entries */}
        <div className="mt-4 border rounded-lg overflow-hidden bg-card">
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left border-collapse">
              <thead>
                <tr className="bg-muted/60 border-b text-[11px] font-semibold text-muted-foreground uppercase tracking-wider">
                  <th className="py-2.5 px-3">Share Reg ID</th>
                  <th className="py-2.5 px-3">Plot &amp; Mouza</th>
                  <th className="py-2.5 px-3">Khatian</th>
                  <th className="py-2.5 px-3">Land Owner / Department</th>
                  <th className="py-2.5 px-3">Owner Type</th>
                  <th className="py-2.5 px-3 text-right">Share Acres</th>
                  <th className="py-2.5 px-3 text-center">Status</th>
                  <th className="py-2.5 px-3">Claim Reference</th>
                  <th className="py-2.5 px-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {isLoading ? (
                  <tr>
                    <td colSpan={9} className="py-8 text-center text-muted-foreground">
                      <div className="flex items-center justify-center gap-2">
                        <Loader2 className="w-4 h-4 animate-spin text-primary" />
                        <span>Loading share register entries…</span>
                      </div>
                    </td>
                  </tr>
                ) : filteredEntries.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="py-8 text-center text-muted-foreground">
                      <div className="flex flex-col items-center justify-center gap-1.5">
                        <Layers className="w-6 h-6 text-muted-foreground/60" />
                        <span className="font-medium text-xs">No share register entries found</span>
                        <span className="text-[11px] text-muted-foreground">
                          Click &quot;Fetch RoR &amp; Populate&quot; or &quot;Add Share Entry&quot; to register landowners.
                        </span>
                      </div>
                    </td>
                  </tr>
                ) : (
                  filteredEntries.map((row) => (
                    <tr key={row.share_reg_id} className="hover:bg-muted/40 transition-colors">
                      <td className="py-2.5 px-3 font-mono font-medium text-[11px] text-muted-foreground">
                        {row.share_reg_id}
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="font-semibold text-foreground font-mono">Plot #{row.plot_no}</div>
                        {row.mouza_name && (
                          <div className="text-[10px] text-muted-foreground">{row.mouza_name}</div>
                        )}
                      </td>
                      <td className="py-2.5 px-3 font-mono text-[11px]">
                        {row.khatian_no || "—"}
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="font-medium text-foreground">{row.owner_name}</div>
                        <div className="flex items-center gap-1.5 mt-0.5">
                          {row.pan_last4 && (
                            <Badge variant="outline" className="text-[10px] px-1 py-0 font-mono text-muted-foreground">
                              PAN ••••{row.pan_last4}
                            </Badge>
                          )}
                          {row.owner_code && (
                            <Badge variant="outline" className="text-[10px] px-1 py-0 font-mono text-muted-foreground">
                              {row.owner_code}
                            </Badge>
                          )}
                        </div>
                      </td>
                      <td className="py-2.5 px-3">
                        <Badge
                          variant="secondary"
                          className={cn(
                            "text-[10px] font-semibold px-1.5 py-0",
                            row.owner_type === "CITIZEN" && "bg-blue-50 text-blue-700 dark:bg-blue-950 dark:text-blue-300",
                            row.owner_type === "GOVT_DEPARTMENT" && "bg-purple-50 text-purple-700 dark:bg-purple-950 dark:text-purple-300",
                            row.owner_type === "FOREST_DEPARTMENT" && "bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300",
                            row.owner_type === "PATTA_HOLDER" && "bg-amber-50 text-amber-700 dark:bg-amber-950 dark:text-amber-300"
                          )}
                        >
                          {row.owner_type}
                        </Badge>
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono font-semibold">
                        {row.share_acres.toFixed(4)}
                      </td>
                      <td className="py-2.5 px-3 text-center">
                        <Badge
                          className={cn(
                            "text-[10px] font-semibold px-2 py-0.5",
                            row.share_status === "UNCLAIMED" && "bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300 border border-amber-300/40",
                            row.share_status === "CLAIMED" && "bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300 border border-emerald-300/40",
                            row.share_status === "AUTO_CLAIMED" && "bg-purple-100 text-purple-800 dark:bg-purple-900/40 dark:text-purple-300 border border-purple-300/40",
                            row.share_status === "CONFIRMED" && "bg-blue-100 text-blue-800 dark:bg-blue-900/40 dark:text-blue-300 border border-blue-300/40"
                          )}
                        >
                          {row.share_status}
                        </Badge>
                      </td>
                      <td className="py-2.5 px-3">
                        {row.claim_code ? (
                          <button
                            type="button"
                            onClick={() => row.claim_id && onViewClaim?.(row.claim_id)}
                            className="font-mono text-[11px] font-semibold text-primary hover:underline flex items-center gap-1"
                          >
                            <FileText className="w-3 h-3" />
                            <span>{row.claim_code}</span>
                          </button>
                        ) : (
                          <span className="text-muted-foreground text-[11px]">Unclaimed</span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-right">
                        {row.share_status === "UNCLAIMED" && !kpi.isLocked && (
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            onClick={() => {
                              if (confirm(`Remove share entry for ${row.owner_name}?`)) {
                                deleteMutation.mutate(row.share_reg_id);
                              }
                            }}
                            className="h-6 w-6 text-muted-foreground hover:text-destructive"
                            title="Remove share entry"
                          >
                            <Trash2 className="w-3 h-3" />
                          </Button>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </SectionCard>
    </div>
  );
}
