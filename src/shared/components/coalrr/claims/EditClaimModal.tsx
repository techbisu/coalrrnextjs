"use client";

import * as React from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "@/shared/components/ui/button";
import { Badge } from "@/shared/components/ui/badge";
import { Dialog, DialogContent } from "@/shared/components/ui/dialog";
import { Label } from "@/shared/components/ui/label";
import { Input } from "@/shared/components/ui/input";
import { CasteSelect } from "@/shared/components/coalrr/selects";
import type { Claim } from "./ClaimTypes";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { Loader2, Lock } from "lucide-react";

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
        epic_no: claim.epic_no || "",
        caste_category: claim.caste_category || "GENERAL",
        occupation: claim.occupation || "",
        gender: claim.gender || "Male",
        religion: claim.religion || "",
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
      toast.error("Claimant Name is required and cannot be blank or contain numbers.");
      return;
    }
    if (!form.father_husband_name?.trim()) {
      toast.error("Father / Husband Name is required and cannot be blank or contain numbers.");
      return;
    }
    if (!form.caste_category) {
      toast.error("Caste / Category is required.");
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
            <h3 className="text-lg font-bold text-slate-900">
              Edit Form-I Claim
            </h3>
            <p className="text-xs text-muted-foreground font-mono mt-0.5">
              {claim.claim_code}
            </p>
          </div>
          <Badge variant="outline" className="font-mono text-xs">
            {claim.state}
          </Badge>
        </div>

        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-4 items-start">
            <div>
              <Label className="text-xs font-semibold flex items-center gap-1">
                <span>Claimant Name</span> <span className="text-destructive font-bold">*</span>
              </Label>
              <Input
                value={form.claimant_name || ""}
                onChange={(e) =>
                  setForm({ ...form, claimant_name: e.target.value.replace(/[0-9]/g, "") })
                }
                placeholder="Full Name (Letters only)"
                className={cn(
                  "h-9 mt-1 text-sm",
                  !form.claimant_name?.trim() && "border-rose-500/50 focus:border-rose-500 focus-visible:ring-0 focus-visible:ring-offset-0"
                )}
              />
              <div className="h-4 mt-0.5">
                <p className={cn("text-[11px] font-medium leading-none text-rose-600 dark:text-rose-400", !form.claimant_name?.trim() ? "visible" : "invisible")}>
                  Claimant Name is required
                </p>
              </div>
            </div>
            <div>
              <Label className="text-xs font-semibold flex items-center gap-1">
                <span>Father / Husband Name</span> <span className="text-destructive font-bold">*</span>
              </Label>
              <Input
                value={form.father_husband_name || ""}
                onChange={(e) =>
                  setForm({ ...form, father_husband_name: e.target.value.replace(/[0-9]/g, "") })
                }
                placeholder="Father/Husband Name (Letters only)"
                className={cn(
                  "h-9 mt-1 text-sm",
                  !form.father_husband_name?.trim() && "border-rose-500/50 focus:border-rose-500 focus-visible:ring-0 focus-visible:ring-offset-0"
                )}
              />
              <div className="h-4 mt-0.5">
                <p className={cn("text-[11px] font-medium leading-none text-rose-600 dark:text-rose-400", !form.father_husband_name?.trim() ? "visible" : "invisible")}>
                  Father / Husband Name is required
                </p>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4 items-start">
            <div>
              <Label className="text-xs font-semibold">Voter EPIC Number</Label>
              <Input
                value={form.epic_no || ""}
                onChange={(e) =>
                  setForm({ ...form, epic_no: e.target.value.toUpperCase() })
                }
                className="h-9 mt-1 text-sm font-mono"
              />
              <div className="h-4 mt-0.5" />
            </div>
            <div>
              <Label className="text-xs font-semibold flex items-center gap-1">
                <span>Caste / Category (Master)</span> <span className="text-destructive font-bold">*</span>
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
                    !form.caste_category && "border-rose-500/50 focus:border-rose-500 focus-visible:ring-0 focus-visible:ring-offset-0"
                  )}
                />
              </div>
              <div className="h-4 mt-0.5">
                <p className={cn("text-[11px] font-medium leading-none text-rose-600 dark:text-rose-400", !form.caste_category ? "visible" : "invisible")}>
                  Caste Category is required
                </p>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-4">
            <div>
              <Label className="text-xs font-semibold">Gender</Label>
              <Input
                value={form.gender || ""}
                onChange={(e) => setForm({ ...form, gender: e.target.value })}
                className="h-9 mt-1 text-sm"
              />
            </div>
            <div>
              <Label className="text-xs font-semibold">Religion</Label>
              <Input
                value={form.religion || ""}
                onChange={(e) => setForm({ ...form, religion: e.target.value })}
                className="h-9 mt-1 text-sm"
              />
            </div>
            <div>
              <Label className="text-xs font-semibold">Occupation</Label>
              <Input
                value={form.occupation || ""}
                onChange={(e) =>
                  setForm({ ...form, occupation: e.target.value })
                }
                className="h-9 mt-1 text-sm"
              />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-4">
            <div>
              <Label className="text-xs font-semibold">Present Address</Label>
              <Input
                value={form.present_address || ""}
                onChange={(e) =>
                  setForm({ ...form, present_address: e.target.value })
                }
                className="h-9 mt-1 text-sm"
              />
            </div>
            <div>
              <Label className="text-xs font-semibold">Permanent Address</Label>
              <Input
                value={form.permanent_address || ""}
                onChange={(e) =>
                  setForm({ ...form, permanent_address: e.target.value })
                }
                className="h-9 mt-1 text-sm"
              />
            </div>
          </div>

          <div className="border-t pt-3">
            <h4 className="text-xs font-bold uppercase text-slate-500 mb-2">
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
          <div className="flex items-center gap-2 p-3 bg-amber-50 border border-amber-200 rounded-md text-amber-900 text-xs font-semibold mb-4">
            <Lock className="h-4 w-4 text-amber-600 shrink-0" />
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
                ? "bg-slate-200 text-slate-500 cursor-not-allowed hover:bg-slate-200"
                : "bg-emerald-600 hover:bg-emerald-700 text-white"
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
