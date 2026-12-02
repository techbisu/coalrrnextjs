"use client";

import * as React from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@/shared/components/ui/button";
import { Badge } from "@/shared/components/ui/badge";
import { Dialog, DialogContent, DialogTitle } from "@/shared/components/ui/dialog";
import { Label } from "@/shared/components/ui/label";
import { Input } from "@/shared/components/ui/input";
import {
  CasteSelect,
  StateSelect,
  DistrictSelect,
  BlockSelect,
  VillageSelect,
} from "@/shared/components/coalrr/selects";
import type { Claim } from "./ClaimTypes";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { Loader2, Lock, MapPin } from "lucide-react";

export function EditClaimModal({
  claim,
  onClose,
}: {
  claim: Claim | null;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const [form, setForm] = React.useState<Partial<Claim>>({});
  const [isSaving, setIsSaving] = React.useState(false);

  React.useEffect(() => {
    if (claim) {
      setForm({
        claimant_name: claim.claimant_name || "",
        father_husband_name: claim.father_husband_name || "",
        gender: claim.gender || "Male",
        date_of_birth: claim.date_of_birth || "",
        epic_no: claim.epic_no || "",
        caste_category: claim.caste_category || "",
        occupation: claim.occupation || "",
        nationality: claim.nationality || "Indian",
        religion: claim.religion || "",
        state_lgd: claim.state_lgd || "",
        district_lgd: claim.district_lgd || "",
        block_lgd: claim.block_lgd || "",
        village_lgd: claim.village_lgd || "",
        pincode: claim.pincode || "",
        present_address: claim.present_address || "",
        permanent_address: claim.permanent_address || "",
        bank_name: claim.bank_name || "",
        bank_branch: claim.bank_branch || "",
        bank_account_number: claim.bank_account_number || "",
        bank_ifsc: claim.bank_ifsc || "",
      });
    }
  }, [claim]);

  if (!claim) return null;

  const handleSave = async () => {
    if (!form.claimant_name?.trim()) {
      toast.error("1. Claimant Name is required.");
      return;
    }
    if (!form.father_husband_name?.trim()) {
      toast.error("2. Father / Husband Name is required.");
      return;
    }
    if (!form.gender) {
      toast.error("3. Gender is required.");
      return;
    }
    if (!form.date_of_birth?.trim()) {
      toast.error("4. Date of Birth is required.");
      return;
    }
    if (!form.epic_no?.trim()) {
      toast.error("5. Voter Card (EPIC) Number is required.");
      return;
    }
    if (form.epic_no.trim().length < 10 || !/^[A-Z0-9\/-]+$/i.test(form.epic_no.trim())) {
      toast.error("5. Voter Card (EPIC) must be at least 10 characters (e.g. ABC1234567 or WB/04/012/384910).");
      return;
    }
    if (!form.caste_category) {
      toast.error("9. Caste / Category is required.");
      return;
    }
    if (!form.pincode?.trim() || form.pincode.length !== 6) {
      toast.error("10. Please enter a valid 6-digit PIN Code.");
      return;
    }
    if (!form.state_lgd) {
      toast.error("State (Address) is required.");
      return;
    }
    if (!form.district_lgd) {
      toast.error("District (Address) is required.");
      return;
    }
    if (!form.block_lgd) {
      toast.error("Block (Address) is required.");
      return;
    }
    if (!form.village_lgd) {
      toast.error("Village (Address) is required.");
      return;
    }
    if (!form.present_address?.trim()) {
      toast.error("Present Address is required.");
      return;
    }
    if (!form.permanent_address?.trim()) {
      toast.error("Permanent Address is required.");
      return;
    }
    setIsSaving(true);
    try {
      const res = await fetch(`/api/claims/${claim.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to update claim");
      toast.success(`Claim ${claim.claim_code} updated successfully!`);
      qc.invalidateQueries({ queryKey: ["claims"] });
      onClose();
    } catch (err: any) {
      toast.error("Failed to update claim: " + err.message);
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Dialog open={!!claim} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto p-6">
        <div className="flex items-center justify-between border-b pb-3 mb-4">
          <div>
            <DialogTitle className="text-lg font-bold text-muted-900 dark:text-muted-100">
              Edit Form-I Claim
            </DialogTitle>
            <p className="text-xs text-muted-foreground font-mono mt-0.5">
              {claim.claim_code}
            </p>
          </div>
          <Badge variant="outline" className="font-mono text-xs">
            {claim.state}
          </Badge>
        </div>

        <div className="space-y-4">
          {/* Section: Demographics */}
          <div className="space-y-3">
            <h4 className="text-xs font-bold uppercase tracking-wider text-muted-700 dark:text-muted-300">
              Demographic Details
            </h4>
            <div className="grid grid-cols-2 gap-3 items-start">
              <div>
                <Label className="text-xs font-semibold flex items-center gap-1">
                  <span>1. Claimant Name</span> <span className="text-destructive font-bold">*</span>
                </Label>
                <Input
                  value={form.claimant_name || ""}
                  onChange={(e) =>
                    setForm({ ...form, claimant_name: e.target.value.replace(/[0-9]/g, "") })
                  }
                  placeholder="Full Name (Letters only)"
                  className={cn(
                    "h-9 mt-1 text-sm",
                    !form.claimant_name?.trim() && "border-destructive-500/50 focus:border-destructive-500 focus-visible:ring-0 focus-visible:ring-offset-0"
                  )}
                />
              </div>
              <div>
                <Label className="text-xs font-semibold flex items-center gap-1">
                  <span>2. Father / Husband Name</span> <span className="text-destructive font-bold">*</span>
                </Label>
                <Input
                  value={form.father_husband_name || ""}
                  onChange={(e) =>
                    setForm({ ...form, father_husband_name: e.target.value.replace(/[0-9]/g, "") })
                  }
                  placeholder="Father/Husband Name (Letters only)"
                  className={cn(
                    "h-9 mt-1 text-sm",
                    !form.father_husband_name?.trim() && "border-destructive-500/50 focus:border-destructive-500 focus-visible:ring-0 focus-visible:ring-offset-0"
                  )}
                />
              </div>
            </div>

            {/* 3 to 6: Line 1 of demographics */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 items-start">
              <div>
                <Label className="text-xs font-semibold flex items-center gap-1 h-5">
                  <span>3. Gender</span> <span className="text-destructive font-bold text-xs leading-none">*</span>
                </Label>
                <select
                  value={form.gender || "Male"}
                  onChange={(e) => setForm({ ...form, gender: e.target.value })}
                  className="h-9 w-full mt-1 rounded-md border border-border bg-background px-3 text-xs focus-visible:outline-hidden"
                >
                  <option value="Male">Male</option>
                  <option value="Female">Female</option>
                  <option value="Transgender">Transgender</option>
                </select>
              </div>
              <div>
                <Label className="text-xs font-semibold flex items-center gap-1 h-5">
                  <span>4. Date of Birth</span> <span className="text-destructive font-bold text-xs leading-none">*</span>
                </Label>
                <Input
                  type="date"
                  value={form.date_of_birth || ""}
                  max={new Date().toISOString().split("T")[0]}
                  onChange={(e) => setForm({ ...form, date_of_birth: e.target.value })}
                  className={cn("h-9 mt-1 text-sm", !form.date_of_birth && "border-destructive-500/50 focus:border-destructive-500")}
                />
              </div>
              <div>
                <Label className="text-xs font-semibold flex items-center gap-1 h-5">
                  <span>5. Voter Card (EPIC)</span> <span className="text-destructive font-bold text-xs leading-none">*</span>
                </Label>
                <Input
                  value={form.epic_no || ""}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      epic_no: e.target.value.toUpperCase().replace(/[^A-Z0-9\/-]/g, "").slice(0, 20),
                    })
                  }
                  placeholder="e.g. ABC1234567 or WB/04/012/384910"
                  className={cn(
                    "h-9 mt-1 text-sm font-mono uppercase",
                    (!form.epic_no?.trim() || form.epic_no.trim().length < 10) &&
                      "border-destructive-500/50 focus:border-destructive-500"
                  )}
                  maxLength={20}
                />
              </div>
              <div>
                <Label className="text-xs font-semibold flex items-center gap-1 h-5">
                  <span>6. Occupation</span> <span className="text-destructive font-bold text-xs leading-none">*</span>
                </Label>
                <Input
                  value={form.occupation || ""}
                  onChange={(e) =>
                    setForm({ ...form, occupation: e.target.value })
                  }
                  placeholder="e.g. Agriculture"
                  className="h-9 mt-1 text-sm"
                />
              </div>
            </div>

            {/* 7 to 10: Line 2 of demographics */}
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-2.5 items-start">
              <div>
                <Label className="text-xs font-semibold">7. Nationality</Label>
                <Input
                  value={form.nationality || "Indian"}
                  onChange={(e) => setForm({ ...form, nationality: e.target.value })}
                  placeholder="e.g. Indian"
                  className="h-9 mt-1 text-sm"
                />
              </div>
              <div>
                <Label className="text-xs font-semibold">8. Religion</Label>
                <Input
                  value={form.religion || ""}
                  onChange={(e) => setForm({ ...form, religion: e.target.value })}
                  placeholder="e.g. Hindu"
                  className="h-9 mt-1 text-sm"
                />
              </div>
              <div>
                <Label className="text-xs font-semibold flex items-center gap-1 h-5">
                  <span>9. Caste / Category</span> <span className="text-destructive font-bold text-xs leading-none">*</span>
                </Label>
                <div className="mt-1">
                  <CasteSelect
                    value={form.caste_category}
                    onChange={(val) =>
                      setForm({
                        ...form,
                        caste_category: Array.isArray(val) ? val[0] : val || "",
                      })
                    }
                    placeholder="Select Caste Category"
                    className={cn(
                      "w-full text-sm font-medium",
                      !form.caste_category && "border-destructive-500/60 ring-1 ring-rose-500/20"
                    )}
                  />
                </div>
              </div>
              <div>
                <Label className="text-xs font-semibold flex items-center gap-1 h-5">
                  <span>10. PIN Code</span> <span className="text-destructive font-bold text-xs leading-none">*</span>
                </Label>
                <Input
                  value={form.pincode || ""}
                  maxLength={6}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      pincode: e.target.value.replace(/\D/g, "").slice(0, 6),
                    })
                  }
                  placeholder="6-digit PIN"
                  className={cn(
                    "h-9 mt-1 text-sm font-mono",
                    (!form.pincode?.trim() || form.pincode.length !== 6) &&
                      "border-destructive-500/50 focus:border-destructive-500"
                  )}
                />
              </div>
            </div>
          </div>

          {/* Section: Address Details (Required) */}
          <div className="p-3.5 rounded-lg border border-border bg-muted/20 space-y-3">
            <div className="flex items-center gap-1.5 text-xs font-bold text-muted-800 dark:text-muted-200">
              <MapPin className="h-4 w-4 text-info-600" />
              <span>Address Details (Required)</span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              <div>
                <Label className="text-xs font-semibold flex items-center gap-0.5">
                  <span>State</span> <span className="text-destructive font-bold">*</span>
                </Label>
                <div className="mt-1">
                  <StateSelect
                    value={form.state_lgd}
                    onChange={(val) => {
                      const v = Array.isArray(val) ? val[0] || "" : val || "";
                      setForm({
                        ...form,
                        state_lgd: v,
                        district_lgd: "",
                        block_lgd: "",
                        village_lgd: "",
                      });
                    }}
                    placeholder="— State —"
                  />
                </div>
              </div>
              <div>
                <Label className="text-xs font-semibold flex items-center gap-0.5">
                  <span>District</span> <span className="text-destructive font-bold">*</span>
                </Label>
                <div className="mt-1">
                  <DistrictSelect
                    stateLgd={form.state_lgd}
                    value={form.district_lgd}
                    disabled={!form.state_lgd}
                    onChange={(val) => {
                      const v = Array.isArray(val) ? val[0] || "" : val || "";
                      setForm({
                        ...form,
                        district_lgd: v,
                        block_lgd: "",
                        village_lgd: "",
                      });
                    }}
                    placeholder="— District —"
                  />
                </div>
              </div>
              <div>
                <Label className="text-xs font-semibold flex items-center gap-0.5">
                  <span>Block</span> <span className="text-destructive font-bold">*</span>
                </Label>
                <div className="mt-1">
                  <BlockSelect
                    districtLgd={form.district_lgd}
                    value={form.block_lgd}
                    disabled={!form.district_lgd}
                    onChange={(val) => {
                      const v = Array.isArray(val) ? val[0] || "" : val || "";
                      setForm({
                        ...form,
                        block_lgd: v,
                        village_lgd: "",
                      });
                    }}
                    placeholder="— Block —"
                  />
                </div>
              </div>
              <div>
                <Label className="text-xs font-semibold flex items-center gap-0.5">
                  <span>Village</span> <span className="text-destructive font-bold">*</span>
                </Label>
                <div className="mt-1">
                  <VillageSelect
                    stateLgd={form.state_lgd}
                    districtLgd={form.district_lgd}
                    blockLgd={form.block_lgd}
                    value={form.village_lgd}
                    disabled={!form.block_lgd}
                    onChange={(val) => {
                      const v = Array.isArray(val) ? val[0] || "" : val || "";
                      setForm({ ...form, village_lgd: v });
                    }}
                    placeholder="— Village —"
                  />
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3 pt-1">
              <div>
                <Label className="text-xs font-semibold flex items-center gap-1">
                  <span>Present Address</span> <span className="text-destructive font-bold">*</span>
                </Label>
                <Input
                  value={form.present_address || ""}
                  onChange={(e) =>
                    setForm({ ...form, present_address: e.target.value })
                  }
                  placeholder="Enter full present address"
                  className={cn("h-9 mt-1 text-sm", !form.present_address?.trim() && "border-destructive-500/50 focus:border-destructive-500")}
                />
              </div>
              <div>
                <Label className="text-xs font-semibold flex items-center gap-1">
                  <span>Permanent Address</span> <span className="text-destructive font-bold">*</span>
                </Label>
                <Input
                  value={form.permanent_address || ""}
                  onChange={(e) =>
                    setForm({ ...form, permanent_address: e.target.value })
                  }
                  placeholder="Enter full permanent address"
                  className={cn("h-9 mt-1 text-sm", !form.permanent_address?.trim() && "border-destructive-500/50 focus:border-destructive-500")}
                />
              </div>
            </div>
          </div>

          <div className="border-t pt-3">
            <h4 className="text-xs font-bold uppercase text-muted-500 mb-2">
              Bank Details
            </h4>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <Label className="text-xs font-semibold">Bank Name</Label>
                <Input
                  value={form.bank_name || ""}
                  onChange={(e) =>
                    setForm({ ...form, bank_name: e.target.value })
                  }
                  className="h-9 mt-1 text-sm"
                />
              </div>
              <div>
                <Label className="text-xs font-semibold">Branch Name</Label>
                <Input
                  value={form.bank_branch || ""}
                  onChange={(e) =>
                    setForm({ ...form, bank_branch: e.target.value })
                  }
                  className="h-9 mt-1 text-sm"
                />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-4 mt-2">
              <div>
                <Label className="text-xs font-semibold">Account Number</Label>
                <Input
                  value={form.bank_account_number || ""}
                  onChange={(e) =>
                    setForm({ ...form, bank_account_number: e.target.value })
                  }
                  className="h-9 mt-1 text-sm font-mono"
                />
              </div>
              <div>
                <Label className="text-xs font-semibold">IFSC Code</Label>
                <Input
                  value={form.bank_ifsc || ""}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      bank_ifsc: e.target.value.toUpperCase(),
                    })
                  }
                  className="h-9 mt-1 text-sm font-mono"
                />
              </div>
            </div>
          </div>
        </div>

        {claim.signed_form_i_doc_id && (
          <div className="flex items-center gap-2 p-3 bg-warning-50 border border-warning-200 rounded-md text-warning-900 text-xs font-semibold mb-4">
            <Lock className="h-4 w-4 text-warning-600 shrink-0" />
            Signed Form-I document has already been uploaded & submitted for this claim. Editing is locked.
          </div>
        )}

        <div className="flex items-center justify-end gap-3 border-t pt-4 mt-6">
          <Button variant="outline" size="sm" onClick={onClose}>
            Cancel
          </Button>
          <Button
            size="sm"
            onClick={handleSave}
            disabled={isSaving || !!claim.signed_form_i_doc_id}
            className={cn(
              "font-medium",
              claim.signed_form_i_doc_id
                ? "bg-muted-200 text-muted-500 cursor-not-allowed hover:bg-muted-200"
                : "bg-success-600 hover:bg-success-700 text-white"
            )}
          >
            {isSaving ? (
              <Loader2 className="w-4 h-4 mr-2 animate-spin" />
            ) : claim.signed_form_i_doc_id ? (
              <>
                <Lock className="w-3.5 h-3.5 mr-1.5" /> Editing Locked
              </>
            ) : null}
            {!claim.signed_form_i_doc_id && "Save Changes"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
