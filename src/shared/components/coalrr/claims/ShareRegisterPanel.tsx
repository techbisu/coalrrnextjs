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
  Info,
  ChevronDown,
  ChevronRight,
  ShieldCheck,
} from "lucide-react";
import { useAppTranslation } from "@/localization/hooks/useAppTranslation";
import {
  getDisplayPlotNo,
  formatPlotHumanReadable,
  formatKhatianHumanReadable,
  formatMouzaWithJl,
  getPlotTypeLabel,
  getPlotTypeCode,
  LAND_RECORD_TYPES,
} from "@/shared/utils/plot.utils";

// â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
// DEPT PRESETS â€” single source of truth (config-management rule)
// â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
const GOVT_DEPT_PRESETS = [
  { label: "State Land Authority", dept_code: "STATE_LA_WB" },
  { label: "National Highway Authority of India (NHAI)", dept_code: "NHAI" },
  { label: "State PWD", dept_code: "STATE_PWD" },
  { label: "State Irrigation Dept", dept_code: "STATE_IRRI" },
  { label: "State Revenue Dept", dept_code: "STATE_REVENUE" },
  { label: "Municipal Corporation", dept_code: "MUNICIPAL_CORP" },
  { label: "Railway (Indian Railways)", dept_code: "RAILWAYS" },
  { label: "WBSEDCL", dept_code: "WBSEDCL" },
  { label: "Other Govt Dept", dept_code: "OTHER_GOVT" },
] as const;

const FOREST_DEPT_PRESETS = [
  { label: "West Bengal Forest Dept (CAMPA)", dept_code: "CAMPA_WB" },
  { label: "State Forest Dept", dept_code: "STATE_FOREST" },
  { label: "Reserved Forest Authority", dept_code: "RESERVED_FOREST" },
  { label: "Protected Forest Authority", dept_code: "PROTECTED_FOREST" },
  { label: "Wildlife Sanctuary Authority", dept_code: "WILDLIFE_SANCTUARY" },
] as const;

type DeptPreset = { label: string; dept_code: string };

function getDeptPresets(ownerType: string): DeptPreset[] {
  if (ownerType === "GOVT_DEPARTMENT") return [...GOVT_DEPT_PRESETS];
  if (ownerType === "FOREST_DEPARTMENT") return [...FOREST_DEPT_PRESETS];
  return [];
}

// â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
// Row shapes
// â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
interface KhatianRow {
  id: string; // local key
  khatian_type: string;
  khatian_no: string;
  owner_name: string;
  owner_type: string;
  pan_no: string;
  dept_code: string;
  dept_preset: string; // "OTHER" or preset code
  share_acres: string;
}

function newKhatianRow(): KhatianRow {
  return {
    id: Math.random().toString(36).slice(2),
    khatian_type: "1",
    khatian_no: "",
    owner_name: "",
    owner_type: "CITIZEN",
    pan_no: "",
    dept_code: "",
    dept_preset: "",
    share_acres: "",
  };
}

interface PlotRow {
  id: string;
  schedule_id: string;
  share_acres: string;
}

function newPlotRow(): PlotRow {
  return { id: Math.random().toString(36).slice(2), schedule_id: "", share_acres: "" };
}

// â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
// Types
// â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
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

interface PlotScheduleItem {
  schedule_id: string;
  plot_id: string;
  plot_no: string;
  plot_ty?: string | null;
  poss_status?: string | null;
  bata_no?: string | null;
  state_lgd?: string | null;
  mouza_lgd?: string | null;
  khatian_no: string;
  area: number;
  allocated_area: number;
  mouza_name: string;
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
  plot_schedules?: PlotScheduleItem[];
  entries: ShareRegisterEntry[];
  kpi: {
    totalPlots: number;
    totalShares: number;
    totalAcres: number;
    claimedShares: number;
    confirmedShares: number;
    unclaimedShares: number;
    autoClaimedShares: number;
    isLocked: boolean;
    lockedAt: string | null;
  };
}

interface ShareRegisterPanelProps {
  onViewClaim?: (claimId: string) => void;
}

// â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
// Sub-component: KhatianRowEditor
// â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
function KhatianRowEditor({
  row,
  index,
  onChange,
  onRemove,
  canRemove,
}: {
  row: KhatianRow;
  index: number;
  onChange: (updated: KhatianRow) => void;
  onRemove: () => void;
  canRemove: boolean;
}) {
  const isGovt = row.owner_type === "GOVT_DEPARTMENT" || row.owner_type === "FOREST_DEPARTMENT";
  const deptPresets = getDeptPresets(row.owner_type);

  function handleOwnerTypeChange(val: string) {
    const presets = getDeptPresets(val);
    const firstPreset = presets[0] ?? null;
    onChange({
      ...row,
      owner_type: val,
      dept_preset: firstPreset ? firstPreset.dept_code : "",
      dept_code: firstPreset ? firstPreset.dept_code : "",
      owner_name: firstPreset ? firstPreset.label : row.owner_name,
    });
  }

  function handlePresetChange(presetCode: string) {
    if (presetCode === "OTHER") {
      onChange({ ...row, dept_preset: "OTHER", dept_code: "", owner_name: "" });
    } else {
      const preset = deptPresets.find((p) => p.dept_code === presetCode);
      if (preset) {
        onChange({ ...row, dept_preset: presetCode, dept_code: preset.dept_code, owner_name: preset.label });
      }
    }
  }

  return (
    <div className="p-3 rounded-lg border bg-muted/10 space-y-3">
      <div className="flex items-center justify-between">
        <span className="text-[11px] font-bold text-muted-foreground uppercase tracking-wider">
          Khatian Entry #{index + 1}
        </span>
        {canRemove && (
          <Button type="button" variant="ghost" size="icon" onClick={onRemove}
            className="h-6 w-6 text-muted-foreground hover:text-destructive">
            <X className="w-3.5 h-3.5" />
          </Button>
        )}
      </div>

      {/* Row 1: Khatian Type + Number */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
        <div className="space-y-1">
          <Label className="text-[11px] font-semibold">Khatian Type *</Label>
          <Select value={row.khatian_type} onValueChange={(v) => onChange({ ...row, khatian_type: v })}>
            <SelectTrigger className="h-8 text-xs bg-background"><SelectValue /></SelectTrigger>
            <SelectContent>
              {LAND_RECORD_TYPES.map((t) => (
                <SelectItem key={t.code} value={t.code} className="text-xs">{t.label} ({t.description})</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="space-y-1">
          <Label className="text-[11px] font-semibold">Khatian Number</Label>
          <Input type="text" placeholder="e.g. 345/2" value={row.khatian_no}
            onChange={(e) => onChange({ ...row, khatian_no: e.target.value })}
            className="h-8 text-xs font-mono bg-background" />
        </div>

        <div className="space-y-1">
          <Label className="text-[11px] font-semibold">Share Area (Acres) *</Label>
          <Input type="number" step="0.0001" min="0" placeholder="0.0000"
            value={row.share_acres}
            onChange={(e) => onChange({ ...row, share_acres: e.target.value })}
            className="h-8 text-xs font-mono bg-background" />
        </div>

        <div className="space-y-1">
          <Label className="text-[11px] font-semibold">Owner Type *</Label>
          <Select value={row.owner_type} onValueChange={handleOwnerTypeChange}>
            <SelectTrigger className="h-8 text-xs bg-background"><SelectValue /></SelectTrigger>
            <SelectContent>
              <SelectItem value="CITIZEN" className="text-xs">Citizen (Land Loser)</SelectItem>
              <SelectItem value="PATTA_HOLDER" className="text-xs">Patta Holder (FRA/Tribal)</SelectItem>
              <SelectItem value="GOVT_DEPARTMENT" className="text-xs">Government Dept (Auto-Claim)</SelectItem>
              <SelectItem value="FOREST_DEPARTMENT" className="text-xs">Forest Dept (CAMPA)</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      {/* Row 2: Owner Identity */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
        {isGovt ? (
          <>
            <div className="space-y-1 md:col-span-2">
              <Label className="text-[11px] font-semibold">Department *</Label>
              <Select value={row.dept_preset} onValueChange={handlePresetChange}>
                <SelectTrigger className="h-8 text-xs bg-background"><SelectValue placeholder="Select departmentâ€¦" /></SelectTrigger>
                <SelectContent>
                  {deptPresets.map((p) => (
                    <SelectItem key={p.dept_code} value={p.dept_code} className="text-xs">{p.label}</SelectItem>
                  ))}
                  <SelectItem value="OTHER" className="text-xs">Other (enter manually)</SelectItem>
                </SelectContent>
              </Select>
              {row.dept_preset === "OTHER" && (
                <Input type="text" placeholder="Enter department name" value={row.owner_name}
                  onChange={(e) => onChange({ ...row, owner_name: e.target.value })}
                  className="h-8 text-xs bg-background mt-1" />
              )}
            </div>
            <div className="space-y-1">
              <Label className="text-[11px] font-semibold">Dept Code</Label>
              <Input type="text" value={row.dept_code}
                onChange={(e) => onChange({ ...row, dept_code: e.target.value.toUpperCase() })}
                placeholder="e.g. NHAI" className="h-8 text-xs font-mono bg-background uppercase" />
            </div>
          </>
        ) : (
          <>
            <div className="space-y-1 md:col-span-2">
              <Label className="text-[11px] font-semibold">Full Name *</Label>
              <Input type="text" placeholder="e.g. Ramesh Mahato" value={row.owner_name}
                onChange={(e) => onChange({ ...row, owner_name: e.target.value })}
                className="h-8 text-xs bg-background" />
            </div>
            <div className="space-y-1">
              <Label className="text-[11px] font-semibold">PAN Number (Optional)</Label>
              <Input type="text" placeholder="ABCDE1234F" maxLength={10}
                value={row.pan_no}
                onChange={(e) => onChange({ ...row, pan_no: e.target.value.toUpperCase() })}
                className="h-8 text-xs font-mono bg-background uppercase" />
            </div>
          </>
        )}
      </div>
    </div>
  );
}

// â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
// Sub-component: PlotDetailCard
// â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
function PlotDetailCard({ plot }: { plot: PlotScheduleItem }) {
  const remaining = Math.max(0, plot.area - plot.allocated_area);
  const isFullyAllocated = remaining <= 0.0001;
  const isNearlyFull = !isFullyAllocated && remaining < 0.1;

  return (
    <div className={cn(
      "p-3 rounded-lg border space-y-2 text-xs",
      isFullyAllocated ? "border-red-300/50 bg-red-50/40 dark:bg-red-950/20"
        : isNearlyFull ? "border-amber-300/50 bg-amber-50/40 dark:bg-amber-950/20"
        : "border-emerald-300/30 bg-emerald-50/30 dark:bg-emerald-950/10"
    )}>
      <div className="flex items-center gap-2 font-semibold text-foreground">
        <Info className="w-3.5 h-3.5 text-primary shrink-0" />
        <span>Plot Reference â€” RoR Schedule Details</span>
      </div>
      <div className="grid grid-cols-2 md:grid-cols-4 gap-x-4 gap-y-1.5">
        <div>
          <div className="text-[10px] text-muted-foreground">Plot Type</div>
          <Badge variant="outline" className="text-[10px] px-1.5 py-0 font-semibold bg-primary/10 text-primary border-primary/30 mt-0.5">
            {getPlotTypeLabel(plot.plot_ty)}
          </Badge>
        </div>
        <div>
          <div className="text-[10px] text-muted-foreground">Plot Number</div>
          <div className="font-mono font-bold">{getDisplayPlotNo(plot.plot_no, plot.state_lgd, plot.mouza_lgd, plot.plot_ty)}</div>
        </div>
        <div>
          <div className="text-[10px] text-muted-foreground">Bata / Sub-Plot No</div>
          <div className="font-mono">{plot.bata_no || "â€”"}</div>
        </div>
        <div>
          <div className="text-[10px] text-muted-foreground">Mouza</div>
          <div className="truncate">{plot.mouza_name || "â€”"}</div>
        </div>
        <div>
          <div className="text-[10px] text-muted-foreground">Total Area</div>
          <div className="font-mono font-semibold">{plot.area.toFixed(4)} Ac</div>
        </div>
        <div>
          <div className="text-[10px] text-muted-foreground">Already Allocated</div>
          <div className={cn("font-mono font-semibold", plot.allocated_area > 0 ? "text-amber-700 dark:text-amber-400" : "text-muted-foreground")}>
            {plot.allocated_area.toFixed(4)} Ac
          </div>
        </div>
        <div>
          <div className="text-[10px] text-muted-foreground">Remaining Area</div>
          <div className={cn("font-mono font-bold",
            isFullyAllocated ? "text-red-600 dark:text-red-400"
              : isNearlyFull ? "text-amber-600 dark:text-amber-400"
              : "text-emerald-700 dark:text-emerald-400"
          )}>
            {remaining.toFixed(4)} Ac
            {isFullyAllocated && <span className="ml-1 text-[10px] font-normal">(Fully Allocated)</span>}
          </div>
        </div>
        <div>
          <div className="text-[10px] text-muted-foreground">Possession Status</div>
          {plot.poss_status === "TAKEN" ? (
            <Badge className="text-[10px] px-1.5 py-0 font-semibold bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border border-emerald-500/30 mt-0.5">
              TAKEN
            </Badge>
          ) : (
            <Badge variant="outline" className="text-[10px] px-1.5 py-0 font-medium text-muted-foreground mt-0.5">
              {plot.poss_status || "PENDING"}
            </Badge>
          )}
        </div>
      </div>
    </div>
  );
}

// â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
// Main Component
// â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€
export function ShareRegisterPanel({ onViewClaim }: ShareRegisterPanelProps) {
  const t = useAppTranslation("form_i_claim");
  const queryClient = useQueryClient();

  const [selectedProposalId, setSelectedProposalId] = React.useState<string>("");
  const [searchQuery, setSearchQuery] = React.useState("");
  const [statusFilter, setStatusFilter] = React.useState("ALL");
  const [viewMode, setViewMode] = React.useState<"list" | "add">("list");

  // Add form mode: "plot_to_khatians" or "khatian_to_plots"
  const [addMode, setAddMode] = React.useState<"plot_to_khatians" | "khatian_to_plots">("plot_to_khatians");

  // Mode A: Plot â†’ Multiple Khatians
  const [selectedScheduleId, setSelectedScheduleId] = React.useState("");
  const [khatianRows, setKhatianRows] = React.useState<KhatianRow[]>([newKhatianRow()]);

  // Mode B: Khatian â†’ Multiple Plots
  const [bKhatianType, setBKhatianType] = React.useState("1");
  const [bKhatianNo, setBKhatianNo] = React.useState("");
  const [bOwnerName, setBOwnerName] = React.useState("");
  const [bOwnerType, setBOwnerType] = React.useState("CITIZEN");
  const [bPanNo, setBPanNo] = React.useState("");
  const [bDeptCode, setBDeptCode] = React.useState("");
  const [bDeptPreset, setBDeptPreset] = React.useState("");
  const [plotRows, setPlotRows] = React.useState<PlotRow[]>([newPlotRow()]);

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

  React.useEffect(() => {
    if (data?.selected_proposal_id && !selectedProposalId) {
      setSelectedProposalId(data.selected_proposal_id);
    }
  }, [data?.selected_proposal_id, selectedProposalId]);

  // Derived: selected plot details for Mode A
  const selectedPlot = React.useMemo(
    () => data?.plot_schedules?.find((p) => p.schedule_id === selectedScheduleId) ?? null,
    [data?.plot_schedules, selectedScheduleId]
  );

  // Running totals for Mode A
  const modeABatchTotal = React.useMemo(
    () => khatianRows.reduce((sum, r) => sum + (Number(r.share_acres) || 0), 0),
    [khatianRows]
  );
  const modeARemaining = selectedPlot
    ? Math.max(0, selectedPlot.area - selectedPlot.allocated_area - modeABatchTotal)
    : 0;
  const modeAExceeds = selectedPlot
    ? modeABatchTotal > selectedPlot.area - selectedPlot.allocated_area + 0.0001
    : false;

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
    onError: (err: any) => { toast.error(err.message || "Populate failed"); },
  });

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
    onError: (err: any) => { toast.error(err.message || "Lock failed"); },
  });

  // Batch add mutation
  const addBatchMutation = useMutation({
    mutationFn: async (payload: any) => {
      const res = await fetch("/api/claims/share-register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "add_batch", ...payload }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Failed to add entries");
      return json;
    },
    onSuccess: (res) => {
      toast.success(res.message || "Share entries registered successfully");
      resetAddForm();
      setViewMode("list");
      queryClient.invalidateQueries({ queryKey: ["share_register"] });
    },
    onError: (err: any) => { toast.error(err.message || "Failed to add share entries"); },
  });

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
    onError: (err: any) => { toast.error(err.message || "Delete failed"); },
  });

  const resetAddForm = () => {
    setSelectedScheduleId("");
    setKhatianRows([newKhatianRow()]);
    setBKhatianType("1");
    setBKhatianNo("");
    setBOwnerName("");
    setBOwnerType("CITIZEN");
    setBPanNo("");
    setBDeptCode("");
    setBDeptPreset("");
    setPlotRows([newPlotRow()]);
  };

  const handleModeASubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedScheduleId) { toast.error("Please select a plot from the schedule"); return; }
    if (khatianRows.length === 0) { toast.error("Add at least one khatian entry"); return; }
    // Validate each row
    for (let i = 0; i < khatianRows.length; i++) {
      const r = khatianRows[i];
      if (!r.owner_name.trim() && r.dept_preset !== "OTHER") {
        toast.error(`Entry #${i + 1}: Owner / Department name is required`); return;
      }
      if (r.dept_preset === "OTHER" && !r.owner_name.trim()) {
        toast.error(`Entry #${i + 1}: Enter the department name`); return;
      }
      if (!r.share_acres || Number(r.share_acres) <= 0) {
        toast.error(`Entry #${i + 1}: Share area must be greater than 0`); return;
      }
    }
    if (modeAExceeds) { toast.error(`Total allocated area (${modeABatchTotal.toFixed(4)} Ac) exceeds remaining plot area`); return; }

    addBatchMutation.mutate({
      proposal_id: selectedProposalId || data?.selected_proposal_id,
      schedule_id: selectedScheduleId,
      entries: khatianRows.map((r) => ({
        khatian_type: r.khatian_type,
        khatian_no: r.khatian_no.trim(),
        owner_name: r.owner_name.trim(),
        owner_type: r.owner_type,
        pan_no: r.pan_no.trim() || undefined,
        dept_code: r.dept_code.trim() || undefined,
        share_acres: Number(r.share_acres),
      })),
    });
  };

  const handleModeBSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!bOwnerName.trim() && bDeptPreset !== "OTHER") { toast.error("Owner / Department name is required"); return; }
    if (plotRows.some((r) => !r.schedule_id)) { toast.error("Select a plot for each row"); return; }
    if (plotRows.some((r) => !r.share_acres || Number(r.share_acres) <= 0)) { toast.error("Share area must be > 0 for all rows"); return; }

    // Submit one-by-one as separate batch calls, one per plot
    const submitPromises = plotRows.map((pr) =>
      fetch("/api/claims/share-register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "add_batch",
          proposal_id: selectedProposalId || data?.selected_proposal_id,
          schedule_id: pr.schedule_id,
          entries: [{
            khatian_type: bKhatianType,
            khatian_no: bKhatianNo.trim(),
            owner_name: bOwnerName.trim(),
            owner_type: bOwnerType,
            pan_no: bPanNo.trim() || undefined,
            dept_code: bDeptCode.trim() || undefined,
            share_acres: Number(pr.share_acres),
          }],
        }),
      }).then((r) => r.json()).then((json) => { if (!json.success) throw new Error(json.error || "Failed"); return json; })
    );

    Promise.all(submitPromises)
      .then(() => {
        toast.success(`${plotRows.length} plot share entries registered successfully`);
        resetAddForm();
        setViewMode("list");
        queryClient.invalidateQueries({ queryKey: ["share_register"] });
      })
      .catch((err) => toast.error(err.message || "Failed to register some entries"));
  };

  const filteredEntries = React.useMemo(() => {
    if (!data?.entries) return [];
    return data.entries.filter((entry) => {
      if (statusFilter !== "ALL" && entry.share_status !== statusFilter) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase().trim();
        const matches = [entry.owner_name, entry.plot_no, entry.khatian_no, entry.pan_last4, entry.claim_code]
          .some((v) => v?.toLowerCase().includes(q));
        if (!matches) return false;
      }
      return true;
    });
  }, [data?.entries, statusFilter, searchQuery]);

  const kpi = data?.kpi || {
    totalPlots: 0, totalShares: 0, totalAcres: 0, claimedShares: 0, confirmedShares: 0,
    unclaimedShares: 0, autoClaimedShares: 0, isLocked: false, lockedAt: null,
  };

  // â•â•â• ADD FORM VIEW â•â•â•
  if (viewMode === "add") {
    const currentProposal = data?.proposals?.find(
      (p) => p.proposal_id === (selectedProposalId || data?.selected_proposal_id)
    );
    const isGovtB = bOwnerType === "GOVT_DEPARTMENT" || bOwnerType === "FOREST_DEPARTMENT";
    const bDeptPresets = getDeptPresets(bOwnerType);

    return (
      <div className="space-y-4">
        {/* Nav Bar */}
        <div className="flex items-center justify-between gap-2 pb-2">
          <Button type="button" variant="ghost" size="sm"
            onClick={() => { resetAddForm(); setViewMode("list"); }}
            className="h-8 gap-1.5 text-xs text-muted-foreground hover:text-foreground">
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to Share Register</span>
          </Button>
          <Badge variant="outline" className="text-xs font-mono px-2 py-0.5">
            Proposal: {currentProposal?.proposal_no || selectedProposalId}
          </Badge>
        </div>

        <SectionCard title="Register Land Share Entry" icon={Plus}
          description="Register one or more khatian shares for a plot, or map one khatian across multiple plots."
          contentClassName="pt-4">

          {/* Mode Toggle */}
          <div className="flex gap-2 p-1 rounded-lg border bg-muted/30 w-fit mb-6">
            <button type="button"
              onClick={() => setAddMode("plot_to_khatians")}
              className={cn("px-4 py-1.5 text-xs font-semibold rounded-md transition-colors",
                addMode === "plot_to_khatians" ? "bg-primary text-primary-foreground shadow-sm" : "text-muted-foreground hover:text-foreground")}>
              1 Plot â†’ Multiple Khatians
            </button>
            <button type="button"
              onClick={() => setAddMode("khatian_to_plots")}
              className={cn("px-4 py-1.5 text-xs font-semibold rounded-md transition-colors",
                addMode === "khatian_to_plots" ? "bg-primary text-primary-foreground shadow-sm" : "text-muted-foreground hover:text-foreground")}>
              1 Khatian â†’ Multiple Plots
            </button>
          </div>

          {/* â•â•â• MODE A: Plot â†’ Multiple Khatians â•â•â• */}
          {addMode === "plot_to_khatians" && (
            <form onSubmit={handleModeASubmit} className="space-y-5">
              {/* Section 1: Select Plot */}
              <div className="space-y-3">
                <h4 className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                  <MapPin className="w-3.5 h-3.5 text-primary" />
                  <span>1. Land Parcel & RoR Schedule Reference</span>
                </h4>

                {data?.plot_schedules && data.plot_schedules.length === 0 && (
                  <div className="p-3.5 rounded-lg border border-amber-500/40 bg-amber-50/60 dark:bg-amber-950/20">
                    <div className="flex items-center gap-2 font-semibold text-xs text-amber-800 dark:text-amber-300">
                      <AlertCircle className="w-4 h-4 text-amber-600" />
                      <span>No Plot Schedule in this Proposal</span>
                    </div>
                  </div>
                )}

                {data?.plot_schedules && data.plot_schedules.length > 0 && (
                  <div className="space-y-2">
                    <Label className="text-xs font-semibold">Select Plot from Land Schedule *</Label>
                    <Select value={selectedScheduleId} onValueChange={(val) => {
                      setSelectedScheduleId(val);
                      const plot = data.plot_schedules?.find((p) => p.schedule_id === val);
                      if (plot) {
                        setKhatianRows([{ ...newKhatianRow(), khatian_type: getPlotTypeCode(plot.plot_ty) }]);
                      }
                    }}>
                      <SelectTrigger className="h-9 text-xs bg-background">
                        <SelectValue placeholder="Choose plot from proposal scheduleâ€¦" />
                      </SelectTrigger>
                      <SelectContent>
                        {data.plot_schedules.map((p) => {
                          const remaining = Math.max(0, p.area - p.allocated_area);
                          const fullyAllocated = remaining <= 0.0001;
                          const isPossTaken = p.poss_status === "TAKEN";
                          return (
                            <SelectItem key={p.schedule_id} value={p.schedule_id} className="text-xs" disabled={fullyAllocated}>
                              {getDisplayPlotNo(p.plot_no, p.state_lgd, p.mouza_lgd, p.plot_ty)}
                              {isPossTaken && " [Possession Taken]"}
                              {" â€¢ "}{p.mouza_name || "â€”"}
                              {" â€¢ Total: "}{p.area.toFixed(4)} Ac
                              {" â€¢ Remaining: "}
                              {fullyAllocated ? "â›” Fully Allocated" : `${remaining.toFixed(4)} Ac`}
                            </SelectItem>
                          );
                        })}
                      </SelectContent>
                    </Select>

                    {/* Plot Detail Card */}
                    {selectedPlot && <PlotDetailCard plot={selectedPlot} />}
                  </div>
                )}
              </div>

              {/* Section 2: Khatian Mapping List */}
              {selectedScheduleId && (
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                      <Users className="w-3.5 h-3.5 text-primary" />
                      <span>2. Khatian Shares & Ownership</span>
                    </h4>
                    <Button type="button" variant="outline" size="sm"
                      onClick={() => setKhatianRows((prev) => [...prev, newKhatianRow()])}
                      className="h-7 text-xs gap-1 text-primary border-primary/30 hover:bg-primary/5">
                      <Plus className="w-3 h-3" />
                      Add Another Khatian
                    </Button>
                  </div>

                  <div className="space-y-2">
                    {khatianRows.map((row, idx) => (
                      <KhatianRowEditor key={row.id} row={row} index={idx}
                        onChange={(updated) => setKhatianRows((prev) => prev.map((r) => r.id === row.id ? updated : r))}
                        onRemove={() => setKhatianRows((prev) => prev.filter((r) => r.id !== row.id))}
                        canRemove={khatianRows.length > 1} />
                    ))}
                  </div>

                  {/* Running Area Summary */}
                  {selectedPlot && (
                    <div className={cn(
                      "flex items-center gap-3 text-xs p-2.5 rounded-lg border font-mono",
                      modeAExceeds ? "border-red-400/50 bg-red-50/50 dark:bg-red-950/20 text-red-700 dark:text-red-400"
                        : "border-muted bg-muted/20 text-muted-foreground"
                    )}>
                      <span>Total Area: <strong className="text-foreground">{selectedPlot.area.toFixed(4)} Ac</strong></span>
                      <span className="text-muted-foreground">|</span>
                      <span>Pre-allocated: <strong>{selectedPlot.allocated_area.toFixed(4)} Ac</strong></span>
                      <span className="text-muted-foreground">|</span>
                      <span>This batch: <strong className={modeAExceeds ? "text-red-600" : "text-primary"}>{modeABatchTotal.toFixed(4)} Ac</strong></span>
                      <span className="text-muted-foreground">|</span>
                      <span>Remaining after save: <strong className={modeAExceeds ? "text-red-600 font-bold" : "text-emerald-600 dark:text-emerald-400"}>
                        {modeAExceeds ? `âš  Exceeds by ${(modeABatchTotal - (selectedPlot.area - selectedPlot.allocated_area)).toFixed(4)} Ac` : `${modeARemaining.toFixed(4)} Ac`}
                      </strong></span>
                    </div>
                  )}
                </div>
              )}

              <div className="flex items-center justify-end gap-2.5 pt-4 border-t">
                <Button type="button" variant="outline"
                  onClick={() => { resetAddForm(); setViewMode("list"); }}
                  className="h-9 text-xs">Cancel</Button>
                <Button type="submit"
                  disabled={addBatchMutation.isPending || !selectedScheduleId || modeAExceeds || (data?.plot_schedules?.length === 0)}
                  className="h-9 text-xs font-semibold gap-1.5 bg-primary text-primary-foreground shadow-sm">
                  {addBatchMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                  <span>Save {khatianRows.length > 1 ? `${khatianRows.length} Entries` : "Entry"}</span>
                </Button>
              </div>
            </form>
          )}

          {/* â•â•â• MODE B: Khatian â†’ Multiple Plots â•â•â• */}
          {addMode === "khatian_to_plots" && (
            <form onSubmit={handleModeBSubmit} className="space-y-5">
              {/* Section 1: Khatian Identity */}
              <div className="space-y-3">
                <h4 className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                  <FileText className="w-3.5 h-3.5 text-primary" />
                  <span>1. Khatian Identity & Ownership</span>
                </h4>
                <div className="grid grid-cols-1 md:grid-cols-4 gap-3 p-4 rounded-lg border bg-muted/20">
                  <div className="space-y-1.5">
                    <Label className="text-xs font-semibold">Khatian Type *</Label>
                    <Select value={bKhatianType} onValueChange={setBKhatianType}>
                      <SelectTrigger className="h-9 text-xs bg-background"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        {LAND_RECORD_TYPES.map((t) => (
                          <SelectItem key={t.code} value={t.code} className="text-xs">{t.label} ({t.description})</SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs font-semibold">Khatian Number</Label>
                    <Input type="text" placeholder="e.g. 345/2" value={bKhatianNo}
                      onChange={(e) => setBKhatianNo(e.target.value)}
                      className="h-9 text-xs font-mono bg-background" />
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs font-semibold">Owner Type *</Label>
                    <Select value={bOwnerType} onValueChange={(val) => {
                      setBOwnerType(val);
                      const presets = getDeptPresets(val);
                      const first = presets[0];
                      if (first) { setBDeptPreset(first.dept_code); setBDeptCode(first.dept_code); setBOwnerName(first.label); }
                      else { setBDeptPreset(""); setBDeptCode(""); setBOwnerName(""); }
                    }}>
                      <SelectTrigger className="h-9 text-xs bg-background"><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="CITIZEN" className="text-xs">Citizen (Land Loser)</SelectItem>
                        <SelectItem value="PATTA_HOLDER" className="text-xs">Patta Holder (FRA/Tribal)</SelectItem>
                        <SelectItem value="GOVT_DEPARTMENT" className="text-xs">Government Dept</SelectItem>
                        <SelectItem value="FOREST_DEPARTMENT" className="text-xs">Forest Dept (CAMPA)</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  {isGovtB ? (
                    <div className="space-y-1.5 md:col-span-1">
                      <Label className="text-xs font-semibold">Department *</Label>
                      <Select value={bDeptPreset} onValueChange={(val) => {
                        if (val === "OTHER") { setBDeptPreset("OTHER"); setBDeptCode(""); setBOwnerName(""); }
                        else {
                          const p = bDeptPresets.find((d) => d.dept_code === val);
                          if (p) { setBDeptPreset(p.dept_code); setBDeptCode(p.dept_code); setBOwnerName(p.label); }
                        }
                      }}>
                        <SelectTrigger className="h-9 text-xs bg-background"><SelectValue placeholder="Selectâ€¦" /></SelectTrigger>
                        <SelectContent>
                          {bDeptPresets.map((p) => (
                            <SelectItem key={p.dept_code} value={p.dept_code} className="text-xs">{p.label}</SelectItem>
                          ))}
                          <SelectItem value="OTHER" className="text-xs">Other (enter manually)</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  ) : (
                    <div className="space-y-1.5">
                      <Label className="text-xs font-semibold">Full Name *</Label>
                      <Input type="text" placeholder="e.g. Ramesh Mahato" value={bOwnerName}
                        onChange={(e) => setBOwnerName(e.target.value)} className="h-9 text-xs bg-background" />
                    </div>
                  )}
                  {bDeptPreset === "OTHER" && isGovtB && (
                    <div className="space-y-1.5 md:col-span-2">
                      <Label className="text-xs font-semibold">Department Name *</Label>
                      <Input type="text" placeholder="Enter dept name" value={bOwnerName}
                        onChange={(e) => setBOwnerName(e.target.value)} className="h-9 text-xs bg-background" />
                    </div>
                  )}
                  {!isGovtB && (
                    <div className="space-y-1.5">
                      <Label className="text-xs font-semibold">PAN Number (Optional)</Label>
                      <Input type="text" placeholder="ABCDE1234F" maxLength={10} value={bPanNo}
                        onChange={(e) => setBPanNo(e.target.value.toUpperCase())}
                        className="h-9 text-xs font-mono bg-background uppercase" />
                    </div>
                  )}
                </div>
              </div>

              {/* Section 2: Plot Rows */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-muted-foreground flex items-center gap-1.5">
                    <MapPin className="w-3.5 h-3.5 text-primary" />
                    <span>2. Plots & Share Areas</span>
                  </h4>
                  <Button type="button" variant="outline" size="sm"
                    onClick={() => setPlotRows((prev) => [...prev, newPlotRow()])}
                    className="h-7 text-xs gap-1 text-primary border-primary/30 hover:bg-primary/5">
                    <Plus className="w-3 h-3" />
                    Add Plot
                  </Button>
                </div>

                <div className="space-y-2">
                  {plotRows.map((row, idx) => {
                    const plotDetail = data?.plot_schedules?.find((p) => p.schedule_id === row.schedule_id) ?? null;
                    const plotRemaining = plotDetail ? Math.max(0, plotDetail.area - plotDetail.allocated_area) : null;
                    return (
                      <div key={row.id} className="p-3 rounded-lg border bg-muted/10 space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="text-[11px] font-bold text-muted-foreground">Plot #{idx + 1}</span>
                          {plotRows.length > 1 && (
                            <Button type="button" variant="ghost" size="icon"
                              onClick={() => setPlotRows((prev) => prev.filter((r) => r.id !== row.id))}
                              className="h-6 w-6 text-muted-foreground hover:text-destructive">
                              <X className="w-3.5 h-3.5" />
                            </Button>
                          )}
                        </div>
                        <div className="grid grid-cols-2 gap-2">
                          <div className="space-y-1">
                            <Label className="text-[11px] font-semibold">Select Plot *</Label>
                            <Select value={row.schedule_id}
                              onValueChange={(val) => setPlotRows((prev) => prev.map((r) => r.id === row.id ? { ...r, schedule_id: val } : r))}>
                              <SelectTrigger className="h-8 text-xs bg-background">
                                <SelectValue placeholder="Choose plotâ€¦" />
                              </SelectTrigger>
                              <SelectContent>
                                {data?.plot_schedules?.map((p) => {
                                  const rem = Math.max(0, p.area - p.allocated_area);
                                  const isPossTaken = p.poss_status === "TAKEN";
                                  return (
                                    <SelectItem key={p.schedule_id} value={p.schedule_id} className="text-xs" disabled={rem <= 0.0001}>
                                      {getDisplayPlotNo(p.plot_no, p.state_lgd, p.mouza_lgd, p.plot_ty)}
                                      {isPossTaken && " [Possession Taken]"} â€¢ {p.mouza_name || "â€”"} â€¢ {rem.toFixed(4)} Ac remaining
                                    </SelectItem>
                                  );
                                })}
                              </SelectContent>
                            </Select>
                          </div>
                          <div className="space-y-1">
                            <Label className="text-[11px] font-semibold">
                              Share Area (Acres) *
                              {plotRemaining !== null && (
                                <span className="ml-1.5 text-muted-foreground font-normal">max {plotRemaining.toFixed(4)}</span>
                              )}
                            </Label>
                            <Input type="number" step="0.0001" min="0" placeholder="0.0000"
                              value={row.share_acres}
                              max={plotRemaining ?? undefined}
                              onChange={(e) => setPlotRows((prev) => prev.map((r) => r.id === row.id ? { ...r, share_acres: e.target.value } : r))}
                              className="h-8 text-xs font-mono bg-background" />
                          </div>
                        </div>
                        {plotDetail && <PlotDetailCard plot={plotDetail} />}
                      </div>
                    );
                  })}
                </div>
              </div>

              <div className="flex items-center justify-end gap-2.5 pt-4 border-t">
                <Button type="button" variant="outline"
                  onClick={() => { resetAddForm(); setViewMode("list"); }}
                  className="h-9 text-xs">Cancel</Button>
                <Button type="submit"
                  disabled={addBatchMutation.isPending}
                  className="h-9 text-xs font-semibold gap-1.5 bg-primary text-primary-foreground shadow-sm">
                  {addBatchMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
                  <span>Save {plotRows.length > 1 ? `${plotRows.length} Plot Entries` : "Entry"}</span>
                </Button>
              </div>
            </form>
          )}
        </SectionCard>
      </div>
    );
  }

  // â•â•â• LIST VIEW â•â•â•
  return (
    <div className="space-y-4">
      <SectionCard
        title={t("share_register.title", "Proposal Share Register (M3 Statutory Bridge)")}
        icon={Layers}
        description={t("share_register.description", "Connects Land Acquisition plot schedules to Citizen Form-I claims, Compensation Payroll, and Nominee Pooling.")}
        contentClassName="pt-2">
        <div className="flex flex-col md:flex-row items-start md:items-center justify-between gap-3 pb-3 border-b">
          <div className="flex items-center gap-3 w-full md:w-auto">
            <Label className="text-xs font-semibold whitespace-nowrap text-muted-foreground">Select Acquisition Proposal:</Label>
            <div className="w-full md:w-80">
              <Select value={selectedProposalId || data?.selected_proposal_id || ""} onValueChange={setSelectedProposalId}>
                <SelectTrigger className="h-8 text-xs font-medium"><SelectValue placeholder="Choose proposalâ€¦" /></SelectTrigger>
                <SelectContent>
                  {data?.proposals?.map((p) => (
                    <SelectItem key={p.proposal_id} value={p.proposal_id} className="text-xs">
                      <span className="font-semibold">{p.proposal_no}</span>
                      <span className="text-muted-foreground ml-1.5">({p.proj_cd} Â· {p.tot_acq_area} Ac)</span>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>
          <div className="flex items-center gap-2">
            {kpi.isLocked ? (
              <Badge className="bg-emerald-500/15 text-emerald-700 dark:text-emerald-400 border border-emerald-500/30 gap-1.5 py-1 px-2.5 text-xs font-semibold">
                <Lock className="w-3.5 h-3.5 text-emerald-600" /><span>Locked & Claim Window Open</span>
              </Badge>
            ) : (
              <Badge variant="outline" className="bg-amber-500/10 text-amber-700 dark:text-amber-400 border-amber-500/30 gap-1.5 py-1 px-2.5 text-xs font-semibold">
                <Unlock className="w-3.5 h-3.5 text-amber-600" /><span>Drafting (Citizen Claim Closed)</span>
              </Badge>
            )}
          </div>
        </div>

        {/* KPI Cards */}
        <div className="grid grid-cols-2 md:grid-cols-5 gap-3 my-4">
          <div className="p-3 rounded-lg border bg-card shadow-2xs">
            <div className="flex items-center justify-between text-muted-foreground mb-1">
              <span className="text-xs font-medium">Registered Plots</span>
              <MapPin className="w-3.5 h-3.5 text-primary" />
            </div>
            <div className="text-xl font-bold font-mono tracking-tight">{kpi.totalPlots}</div>
            <div className="text-[11px] text-muted-foreground">Unique land parcels</div>
          </div>
          <div className="p-3 rounded-lg border bg-card shadow-2xs">
            <div className="flex items-center justify-between text-muted-foreground mb-1">
              <span className="text-xs font-medium">Total Share Entries</span>
              <Users className="w-3.5 h-3.5 text-primary" />
            </div>
            <div className="text-xl font-bold font-mono tracking-tight">{kpi.totalShares}</div>
            <div className="text-[11px] text-muted-foreground">{kpi.totalAcres} Acres combined</div>
          </div>
          <div className="p-3 rounded-lg border bg-card shadow-2xs">
            <div className="flex items-center justify-between text-muted-foreground mb-1">
              <span className="text-xs font-medium">Active Claimed</span>
              <FileText className="w-3.5 h-3.5 text-blue-600" />
            </div>
            <div className="text-xl font-bold font-mono text-blue-600 dark:text-blue-400 tracking-tight">{kpi.claimedShares + kpi.autoClaimedShares}</div>
            <div className="text-[11px] text-muted-foreground">{kpi.claimedShares} Citizen{" · "}{kpi.autoClaimedShares} Govt</div>
          </div>
          <div className="p-3 rounded-lg border bg-card shadow-2xs">
            <div className="flex items-center justify-between text-muted-foreground mb-1">
              <span className="text-xs font-medium">Confirmed Title</span>
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
            </div>
            <div className="text-xl font-bold font-mono text-emerald-600 dark:text-emerald-400 tracking-tight">{kpi.confirmedShares}</div>
            <div className="text-[11px] text-muted-foreground">Title Cleared / Locked</div>
          </div>
          <div className="p-3 rounded-lg border bg-card shadow-2xs">
            <div className="flex items-center justify-between text-muted-foreground mb-1">
              <span className="text-xs font-medium">Unclaimed Shares</span>
              <AlertCircle className="w-3.5 h-3.5 text-amber-600" />
            </div>
            <div className="text-xl font-bold font-mono text-amber-600 tracking-tight">{kpi.unclaimedShares}</div>
            <div className="text-[11px] text-muted-foreground">Awaiting citizen Form-I</div>
          </div>
        </div>

        {/* Controls */}
        <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-2.5 pt-2">
          <div className="flex items-center gap-2 flex-1 max-w-md">
            <div className="relative w-full">
              <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
              <Input type="text" placeholder="Search owner, plot, khatian, PAN..." aria-label="Search"
                value={searchQuery} onChange={(e) => setSearchQuery(e.target.value)}
                className="h-8 pl-8 text-xs font-medium" />
            </div>
            <Select value={statusFilter} onValueChange={setStatusFilter}>
              <SelectTrigger className="h-8 w-36 text-xs font-medium"><SelectValue placeholder="All Status" /></SelectTrigger>
              <SelectContent>
                <SelectItem value="ALL" className="text-xs">All Status</SelectItem>
                <SelectItem value="UNCLAIMED" className="text-xs">Unclaimed</SelectItem>
                <SelectItem value="CLAIMED" className="text-xs">Claimed</SelectItem>
                <SelectItem value="AUTO_CLAIMED" className="text-xs">Auto Claimed (Govt)</SelectItem>
                <SelectItem value="CONFIRMED" className="text-xs">Confirmed</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <Button type="button" variant="outline" size="sm"
              onClick={() => {
                const pId = selectedProposalId || data?.selected_proposal_id;
                if (!pId) { toast.error("Please select a proposal first"); return; }
                populateMutation.mutate(pId);
              }}
              disabled={populateMutation.isPending || !selectedProposalId}
              className="h-8 text-xs font-semibold gap-1.5 text-primary border-primary/30 hover:bg-primary/5">
              {populateMutation.isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5 text-amber-500" />}
              <span>Fetch RoR & Populate</span>
            </Button>
            <Button type="button" variant="outline" size="sm"
              onClick={() => {
                if (!selectedProposalId && !data?.selected_proposal_id) { toast.error("Please select a proposal first"); return; }
                resetAddForm();
                setViewMode("add");
              }}
              className="h-8 text-xs font-semibold gap-1.5">
              <Plus className="w-3.5 h-3.5" />
              <span>Add Share Entry</span>
            </Button>
            {!kpi.isLocked && (
              <Button type="button" variant="default" size="sm"
                onClick={() => {
                  const pId = selectedProposalId || data?.selected_proposal_id;
                  if (!pId) return;
                  if (confirm("Lock this share register? This will validate all shares and officially open the citizen claim window.")) {
                    lockMutation.mutate(pId);
                  }
                }}
                disabled={lockMutation.isPending || kpi.totalShares === 0}
                className="h-8 text-xs font-semibold gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white">
                {lockMutation.isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Lock className="w-3.5 h-3.5" />}
                <span>Lock Share Register</span>
              </Button>
            )}
          </div>
        </div>

        {/* Table */}
        <div className="mt-4 border rounded-lg overflow-hidden bg-card">
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left border-collapse">
              <thead>
                <tr className="bg-muted/60 border-b text-[11px] font-semibold text-muted-foreground uppercase tracking-wider">
                  <th className="py-2.5 px-3">Share Reg ID</th>
                  <th className="py-2.5 px-3">Plot & Mouza</th>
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
                        <span>Loading share register entriesâ€¦</span>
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
                      <td className="py-2.5 px-3 font-mono font-medium text-[11px] text-muted-foreground">{row.share_reg_id}</td>
                      <td className="py-2.5 px-3">
                        <div className="font-semibold text-foreground font-mono">
                          {formatPlotHumanReadable({
                            plotNumber: String(row.plot_no),
                          })}
                        </div>
                        {row.mouza_name && (
                          <div className="text-[10px] text-muted-foreground">
                            {formatMouzaWithJl(row.mouza_name, (row as any).jl_no)}
                          </div>
                        )}
                      </td>
                      <td className="py-2.5 px-3 font-mono text-[11px]">
                        {formatKhatianHumanReadable({
                          khatianNo: row.khatian_no,
                        })}
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="font-medium text-foreground">{row.owner_name}</div>
                        <div className="flex items-center gap-1.5 mt-0.5">
                          {row.pan_last4 && (
                            <Badge variant="outline" className="text-[10px] px-1 py-0 font-mono text-muted-foreground">
                              PAN â€¢â€¢â€¢â€¢{row.pan_last4}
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
                        <Badge variant="secondary" className={cn(
                          "text-[10px] font-semibold px-1.5 py-0",
                          row.owner_type === "CITIZEN" && "bg-blue-50 text-blue-700 dark:bg-blue-950 dark:text-blue-300",
                          row.owner_type === "GOVT_DEPARTMENT" && "bg-purple-50 text-purple-700 dark:bg-purple-950 dark:text-purple-300",
                          row.owner_type === "FOREST_DEPARTMENT" && "bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300",
                          row.owner_type === "PATTA_HOLDER" && "bg-amber-50 text-amber-700 dark:bg-amber-950 dark:text-amber-300"
                        )}>
                          {row.owner_type}
                        </Badge>
                      </td>
                      <td className="py-2.5 px-3 text-right font-mono font-semibold">{row.share_acres.toFixed(4)}</td>
                      <td className="py-2.5 px-3 text-center">
                        <Badge className={cn(
                          "text-[10px] font-semibold px-2 py-0.5",
                          row.share_status === "UNCLAIMED" && "bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300 border border-amber-300/40",
                          row.share_status === "CLAIMED" && "bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300 border border-emerald-300/40",
                          row.share_status === "AUTO_CLAIMED" && "bg-purple-100 text-purple-800 dark:bg-purple-900/40 dark:text-purple-300 border border-purple-300/40",
                          row.share_status === "CONFIRMED" && "bg-blue-100 text-blue-800 dark:bg-blue-900/40 dark:text-blue-300 border border-blue-300/40"
                        )}>
                          {row.share_status}
                        </Badge>
                      </td>
                      <td className="py-2.5 px-3">
                        {row.claim_code ? (
                          <button type="button"
                            onClick={() => row.claim_id && onViewClaim?.(row.claim_id)}
                            className="font-mono text-[11px] font-semibold text-primary hover:underline flex items-center gap-1">
                            <FileText className="w-3 h-3" />
                            <span>{row.claim_code}</span>
                          </button>
                        ) : (
                          <span className="text-muted-foreground text-[11px]">Unclaimed</span>
                        )}
                      </td>
                      <td className="py-2.5 px-3 text-right">
                        {row.share_status === "UNCLAIMED" && !kpi.isLocked && (
                          <Button type="button" variant="ghost" size="icon"
                            onClick={() => {
                              if (confirm(`Remove share entry for ${row.owner_name}?`)) {
                                deleteMutation.mutate(row.share_reg_id);
                              }
                            }}
                            className="h-6 w-6 text-muted-foreground hover:text-destructive" title="Remove share entry">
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
