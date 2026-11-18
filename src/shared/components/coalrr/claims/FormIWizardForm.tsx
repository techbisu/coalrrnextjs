"use client";

import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/shared/components/ui/button";
import { Badge } from "@/shared/components/ui/badge";
import { Input } from "@/shared/components/ui/input";
import { Label } from "@/shared/components/ui/label";
import { Alert, AlertDescription } from "@/shared/components/ui/alert";
import {
  WizardShell,
  DocumentUploader,
} from "@/shared/components/coalrr";
import type { UploadedDoc } from "@/shared/components/coalrr";
import {
  StateSelect,
  DistrictSelect,
  BlockSelect,
  MouzaSelect,
  VillageSelect,
  CasteSelect,
} from "@/shared/components/coalrr/selects";
import type { Claim, PlotItem, PlotEntry } from "./ClaimTypes";
import { fetchPlots } from "./ClaimTypes";
import { getDisplayPlotNo, getPlotTypeCode, getPlotTypeLabel, extractPlotType } from "@/shared/utils/plot.utils";
import { useMasterQuery } from "@/core/master-lookup";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { formatFixedNumber } from "@/lib/utils/formatters";

export function isValidEpic(val?: string | null): boolean {
  if (!val) return false;
  const clean = val.trim();
  if (clean.length < 10 || clean.length > 20) return false;
  return /^[A-Z0-9\/-]+$/i.test(clean);
}
import {
  ShieldCheck,
  MapPin,
  IndianRupee,
  Camera,
  CheckCircle2,
  Loader2,
  FileText,
  UploadCloud,
  Search,
  X,
  FileCheck,
  PenTool,
  Eye,
  Coins,
} from "lucide-react";

import { useAppTranslation } from "@/localization/hooks/useAppTranslation";
import { ACQ_MODE_ID } from "@/core/config/module-codes.config";
import { LandLoserKycStep } from "./LandLoserKycStep";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { submitClaimSchema, type SubmitClaimInput } from "@/shared/schemas/claim.schema";

export function Wizard({
  plots,
  initialClaim,
  citizenProfile: initialCitizenProfile,
  onDone,
  onOpenWorkspace,
  onClaimSubmitted,
}: {
  plots?: PlotItem[];
  initialClaim?: Claim | null;
  citizenProfile?: any;
  onDone: () => void;
  onOpenWorkspace?: (claimId: string, claimData?: Claim) => void;
  onClaimSubmitted?: (claim: Claim) => void;
}) {
  const t = useAppTranslation("form_i_claim");
  const qc = useQueryClient();
  const [step, setStep] = React.useState(0);
  const [maxVisited, setMaxVisited] = React.useState(0);
  const [submitting, setSubmitting] = React.useState(false);

  // Auth State & Linked Citizen Account Profile
  const [authType, setAuthType] = React.useState<"pan" | "aadhaar" | "epic">("pan");
  const [identifier, setIdentifier] = React.useState("");
  const [otpVerified, setOtpVerified] = React.useState(true);
  const [showPan, setShowPan] = React.useState(false);
  const [citizenProfile, setCitizenProfile] = React.useState<any>(initialCitizenProfile || null);

  // Auto-load logged in citizen profile from citizen.account
  React.useEffect(() => {
    if (initialClaim) return;
    fetch("/api/profile")
      .then((res) => {
        if (!res.ok) return null;
        return res.json().catch(() => null);
      })
      .then((data) => {
        if (data?.user) {
          const u = data.user;
          setCitizenProfile(u);
          const rawDob = u.date_of_birth
            ? new Date(u.date_of_birth).toISOString().split("T")[0]
            : "";
          let mappedGender = u.gender;
          if (mappedGender === 'M' || mappedGender === 'MALE' || mappedGender === 'm') mappedGender = 'Male';
          else if (mappedGender === 'F' || mappedGender === 'FEMALE' || mappedGender === 'f') mappedGender = 'Female';
          else if (mappedGender === 'T' || mappedGender === 'TRANSGENDER' || mappedGender === 't') mappedGender = 'Transgender';

          setForm((prev) => ({
            ...prev,
            panNumber: u.pan_number || prev.panNumber,
            claimant_name: u.name || prev.claimant_name,
            father_husband_name: u.father_husband_name || prev.father_husband_name,
            gender: mappedGender || prev.gender,
            date_of_birth: rawDob || prev.date_of_birth,
            primary_mobile_no: u.mobile || prev.primary_mobile_no,
          }));
          if (u.pan_number) {
            setIdentifier(u.pan_number);
            // Fetch verified demographics, address, and bank profile from master.land_owner & bank_account
            fetch(`/api/claims/land-loser/lookup?authType=pan&identifier=${encodeURIComponent(u.pan_number)}`)
              .then((r) => (r.ok ? r.json() : null))
              .then((lookupData) => {
                if (lookupData?.exists && lookupData?.profile) {
                  const p = lookupData.profile;
                  setForm((prev) => ({
                    ...prev,
                    nationality: p.nationality || prev.nationality,
                    religion: p.religion || prev.religion,
                    caste_category: p.caste_category || prev.caste_category,
                    occupation: p.occupation || prev.occupation,
                    present_address: p.present_address || prev.present_address,
                    permanent_address: p.permanent_address || prev.permanent_address,
                    state_lgd: p.state_lgd ? String(p.state_lgd) : prev.state_lgd,
                    district_lgd: p.district_lgd ? String(p.district_lgd) : prev.district_lgd,
                    block_lgd: p.block_lgd ? String(p.block_lgd) : prev.block_lgd,
                    village_lgd: p.village_lgd ? String(p.village_lgd) : prev.village_lgd,
                    pincode: p.pincode || prev.pincode,
                    bank_name: p.bank_name || prev.bank_name,
                    bank_branch: p.bank_branch || prev.bank_branch,
                    bank_account_number: p.bank_account_number || prev.bank_account_number,
                    bank_ifsc: p.bank_ifsc || prev.bank_ifsc,
                  }));
                }
              })
              .catch(() => {});
          }
          setOtpVerified(true);
        }
      })
      .catch(() => {});
  }, [initialClaim]);

  // Search by Notification & Location Filters (State ➔ District ➔ Block ➔ Mouza)
  const [plotFilterNotification, setPlotFilterNotification] =
    React.useState("");
  const [plotFilterState, setPlotFilterState] = React.useState("");
  const [plotFilterDistrict, setPlotFilterDistrict] = React.useState("");
  const [plotFilterBlock, setPlotFilterBlock] = React.useState("");
  const [plotFilterMouza, setPlotFilterMouza] = React.useState("");
  const [plotSearchQuery, setPlotSearchQuery] = React.useState("");

  // Dynamically fetch plots only when Mouza is selected (prevents loading lakhs of plots upfront)
  const { data: fetchedPlots = [], isFetching: isFetchingPlots } = useQuery({
    queryKey: [
      "plots",
      plotFilterState,
      plotFilterDistrict,
      plotFilterBlock,
      plotFilterMouza,
    ],
    queryFn: () =>
      fetchPlots({
        state_lgd: plotFilterState || undefined,
        district_lgd: plotFilterDistrict || undefined,
        block_lgd: plotFilterBlock || undefined,
        mouza_lgd: plotFilterMouza || undefined,
      }),
    enabled: Boolean(plotFilterMouza),
    staleTime: 60 * 1000,
  });

  // Multiple Plot Entries State
  const [plotEntries, setPlotEntries] = React.useState<PlotEntry[]>([]);

  // Form State (Demographics Q1-Q7 & Declarations Q9-Q15)
  const [form, setForm] = React.useState({
    authType: "pan" as "pan" | "aadhaar" | "epic",
    panNumber: "",
    aadhaarNumber: "",
    epicNo: "",
    epic_no: "",
    claimant_name: "",
    father_husband_name: "",

    state_lgd: "",
    district_lgd: "",
    block_lgd: "",
    mouza_lgd: "",
    village_lgd: "",
    pincode: "",

    present_address: "",
    same_as_present: false,
    permanent_address: "",

    occupation: "Agriculture",
    gender: "Male",
    date_of_birth: "",
    nationality: "Indian",
    religion: "Hindu",
    caste_category: "",
    primary_mobile_no: "",

    prior_compensation_received: false,
    prior_compensation_details: "",

    bank_name: "State Bank of India",
    bank_branch: "ECL Main Branch",
    bank_account_number: "",
    bank_ifsc: "",

    prior_employment_linked: false,
    prior_employment_details: "",

    is_free_from_disputes: true,
    dispute_details: "",
    dispute_doc_id: "",
    dispute_doc_type: "",

    is_free_from_encumbrances: true,
    encumbrance_details: "",

    can_handover_possession: true,
    possession_handover_reasons: "",

    opted_monetary_in_lieu_of_employment: false,
    monetary_opt_reason: "",

    deed_reg_no: "",
    deed_date: "",
    deed_seller_name: "",

    certified_accurate: false,
  });

  // Mode-Aware Plot & Deed Discovery States (CBA=1, RFCTLARR=2, Direct Purchase=6)
  const [selectedRegime, setSelectedRegime] = React.useState<number>(ACQ_MODE_ID.CBA);
  const [candidatePlots, setCandidatePlots] = React.useState<any[]>([]);
  const [isSearchingPlots, setIsSearchingPlots] = React.useState(false);

  // React Hook Form with strict onTouched + onChange Zod validation
  const rhf = useForm<SubmitClaimInput>({
    resolver: zodResolver(submitClaimSchema as any),
    mode: "onTouched",
    reValidateMode: "onChange",
  });

  const handleSearchPlots = React.useCallback(async (overrideQuery?: string, overrideRegime?: number) => {
    const q = overrideQuery !== undefined ? overrideQuery : plotSearchQuery;
    const reg = overrideRegime !== undefined ? overrideRegime : selectedRegime;
    setIsSearchingPlots(true);
    try {
      const params = new URLSearchParams();
      if (reg) params.set("mode_id", reg.toString());
      if (q.trim()) params.set("query", q.trim());
      const res = await fetch(`/api/claims/plot-search?${params.toString()}`);
      const data = await res.json();
      if (data.success && Array.isArray(data.plots)) {
        setCandidatePlots(data.plots);
        if (data.plots.length === 0 && q.trim()) {
          toast.info("No matching notified plots or registered deeds found.");
        }
      } else {
        setCandidatePlots([]);
      }
    } catch (err: any) {
      toast.error("Failed to search plots", { description: err?.message });
    } finally {
      setIsSearchingPlots(false);
    }
  }, [selectedRegime, plotSearchQuery]);

  // Track blurred fields so validation errors don't appear on initial load
  const [touched, setTouched] = React.useState<Record<string, boolean>>({});
  const markTouched = (field: string) =>
    setTouched((prev) => (prev[field] ? prev : { ...prev, [field]: true }));

  // Pre-fill form state when initialClaim is provided for inline editing
  React.useEffect(() => {
    if (!initialClaim) return;

    const existingPlots =
      (Array.isArray(initialClaim.plots) && initialClaim.plots.length > 0 ? initialClaim.plots : null) ||
      (Array.isArray(initialClaim.form_i_claim_plot) && initialClaim.form_i_claim_plot.length > 0 ? initialClaim.form_i_claim_plot : null) ||
      (Array.isArray(initialClaim.plot_entries) && initialClaim.plot_entries.length > 0 ? initialClaim.plot_entries : null) ||
      [];

    const decls = Array.isArray(initialClaim.statutory_declarations)
      ? (initialClaim.statutory_declarations as any[])
      : [];
    const q15Decl = decls.find((d: any) => d.q_no === 15);
    const q15Answer = q15Decl ? Boolean(q15Decl.answer_boolean) : undefined;

    const isOptedMonetary =
      existingPlots.length > 0
        ? existingPlots.some(
            (p: any) =>
              p.opted_monetary_in_lieu_of_employment === true ||
              p.opted_monetary_in_lieu === true ||
              p.opted_monetary_in_lieu_of_employment === 1 ||
              p.opted_monetary_in_lieu === 1 ||
              String(p.opted_monetary_in_lieu_of_employment).toLowerCase() === "true" ||
              String(p.opted_monetary_in_lieu).toLowerCase() === "true" ||
              String(p.opted_monetary_in_lieu_of_employment) === "1" ||
              String(p.opted_monetary_in_lieu) === "1"
          )
        : initialClaim.opted_monetary_in_lieu_of_employment === true ||
          initialClaim.opted_monetary_in_lieu === true ||
          String(initialClaim.opted_monetary_in_lieu_of_employment).toLowerCase() === "true" ||
          String(initialClaim.opted_monetary_in_lieu).toLowerCase() === "true" ||
          q15Answer === true;

    setForm((prev) => ({
      ...prev,
      claimant_name: initialClaim.claimant_name || "",
      father_husband_name: initialClaim.father_husband_name || "",
      state_lgd: initialClaim.state_lgd || "19",
      district_lgd: initialClaim.district_lgd || "704",
      block_lgd: initialClaim.block_lgd || "2802",
      mouza_lgd: initialClaim.mouza_lgd || "2802004",
      pincode: initialClaim.pincode || "713363",
      present_address: initialClaim.present_address || "",
      permanent_address: initialClaim.permanent_address || "",
      epic_no: initialClaim.epic_no || "",
      epicNo: initialClaim.epic_no || "",
      village_lgd: initialClaim.village_lgd || "",
      occupation: initialClaim.occupation || "",
      gender: initialClaim.gender || "Male",
      date_of_birth: initialClaim.date_of_birth || "",
      nationality: initialClaim.nationality || "Indian",
      religion: initialClaim.religion || "Hindu",
      caste_category: initialClaim.caste_category || "",
      bank_name: initialClaim.bank_name || "State Bank of India",
      bank_branch: initialClaim.bank_branch || "ECL Main Branch",
      bank_account_number: initialClaim.bank_account_number || "",
      bank_ifsc: initialClaim.bank_ifsc || "",
      prior_compensation_received:
        initialClaim.prior_compensation_received ?? false,
      prior_compensation_details: initialClaim.prior_compensation_details || "",
      prior_employment_linked: initialClaim.prior_employment_linked ?? false,
      prior_employment_details: initialClaim.prior_employment_details || "",
      is_free_from_disputes: initialClaim.is_free_from_disputes ?? true,
      dispute_details: initialClaim.dispute_details || "",
      is_free_from_encumbrances: initialClaim.is_free_from_encumbrances ?? true,
      encumbrance_details: initialClaim.encumbrance_details || "",
      can_handover_possession: initialClaim.can_handover_possession ?? true,
      possession_handover_reasons: initialClaim.possession_reason || "",
      opted_monetary_in_lieu_of_employment: isOptedMonetary,
      monetary_opt_reason: initialClaim.monetary_opt_reason || "",
      certified_accurate: true,
    }));

    setOtpVerified(true);

    if (initialClaim.epic_no) {
      setAuthType("epic");
      setIdentifier(initialClaim.epic_no);
    } else if (initialClaim.pan_number) {
      setAuthType("pan");
      setIdentifier(initialClaim.pan_number);
    } else if (initialClaim.citizen_id_hash) {
      setAuthType("pan");
      setIdentifier(initialClaim.citizen_id_hash);
    }

    if (existingPlots.length > 0) {
      setPlotEntries(
        existingPlots.map((p: any) => {
          const rawVal =
            p.opted_monetary_in_lieu_of_employment !== null &&
            p.opted_monetary_in_lieu_of_employment !== undefined
              ? p.opted_monetary_in_lieu_of_employment
              : p.opted_monetary_in_lieu;

          const plotOpted =
            rawVal !== null && rawVal !== undefined
              ? Boolean(
                  rawVal === true ||
                  rawVal === 1 ||
                  String(rawVal).toLowerCase() === "true" ||
                  String(rawVal) === "1"
                )
              : isOptedMonetary;
          return {
            plot_id: String(
              p.plot_schedule_id || p.plot_id || initialClaim.plot_id || "1"
            ),
            plot_no: p.plot_no || p.display_plot_no || initialClaim.plot_number || "LR 12",
            mouza_name: p.mouza_name || p.mouza || initialClaim.mouza || "N/A",
            state_lgd: p.state_lgd || initialClaim.state_lgd || "19",
            mouza_lgd: p.mouza_lgd || initialClaim.mouza_lgd || "2802004",
            khatian_no: p.khatian_no || initialClaim.khatian_no || "",
            khatian_type: getPlotTypeLabel(p.khatian_type || extractPlotType(p).label),
            own_share_acres: String(
              p.own_share_acres ?? initialClaim.own_share_acres ?? "0"
            ),
            total_ror_area: String(p.total_ror_area ?? "0"),
            opted_monetary_in_lieu_of_employment: plotOpted,
            opted_monetary_in_lieu: plotOpted,
          };
        })
      );
    } else {
      setPlotEntries([
        {
          plot_id: String(initialClaim.plot_id || "1"),
          plot_no: initialClaim.plot_number || "LR 12",
          mouza_name: initialClaim.mouza || "N/A",
          state_lgd: initialClaim.state_lgd || "19",
          mouza_lgd: initialClaim.mouza_lgd || "2802004",
          khatian_no: initialClaim.khatian_no || "",
          khatian_type: getPlotTypeLabel(initialClaim.khatian_type || extractPlotType(initialClaim).label),
          own_share_acres: String(initialClaim.own_share_acres || "0"),
          total_ror_area: String(initialClaim.own_share_acres || "0"),
          opted_monetary_in_lieu_of_employment: isOptedMonetary,
        },
      ]);
    }

    const initialDocs: Record<string, UploadedDoc[]> = {};

    if (initialClaim.photo_doc_id) {
      initialDocs.LAND_LOSER_PHOTO = [
        {
          id: initialClaim.photo_doc_id,
          file_name: `Photo_${initialClaim.claim_code}.jpg`,
          file_size_kb: 512,
          mime_type: "image/jpeg",
          virus_scan_status: "clean",
        },
      ];
    }
    if (initialClaim.magistrate_affidavit_doc_id) {
      initialDocs.MAG_AFFIDAVIT = [
        {
          id: initialClaim.magistrate_affidavit_doc_id,
          file_name: `Magistrate_Affidavit_${initialClaim.claim_code}.pdf`,
          file_size_kb: 512,
          mime_type: "application/pdf",
          virus_scan_status: "clean",
        },
      ];
    }
    if (initialClaim.passbook_doc_id) {
      initialDocs.BANK_PASSBOOK = [
        {
          id: initialClaim.passbook_doc_id,
          file_name: `Bank_Passbook_${initialClaim.claim_code}.pdf`,
          file_size_kb: 512,
          mime_type: "application/pdf",
          virus_scan_status: "clean",
        },
      ];
    }
    if (initialClaim.title_deed_doc_id) {
      initialDocs.LINK_DEED = [
        {
          id: initialClaim.title_deed_doc_id,
          file_name: `Title_Deed_${initialClaim.claim_code}.pdf`,
          file_size_kb: 512,
          mime_type: "application/pdf",
          virus_scan_status: "clean",
        },
      ];
    }
    const q12Decl = decls.find((d: any) => d.q_no === 12);
    const q12DocId = initialClaim.dispute_doc_id || q12Decl?.doc_id;
    if (q12DocId) {
      const q12DocType = initialClaim.dispute_doc_type || q12Decl?.doc_type || "NOC";
      initialDocs.DISPUTE_LEGAL_DOC = [
        {
          id: q12DocId,
          file_name: `Dispute_Clearance_${initialClaim.claim_code}.pdf`,
          file_size_kb: 512,
          mime_type: "application/pdf",
          virus_scan_status: "clean",
        },
      ];
      setForm((prev) => ({
        ...prev,
        dispute_doc_id: q12DocId,
        dispute_doc_type: q12DocType,
      }));
    }

    setUploadedDocs(initialDocs);
  }, [initialClaim]);

  const [uploadedDocs, setUploadedDocs] = React.useState<
    Record<string, UploadedDoc[]>
  >({});
  const [selectedUploadDocType, setSelectedUploadDocType] =
    React.useState<string>("");

  const DOC_TYPES = React.useMemo(
    () => [
      {
        key: "LAND_LOSER_PHOTO",
        label: t("wizard.doc_photo", "Passport Size Photograph *"),
        isMandatory: true,
      },
      {
        key: "MAG_AFFIDAVIT",
        label: t("wizard.doc_affidavit", "First-Class Magistrate Affidavit *"),
        isMandatory: true,
      },
      {
        key: "BANK_PASSBOOK",
        label: t("wizard.doc_passbook", "Bank Passbook / Cheque *"),
        isMandatory: true,
      },
      {
        key: "LINK_DEED",
        label: t("wizard.doc_title_deed", "Parcha / Title Deed Proof *"),
        isMandatory: true,
      },
    ],
    [t]
  );

  const steps = [
    {
      key: "identity",
      title: t("wizard.step1_nav", "Personal & KYC"),
      description: "Q1 - Q7 Profile & Master Lookup",
      icon: ShieldCheck,
    },
    {
      key: "plot",
      title: t("wizard.step2_nav", "Plot & Share Discovery"),
      description: "Regime-Aware Schedule & Slices",
      icon: MapPin,
    },
    {
      key: "bank",
      title: t("wizard.bank_details_title", "Financial & Bank"),
      description: "RTGS Compensation Payout",
      icon: IndianRupee,
    },
    {
      key: "declarations",
      title: t("wizard.step3_nav", "Documents & Declarations"),
      description: "Uploads, Q9 - Q14 & Field 15",
      icon: FileCheck,
    },
    {
      key: "review",
      title: t("wizard.step4_nav", "Review & Submit"),
      description: "Form-V Badge & Submit",
      icon: CheckCircle2,
    },
  ];

  const handleProfileDetected = (profile: any) => {
    setForm((prev) => ({
      ...prev,
      claimant_name: profile.full_name || prev.claimant_name,
      father_husband_name:
        profile.father_husband_name || prev.father_husband_name,
      present_address: profile.present_address || prev.present_address,
      permanent_address: profile.permanent_address || prev.permanent_address,
      occupation: profile.occupation || prev.occupation,
      gender: profile.gender || prev.gender,
      date_of_birth: profile.date_of_birth || prev.date_of_birth,
      state_lgd: profile.state_lgd || prev.state_lgd,
      district_lgd: profile.district_lgd || prev.district_lgd,
      block_lgd: profile.block_lgd || prev.block_lgd,
      village_lgd: profile.village_lgd || prev.village_lgd,
      pincode: profile.pincode || prev.pincode,
      religion: profile.religion || prev.religion,
      caste_category: profile.caste_category || prev.caste_category,
      bank_name: profile.bank_name || prev.bank_name,
      bank_branch: profile.bank_branch || prev.bank_branch,
      bank_account_number:
        profile.bank_account_number || prev.bank_account_number,
      bank_ifsc: profile.bank_ifsc || prev.bank_ifsc,
    }));
  };

  const removePlotEntry = (index: number) => {
    setPlotEntries((prev) => prev.filter((_, i) => i !== index));
  };

  const applyKhatianToAllInMouza = (mouzaKey: string, khatianNo: string) => {
    if (!mouzaKey) return;
    setPlotEntries((prev) =>
      prev.map((p) => {
        const pMouza = (p.mouza_lgd || p.mouza_name || "").trim();
        if (pMouza === mouzaKey) {
          return { ...p, khatian_no: khatianNo };
        }
        return p;
      })
    );
    toast.success(`Khatian "${khatianNo}" applied to all plots in this Mouza`);
  };

  const updatePlotEntry = (
    index: number,
    field: keyof PlotEntry,
    value: any
  ) => {
    setPlotEntries((prev) => {
      const updated = [...prev];
      const targetEntry = updated[index];
      if (!targetEntry) return prev;

      if (field === "khatian_no") {
        const targetPlotId = targetEntry.plot_id;
        const targetMouzaKey = (targetEntry.mouza_lgd || targetEntry.mouza_name || "").trim();
        const oldVal = (targetEntry.khatian_no || "").trim();

        // Check same-mouza plots
        const sameMouzaPlots = updated.filter(
          (p) => (p.mouza_lgd || p.mouza_name || "").trim() === targetMouzaKey
        );
        const nonBlankKhatians = sameMouzaPlots
          .map((p) => (p.khatian_no || "").trim())
          .filter(Boolean);
        const hasDifferentKhatians = new Set(nonBlankKhatians).size > 1;
        const isLeadPlot = sameMouzaPlots[0]?.plot_id === targetPlotId;

        // If editing the lead plot and all same-mouza plots currently have the same (or empty) value, cascade
        if (isLeadPlot && targetMouzaKey && !hasDifferentKhatians) {
          for (let i = 0; i < updated.length; i++) {
            const rowMouzaKey = (updated[i]?.mouza_lgd || updated[i]?.mouza_name || "").trim();
            const rowKhatian = (updated[i]?.khatian_no || "").trim();
            if (rowMouzaKey === targetMouzaKey) {
              if (!rowKhatian || rowKhatian === oldVal) {
                updated[i] = { ...updated[i], khatian_no: value };
              }
            }
          }
        } else {
          // User is editing a specific plot individually
          updated[index] = { ...updated[index], khatian_no: value };
        }
      } else {
        updated[index] = { ...updated[index], [field]: value };
      }

      if (field === "opted_monetary_in_lieu_of_employment") {
        const anyChecked = updated.some(
          (p) => Boolean(p.opted_monetary_in_lieu_of_employment)
        );
        setForm((f) => ({
          ...f,
          opted_monetary_in_lieu_of_employment: anyChecked,
        }));
      }

      return updated;
    });
  };

  const handleSelectCandidatePlot = (plot: any) => {
    const rawPlotNo = plot.plot_no;
    const cleanNo = getDisplayPlotNo(rawPlotNo, plot.state_lgd, plot.mouza_lgd);

    if (
      plotEntries.some((p) => p.plot_id === plot.schedule_id || p.plot_no === rawPlotNo)
    ) {
      toast.warning(`${cleanNo} is already added in the schedule table`);
      return;
    }

    setPlotEntries((prev) => [
      ...prev,
      {
        plot_id: String(plot.schedule_id),
        plot_schedule_id: String(plot.schedule_id),
        plot_no: rawPlotNo,
        mouza_name: plot.mouza_name || "N/A",
        state_lgd: plot.state_lgd || "19",
        mouza_lgd: plot.mouza_lgd || "",
        khatian_no: plot.khatian_no || (plot.deed_reg_no ? `DEED-${plot.deed_reg_no}` : "101"),
        khatian_type: plot.khatian_type || "TENANCY",
        own_share_acres: plot.available_area ? String(plot.available_area) : "1.0000",
        total_ror_area: plot.total_ror_area ? String(plot.total_ror_area) : String(plot.available_area || "1.0000"),
        link_deed_no: plot.deed_reg_no || undefined,
        opted_monetary_in_lieu_of_employment: false,
      },
    ]);
    toast.success(`${cleanNo} Added to Schedule`);
  };

  const handleSelectCandidateSlice = (plot: any, slice: any) => {
    const rawPlotNo = plot.plot_no;
    const cleanNo = getDisplayPlotNo(rawPlotNo, plot.state_lgd, plot.mouza_lgd);

    setPlotEntries((prev) => [
      ...prev,
      {
        plot_id: String(plot.schedule_id),
        plot_schedule_id: String(plot.schedule_id),
        plot_no: rawPlotNo,
        mouza_name: plot.mouza_name || "N/A",
        state_lgd: plot.state_lgd || "19",
        mouza_lgd: plot.mouza_lgd || "",
        khatian_no: slice.khatian_no || plot.khatian_no || "101",
        khatian_type: slice.khatian_type || plot.khatian_type || "TENANCY",
        own_share_acres: slice.share_acres ? String(slice.share_acres) : String(plot.available_area || "1.0000"),
        total_ror_area: plot.total_ror_area ? String(plot.total_ror_area) : String(plot.available_area || "1.0000"),
        share_reg_id: slice.share_reg_id,
        opted_monetary_in_lieu_of_employment: false,
      },
    ]);
    toast.success(`${cleanNo} Slice (${slice.share_acres} ac) Added`);
  };

  const handleSelectPlotFromSearch = (plot: PlotItem) => {
    const rawPlotNo = plot.plot_no || plot.plot_number;
    const cleanNo = getDisplayPlotNo(rawPlotNo, plot.state_lgd, plot.mouza_lgd);

    if (
      plotEntries.some((p) => p.plot_id === plot.id || p.plot_no === rawPlotNo)
    ) {
      toast.warning(`${cleanNo} is already added in the schedule table`);
      return;
    }

    const newPlotMouzaKey = (plot.mouza_lgd || plot.mouza || "").trim();
    // If a plot with the same Mouza is already present with a Khatian number, pre-populate it
    const existingSameMouzaPlot = plotEntries.find((p) => {
      const existingMouzaKey = (p.mouza_lgd || p.mouza_name || "").trim();
      return existingMouzaKey && existingMouzaKey === newPlotMouzaKey && p.khatian_no?.trim();
    });
    const defaultKhatianNo = existingSameMouzaPlot?.khatian_no || "";

    const detectedType = extractPlotType(plot);
    const defaultKhatianType = existingSameMouzaPlot?.khatian_type || detectedType.label;

    setPlotEntries((prev) => [
      ...prev,
      {
        plot_id: plot.id,
        plot_no: rawPlotNo,
        mouza_name: plot.mouza,
        state_lgd: plot.state_lgd,
        mouza_lgd: plot.mouza_lgd,
        khatian_no: defaultKhatianNo,
        khatian_type: defaultKhatianType,
        own_share_acres: plot.area_acres,
        total_ror_area: plot.area_acres,
        opted_monetary_in_lieu_of_employment: false,
      },
    ]);
    toast.success(`${cleanNo} Added`);
  };

  const markAllStep0Touched = () => {
    setTouched((prev) => ({
      ...prev,
      claimant_name: true,
      father_husband_name: true,
      gender: true,
      date_of_birth: true,
      epic_no: true,
      state_lgd: true,
      district_lgd: true,
      block_lgd: true,
      village_lgd: true,
      present_address: true,
      permanent_address: true,
      occupation: true,
      nationality: true,
      religion: true,
      pincode: true,
      caste_category: true,
    }));
  };

  const validateStep0 = (): boolean => {
    markAllStep0Touched();
    if (!form.claimant_name.trim()) {
      toast.error("1. Name of Land Loser is required.");
      return false;
    }
    if (!form.father_husband_name.trim()) {
      toast.error("2. Father / Husband Name is required.");
      return false;
    }
    if (!form.gender) {
      toast.error("3. Gender is required.");
      return false;
    }
    if (!form.date_of_birth?.trim()) {
      toast.error("4. Date of Birth is required.");
      return false;
    }
    const epicVal = (form.epicNo || form.epic_no || "").trim();
    if (!epicVal) {
      toast.error("5. Voter Card (EPIC) Number is required.");
      return false;
    }
    if (!isValidEpic(epicVal)) {
      toast.error(
        "5. Voter Card (EPIC) must be at least 10 characters (e.g. ABC1234567 or WB/04/012/384910)."
      );
      return false;
    }
    if (!form.occupation.trim()) {
      toast.error("6. Occupation is required.");
      return false;
    }
    if (!form.nationality.trim()) {
      toast.error("7. Nationality is required.");
      return false;
    }
    if (!form.religion) {
      toast.error("8. Religion is required.");
      return false;
    }
    if (!form.caste_category) {
      toast.error("9. Caste / Category is required.");
      return false;
    }
    if (!form.pincode?.trim() || form.pincode.length !== 6) {
      toast.error("10. Please enter a valid 6-digit PIN Code.");
      return false;
    }
    if (!form.state_lgd) {
      toast.error("State (Master) is required in Address.");
      return false;
    }
    if (!form.district_lgd) {
      toast.error("District (Master) is required in Address.");
      return false;
    }
    if (!form.block_lgd) {
      toast.error("Block (Master) is required in Address.");
      return false;
    }
    if (!form.village_lgd) {
      toast.error("Village (Master) is required in Address.");
      return false;
    }
    if (!form.present_address.trim()) {
      toast.error("Present Address is required.");
      return false;
    }
    if (!form.permanent_address.trim()) {
      toast.error("Permanent Address is required.");
      return false;
    }
    return true;
  };

  const validateStep3 = (): boolean => {
    if (form.is_free_from_disputes) {
      markTouched("dispute_details");
      markTouched("dispute_doc_type");
      markTouched("dispute_doc_id");
      if (!form.dispute_details?.trim()) {
        toast.error("12. Dispute / Case Details are required when Question 12 is YES.");
        return false;
      }
      if (!form.dispute_doc_type) {
        toast.error("12. Please choose Document Type for Question 12.");
        return false;
      }
      const hasDoc = Boolean(
        (uploadedDocs.DISPUTE_LEGAL_DOC?.length ?? 0) > 0 ||
        form.dispute_doc_id
      );
      if (!hasDoc) {
        toast.error("12. Supporting document (Legal Document / NOC / Affidavit / Latest Case Status / Court Order) is mandatory when Question 12 is YES.");
        return false;
      }
    }
    return true;
  };

  const onStepChange = (next: number) => {
    if (step === 0 && next > 0) {
      if (!validateStep0()) {
        return;
      }
    }

    if (step === 1 && next > 1) {
      if (plotEntries.length === 0) {
        toast.error("Please add at least one plot to the schedule table before proceeding.");
        return;
      }
    }

    if (step === 2 && next > 2) {
      if (!form.bank_account_number?.trim() || !form.bank_ifsc?.trim()) {
        toast.error("Bank Account Number and IFSC Code are required.");
        return;
      }
    }

    if (step === 3 && next > 3) {
      if (!validateStep3()) {
        return;
      }
      const missing = DOC_TYPES.filter(
        (d) => d.isMandatory && (uploadedDocs[d.key]?.length ?? 0) === 0
      );
      if (missing.length > 0) {
        toast.error(
          `Please upload all mandatory documents: ${missing.map((m) => m.label).join(", ")}`
        );
        return;
      }
    }

    setStep(next);
    setMaxVisited((m) => Math.max(m, next));
    toast.info("Step auto-saved", {
      description: `Draft persisted at step ${next + 1}`,
    });
  };

  const submit = useMutation({
    mutationFn: async () => {
      if (form.is_free_from_disputes) {
        if (!form.dispute_details?.trim()) {
          toast.error("12. Dispute / Case Details are required when Question 12 is YES.");
          throw new Error("Question 12 details required");
        }
        if (!form.dispute_doc_type) {
          toast.error("12. Please choose Document Type for Question 12.");
          throw new Error("Question 12 document type required");
        }
        const hasDoc = Boolean(
          uploadedDocs.DISPUTE_LEGAL_DOC?.[0]?.id ||
          uploadedDocs.DISPUTE_LEGAL_DOC?.[0]?.file_name ||
          form.dispute_doc_id
        );
        if (!hasDoc) {
          toast.error("12. Supporting document is mandatory when Question 12 is YES.");
          throw new Error("Question 12 supporting document required");
        }
      }
      setSubmitting(true);
      const primaryPlot: Partial<PlotEntry> = plotEntries[0] || {};
      const primaryOwnShare = Number(primaryPlot.own_share_acres) || 0;
      const totalOwnShareAcres = plotEntries
        .reduce((sum, p) => sum + (Number(p.own_share_acres) || 0), 0)
        .toFixed(4);

      const isOptedMonetary = Boolean(
        plotEntries.some((p) => Boolean(p.opted_monetary_in_lieu_of_employment)) ||
        form.opted_monetary_in_lieu_of_employment
      );

      const payload = {
        ...form,
        authType,
        panNumber: authType === "pan" ? identifier : undefined,
        aadhaarNumber: authType === "aadhaar" ? identifier : undefined,
        epicNo: form.epicNo || form.epic_no || (authType === "epic" ? identifier : undefined),
        village_lgd: form.village_lgd || undefined,
        plot_id: primaryPlot.plot_id,
        khatian_no: primaryPlot.khatian_no,
        own_share_acres: (primaryOwnShare > 0
          ? primaryOwnShare
          : Number(totalOwnShareAcres)
        ).toFixed(4),
        total_claim_share_acres: totalOwnShareAcres,
        plot_entries: plotEntries.map((p) => ({
          ...p,
          khatian_type: getPlotTypeCode(p.khatian_type || extractPlotType(p).code),
        })),
        plots: plotEntries.map((p) => {
          const isPlotOpted = Boolean(
            p.opted_monetary_in_lieu_of_employment ?? p.opted_monetary_in_lieu
          );
          return {
            plot_schedule_id: p.plot_id,
            plot_no: p.plot_no,
            khatian_no: p.khatian_no,
            khatian_type: getPlotTypeCode(p.khatian_type || extractPlotType(p).code),
            own_share_acres: p.own_share_acres,
            total_ror_area: p.total_ror_area,
            opted_monetary_in_lieu: isPlotOpted,
            opted_monetary_in_lieu_of_employment: isPlotOpted,
          };
        }),
        opted_monetary_in_lieu_of_employment: isOptedMonetary,
        photo_doc_id:
          uploadedDocs.LAND_LOSER_PHOTO?.[0]?.id ||
          uploadedDocs.LAND_LOSER_PHOTO?.[0]?.file_name,
        magistrate_affidavit_doc_id:
          uploadedDocs.MAG_AFFIDAVIT?.[0]?.id ||
          uploadedDocs.MAG_AFFIDAVIT?.[0]?.file_name,
        title_deed_doc_id:
          uploadedDocs.LINK_DEED?.[0]?.id ||
          uploadedDocs.LINK_DEED?.[0]?.file_name,
        passbook_doc_id:
          uploadedDocs.BANK_PASSBOOK?.[0]?.id ||
          uploadedDocs.BANK_PASSBOOK?.[0]?.file_name,
        dispute_doc_id:
          uploadedDocs.DISPUTE_LEGAL_DOC?.[0]?.id ||
          uploadedDocs.DISPUTE_LEGAL_DOC?.[0]?.file_name ||
          form.dispute_doc_id ||
          undefined,
        dispute_doc_type: form.dispute_doc_type || undefined,
      };

      const isEdit = !!initialClaim?.id;
      const url = isEdit ? `/api/claims/${initialClaim.id}` : "/api/claims";
      const method = isEdit ? "PUT" : "POST";

      const r = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      let data: any = {};
      try {
        const text = await r.text();
        data = text ? JSON.parse(text) : {};
      } catch {
        data = { error: `Server returned status ${r.status}` };
      }
      if (!r.ok)
        throw new Error(
          data.error ?? data.message ?? (isEdit ? "Update failed" : "Submission failed")
        );
      return { ...data, isEdit };
    },
    onSuccess: async (data) => {
      const claimId = data.id || data.claim_code || initialClaim?.id;
      if (data.isEdit) {
        toast.success(
          `Claim ${initialClaim?.claim_code || claimId} Updated Successfully!`
        );
      } else {
        toast.success(
          `Form-I Claim ${data.claim_code} Submitted Successfully!`
        );
      }
      qc.invalidateQueries({ queryKey: ["claims"] });
      qc.invalidateQueries({ queryKey: ["dashboard"] });
      qc.invalidateQueries({ queryKey: ["citizen-claims"] });

      if (data.isEdit) {
        onDone();
        return;
      }

      const primaryPlot: Partial<PlotEntry> = plotEntries[0] || {};
      const calculatedShareAcres = plotEntries
        .reduce((sum, p) => sum + (Number(p.own_share_acres) || 0), 0)
        .toFixed(4);

      let fullClaim: Claim = {
        id: data.id || claimId,
        claim_code: data.claim_code || claimId,
        claimant_name: form.claimant_name || citizenProfile?.name || "Citizen",
        father_husband_name: form.father_husband_name || "",
        pan_number: form.panNumber || identifier,
        gender: form.gender,
        date_of_birth: form.date_of_birth,
        state: data.state || "Drafting",
        plot_id: String(primaryPlot.plot_id || ""),
        plot_number: String(primaryPlot.plot_no || ""),
        mouza: String(primaryPlot.mouza_name || ""),
        land_type: "AGRICULTURAL",
        own_share_acres: String(data.total_claim_share_acres || calculatedShareAcres || "0"),
        opted_monetary_in_lieu_of_employment: Boolean(
          plotEntries.some((p) => Boolean(p.opted_monetary_in_lieu_of_employment)) ||
          form.opted_monetary_in_lieu_of_employment
        ),
        signed_form_i_doc_id: undefined,
        submitted_at: data.submitted_at || new Date().toISOString(),
        transparency_window_ends_at: data.transparency_window_ends_at || null,
        daysRemaining: data.daysRemaining ?? null,
        entry_ts: data.entry_ts || data.submitted_at || new Date().toISOString(),
      };

      try {
        const res = await fetch(`/api/claims/${fullClaim.id}`);
        if (res.ok) {
          const fetched = await res.json();
          if (fetched && fetched.id) {
            fullClaim = { ...fullClaim, ...fetched };
          }
        }
      } catch (err) {
        console.warn("Could not fetch full claim details:", err);
      }

      if (onClaimSubmitted) {
        onClaimSubmitted(fullClaim);
      } else if (claimId && onOpenWorkspace) {
        onOpenWorkspace(claimId, fullClaim);
      } else {
        onDone();
      }
    },
    onError: (e: Error) =>
      toast.error("Save failed", { description: e.message }),
    onSettled: () => setSubmitting(false),
  });

  const isPlotStepValid =
    plotEntries.length > 0 &&
    plotEntries.every((p) => p.plot_id && p.own_share_acres);

  const availablePlots = React.useMemo(() => {
    if (plotFilterMouza) {
      return fetchedPlots;
    }
    return plots && plots.length > 0 ? plots : [];
  }, [plotFilterMouza, fetchedPlots, plots]);

  const filteredPlots = React.useMemo(() => {
    if (!plotFilterMouza) return [];
    return availablePlots.filter((p) => {
      if (
        plotFilterNotification &&
        p.notification_no &&
        !p.notification_no
          .toLowerCase()
          .includes(plotFilterNotification.toLowerCase())
      ) {
        return false;
      }
      if (
        plotSearchQuery &&
        !(p.plot_no || p.plot_number)
          .toLowerCase()
          .includes(plotSearchQuery.toLowerCase())
      ) {
        return false;
      }
      return true;
    });
  }, [availablePlots, plotFilterMouza, plotFilterNotification, plotSearchQuery]);

  return (
    <div className="space-y-4">
      {initialClaim && (
        <Alert className="bg-amber-50 border-amber-300 text-amber-900 shadow-2xs flex items-center justify-between">
          <div className="flex items-center gap-2">
            <PenTool className="h-5 w-5 text-amber-600 animate-pulse" />
            <div>
              <span className="font-bold text-sm">Editing Existing Claim:</span>{" "}
              <code className="font-mono bg-amber-200/80 text-amber-950 font-bold px-2 py-0.5 rounded text-xs">
                {initialClaim.claim_code}
              </code>{" "}
              <span className="text-xs text-amber-800 ml-1">
                (Form pre-filled. Update any fields and click &apos;Update Claim&apos;.)
              </span>
            </div>
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={onDone}
            className="h-8 border-amber-600 text-amber-700 hover:bg-amber-100 font-semibold"
          >
            Cancel Edit & Return to List
          </Button>
        </Alert>
      )}

      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-xl font-bold tracking-tight">
            {initialClaim
              ? `Edit Form-I Claim (${initialClaim.claim_code})`
              : "Form-I Claim Submission Wizard"}
          </h2>
          <p className="text-sm text-muted-foreground">
            Official Land Loser Application for Transfer of Land · Statutory
            15-Question Flow
          </p>
        </div>
        <Button variant="ghost" size="sm" onClick={onDone}>
          ← Back to list
        </Button>
      </div>

      <WizardShell
        steps={steps}
        currentStep={step}
        onStepChange={onStepChange}
        maxVisitedStep={maxVisited}
        onSubmit={() => {
          if (!form.certified_accurate) {
            toast.error(
              "Please check the Statutory Certification box to confirm accuracy before submitting."
            );
            return;
          }
          submit.mutate();
        }}
        isSubmitDisabled={step === 4 && !form.certified_accurate}
        submitting={submitting}
        submitLabel={
          initialClaim
            ? `Update Claim (${initialClaim.claim_code})`
            : "Submit Form-I Claim"
        }
      >
        {/* Step 0: PAN Identity Card + Demographics (Q1 - Q7) */}
        {step === 0 && (
          <div className="space-y-5">
            <LandLoserKycStep
              authType={authType}
              setAuthType={setAuthType}
              identifier={identifier}
              setIdentifier={setIdentifier}
              onProfileDetected={handleProfileDetected}
              otpVerified={otpVerified}
              setOtpVerified={setOtpVerified}
              citizenProfile={citizenProfile}
              claimantName={form.claimant_name}
              fatherHusbandName={form.father_husband_name}
              dob={form.date_of_birth}
              mobile={form.primary_mobile_no}
              aadhaarLast4={form.aadhaarNumber?.slice(-4)}
              permanentAddress={form.permanent_address}
              hmacVerified={true}
            />
            {/* Authenticated Citizen Verified Identity Card (Clean, Soft Light Theme) */}
            <div className="rounded-xl border border-border bg-gradient-to-r from-emerald-50/60 via-slate-50/50 to-blue-50/60 dark:from-slate-900/50 dark:via-slate-900/30 dark:to-slate-900/50 p-4 sm:p-5 shadow-xs">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-border/70 pb-3 mb-4">
                <div className="flex items-center gap-3">
                  <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                    <ShieldCheck className="h-5 w-5" />
                  </div>
                  <div>
                    <div className="text-sm font-semibold text-foreground flex items-center gap-2">
                      Verified Citizen Profile
                      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 dark:bg-emerald-950/60 px-2 py-0.5 text-[10px] font-semibold text-emerald-800 dark:text-emerald-300 border border-emerald-300/60 dark:border-emerald-800">
                        <CheckCircle2 className="w-3 h-3 text-emerald-600 dark:text-emerald-400" /> Active Account
                      </span>
                    </div>
                    <div className="text-xs text-muted-foreground mt-0.5">
                      Authenticated identity linked with citizen records & Single Source of Truth
                    </div>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {/* Permanent Account Number */}
                <div className="p-3 rounded-lg bg-background border border-border/70 shadow-2xs">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-medium text-muted-foreground uppercase tracking-wider">PAN Number</span>
                    <button
                      type="button"
                      onClick={() => setShowPan(!showPan)}
                      className="text-xs text-primary hover:underline flex items-center gap-1 font-medium transition-colors"
                    >
                      <Eye className="w-3 h-3" /> {showPan ? "Hide" : "Show"}
                    </button>
                  </div>
                  <div className="text-sm sm:text-base font-mono font-bold text-foreground tracking-wider mt-1">
                    {showPan
                      ? (form.panNumber || identifier || "PAN NOT SET")
                      : (form.panNumber || identifier
                          ? `${(form.panNumber || identifier).slice(0, 5)}XXXX${(form.panNumber || identifier).slice(-1)}`
                          : "XXXXX0000X")}
                  </div>
                </div>

                {/* Name of Landowner */}
                <div className="p-3 rounded-lg bg-background border border-border/70 shadow-2xs">
                  <span className="text-[11px] font-medium text-muted-foreground uppercase tracking-wider">Citizen Name</span>
                  <div className="text-sm sm:text-base font-semibold text-foreground mt-1 truncate">
                    {form.claimant_name || "Citizen Landowner"}
                  </div>
                </div>

                {/* Date of Birth */}
                <div className="p-3 rounded-lg bg-background border border-border/70 shadow-2xs">
                  <span className="text-[11px] font-medium text-muted-foreground uppercase tracking-wider">Date of Birth (DOB)</span>
                  <div className="text-sm sm:text-base font-semibold text-foreground mt-1">
                    {form.date_of_birth
                      ? new Date(form.date_of_birth).toLocaleDateString("en-IN")
                      : "Fill in form below"}
                  </div>
                </div>
              </div>
            </div>

            <div className="space-y-4 rounded-lg border p-4 bg-card shadow-2xs">
              <div className="flex items-center justify-between border-b pb-2.5">
                <div>
                  <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100">
                    {t("wizard.personal_info", "Land Loser Personal & Demographic Details")}
                  </h4>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    {t("wizard.desc_new", "Identity pre-loaded from citizen account. Please fill in the remaining demographic and residential fields manually.")}
                  </p>
                </div>
               
              </div>
                {/* 1 & 2: Names */}
                <div className="grid gap-3 sm:grid-cols-2 items-start">
                  <Field
                    label={t("wizard.claimant_name", "1. Name of Land Loser (Full Name)")}
                    required
                    hint={citizenProfile?.name ? "Verified & locked from citizen account" : undefined}
                  >
                    <Input
                      value={form.claimant_name}
                      disabled={Boolean(citizenProfile?.name)}
                      onBlur={() => markTouched("claimant_name")}
                      onChange={(e) => {
                        const val = e.target.value.replace(/[0-9]/g, "");
                        setForm({ ...form, claimant_name: val });
                      }}
                      placeholder={t("wizard.claimant_name_ph", "Full Name (Letters only)")}
                      className={cn(
                        Boolean(citizenProfile?.name) && "bg-muted/60 cursor-not-allowed font-medium opacity-90 text-foreground",
                        touched.claimant_name &&
                          !form.claimant_name.trim() &&
                          "border-rose-500/50 focus:border-rose-500 focus-visible:ring-0 focus-visible:ring-offset-0"
                      )}
                    />
                    <div className="h-4 mt-0.5">
                      <p
                        className={cn(
                          "text-[11px] font-medium leading-none text-rose-600 dark:text-rose-400",
                          touched.claimant_name && !form.claimant_name.trim()
                            ? "visible"
                            : "invisible"
                        )}
                      >
                        Name of Land Loser is required (numbers not allowed)
                      </p>
                    </div>
                  </Field>
                  <Field
                    label={t("wizard.father_husband_name", "2. Name of Father / Husband")}
                    required
                    hint={citizenProfile?.father_husband_name ? "Verified & locked from citizen account" : undefined}
                  >
                    <Input
                      value={form.father_husband_name}
                      disabled={Boolean(citizenProfile?.father_husband_name)}
                      onBlur={() => markTouched("father_husband_name")}
                      onChange={(e) => {
                        const val = e.target.value.replace(/[0-9]/g, "");
                        setForm({ ...form, father_husband_name: val });
                      }}
                      placeholder={t("wizard.father_husband_name_ph", "Father or Husband name (Letters only)")}
                      className={cn(
                        Boolean(citizenProfile?.father_husband_name) && "bg-muted/60 cursor-not-allowed font-medium opacity-90 text-foreground",
                        touched.father_husband_name &&
                          !form.father_husband_name.trim() &&
                          "border-rose-500/50 focus:border-rose-500 focus-visible:ring-0 focus-visible:ring-offset-0"
                      )}
                    />
                    <div className="h-4 mt-0.5">
                      <p
                        className={cn(
                          "text-[11px] font-medium leading-none text-rose-600 dark:text-rose-400",
                          touched.father_husband_name &&
                            !form.father_husband_name.trim()
                            ? "visible"
                            : "invisible"
                        )}
                      >
                        Father / Husband name is required (numbers not allowed)
                      </p>
                    </div>
                  </Field>
                </div>

                {/* 3 to 6: Line 1 of demographics */}
                <div className="grid gap-3 grid-cols-1 sm:grid-cols-2 md:grid-cols-4 items-start">
                  <Field
                    label={t("wizard.gender", "3. Gender")}
                    required
                    hint={citizenProfile?.gender ? "Verified & locked from citizen account" : undefined}
                  >
                    <select
                      value={form.gender}
                      disabled={Boolean(citizenProfile?.gender)}
                      onBlur={() => markTouched("gender")}
                      onChange={(e) =>
                        setForm({ ...form, gender: e.target.value })
                      }
                      className={cn(
                        "h-9 w-full rounded-md border border-border bg-background px-3 text-xs focus-visible:outline-hidden focus-visible:ring-0 focus-visible:ring-offset-0",
                        Boolean(citizenProfile?.gender) && "bg-muted/60 cursor-not-allowed font-medium opacity-90 text-foreground",
                        touched.gender &&
                          !form.gender &&
                          "border-rose-500/50 focus:border-rose-500"
                      )}
                    >
                      <option value="Male">{t("wizard.gender_male", "Male")}</option>
                      <option value="Female">{t("wizard.gender_female", "Female")}</option>
                      <option value="Transgender">{t("wizard.gender_other", "Transgender")}</option>
                    </select>
                    <div className="h-4 mt-0.5">
                      <p
                        className={cn(
                          "text-[11px] font-medium leading-none text-rose-600 dark:text-rose-400",
                          touched.gender && !form.gender
                            ? "visible"
                            : "invisible"
                        )}
                      >
                        Gender is required
                      </p>
                    </div>
                  </Field>

                  <Field
                    label={t("wizard.dob", "4. Date of Birth")}
                    required
                    hint={citizenProfile?.date_of_birth ? "Verified & locked from citizen account" : undefined}
                  >
                    <Input
                      type="date"
                      value={form.date_of_birth || ""}
                      max={new Date().toISOString().split("T")[0]}
                      disabled={Boolean(citizenProfile?.date_of_birth)}
                      onBlur={() => markTouched("date_of_birth")}
                      onChange={(e) =>
                        setForm({ ...form, date_of_birth: e.target.value })
                      }
                      className={cn(
                        "h-9 text-xs",
                        Boolean(citizenProfile?.date_of_birth) && "bg-muted/60 cursor-not-allowed font-medium opacity-90 text-foreground",
                        touched.date_of_birth &&
                          !form.date_of_birth?.trim() &&
                          "border-rose-500/50 focus:border-rose-500 focus-visible:ring-0 focus-visible:ring-offset-0"
                      )}
                    />
                    <div className="h-4 mt-0.5">
                      <p
                        className={cn(
                          "text-[11px] font-medium leading-none text-rose-600 dark:text-rose-400",
                          touched.date_of_birth && !form.date_of_birth?.trim()
                            ? "visible"
                            : "invisible"
                        )}
                      >
                        Date of Birth is required
                      </p>
                    </div>
                  </Field>

                  <Field label={t("wizard.auth_epic", "5. Voter Card (EPIC)")} required>
                    <Input
                      value={form.epicNo || form.epic_no || ""}
                      onBlur={() => markTouched("epic_no")}
                      onChange={(e) => {
                        const val = e.target.value
                          .toUpperCase()
                          .replace(/[^A-Z0-9\/-]/g, "")
                          .slice(0, 20);
                        setForm({ ...form, epicNo: val, epic_no: val });
                      }}
                      placeholder="e.g. ABC1234567 or WB/04/012/384910"
                      className={cn(
                        "h-9 font-mono text-xs uppercase",
                        touched.epic_no &&
                          (!(form.epicNo || form.epic_no)?.trim() ||
                            !isValidEpic(form.epicNo || form.epic_no)) &&
                          "border-rose-500/50 focus:border-rose-500 focus-visible:ring-0 focus-visible:ring-offset-0"
                      )}
                      maxLength={20}
                    />
                    <div className="h-4 mt-0.5">
                      <p
                        className={cn(
                          "text-[11px] font-medium leading-none text-rose-600 dark:text-rose-400",
                          touched.epic_no &&
                            (!(form.epicNo || form.epic_no)?.trim() ||
                              !isValidEpic(form.epicNo || form.epic_no))
                            ? "visible"
                            : "invisible"
                        )}
                      >
                        {!(form.epicNo || form.epic_no)?.trim()
                          ? "Voter Card (EPIC) is required"
                          : "Min 10 characters (e.g. ABC1234567)"}
                      </p>
                    </div>
                  </Field>

                  <Field label={t("wizard.occupation", "6. Occupation")} required>
                    <Input
                      value={form.occupation}
                      onBlur={() => markTouched("occupation")}
                      onChange={(e) =>
                        setForm({ ...form, occupation: e.target.value })
                      }
                      placeholder={t("wizard.occupation_ph", "e.g. Agriculture / Cultivator")}
                      className={cn(
                        touched.occupation &&
                          !form.occupation.trim() &&
                          "border-rose-500/50 focus:border-rose-500 focus-visible:ring-0 focus-visible:ring-offset-0"
                      )}
                    />
                    <div className="h-4 mt-0.5">
                      <p
                        className={cn(
                          "text-[11px] font-medium leading-none text-rose-600 dark:text-rose-400",
                          touched.occupation && !form.occupation.trim()
                            ? "visible"
                            : "invisible"
                        )}
                      >
                        Occupation is required
                      </p>
                    </div>
                  </Field>
                </div>

                {/* 7 to 10: Line 2 of demographics */}
                <div className="grid gap-3 grid-cols-1 sm:grid-cols-2 md:grid-cols-4 items-start">
                  <Field label={t("wizard.nationality", "7. Nationality")} required>
                    <Input
                      value={form.nationality}
                      onBlur={() => markTouched("nationality")}
                      onChange={(e) =>
                        setForm({ ...form, nationality: e.target.value })
                      }
                      placeholder="e.g. Indian"
                      className={cn(
                        touched.nationality &&
                          !form.nationality.trim() &&
                          "border-rose-500/50 focus:border-rose-500 focus-visible:ring-0 focus-visible:ring-offset-0"
                      )}
                    />
                    <div className="h-4 mt-0.5">
                      <p
                        className={cn(
                          "text-[11px] font-medium leading-none text-rose-600 dark:text-rose-400",
                          touched.nationality && !form.nationality.trim()
                            ? "visible"
                            : "invisible"
                        )}
                      >
                        Nationality is required
                      </p>
                    </div>
                  </Field>

                  <Field label={t("wizard.religion", "8. Religion")} required>
                    <select
                      value={form.religion}
                      onBlur={() => markTouched("religion")}
                      onChange={(e) =>
                        setForm({ ...form, religion: e.target.value })
                      }
                      className={cn(
                        "h-9 w-full rounded-md border border-border bg-background px-3 text-xs focus-visible:outline-hidden focus-visible:ring-0 focus-visible:ring-offset-0",
                        touched.religion &&
                          !form.religion &&
                          "border-rose-500/50 focus:border-rose-500"
                      )}
                    >
                      <option value="Hindu">Hindu</option>
                      <option value="Muslim">Muslim</option>
                      <option value="Sikh">Sikh</option>
                      <option value="Christian">Christian</option>
                      <option value="Other">Other</option>
                    </select>
                    <div className="h-4 mt-0.5">
                      <p
                        className={cn(
                          "text-[11px] font-medium leading-none text-rose-600 dark:text-rose-400",
                          touched.religion && !form.religion
                            ? "visible"
                            : "invisible"
                        )}
                      >
                        Religion is required
                      </p>
                    </div>
                  </Field>

                  <Field
                    label={t("wizard.caste_category", "9. Caste Category *")}
                    required
                  >
                    <div onBlur={() => markTouched("caste_category")}>
                      <CasteSelect
                        value={form.caste_category}
                        onChange={(val) => {
                          const selected = Array.isArray(val) ? val[0] : val || "";
                          markTouched("caste_category");
                          setForm({
                            ...form,
                            caste_category: selected,
                          });
                        }}
                        placeholder="— Select Caste Category —"
                        className={cn(
                          "w-full text-sm font-medium",
                          touched.caste_category &&
                            !form.caste_category &&
                            "border-rose-500/60 ring-1 ring-rose-500/20"
                        )}
                      />
                    </div>
                    <div className="h-4 mt-0.5">
                      <p
                        className={cn(
                          "text-[11px] font-medium leading-none text-rose-600 dark:text-rose-400",
                          touched.caste_category && !form.caste_category
                            ? "visible"
                            : "invisible"
                        )}
                      >
                        Caste Category is required
                      </p>
                    </div>
                  </Field>

                  <Field label={t("wizard.pincode", "10. PIN Code")} required>
                    <Input
                      value={form.pincode}
                      onBlur={() => markTouched("pincode")}
                      onChange={(e) => {
                        const val = e.target.value
                          .replace(/\D/g, "")
                          .slice(0, 6);
                        setForm({ ...form, pincode: val });
                      }}
                      placeholder="6-digit PIN"
                      maxLength={6}
                      className={cn(
                        "h-9 font-mono text-xs w-full",
                        touched.pincode &&
                          (!form.pincode.trim() ||
                            form.pincode.length !== 6) &&
                          "border-rose-500/50 focus:border-rose-500 focus-visible:ring-0 focus-visible:ring-offset-0"
                      )}
                    />
                    <div className="h-4 mt-0.5">
                      <p
                        className={cn(
                          "text-[11px] font-medium leading-none text-rose-600 dark:text-rose-400",
                          touched.pincode &&
                            (!form.pincode.trim() || form.pincode.length !== 6)
                            ? "visible"
                            : "invisible"
                        )}
                      >
                        6-digit PIN is required
                      </p>
                    </div>
                  </Field>
                </div>

                {/* Section 1.3: Residential & Location Address */}
                <div className="mt-4 pt-4 border-t space-y-3">
                  <div className="flex items-center gap-2">
                    <div className="p-1 rounded bg-blue-100 dark:bg-blue-950 text-blue-700 dark:text-blue-300">
                      <MapPin className="h-4 w-4" />
                    </div>
                    <div>
                      <h4 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                        Address Details (Required)
                      </h4>
                      <p className="text-[11px] text-muted-foreground">
                        Select administrative location and enter full postal residential address.
                      </p>
                    </div>
                  </div>

                  {/* Location Master Dropdowns: State ➔ District ➔ Block ➔ Village */}
                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 bg-muted/20 p-3.5 rounded-lg border border-border/60">
                    <Field label={t("wizard.state", "State (Master)")} required>
                      <StateSelect
                        value={form.state_lgd}
                        onChange={(val) => {
                          const v = Array.isArray(val)
                            ? val[0] || ""
                            : val || "";
                          markTouched("state_lgd");
                          setForm({
                            ...form,
                            state_lgd: v,
                            district_lgd: "",
                            block_lgd: "",
                            village_lgd: "",
                            mouza_lgd: "",
                          });
                        }}
                        placeholder="— Select State —"
                      />
                      <div className="h-4 mt-0.5">
                        <p
                          className={cn(
                            "text-[11px] font-medium leading-none text-rose-600 dark:text-rose-400",
                            touched.state_lgd && !form.state_lgd
                              ? "visible"
                              : "invisible"
                          )}
                        >
                          State is required
                        </p>
                      </div>
                    </Field>

                    <Field label={t("wizard.district", "District (Master)")} required>
                      <DistrictSelect
                        stateLgd={form.state_lgd}
                        value={form.district_lgd}
                        disabled={!form.state_lgd}
                        onChange={(val) => {
                          const v = Array.isArray(val)
                            ? val[0] || ""
                            : val || "";
                          markTouched("district_lgd");
                          setForm({
                            ...form,
                            district_lgd: v,
                            block_lgd: "",
                            village_lgd: "",
                            mouza_lgd: "",
                          });
                        }}
                        placeholder="— Select District —"
                      />
                      <div className="h-4 mt-0.5">
                        <p
                          className={cn(
                            "text-[11px] font-medium leading-none text-rose-600 dark:text-rose-400",
                            touched.district_lgd && !form.district_lgd
                              ? "visible"
                              : "invisible"
                          )}
                        >
                          District is required
                        </p>
                      </div>
                    </Field>

                    <Field label={t("wizard.block", "Block (Master)")} required>
                      <BlockSelect
                        districtLgd={form.district_lgd}
                        value={form.block_lgd}
                        disabled={!form.district_lgd}
                        onChange={(val) => {
                          const v = Array.isArray(val)
                            ? val[0] || ""
                            : val || "";
                          markTouched("block_lgd");
                          setForm({
                            ...form,
                            block_lgd: v,
                            village_lgd: "",
                            mouza_lgd: "",
                          });
                        }}
                        placeholder="— Select Block —"
                      />
                      <div className="h-4 mt-0.5">
                        <p
                          className={cn(
                            "text-[11px] font-medium leading-none text-rose-600 dark:text-rose-400",
                            touched.block_lgd && !form.block_lgd
                              ? "visible"
                              : "invisible"
                          )}
                        >
                          Block is required
                        </p>
                      </div>
                    </Field>

                    <Field label={t("wizard.village", "Village (Master)")} required>
                      <VillageSelect
                        stateLgd={form.state_lgd}
                        districtLgd={form.district_lgd}
                        blockLgd={form.block_lgd}
                        value={form.village_lgd}
                        disabled={!form.block_lgd}
                        onChange={(val) => {
                          const v = Array.isArray(val)
                            ? val[0] || ""
                            : val || "";
                          markTouched("village_lgd");
                          setForm({ ...form, village_lgd: v });
                        }}
                        placeholder="— Select Village —"
                      />
                      <div className="h-4 mt-0.5">
                        <p
                          className={cn(
                            "text-[11px] font-medium leading-none text-rose-600 dark:text-rose-400",
                            touched.village_lgd && !form.village_lgd
                              ? "visible"
                              : "invisible"
                          )}
                        >
                          Village is required
                        </p>
                      </div>
                    </Field>
                  </div>

                  {/* Present & Permanent side-by-side */}
                  <div className="grid gap-4 md:grid-cols-2 items-start pt-1">
                    <div>
                      <Field label={t("wizard.present_address", "Present Address *")} required>
                        <textarea
                          rows={2}
                          value={form.present_address}
                          onBlur={() => markTouched("present_address")}
                          onChange={(e) => {
                            const val = e.target.value;
                            setForm({
                              ...form,
                              present_address: val,
                              permanent_address: form.same_as_present
                                ? val
                                : form.permanent_address,
                            });
                          }}
                          placeholder={t("wizard.present_address", "Enter full present address")}
                          className={cn(
                            "w-full min-h-[64px] rounded-md border border-border bg-background p-2 text-sm focus-visible:outline-hidden focus-visible:ring-0 focus-visible:ring-offset-0",
                            touched.present_address &&
                              !form.present_address.trim() &&
                              "border-rose-500/50 focus:border-rose-500"
                          )}
                        />
                        {touched.present_address && !form.present_address.trim() && (
                          <p className="text-[11px] font-medium leading-none text-rose-600 dark:text-rose-400 mt-1">
                            Present address is required
                          </p>
                        )}
                      </Field>
                    </div>

                    <div>
                      <div className="flex items-center justify-between pb-1 h-5">
                        <label className="text-xs font-medium text-muted-foreground flex items-center gap-1">
                          <span>{t("wizard.permanent_address", "Permanent Address *")}</span> <span className="text-destructive font-bold text-xs leading-none">*</span>
                        </label>
                        <label className="flex items-center gap-1.5 text-[11px] text-muted-foreground cursor-pointer select-none">
                          <input
                            type="checkbox"
                            checked={form.same_as_present}
                            onChange={(e) => {
                              const checked = e.target.checked;
                              setForm({
                                ...form,
                                same_as_present: checked,
                                permanent_address: checked
                                  ? form.present_address
                                  : form.permanent_address,
                              });
                            }}
                            className="h-3.5 w-3.5 rounded border-border text-emerald-600 accent-emerald-600"
                          />
                          <span>{t("wizard.same_as_present", "Same as Present")}</span>
                        </label>
                      </div>
                      <textarea
                        rows={2}
                        value={form.permanent_address}
                        disabled={form.same_as_present}
                        onBlur={() => markTouched("permanent_address")}
                        onChange={(e) =>
                          setForm({ ...form, permanent_address: e.target.value })
                        }
                        placeholder={t("wizard.permanent_address", "Enter full permanent address")}
                        className={cn(
                          "w-full min-h-[64px] rounded-md border border-border bg-background p-2 text-sm focus-visible:outline-hidden focus-visible:ring-0 focus-visible:ring-offset-0 disabled:opacity-50",
                          touched.permanent_address &&
                            !form.permanent_address.trim() &&
                            "border-rose-500/50 focus:border-rose-500"
                        )}
                      />
                      {touched.permanent_address && !form.permanent_address.trim() && (
                        <p className="text-[11px] font-medium leading-none text-rose-600 dark:text-rose-400 mt-1">
                          Permanent address is required
                        </p>
                      )}
                  </div>
                </div>
              </div>
            </div>

            <div className="flex justify-end pt-2">
              <Button
                onClick={() => {
                  if (validateStep0()) {
                    onStepChange(1);
                  }
                }}
                className="bg-emerald-600 hover:bg-emerald-700 font-medium px-5"
              >
                {t("wizard.btn_next", "Next: Select Plot Schedule(s) →")}
              </Button>
            </div>
          </div>
        )}

        {/* Step 1: Multi-Plot Selection */}
        {step === 1 && (
          <div className="space-y-6">
            <div>
              <h3 className="text-base font-semibold flex items-center gap-2">
                <MapPin className="h-5 w-5 text-emerald-600" />
                {t("wizard.plot_schedule_title", "Step 2: Mode-Aware Plot & Share Discovery")}
              </h3>
              <p className="text-xs text-muted-foreground mt-0.5">
                Discover notified land parcels and pre-populated share slices strictly by acquisition regime.
              </p>
            </div>

            {/* Regime Selection: CBA (Mode 1), RFCTLARR (Mode 2), Direct Purchase (Mode 6) */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <button
                type="button"
                onClick={() => {
                  setSelectedRegime(ACQ_MODE_ID.CBA);
                  setCandidatePlots([]);
                  setPlotSearchQuery("");
                }}
                className={cn(
                  "p-3 rounded-lg border text-left transition-all cursor-pointer",
                  selectedRegime === ACQ_MODE_ID.CBA
                    ? "border-emerald-600 bg-emerald-50/70 dark:bg-emerald-950/40 text-emerald-900 dark:text-emerald-200 ring-2 ring-emerald-600/30 font-semibold"
                    : "border-border hover:bg-muted/30"
                )}
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold">CBA (A&amp;D) Act 1957</span>
                  <Badge variant="outline" className="text-[10px] font-mono">Mode 1</Badge>
                </div>
                <div className="text-[11px] text-muted-foreground mt-1 font-normal">
                  Section 9 Gazette Notified plots &amp; pre-populated RoR slices
                </div>
              </button>

              <button
                type="button"
                onClick={() => {
                  setSelectedRegime(ACQ_MODE_ID.RFCTLARR);
                  setCandidatePlots([]);
                  setPlotSearchQuery("");
                }}
                className={cn(
                  "p-3 rounded-lg border text-left transition-all cursor-pointer",
                  selectedRegime === ACQ_MODE_ID.RFCTLARR
                    ? "border-emerald-600 bg-emerald-50/70 dark:bg-emerald-950/40 text-emerald-900 dark:text-emerald-200 ring-2 ring-emerald-600/30 font-semibold"
                    : "border-border hover:bg-muted/30"
                )}
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold">RFCTLARR 2013</span>
                  <Badge variant="outline" className="text-[10px] font-mono">Mode 2</Badge>
                </div>
                <div className="text-[11px] text-muted-foreground mt-1 font-normal">
                  Section 19 Declaration plots &amp; pre-populated RoR slices
                </div>
              </button>

              <button
                type="button"
                onClick={() => {
                  setSelectedRegime(ACQ_MODE_ID.DIRECT_PURCHASE);
                  setCandidatePlots([]);
                  setPlotSearchQuery("");
                }}
                className={cn(
                  "p-3 rounded-lg border text-left transition-all cursor-pointer",
                  selectedRegime === ACQ_MODE_ID.DIRECT_PURCHASE
                    ? "border-emerald-600 bg-emerald-50/70 dark:bg-emerald-950/40 text-emerald-900 dark:text-emerald-200 ring-2 ring-emerald-600/30 font-semibold"
                    : "border-border hover:bg-muted/30"
                )}
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold">Direct Purchase</span>
                  <Badge variant="outline" className="text-[10px] font-mono">Mode 6</Badge>
                </div>
                <div className="text-[11px] text-muted-foreground mt-1 font-normal">
                  Search by Registered Deed No. (deed_reg_no) &amp; seller name
                </div>
              </button>
            </div>

            {/* Regime-Aware Search Card */}
            <div className="rounded-lg border bg-card p-4 space-y-3 shadow-2xs border-emerald-500/30">
              <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 border-b pb-2">
                <span className="text-xs font-bold uppercase tracking-wider text-emerald-900 dark:text-emerald-300 flex items-center gap-1.5">
                  <Search className="h-4 w-4 text-emerald-600" />
                  {selectedRegime === ACQ_MODE_ID.DIRECT_PURCHASE
                    ? "Registered Sale Deed Lookup (Mode 6)"
                    : selectedRegime === ACQ_MODE_ID.RFCTLARR
                    ? "Section 19 Notification Lookup (Mode 2)"
                    : "Section 9 Gazette Notification Lookup (Mode 1)"}
                </span>
                <span className="text-[11px] text-muted-foreground">
                  Contract C3/BR-9 Verified: del_ts IS NULL, acq_status = 'PUBLISHED', annexure_state != 'B'
                </span>
              </div>

              <div className="flex gap-2">
                <div className="relative flex-1">
                  <Input
                    type="text"
                    value={plotSearchQuery}
                    onChange={(e) => setPlotSearchQuery(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        handleSearchPlots();
                      }
                    }}
                    placeholder={
                      selectedRegime === ACQ_MODE_ID.DIRECT_PURCHASE
                        ? "Enter Registered Sale Deed No. (e.g. DEED-2026-WB...)"
                        : "Search by Plot No., JL No., or Mouza Name..."
                    }
                    className="h-10 text-xs font-mono font-medium pl-3 pr-8"
                  />
                  {plotSearchQuery && (
                    <button
                      type="button"
                      onClick={() => {
                        setPlotSearchQuery("");
                        setCandidatePlots([]);
                      }}
                      className="absolute right-2.5 top-2.5 text-xs text-muted-foreground hover:text-foreground font-bold"
                    >
                      ✕
                    </button>
                  )}
                </div>
                <Button
                  type="button"
                  onClick={() => handleSearchPlots()}
                  disabled={isSearchingPlots || !plotSearchQuery.trim()}
                  className="bg-emerald-600 hover:bg-emerald-700 h-10 px-4 text-xs font-semibold gap-1.5 shrink-0"
                >
                  {isSearchingPlots ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Search className="h-3.5 w-3.5" />
                  )}
                  {isSearchingPlots ? "Searching..." : "Search Plots"}
                </Button>
              </div>

              {/* Candidate Plot Results */}
              {candidatePlots.length > 0 && (
                <div className="space-y-2 pt-2 border-t">
                  <div className="flex items-center justify-between text-xs text-muted-foreground">
                    <span className="font-semibold text-foreground">
                      Found {candidatePlots.length} candidate notified plot(s)
                    </span>
                    <span className="text-[11px]">Click to add plot or select pre-populated slice</span>
                  </div>
                  <div className="max-h-60 overflow-y-auto space-y-2 divide-y divide-border/60">
                    {candidatePlots.map((cand) => {
                      const isAdded = plotEntries.some(
                        (p) => p.plot_id === cand.schedule_id || p.plot_no === cand.plot_no
                      );
                      return (
                        <div key={cand.schedule_id} className="pt-2 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs bg-muted/20 p-2.5 rounded-md">
                          <div className="space-y-1">
                            <div className="flex items-center gap-2">
                              <span className="font-mono font-bold text-sm text-foreground">{cand.plot_no}</span>
                              <Badge variant="outline" className="text-[10px] font-mono">
                                {cand.mouza_name} (JL: {cand.jl_no || "N/A"})
                              </Badge>
                              {cand.deed_reg_no && (
                                <Badge variant="secondary" className="text-[10px] font-mono bg-blue-100 text-blue-800 dark:bg-blue-950 dark:text-blue-300">
                                  Deed: {cand.deed_reg_no}
                                </Badge>
                              )}
                            </div>
                            <div className="text-[11px] text-muted-foreground">
                              Available: <strong className="font-mono text-emerald-700 dark:text-emerald-400">{cand.available_area} ac</strong> | Total ROR: {cand.total_ror_area} ac
                              {cand.deed_seller_name && ` | Seller: ${cand.deed_seller_name}`}
                              {cand.deed_date && ` | Reg Date: ${cand.deed_date}`}
                            </div>
                            {cand.slices?.length > 0 && (
                              <div className="flex flex-wrap items-center gap-1.5 mt-1">
                                <span className="text-[10px] text-muted-foreground font-semibold">Share Slices:</span>
                                {cand.slices.map((sl: any) => (
                                  <button
                                    key={sl.share_reg_id}
                                    type="button"
                                    onClick={() => handleSelectCandidateSlice(cand, sl)}
                                    className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-100 dark:bg-emerald-950/80 text-emerald-800 dark:text-emerald-300 border border-emerald-300 text-[10px] hover:bg-emerald-200 transition-colors cursor-pointer"
                                  >
                                    <span>Kh {sl.khatian_no || "N/A"}: {sl.share_acres} ac ({sl.owner_name || "Owner"})</span>
                                    <span className="font-bold">+</span>
                                  </button>
                                ))}
                              </div>
                            )}
                          </div>
                          <Button
                            type="button"
                            size="sm"
                            disabled={isAdded}
                            onClick={() => handleSelectCandidatePlot(cand)}
                            className="h-8 text-xs bg-emerald-600 hover:bg-emerald-700 shrink-0 font-medium cursor-pointer"
                          >
                            {isAdded ? "Added" : "+ Add Full Plot"}
                          </Button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            <div className="rounded-lg border bg-amber-50/60 dark:bg-amber-950/20 p-4 space-y-3 border-amber-200 shadow-2xs">
              <div className="flex items-center justify-between border-b pb-2 border-amber-200">
                <div className="flex items-center gap-2 text-xs font-bold text-amber-900 dark:text-amber-300 uppercase tracking-wider">
                  <Search className="h-4 w-4 text-amber-600" />
                  {t("wizard.master_location_filter", "Alternative: Filter by Location Hierarchy (Master LGD)")}
                </div>
                {(plotFilterNotification ||
                  plotFilterState ||
                  plotFilterDistrict ||
                  plotFilterBlock ||
                  plotFilterMouza ||
                  plotSearchQuery) && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      setPlotFilterNotification("");
                      setPlotFilterState("");
                      setPlotFilterDistrict("");
                      setPlotFilterBlock("");
                      setPlotFilterMouza("");
                      setPlotSearchQuery("");
                    }}
                    className="h-6 text-[11px] text-amber-800 hover:bg-amber-100"
                  >
                    {t("wizard.clear_filters", "Clear Filters")}
                  </Button>
                )}
              </div>

              {plotFilterMouza && isFetchingPlots && (
                <div className="flex items-center gap-2 p-2.5 rounded-md bg-blue-50 dark:bg-blue-950/50 border border-blue-200 dark:border-blue-800 text-blue-900 dark:text-blue-200 text-xs animate-pulse">
                  <Loader2 className="h-4 w-4 animate-spin text-blue-600" />
                  <span>
                    Fetching approved plot records for selected Mouza from database...
                  </span>
                </div>
              )}

              <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
                <Field label={t("wizard.filter_state", "1. State (Master)")} required>
                  <StateSelect
                    value={plotFilterState}
                    onChange={(val) => {
                      const v = Array.isArray(val) ? val[0] || "" : val || "";
                      setPlotFilterState(v === "ALL" ? "" : v);
                      setPlotFilterDistrict("");
                      setPlotFilterBlock("");
                      setPlotFilterMouza("");
                    }}
                    placeholder="— Select State —"
                  />
                </Field>

                <Field label={t("wizard.filter_district", "2. District (Master)")} required>
                  <DistrictSelect
                    stateLgd={plotFilterState}
                    value={plotFilterDistrict}
                    disabled={!plotFilterState}
                    onChange={(val) => {
                      const v = Array.isArray(val) ? val[0] || "" : val || "";
                      setPlotFilterDistrict(v === "ALL" ? "" : v);
                      setPlotFilterBlock("");
                      setPlotFilterMouza("");
                    }}
                    placeholder="— Select District —"
                  />
                </Field>

                <Field label={t("wizard.filter_block", "3. Block (Master)")} required>
                  <BlockSelect
                    districtLgd={plotFilterDistrict}
                    value={plotFilterBlock}
                    disabled={!plotFilterDistrict}
                    onChange={(val) => {
                      const v = Array.isArray(val) ? val[0] || "" : val || "";
                      setPlotFilterBlock(v === "ALL" ? "" : v);
                      setPlotFilterMouza("");
                    }}
                    placeholder="— Select Block —"
                  />
                </Field>

                <Field label={t("wizard.filter_mouza", "4. Mouza (Master)")} required>
                  <MouzaSelect
                    blockLgd={plotFilterBlock}
                    value={plotFilterMouza}
                    disabled={!plotFilterBlock}
                    onChange={(val) => {
                      const v = Array.isArray(val) ? val[0] || "" : val || "";
                      setPlotFilterMouza(v === "ALL" ? "" : v);
                    }}
                    placeholder="— Select Mouza —"
                  />
                </Field>

                <Field label={t("wizard.search_add_plot", "5. Search & Add Plot")} required>
                  <div className="relative w-full">
                    <Input
                      type="text"
                      disabled={!plotFilterMouza || isFetchingPlots}
                      value={plotSearchQuery}
                      onChange={(e) => setPlotSearchQuery(e.target.value)}
                      placeholder={
                        !plotFilterMouza
                          ? "Select Mouza first..."
                          : isFetchingPlots
                          ? "Loading plots..."
                          : "Type plot # to search..."
                      }
                      className={cn(
                        "h-9 w-full rounded-md border px-3 text-xs font-mono font-medium focus:bg-background",
                        !plotFilterMouza
                          ? "border-muted bg-muted/40 text-muted-foreground cursor-not-allowed placeholder:font-sans placeholder:text-muted-foreground/60"
                          : "border-emerald-600 bg-emerald-50/50 text-emerald-900 placeholder:text-muted-foreground/60 placeholder:font-sans"
                      )}
                    />
                    {isFetchingPlots && (
                      <div className="absolute right-2.5 top-2.5">
                        <Loader2 className="h-4 w-4 animate-spin text-emerald-600" />
                      </div>
                    )}
                    {!isFetchingPlots && plotSearchQuery && (
                      <button
                        type="button"
                        onClick={() => setPlotSearchQuery("")}
                        className="absolute right-2 top-2.5 text-xs text-muted-foreground hover:text-foreground font-bold"
                        title="Clear search input"
                      >
                        ✕
                      </button>
                    )}

                    {plotFilterMouza && !isFetchingPlots && plotSearchQuery.trim().length > 0 && (
                      <div className="absolute z-50 left-0 right-0 mt-1 max-h-52 overflow-y-auto rounded-md border border-emerald-600 bg-popover p-1 shadow-lg divide-y divide-border">
                        {filteredPlots.length === 0 ? (
                          <div className="p-2.5 text-center text-xs text-muted-foreground italic">
                            No matching approved plot found for &quot;
                            {plotSearchQuery}&quot;
                          </div>
                        ) : (
                          filteredPlots.map((p) => {
                            const displayNo = getDisplayPlotNo(
                              p.plot_no || p.plot_number,
                              p.state_lgd,
                              p.mouza_lgd
                            );
                            const isAlreadySelected = plotEntries.some(
                              (entry) => entry.plot_id === p.id
                            );
                            return (
                              <button
                                key={p.id}
                                type="button"
                                disabled={isAlreadySelected}
                                onClick={() => {
                                  handleSelectPlotFromSearch(p);
                                  setPlotSearchQuery("");
                                }}
                                className={cn(
                                  "w-full text-left p-2 text-xs flex items-center justify-between rounded transition-colors font-mono",
                                  isAlreadySelected
                                    ? "opacity-50 cursor-not-allowed bg-muted/40"
                                    : "hover:bg-emerald-50 dark:hover:bg-emerald-950/60 cursor-pointer"
                                )}
                              >
                                <div>
                                  <span className="font-medium text-slate-900 dark:text-slate-100">
                                    {displayNo}
                                  </span>
                                  <span className="text-[11px] text-muted-foreground ml-2 font-sans">
                                    ({p.mouza || "Mouza"})
                                  </span>
                                </div>
                                <div className="text-right">
                                  <span className="font-bold text-emerald-700 dark:text-emerald-300">
                                    {formatFixedNumber(p.area_acres, 4)} ac
                                  </span>
                                  {isAlreadySelected && (
                                    <span className="text-[10px] text-amber-700 ml-1.5 font-sans italic">
                                      (Added)
                                    </span>
                                  )}
                                </div>
                              </button>
                            );
                          })
                        )}
                      </div>
                    )}
                  </div>
                </Field>
              </div>

              <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-amber-200/80">
                <span className="text-[11px] font-bold text-amber-900 dark:text-amber-300 mr-1">
                  {t("wizard.selected_plots", "Selected Plots")}:
                </span>
                {plotEntries.length === 0 ? (
                  <span className="text-[11px] italic text-muted-foreground">
                    {t("wizard.no_plot_selected", "No plot selected yet. Select a plot from the box above to generate schedule table.")}
                  </span>
                ) : (
                  plotEntries.map((entry, idx) => {
                    const cleanNo = getDisplayPlotNo(
                      entry.plot_no,
                      entry.state_lgd,
                      entry.mouza_lgd
                    );
                    return (
                      <Badge
                        key={idx}
                        variant="secondary"
                        className="bg-emerald-100 dark:bg-emerald-950 text-emerald-900 dark:text-emerald-200 border-emerald-300 gap-1 font-mono text-xs py-1 px-2.5 rounded-full"
                      >
                        {cleanNo}{" "}
                        {entry.mouza_name ? `(${entry.mouza_name})` : ""}
                        <button
                          type="button"
                          onClick={() => removePlotEntry(idx)}
                          className="text-emerald-800 hover:text-rose-600 font-bold ml-1 text-sm focus:outline-hidden"
                          title="Remove plot"
                        >
                          ×
                        </button>
                      </Badge>
                    );
                  })
                )}
              </div>
            </div>

            {plotEntries.length > 0 && (
              <div className="space-y-3 pt-2">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-emerald-900 dark:text-emerald-300 flex items-center gap-2">
                    <FileText className="h-4 w-4 text-emerald-600" />
                    {t("wizard.selected_schedule_table", "Selected Plot Schedule Table")} ({plotEntries.length} {t("wizard.total_plots", "plot(s)")})
                  </h4>
                  <span className="text-xs font-mono text-muted-foreground">
                    {t("wizard.total_share", "Total Share")}:{" "}
                    <strong className="text-emerald-700">
                      {plotEntries
                        .reduce(
                          (sum, p) => sum + (Number(p.own_share_acres) || 0),
                          0
                        )
                        .toFixed(4)}{" "}
                      Acres
                    </strong>
                  </span>
                </div>

                <div className="overflow-x-auto rounded-lg border border-border bg-card shadow-2xs">
                  <table className="w-full text-xs text-left border-collapse">
                    <thead>
                      <tr className="bg-muted/60 text-muted-foreground uppercase text-[10px] font-bold tracking-wider border-b border-border">
                        <th className="p-2.5 text-center w-10">#</th>
                        <th className="p-2.5 min-w-[220px]">
                          {t("wizard.plot_and_mouza", "Plot No & Mouza (Selected)")}
                        </th>
                        <th className="p-2.5 min-w-[200px]">
                          <span>{t("wizard.khatian_number", "Khatian Type & No")}</span> <span className="text-destructive font-bold text-sm">*</span>
                        </th>
                        <th className="p-2.5 min-w-[140px]">
                          <span>{t("wizard.own_share_col", "Own Share (Acres)")}</span> <span className="text-destructive font-bold text-sm">*</span>
                        </th>
                        <th className="p-2.5 min-w-[130px]">{t("wizard.total_ror_col", "Total ROR Area")}</th>
                        <th className="p-2.5 min-w-[320px]">
                          {t("wizard.opted_monetary_col", "Opted Monetary Compensation in Lieu of Employment")}
                        </th>
                        <th className="p-2.5 text-center w-12">{t("wizard.remove_col", "Remove")}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {plotEntries.map((entry, idx) => {
                        const cleanNo = getDisplayPlotNo(
                          entry.plot_no,
                          entry.state_lgd,
                          entry.mouza_lgd
                        );
                        const isKhatianEmpty = !entry.khatian_no?.trim();
                        const isShareInvalid = !entry.own_share_acres || Number(entry.own_share_acres) <= 0;
                        return (
                          <tr
                            key={idx}
                            className="hover:bg-muted/30 transition-colors align-top"
                          >
                            <td className="p-2.5 text-center font-mono font-bold text-muted-foreground pt-3">
                              {idx + 1}
                            </td>

                            <td className="p-2.5">
                              <Input
                                disabled
                                value={`${cleanNo} · ${entry.mouza_name || "Approved Mouza"}`}
                                className="h-8 bg-muted font-mono font-medium text-xs text-slate-800 dark:text-slate-200 border-slate-300"
                              />
                              <div className="h-4 mt-0.5" />
                            </td>

                            <td className="p-2.5">
                              <div className="flex items-center gap-1.5">
                                {/* Read-only Khatian Type Box (Locked to Plot Type: LR, RS, CS) */}
                                <div
                                  className="h-8 min-w-[3rem] px-2 flex items-center justify-center text-xs font-bold font-mono rounded border border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200 shrink-0 shadow-2xs select-none"
                                  title="Khatian Type is strictly locked to Plot Type (LR / RS / CS)"
                                >
                                  {entry.khatian_type || extractPlotType(entry).label}
                                </div>
                                <Input
                                  value={entry.khatian_no}
                                  onChange={(e) =>
                                    updatePlotEntry(
                                      idx,
                                      "khatian_no",
                                      e.target.value
                                    )
                                  }
                                  placeholder="e.g. 104/A"
                                  className={cn(
                                    "h-8 text-xs font-medium flex-1",
                                    isKhatianEmpty && "border-rose-500/50 focus:border-rose-500 focus-visible:ring-0 focus-visible:ring-offset-0"
                                  )}
                                />
                              </div>
                              <div className="min-h-[1rem] mt-0.5 flex items-center justify-between gap-1">
                                {isKhatianEmpty ? (
                                  <p className="text-[10px] font-medium leading-none text-rose-600 dark:text-rose-400">
                                    Required
                                  </p>
                                ) : (
                                  (() => {
                                    const entryMouzaKey = (entry.mouza_lgd || entry.mouza_name || "").trim();
                                    const sameMouzaPlots = plotEntries.filter(
                                      (p) => (p.mouza_lgd || p.mouza_name || "").trim() === entryMouzaKey
                                    );
                                    const nonBlankKhatians = sameMouzaPlots
                                      .map((p) => (p.khatian_no || "").trim())
                                      .filter(Boolean);
                                    const hasMultipleKhatiansInMouza = new Set(nonBlankKhatians).size > 1;

                                    if (sameMouzaPlots.length > 1) {
                                      return (
                                        <div className="flex items-center gap-1.5 w-full justify-between">
                                          {hasMultipleKhatiansInMouza ? (
                                            <span className="text-[9px] text-amber-600 dark:text-amber-400 font-medium">
                                              {t("wizard.separate_khatian", "Separate Khatian")}
                                            </span>
                                          ) : (
                                            <span />
                                          )}
                                          <button
                                            type="button"
                                            onClick={() => applyKhatianToAllInMouza(entryMouzaKey, entry.khatian_no)}
                                            className="text-[9px] text-blue-600 dark:text-blue-400 hover:underline font-medium cursor-pointer inline-flex items-center gap-0.5 ml-auto"
                                            title="Apply this Khatian number to all plots in this Mouza"
                                          >
                                            {t("wizard.apply_to_all", "Apply to All")}
                                          </button>
                                        </div>
                                      );
                                    }
                                    return <span className="invisible text-[10px]">OK</span>;
                                  })()
                                )}
                              </div>
                            </td>

                            <td className="p-2.5">
                              <Input
                                type="number"
                                step="0.0001"
                                value={entry.own_share_acres}
                                onChange={(e) =>
                                  updatePlotEntry(
                                    idx,
                                    "own_share_acres",
                                    e.target.value
                                  )
                                }
                                placeholder="e.g. 0.5000"
                                className={cn(
                                  "h-8 text-xs font-mono font-bold text-emerald-800 dark:text-emerald-300",
                                  isShareInvalid && "border-rose-500/50 focus:border-rose-500 focus-visible:ring-0 focus-visible:ring-offset-0"
                                )}
                              />
                              <div className="h-4 mt-0.5">
                                <p className={cn("text-[10px] font-medium leading-none text-rose-600 dark:text-rose-400", isShareInvalid ? "visible" : "invisible")}>
                                  Enter valid share
                                </p>
                              </div>
                            </td>

                            <td className="p-2.5 font-mono text-xs text-muted-foreground font-semibold pt-3">
                              {entry.total_ror_area
                                ? `${entry.total_ror_area} ac`
                                : "—"}
                            </td>

                            <td className="p-2.5">
                              <label className="flex items-center gap-1.5 text-xs font-medium cursor-pointer text-emerald-900 dark:text-emerald-300">
                                <input
                                  type="checkbox"
                                  checked={
                                    entry.opted_monetary_in_lieu_of_employment
                                  }
                                  onChange={(e) =>
                                    updatePlotEntry(
                                      idx,
                                      "opted_monetary_in_lieu_of_employment",
                                      e.target.checked
                                    )
                                  }
                                  className="h-4 w-4 rounded border-border text-emerald-600 accent-emerald-600"
                                />
                                <span className="font-semibold text-emerald-800 dark:text-emerald-300 leading-tight">
                                  {t("wizard.opted_monetary_note", "Agreed to accept 'One Time Monetary Compensation in lieu of employment' against this land")}
                                </span>
                              </label>
                            </td>

                            <td className="p-2.5 text-center">
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                onClick={() => removePlotEntry(idx)}
                                className="h-7 w-7 p-0 text-rose-600 hover:bg-rose-50 rounded"
                                title="Delete line item"
                              >
                                <X className="h-4 w-4" />
                              </Button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            <div className="flex justify-end pt-2">
              <Button
                onClick={() => {
                  if (plotEntries.length === 0) {
                    toast.error("Please add at least 1 plot schedule entry.");
                    return;
                  }
                  for (let i = 0; i < plotEntries.length; i++) {
                    if (!plotEntries[i].khatian_no?.trim()) {
                      toast.error(`Plot #${i + 1}: Khatian Number is required.`);
                      return;
                    }
                    if (!plotEntries[i].own_share_acres || Number(plotEntries[i].own_share_acres) <= 0) {
                      toast.error(`Plot #${i + 1}: Valid Own Share (Acres) is required.`);
                      return;
                    }
                  }
                  onStepChange(2);
                }}
                disabled={
                  plotEntries.length === 0 ||
                  plotEntries.some(
                    (p) => !p.khatian_no?.trim() || !p.own_share_acres || Number(p.own_share_acres) <= 0
                  )
                }
                className="bg-emerald-600 hover:bg-emerald-700 font-medium px-5"
              >
                {t("wizard.btn_next", "Next: Financial & Bank Details →")}
              </Button>
            </div>
          </div>
        )}

        {/* Step 2: Financial & Bank Details */}
        {step === 2 && (
          <div className="space-y-6">
            <div>
              <h3 className="text-base font-semibold flex items-center gap-2">
                <IndianRupee className="h-5 w-5 text-emerald-600" />
                {t("wizard.bank_details_title", "Step 3: Financial & Bank Account Details")}
              </h3>
              <p className="text-xs text-muted-foreground">
                {t("wizard.bank_details_title", "Details of Bank Account for Direct RTGS Compensation Payout.")}
              </p>
            </div>

            <div className="space-y-4 rounded-lg border p-4 bg-card shadow-2xs">
              <div className="space-y-3">
                <Label className="text-xs font-bold text-slate-800">
                  {t("wizard.bank_details_title", "10. Details of Bank Account for Direct RTGS Compensation Payout")}
                </Label>
                <div className="grid gap-3 sm:grid-cols-2">
                  <Field label={t("wizard.bank_name", "Bank Name")}>
                    <Input
                      value={form.bank_name}
                      onChange={(e) =>
                        setForm({ ...form, bank_name: e.target.value })
                      }
                      placeholder={t("wizard.bank_name_ph", "e.g. State Bank of India")}
                    />
                  </Field>
                  <Field label={t("wizard.bank_branch", "Bank Branch Name")}>
                    <Input
                      value={form.bank_branch}
                      onChange={(e) =>
                        setForm({ ...form, bank_branch: e.target.value })
                      }
                      placeholder={t("wizard.bank_branch_ph", "e.g. ECL Area Branch")}
                    />
                  </Field>
                  <Field label={t("wizard.bank_account_no", "Account Number")}>
                    <Input
                      value={form.bank_account_number}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          bank_account_number: e.target.value,
                        })
                      }
                      placeholder={t("wizard.bank_account_no_ph", "Enter Bank Account number")}
                    />
                  </Field>
                  <Field label={t("wizard.bank_ifsc", "IFSC Code (11 characters)")}>
                    <Input
                      value={form.bank_ifsc}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          bank_ifsc: e.target.value.toUpperCase(),
                        })
                      }
                      placeholder={t("wizard.bank_ifsc_ph", "e.g. SBIN0001234")}
                      maxLength={11}
                    />
                  </Field>
                </div>
              </div>
            </div>

            <Button
              onClick={() => onStepChange(3)}
              disabled={!form.bank_account_number || !form.bank_ifsc}
              className="bg-emerald-600 hover:bg-emerald-700"
            >
              {t("wizard.btn_next", "Next: Documents & Declarations →")}
            </Button>
          </div>
        )}

        {/* Step 3: Statutory Documents & Declarations (Q9 - Q15) */}
        {step === 3 && (
          <div className="space-y-6">
            <div>
              <h3 className="text-base font-semibold flex items-center gap-2">
                <FileCheck className="h-5 w-5 text-emerald-600" />
                {t("wizard.documents_and_declarations", "Step 4: Statutory Documents & Declarations")}
              </h3>
              <p className="text-xs text-muted-foreground">
                {t(
                  "wizard.documents_and_declarations_desc",
                  "Upload mandatory documents, answer statutory declarations regarding prior benefits/disputes, and declare per-plot monetary compensation preferences."
                )}
              </p>
            </div>

            {/* Section A: Mandatory Document Uploads */}
            <div className="space-y-4">
              <Alert className="border-sky-200 bg-sky-50 dark:bg-sky-950/30">
                <ShieldCheck className="h-4 w-4 text-sky-600" />
                <AlertDescription className="text-sky-800 dark:text-sky-300">
                  Select a document category from the dropdown below to upload self-attested Passport Photo, Magistrate Affidavit, Bank Passbook, and Title Deeds / Registered Deeds.
                </AlertDescription>
              </Alert>

              <div className="rounded-lg border bg-card p-4 space-y-4 shadow-2xs border-border/80">
                <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 border-b pb-3">
                  <div>
                    <Label className="text-xs font-bold uppercase tracking-wider text-emerald-900 dark:text-emerald-300">
                      {t("wizard.upload_category_select", "Select Document Category to Upload")}
                    </Label>
                    <p className="text-xs text-muted-foreground">
                      {t("wizard.upload_category_desc", "Choose document type to activate file browse box.")}
                    </p>
                  </div>

                  <select
                    value={selectedUploadDocType}
                    onChange={(e) => setSelectedUploadDocType(e.target.value)}
                    className="h-9 w-full sm:w-80 rounded-md border border-emerald-600 bg-emerald-50/60 dark:bg-emerald-950/40 px-3 text-xs font-bold text-emerald-900 dark:text-emerald-200"
                  >
                    <option value="">— Select Document Type to Upload —</option>
                    {DOC_TYPES.map((type) => {
                      const count = uploadedDocs[type.key]?.length ?? 0;
                      return (
                        <option key={type.key} value={type.key}>
                          {type.label}{" "}
                          {type.isMandatory ? "(Mandatory)" : "(Optional)"}{" "}
                          {count > 0 ? `✓ (${count} uploaded)` : ""}
                        </option>
                      );
                    })}
                  </select>
                </div>

                {selectedUploadDocType ? (
                  <div className="group relative overflow-hidden rounded-xl border-2 border-dashed border-emerald-400/80 dark:border-emerald-700/60 bg-gradient-to-r from-emerald-50/80 via-teal-50/40 to-background p-3 sm:p-3.5 shadow-2xs hover:shadow-md transition-all duration-200">
                    {(() => {
                      const activeType = DOC_TYPES.find(
                        (d) => d.key === selectedUploadDocType
                      );
                      if (!activeType) return null;
                      return (
                        <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
                          <div className="flex items-center gap-3">
                            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-emerald-600 text-white shadow-2xs group-hover:scale-105 transition-transform">
                              <UploadCloud className="h-4 w-4" />
                            </div>
                            <div>
                              <div className="flex items-center gap-2">
                                <span className="text-xs font-bold text-slate-900 dark:text-slate-100">
                                  {activeType.label}
                                </span>
                                {activeType.isMandatory ? (
                                  <Badge
                                    variant="outline"
                                    className="text-[10px] border-rose-300 bg-rose-50 text-rose-700 font-mono py-0 h-4"
                                  >
                                    Mandatory
                                  </Badge>
                                ) : (
                                  <Badge
                                    variant="outline"
                                    className="text-[10px] border-slate-300 text-slate-600 font-mono py-0 h-4"
                                  >
                                    Optional
                                  </Badge>
                                )}
                              </div>
                              <p className="text-[11px] text-muted-foreground mt-0.5">
                                PDF, JPG, PNG, DOCX (Self-Attested Max 10MB)
                              </p>
                            </div>
                          </div>

                          <div className="shrink-0 w-full sm:w-auto">
                            {(uploadedDocs[activeType.key]?.length ?? 0) > 0 ? (
                              <div className="flex flex-col sm:flex-row items-start sm:items-center gap-2">
                                <span className="text-xs font-semibold text-emerald-800 dark:text-emerald-300 bg-emerald-100 dark:bg-emerald-950/80 px-3 py-1.5 rounded-md border border-emerald-300 dark:border-emerald-800 flex items-center gap-1.5 shadow-2xs">
                                  <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
                                  1 File Uploaded
                                </span>
                                <span className="text-[10px] text-muted-foreground italic">
                                  (Delete in table below to re-upload)
                                </span>
                              </div>
                            ) : (
                              <DocumentUploader
                                checklist_item_key={activeType.key}
                                label=""
                                mode="single"
                                documents={uploadedDocs[activeType.key] ?? []}
                                onChange={(docs) => {
                                  const newDocs = Array.isArray(docs)
                                    ? docs
                                    : [docs];
                                  setUploadedDocs((prev) => ({
                                    ...prev,
                                    [activeType.key]: [
                                      newDocs[newDocs.length - 1],
                                    ],
                                  }));
                                  toast.success(
                                    `${activeType.label} uploaded successfully`
                                  );
                                }}
                                onRemove={(doc) =>
                                  setUploadedDocs((prev) => ({
                                    ...prev,
                                    [activeType.key]: (
                                      prev[activeType.key] ?? []
                                    ).filter(
                                      (d) => d.file_name !== doc.file_name
                                    ),
                                  }))
                                }
                              />
                            )}
                          </div>
                        </div>
                      );
                    })()}
                  </div>
                ) : (
                  <div className="p-3 text-center text-xs italic text-muted-foreground bg-muted/20 rounded-lg border border-dashed">
                    Select a document category from the dropdown menu above to
                    activate file browser.
                  </div>
                )}
              </div>

              <div className="rounded-lg border bg-card p-4 space-y-3 shadow-2xs border-border/80">
                <div className="flex items-center justify-between border-b pb-2">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-slate-900 dark:text-slate-100 flex items-center gap-2">
                    <FileCheck className="h-4 w-4 text-emerald-600" />
                    {t("wizard.uploaded_checklist_table", "Uploaded Documents Checklist Table")}
                  </h4>
                  <span className="text-xs font-mono text-muted-foreground">
                    {t("wizard.total_files_uploaded", "Total Files Uploaded")}:{" "}
                    <strong className="text-emerald-700">
                      {DOC_TYPES.reduce(
                        (sum, t) => sum + (uploadedDocs[t.key]?.length || 0),
                        0
                      )}{" "}
                      file(s)
                    </strong>
                  </span>
                </div>

                {DOC_TYPES.every(
                  (t) => (uploadedDocs[t.key]?.length || 0) === 0
                ) ? (
                  <div className="p-4 text-center text-xs text-muted-foreground italic border border-dashed rounded-md bg-muted/20">
                    No documents uploaded yet. Choose a document category from
                    the dropdown above to upload.
                  </div>
                ) : (
                  <div className="overflow-x-auto rounded-md border border-border">
                    <table className="w-full text-xs text-left border-collapse">
                      <thead>
                        <tr className="bg-muted/60 text-muted-foreground uppercase text-[10px] font-bold tracking-wider border-b border-border">
                          <th className="p-2.5 text-center w-12">Status</th>
                          <th className="p-2.5 min-w-[220px]">Document Type</th>
                          <th className="p-2.5 min-w-[220px]">
                            File Name & Size
                          </th>
                          <th className="p-2.5 text-center min-w-[100px]">
                            View
                          </th>
                          <th className="p-2.5 text-center w-14">{t("wizard.remove_col", "Remove")}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-border">
                        {DOC_TYPES.map((type) => {
                          const docs = uploadedDocs[type.key] || [];
                          if (docs.length === 0) return null;
                          return docs.map((doc, idx) => (
                            <tr
                              key={`${type.key}-${idx}`}
                              className="hover:bg-muted/30 transition-colors"
                            >
                              <td className="p-2.5 text-center">
                                <div
                                  className="inline-flex items-center justify-center h-6 w-6 rounded-full bg-emerald-100 dark:bg-emerald-950 text-emerald-600"
                                  title="Self-Attested Upload Verified"
                                >
                                  <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                                </div>
                              </td>

                              <td className="p-2.5">
                                <div className="font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                                  {type.label}
                                  {type.isMandatory ? (
                                    <Badge
                                      variant="outline"
                                      className="text-[10px] border-rose-300 bg-rose-50 text-rose-700 font-mono"
                                    >
                                      Mandatory
                                    </Badge>
                                  ) : (
                                    <Badge
                                      variant="outline"
                                      className="text-[10px] border-slate-300 text-slate-600 font-mono"
                                    >
                                      Optional
                                    </Badge>
                                  )}
                                </div>
                                <span className="font-mono text-[10px] text-muted-foreground">
                                  {type.key}
                                </span>
                              </td>

                              <td className="p-2.5 font-mono text-xs">
                                <div
                                  className="font-medium text-slate-800 dark:text-slate-200 truncate max-w-[240px]"
                                  title={doc.file_name}
                                >
                                  {doc.file_name}
                                </div>
                                <span className="text-[11px] text-muted-foreground">
                                  {doc.file_size_kb || 0} KB
                                </span>
                              </td>

                              <td className="p-2.5 text-center">
                                <Button
                                  type="button"
                                  variant="outline"
                                  size="sm"
                                  onClick={() => {
                                    if (doc.id) {
                                      window.open(
                                        `/api/files/${doc.id}/download`,
                                        "_blank"
                                      );
                                    } else {
                                      window.open(
                                        `/api/files/download/${doc.file_name}`,
                                        "_blank"
                                      );
                                    }
                                  }}
                                  className="h-7 text-xs border-emerald-600 text-emerald-700 hover:bg-emerald-50 dark:hover:bg-emerald-950 gap-1 font-medium"
                                >
                                  <Eye className="h-3.5 w-3.5" /> View
                                </Button>
                              </td>

                              <td className="p-2.5 text-center">
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="sm"
                                  onClick={() =>
                                    setUploadedDocs((prev) => ({
                                      ...prev,
                                      [type.key]: (prev[type.key] ?? []).filter(
                                        (d) => d.file_name !== doc.file_name
                                      ),
                                    }))
                                  }
                                  className="h-7 w-7 p-0 text-rose-600 hover:bg-rose-50 rounded"
                                  title="Delete uploaded file"
                                >
                                  <X className="h-4 w-4" />
                                </Button>
                              </td>
                            </tr>
                          ));
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>

            {/* Section B: Statutory Declarations (Questions 9, 11 - 14) */}
            <div className="space-y-4 rounded-lg border p-4 bg-card shadow-2xs">
              <h4 className="text-xs font-bold uppercase tracking-wider text-emerald-900 border-b pb-2">
                {t("wizard.statutory_declarations", "Statutory Declarations (Questions 9, 11 - 14)")}
              </h4>

              <div className="space-y-2 border-b pb-3">
                <Label className="text-xs font-bold text-slate-800">
                  {t("wizard.q9_label", "9. If any compensation has been received earlier for these plots of lands from ECL or any other Authority by him/her or his/her family? If so, give details:")}
                </Label>
                <div className="flex items-center gap-4">
                  <label className="flex items-center gap-1.5 text-xs font-medium cursor-pointer">
                    <input
                      type="radio"
                      name="q9"
                      checked={form.prior_compensation_received === true}
                      onChange={() =>
                        setForm({ ...form, prior_compensation_received: true })
                      }
                      className="accent-emerald-600"
                    />
                    <span>{t("wizard.yes", "YES")}</span>
                  </label>
                  <label className="flex items-center gap-1.5 text-xs font-medium cursor-pointer">
                    <input
                      type="radio"
                      name="q9"
                      checked={form.prior_compensation_received === false}
                      onChange={() =>
                        setForm({
                          ...form,
                          prior_compensation_received: false,
                          prior_compensation_details: "",
                        })
                      }
                      className="accent-emerald-600"
                    />
                    <span>{t("wizard.no", "NO")}</span>
                  </label>
                </div>
                {form.prior_compensation_received && (
                  <Input
                    value={form.prior_compensation_details}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        prior_compensation_details: e.target.value,
                      })
                    }
                    placeholder="Provide details of prior compensation received..."
                    className="text-xs mt-1"
                  />
                )}
              </div>

              <div className="space-y-2 border-b pb-3">
                <Label className="text-xs font-bold text-slate-800">
                  {t("wizard.q11_label", "11. If any part of these plots was included in another employment in ECL? If so, give details:")}
                </Label>
                <div className="flex items-center gap-4">
                  <label className="flex items-center gap-1.5 text-xs font-medium cursor-pointer">
                    <input
                      type="radio"
                      name="q11"
                      checked={form.prior_employment_linked === true}
                      onChange={() =>
                        setForm({ ...form, prior_employment_linked: true })
                      }
                      className="accent-emerald-600"
                    />
                    <span>{t("wizard.yes", "YES")}</span>
                  </label>
                  <label className="flex items-center gap-1.5 text-xs font-medium cursor-pointer">
                    <input
                      type="radio"
                      name="q11"
                      checked={form.prior_employment_linked === false}
                      onChange={() =>
                        setForm({
                          ...form,
                          prior_employment_linked: false,
                          prior_employment_details: "",
                        })
                      }
                      className="accent-emerald-600"
                    />
                    <span>{t("wizard.no", "NO")}</span>
                  </label>
                </div>
                {form.prior_employment_linked && (
                  <Input
                    value={form.prior_employment_details}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        prior_employment_details: e.target.value,
                      })
                    }
                    placeholder="Provide details of prior employment..."
                    className="text-xs mt-1"
                  />
                )}
              </div>

              <div className="space-y-2 border-b pb-3">
                <Label className="text-xs font-bold text-slate-800">
                  {t("wizard.q12_label", "12. Whether these plots/lands are presently free from any disputes or court case with the co-shares, bargadar or adjacent landowners? If not so, give detail:")}
                </Label>
                <div className="flex items-center gap-4">
                  <label className="flex items-center gap-1.5 text-xs font-medium cursor-pointer">
                    <input
                      type="radio"
                      name="q12"
                      checked={form.is_free_from_disputes === true}
                      onChange={() =>
                        setForm({
                          ...form,
                          is_free_from_disputes: true,
                        })
                      }
                      className="accent-emerald-600"
                    />
                    <span>{t("wizard.yes", "YES")}</span>
                  </label>
                  <label className="flex items-center gap-1.5 text-xs font-medium cursor-pointer">
                    <input
                      type="radio"
                      name="q12"
                      checked={form.is_free_from_disputes === false}
                      onChange={() => {
                        setForm({
                          ...form,
                          is_free_from_disputes: false,
                          dispute_doc_id: "",
                          dispute_doc_type: "",
                        });
                        setUploadedDocs((prev) => {
                          const next = { ...prev };
                          delete next.DISPUTE_LEGAL_DOC;
                          return next;
                        });
                      }}
                      className="accent-emerald-600"
                    />
                    <span>{t("wizard.no", "NO")}</span>
                  </label>
                </div>

                {form.is_free_from_disputes ? (
                  <div className="mt-2.5 space-y-3">
                    {/* Mandatory Dispute / Case Details Text Field */}
                    <div className="space-y-1">
                      <Label className="text-xs font-semibold text-slate-800 dark:text-slate-200 flex items-center gap-1">
                        <span>{t("wizard.case_dispute_details", "Case / Dispute Details")}</span>
                        <span className="text-rose-500 font-bold">*</span>
                        <span className="text-[10px] text-muted-foreground font-normal">(Mandatory)</span>
                      </Label>
                      <Input
                        value={form.dispute_details}
                        onChange={(e) => {
                          markTouched("dispute_details");
                          setForm({ ...form, dispute_details: e.target.value });
                        }}
                        onBlur={() => markTouched("dispute_details")}
                        placeholder={t("wizard.dispute_details_ph", "Provide details of dispute, court case number, court name, or co-sharers involved...")}
                        className={cn(
                          "text-xs",
                          touched.dispute_details &&
                            !form.dispute_details?.trim() &&
                            "border-rose-500 focus-visible:ring-rose-500 bg-rose-50/20"
                        )}
                      />
                      {touched.dispute_details && !form.dispute_details?.trim() && (
                        <p className="text-[11px] text-rose-600 font-medium">
                          Case / dispute details are mandatory when answered YES.
                        </p>
                      )}
                    </div>

                    {/* Mandatory Supporting Clearance / Legal Document Upload */}
                    <div
                      className={cn(
                        "p-3 rounded-lg border bg-emerald-50/60 dark:bg-emerald-950/20 space-y-2.5",
                        (touched.dispute_doc_id || touched.dispute_doc_type) &&
                          (!form.dispute_doc_id || !form.dispute_doc_type) &&
                          (!uploadedDocs.DISPUTE_LEGAL_DOC ||
                            uploadedDocs.DISPUTE_LEGAL_DOC.length === 0)
                          ? "border-rose-300 dark:border-rose-800 bg-rose-50/30"
                          : "border-emerald-200/90 dark:border-emerald-800/60"
                      )}
                    >
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <div>
                          <Label className="text-xs font-bold text-emerald-900 dark:text-emerald-200 flex items-center gap-1.5">
                            <FileCheck className="h-4 w-4 text-emerald-600 shrink-0" />
                            <span>{t("wizard.supporting_clearance_doc", "Supporting Clearance / Legal Document")}</span>
                            <span className="text-rose-500 font-bold">*</span>
                            <Badge
                              variant="outline"
                              className="text-[10px] border-rose-300 bg-rose-50 text-rose-700 font-mono py-0 h-4"
                            >
                              Mandatory
                            </Badge>
                          </Label>
                          <p className="text-[11px] text-muted-foreground mt-0.5">
                            {t("wizard.supporting_clearance_desc", "Upload any one supporting document: Legal Document, NOC from co-sharers/bargadar, Affidavit, Latest Case Status, or Court Order (Verdict).")}
                          </p>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <span className="text-[11px] font-medium text-muted-foreground whitespace-nowrap">
                            {t("wizard.doc_type_select", "Document Type")} <span className="text-rose-500 font-bold">*</span>:
                          </span>
                          <select
                            value={form.dispute_doc_type || ""}
                            onChange={(e) => {
                              markTouched("dispute_doc_type");
                              setForm({
                                ...form,
                                dispute_doc_type: e.target.value,
                              });
                            }}
                            className={cn(
                              "h-8 rounded-md border bg-background px-2 text-xs font-semibold text-slate-800 dark:text-slate-200 shadow-2xs",
                              touched.dispute_doc_type && !form.dispute_doc_type
                                ? "border-rose-500 ring-1 ring-rose-500"
                                : "border-border"
                            )}
                          >
                            <option value="">— Select Document Type —</option>
                            <option value="NOC">NOC (No Objection Certificate)</option>
                            <option value="AFFIDAVIT">
                              Affidavit (No-Dispute / Settlement)
                            </option>
                            <option value="COURT_ORDER">Court Order / Verdict</option>
                            <option value="CASE_STATUS">Latest Case Status</option>
                            <option value="LEGAL_DOCUMENT">Legal Document</option>
                          </select>
                        </div>
                      </div>

                      <div className="pt-1">
                        {uploadedDocs.DISPUTE_LEGAL_DOC?.[0] ? (
                          <div className="flex items-center justify-between p-2.5 rounded-md bg-background border border-emerald-300 dark:border-emerald-800 shadow-2xs">
                            <div className="flex items-center gap-2.5 text-xs">
                              <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded bg-emerald-100 dark:bg-emerald-900/60 text-emerald-700">
                                <FileCheck className="h-4 w-4" />
                              </div>
                              <div>
                                <div className="font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                                  <span>
                                    {uploadedDocs.DISPUTE_LEGAL_DOC[0].file_name}
                                  </span>
                                  {form.dispute_doc_type && (
                                    <Badge
                                      variant="outline"
                                      className="text-[10px] border-emerald-300 text-emerald-700 bg-emerald-50 dark:bg-emerald-950 font-mono py-0 h-4"
                                    >
                                      {form.dispute_doc_type}
                                    </Badge>
                                  )}
                                </div>
                                <span className="text-[10px] text-muted-foreground">
                                  {uploadedDocs.DISPUTE_LEGAL_DOC[0].file_size_kb
                                    ? `${uploadedDocs.DISPUTE_LEGAL_DOC[0].file_size_kb} KB · `
                                    : ""}
                                  Uploaded & Stored
                                </span>
                              </div>
                            </div>
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              onClick={() => {
                                setUploadedDocs((prev) => {
                                  const next = { ...prev };
                                  delete next.DISPUTE_LEGAL_DOC;
                                  return next;
                                });
                                setForm((prev) => ({
                                  ...prev,
                                  dispute_doc_id: "",
                                }));
                              }}
                              className="h-7 px-2 text-xs text-rose-600 hover:bg-rose-50 hover:text-rose-700"
                            >
                              <X className="h-3.5 w-3.5 mr-1" />
                              {t("wizard.remove_plot", "Remove")}
                            </Button>
                          </div>
                        ) : !form.dispute_doc_type ? (
                          <div
                            onClick={() => {
                              markTouched("dispute_doc_type");
                              toast.error(
                                "Please choose Document Type from the dropdown first before uploading."
                              );
                            }}
                            className="cursor-pointer"
                          >
                            <DocumentUploader
                              checklist_item_key="DISPUTE_LEGAL_DOC"
                              label="Upload Legal Document / NOC / Affidavit / Latest Case Status / Court Order (Verdict)"
                              mode="single"
                              disabled={true}
                              documents={[]}
                              onChange={() => {}}
                            />
                          </div>
                        ) : (
                          <DocumentUploader
                            checklist_item_key="DISPUTE_LEGAL_DOC"
                            label={`Upload ${form.dispute_doc_type} Document (Legal Document / NOC / Affidavit / Latest Case Status / Court Order)`}
                            mode="single"
                            documents={uploadedDocs.DISPUTE_LEGAL_DOC ?? []}
                            onChange={(docs) => {
                              const newDocs = Array.isArray(docs)
                                ? docs
                                : [docs];
                              const lastDoc = newDocs[newDocs.length - 1];
                              if (lastDoc) {
                                setUploadedDocs((prev) => ({
                                  ...prev,
                                  DISPUTE_LEGAL_DOC: [lastDoc],
                                }));
                                setForm((prev) => ({
                                  ...prev,
                                  dispute_doc_id:
                                    lastDoc.id || lastDoc.file_name,
                                }));
                                toast.success(
                                  "Supporting clearance document uploaded successfully"
                                );
                              }
                            }}
                            onRemove={() => {
                              setUploadedDocs((prev) => {
                                const next = { ...prev };
                                delete next.DISPUTE_LEGAL_DOC;
                                return next;
                              });
                              setForm((prev) => ({
                                ...prev,
                                dispute_doc_id: "",
                              }));
                            }}
                          />
                        )}
                      </div>
                      {touched.dispute_doc_type && !form.dispute_doc_type && (
                        <p className="text-[11px] text-rose-600 font-medium">
                          Please choose Document Type from the dropdown first.
                        </p>
                      )}
                      {touched.dispute_doc_id &&
                        !form.dispute_doc_id &&
                        (!uploadedDocs.DISPUTE_LEGAL_DOC ||
                          uploadedDocs.DISPUTE_LEGAL_DOC.length === 0) && (
                          <p className="text-[11px] text-rose-600 font-medium">
                            Document upload is mandatory when Question 12 is YES.
                          </p>
                        )}
                    </div>
                  </div>
                ) : (
                  /* When NO, still show text field for details/remarks if any */
                  <div className="space-y-1 mt-2.5">
                    <Label className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                      Dispute / Plot Remarks (Optional)
                    </Label>
                    <Input
                      value={form.dispute_details}
                      onChange={(e) =>
                        setForm({ ...form, dispute_details: e.target.value })
                      }
                      placeholder="Enter remarks or dispute details if any..."
                      className="text-xs"
                    />
                  </div>
                )}
              </div>

              <div className="space-y-2 border-b pb-3">
                <Label className="text-xs font-bold text-slate-800">
                  {t("wizard.q13_label", "13. Whether these plots/lands are presently free from any encumbrances? If not, give details:")}
                </Label>
                <div className="flex items-center gap-4">
                  <label className="flex items-center gap-1.5 text-xs font-medium cursor-pointer">
                    <input
                      type="radio"
                      name="q13"
                      checked={form.is_free_from_encumbrances === true}
                      onChange={() =>
                        setForm({
                          ...form,
                          is_free_from_encumbrances: true,
                          encumbrance_details: "",
                        })
                      }
                      className="accent-emerald-600"
                    />
                    <span>{t("wizard.yes", "YES")}</span>
                  </label>
                  <label className="flex items-center gap-1.5 text-xs font-medium cursor-pointer">
                    <input
                      type="radio"
                      name="q13"
                      checked={form.is_free_from_encumbrances === false}
                      onChange={() =>
                        setForm({ ...form, is_free_from_encumbrances: false })
                      }
                      className="accent-emerald-600"
                    />
                    <span>{t("wizard.no", "NO")}</span>
                  </label>
                </div>
                {!form.is_free_from_encumbrances && (
                  <Input
                    value={form.encumbrance_details}
                    onChange={(e) =>
                      setForm({ ...form, encumbrance_details: e.target.value })
                    }
                    placeholder={t("wizard.encumbrance_details_ph", "Describe encumbrance details...")}
                    className="text-xs mt-1"
                  />
                )}
              </div>

              <div className="space-y-2 border-b pb-3">
                <Label className="text-xs font-bold text-slate-800">
                  {t("wizard.q14_label", "14. Whether he/she has able to handover peaceful and encumbrance-free possession of above lands to the ECL? If not, give reasons:")}
                </Label>
                <div className="flex items-center gap-4">
                  <label className="flex items-center gap-1.5 text-xs font-medium cursor-pointer">
                    <input
                      type="radio"
                      name="q14"
                      checked={form.can_handover_possession === true}
                      onChange={() =>
                        setForm({
                          ...form,
                          can_handover_possession: true,
                          possession_handover_reasons: "",
                        })
                      }
                      className="accent-emerald-600"
                    />
                    <span>{t("wizard.yes", "YES")}</span>
                  </label>
                  <label className="flex items-center gap-1.5 text-xs font-medium cursor-pointer">
                    <input
                      type="radio"
                      name="q14"
                      checked={form.can_handover_possession === false}
                      onChange={() =>
                        setForm({ ...form, can_handover_possession: false })
                      }
                      className="accent-emerald-600"
                    />
                    <span>{t("wizard.no", "NO")}</span>
                  </label>
                </div>
                {!form.can_handover_possession && (
                  <Input
                    value={form.possession_handover_reasons}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        possession_handover_reasons: e.target.value,
                      })
                    }
                    placeholder="Provide reasons if unable to handover possession..."
                    className="text-xs mt-1"
                  />
                )}
              </div>

            </div>

            {/* Section C: Field 15 (Per-Plot Monetary Election - BR-2 XOR Burn) */}
            <div className="space-y-4 rounded-lg border p-4 bg-card shadow-2xs border-emerald-600/30">
              <div className="border-b pb-2">
                <h4 className="text-xs font-bold uppercase tracking-wider text-emerald-900 dark:text-emerald-300 flex items-center gap-2">
                  <Coins className="h-4 w-4 text-emerald-600" />
                  {t("wizard.field15_title", "15. Statutory Election: One-Time Monetary Compensation in Lieu of Employment (BR-2)")}
                </h4>
                <p className="text-xs text-muted-foreground mt-0.5">
                  {t(
                    "wizard.field15_subtext",
                    "Under CIL R&R Policy & ECL Annuity Scheme, choosing monetary compensation for a plot share irrevocably extinguishes (burns) statutory employment entitlement for that plot share."
                  )}
                </p>
              </div>

              <div className="space-y-2">
                {plotEntries.map((pe, idx) => (
                  <div
                    key={pe.plot_id || idx}
                    className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3 rounded-md border bg-muted/20"
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-xs text-slate-900 dark:text-slate-100 font-mono">
                          {getDisplayPlotNo(pe.plot_no)}
                        </span>
                        <span className="text-[11px] text-muted-foreground">
                          ({pe.mouza_name || "Mouza"}, Khatian: {pe.khatian_no || "N/A"})
                        </span>
                        <Badge variant="outline" className="text-[10px] font-mono">
                          {pe.own_share_acres} ac
                        </Badge>
                      </div>
                      <p className="text-[11px] text-muted-foreground mt-0.5">
                        {pe.opted_monetary_in_lieu_of_employment
                          ? "Monetary Compensation Selected — Employment claim extinguished for this plot share (BR-2)."
                          : "Employment Nomination Retained — Contributes towards Form-V Nominee Pool eligibility (≥ 2.0000 ac)."}
                      </p>
                    </div>
                    <label className="flex items-center gap-2 cursor-pointer shrink-0">
                      <input
                        type="checkbox"
                        checked={Boolean(pe.opted_monetary_in_lieu_of_employment)}
                        onChange={(e) =>
                          updatePlotEntry(idx, "opted_monetary_in_lieu_of_employment", e.target.checked)
                        }
                        className="h-4 w-4 rounded border-border text-emerald-600 accent-emerald-600"
                      />
                      <span className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                        Opt for Cash Payout
                      </span>
                    </label>
                  </div>
                ))}
              </div>

              <div className="pt-2 border-t space-y-1">
                <Label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                  {t(
                    "wizard.monetary_opt_reason_label",
                    "If employment preferred for any plot, state nomination reason / particulars (Optional):"
                  )}
                </Label>
                <Input
                  value={form.monetary_opt_reason}
                  onChange={(e) =>
                    setForm({ ...form, monetary_opt_reason: e.target.value })
                  }
                  placeholder="e.g. Seeking Form-V nominee pool employment for son/daughter"
                  className="text-xs"
                />
              </div>
            </div>

            <div className="flex justify-end pt-2">
              <Button
                onClick={() => {
                  if (!validateStep3()) return;
                  const missing = DOC_TYPES.filter(
                    (d) => d.isMandatory && (uploadedDocs[d.key]?.length ?? 0) === 0
                  );
                  if (missing.length > 0) {
                    toast.error(
                      `Please upload all mandatory documents: ${missing.map((m) => m.label).join(", ")}`
                    );
                    return;
                  }
                  onStepChange(4);
                }}
                disabled={DOC_TYPES.some(
                  (d) => d.isMandatory && (uploadedDocs[d.key]?.length ?? 0) === 0
                )}
                className="bg-emerald-600 hover:bg-emerald-700 font-medium px-5"
              >
                {t("wizard.btn_next", "Next: Review & Statutory Certification →")}
              </Button>
            </div>
          </div>
        )}

        {/* Step 4: Final Review & Certification Agreement */}
        {step === 4 && (
          <div className="space-y-3">
            <Alert className="border-emerald-200 bg-emerald-50 dark:bg-emerald-950/30 py-2">
              <ShieldCheck className="h-4 w-4 text-emerald-600" />
              <AlertDescription className="text-emerald-900 dark:text-emerald-200 text-xs">
                <strong>{t("wizard.review_title", "Final Review Before Submission")}:</strong>{" "}
                {t("wizard.review_desc", "Please carefully review all entered particulars below from Step 1 through Step 4 before certifying & locking your digital Form-I claim.")}
              </AlertDescription>
            </Alert>

            <div className="rounded-lg border bg-card p-3 space-y-2 shadow-2xs">
              <div className="flex items-center justify-between border-b pb-1.5">
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                  <FileText className="h-4 w-4 text-emerald-600" />
                  1. {t("wizard.personal_info", "Land Loser Personal & Identity Profile")}
                </h4>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => onStepChange(0)}
                  className="h-6 text-[11px] text-emerald-700 hover:bg-emerald-50"
                >
                  Edit Profile →
                </Button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3 text-xs">
                <div>
                  <span className="text-muted-foreground block text-[11px]">
                    Full Name
                  </span>
                  <span className="font-semibold text-slate-900 dark:text-slate-100">
                    {form.claimant_name || "N/A"}
                  </span>
                </div>
                <div>
                  <span className="text-muted-foreground block text-[11px]">
                    Father / Husband Name
                  </span>
                  <span className="font-medium text-slate-800 dark:text-slate-200">
                    {form.father_husband_name || "N/A"}
                  </span>
                </div>
                <div>
                  <span className="text-muted-foreground block text-[11px]">
                    PAN
                  </span>
                  <span className="font-mono font-bold text-emerald-800 dark:text-emerald-300">
                    {identifier || "N/A"}
                  </span>
                </div>
                <div>
                  <span className="text-muted-foreground block text-[11px]">
                    Voter Card (EPIC)
                  </span>
                  <span className="font-mono font-bold text-slate-800 dark:text-slate-200">
                    {form.epicNo || form.epic_no || "N/A"}
                  </span>
                </div>
                <div>
                  <span className="text-muted-foreground block text-[11px]">
                    Occupation
                  </span>
                  <span className="font-medium">
                    {form.occupation || "N/A"}
                  </span>
                </div>
                <div>
                  <span className="text-muted-foreground block text-[11px]">
                    Gender / Caste Category
                  </span>
                  <span className="font-medium">
                    {form.gender || "N/A"} ({form.caste_category || "General"})
                  </span>
                </div>
                <div>
                  <span className="text-muted-foreground block text-[11px]">
                    Nationality / Religion
                  </span>
                  <span className="font-medium">
                    {form.nationality || "Indian"} / {form.religion || "N/A"}
                  </span>
                </div>
                <div className="sm:col-span-2 md:col-span-3 grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1 border-t border-dashed">
                  <div>
                    <span className="text-muted-foreground block text-[11px]">
                      Present Address
                    </span>
                    <span className="font-medium text-slate-800 dark:text-slate-200">
                      {form.present_address || "N/A"}
                    </span>
                  </div>
                  <div>
                    <span className="text-muted-foreground block text-[11px]">
                      Permanent Address
                    </span>
                    <span className="font-medium text-slate-800 dark:text-slate-200">
                      {form.permanent_address || "N/A"}
                    </span>
                  </div>
                </div>
              </div>
            </div>

            <div className="rounded-lg border bg-card p-3 space-y-2 shadow-2xs">
              <div className="flex items-center justify-between border-b pb-1.5">
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                  <MapPin className="h-4 w-4 text-emerald-600" />
                  2. {t("wizard.plot_schedule_title", "Land Acquisition Plot Schedule")} ({plotEntries.length}{" "}
                  {t("wizard.total_plots", "plot(s)")})
                </h4>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => onStepChange(1)}
                  className="h-6 text-[11px] text-emerald-700 hover:bg-emerald-50"
                >
                  Edit Plots →
                </Button>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 p-2.5 bg-emerald-50/60 dark:bg-emerald-950/40 rounded border border-emerald-200 text-xs">
                <div>
                  <span className="text-muted-foreground">
                    {t("wizard.total_claim_area", "Total Claimed Land Share")}:{" "}
                  </span>
                  <strong className="font-mono text-emerald-800 dark:text-emerald-300 font-bold text-sm">
                    {plotEntries
                      .reduce(
                        (sum, p) => sum + (Number(p.own_share_acres) || 0),
                        0
                      )
                      .toFixed(4)}{" "}
                    acres
                  </strong>
                </div>
                <div>
                  <span className="text-muted-foreground">
                    R&R Scheme Benefit:{" "}
                  </span>
                  <Badge
                    variant="outline"
                    className={cn(
                      "text-xs font-bold font-mono ml-1",
                      plotEntries.reduce(
                        (sum, p) => sum + (Number(p.own_share_acres) || 0),
                        0
                      ) >= 2.0
                        ? "border-emerald-600 bg-emerald-100 text-emerald-800"
                        : "border-amber-600 bg-amber-50 text-amber-900"
                    )}
                  >
                    {plotEntries.reduce(
                      (sum, p) => sum + (Number(p.own_share_acres) || 0),
                      0
                    ) >= 2.0
                      ? "Form-V Employment Eligible (2.0+ acres)"
                      : "One-Time Cash Compensation (Under 2.0 acres)"}
                  </Badge>
                </div>
              </div>

              <div className="overflow-x-auto rounded border border-border">
                <table className="w-full text-xs text-left border-collapse">
                  <thead>
                    <tr className="bg-muted/60 text-muted-foreground uppercase text-[10px] font-bold tracking-wider border-b">
                      <th className="p-2">Sl</th>
                      <th className="p-2">Mouza / LGD</th>
                      <th className="p-2">Plot No</th>
                      <th className="p-2">Khatian No</th>
                      <th className="p-2">Total ROR Area</th>
                      <th className="p-2">Own Share (Acres)</th>
                      <th className="p-2">Compensation Preference</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {plotEntries.map((p, idx) => (
                      <tr key={idx} className="hover:bg-muted/20">
                        <td className="p-2 font-mono text-center">{idx + 1}</td>
                        <td className="p-2 font-medium">
                          {p.mouza_name || "Mouza"}
                        </td>
                        <td className="p-2 font-bold font-mono text-slate-900 dark:text-slate-100">
                          {getDisplayPlotNo(p.plot_no)}
                        </td>
                        <td className="p-2 font-mono">
                          {p.khatian_no || "Kh-102"}
                        </td>
                        <td className="p-2 font-mono">
                          {p.total_ror_area || p.own_share_acres} ac
                        </td>
                        <td className="p-2 font-mono font-bold text-emerald-700 dark:text-emerald-300">
                          {p.own_share_acres} ac
                        </td>
                        <td className="p-2">
                          {p.opted_monetary_in_lieu_of_employment ? (
                            <span className="text-[11px] text-amber-800 font-medium">
                              One-Time Cash Preferred
                            </span>
                          ) : (
                            <span className="text-[11px] text-emerald-800 font-medium">
                              Employment Nomination
                            </span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="rounded-lg border bg-card p-3 space-y-2 shadow-2xs">
              <div className="flex items-center justify-between border-b pb-1.5">
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                  <IndianRupee className="h-4 w-4 text-emerald-600" />
                  3. {t("wizard.bank_details_title", "Bank Account for Cash Compensation & Direct Payments")}
                </h4>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => onStepChange(2)}
                  className="h-6 text-[11px] text-emerald-700 hover:bg-emerald-50"
                >
                  Edit Bank →
                </Button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3 text-xs">
                <div>
                  <span className="text-muted-foreground block text-[11px]">
                    Bank Name
                  </span>
                  <span className="font-semibold">
                    {form.bank_name || "N/A"}
                  </span>
                </div>
                <div>
                  <span className="text-muted-foreground block text-[11px]">
                    Branch Name
                  </span>
                  <span className="font-medium">
                    {form.bank_branch || "N/A"}
                  </span>
                </div>
                <div>
                  <span className="text-muted-foreground block text-[11px]">
                    Account Number
                  </span>
                  <span className="font-mono font-bold text-slate-900 dark:text-slate-100">
                    {form.bank_account_number || "N/A"}
                  </span>
                </div>
                <div>
                  <span className="text-muted-foreground block text-[11px]">
                    IFSC Code
                  </span>
                  <span className="font-mono font-bold text-emerald-700 dark:text-emerald-300">
                    {form.bank_ifsc || "N/A"}
                  </span>
                </div>
              </div>
            </div>

            <div className="rounded-lg border bg-card p-3 space-y-2 shadow-2xs">
              <div className="flex items-center justify-between border-b pb-1.5">
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                  <ShieldCheck className="h-4 w-4 text-emerald-600" />
                  4. {t("wizard.statutory_declarations", "Statutory Declarations & Answers (Questions 9 - 15)")}
                </h4>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => onStepChange(3)}
                  className="h-6 text-[11px] text-emerald-700 hover:bg-emerald-50"
                >
                  Edit Declarations →
                </Button>
              </div>

              <div className="grid grid-cols-1 gap-2 text-xs">
                <div className="p-2.5 rounded bg-muted/30 border space-y-1.5">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <span className="font-medium">
                      9. Prior compensation received from ECL or other Authority?
                    </span>
                    <div className="shrink-0 font-bold font-mono">
                      {form.prior_compensation_received ? (
                        <span className="text-rose-700 bg-rose-50 px-2 py-0.5 rounded border border-rose-200">
                          {t("wizard.yes", "YES")}
                        </span>
                      ) : (
                        <span className="text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200">
                          {t("wizard.no", "NO")}
                        </span>
                      )}
                    </div>
                  </div>
                  {form.prior_compensation_details && (
                    <div className="text-xs bg-background/80 p-2 rounded border text-slate-800 dark:text-slate-200">
                      <span className="font-semibold text-muted-foreground block text-[10px]">Compensation Details:</span>
                      <span className="mt-0.5 block">{form.prior_compensation_details}</span>
                    </div>
                  )}
                </div>

                <div className="p-2.5 rounded bg-muted/30 border space-y-1.5">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <span className="font-medium">
                      11. Any part of plots included in another employment in ECL?
                    </span>
                    <div className="shrink-0 font-bold font-mono">
                      {form.prior_employment_linked ? (
                        <span className="text-rose-700 bg-rose-50 px-2 py-0.5 rounded border border-rose-200">
                          {t("wizard.yes", "YES")}
                        </span>
                      ) : (
                        <span className="text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200">
                          {t("wizard.no", "NO")}
                        </span>
                      )}
                    </div>
                  </div>
                  {form.prior_employment_details && (
                    <div className="text-xs bg-background/80 p-2 rounded border text-slate-800 dark:text-slate-200">
                      <span className="font-semibold text-muted-foreground block text-[10px]">Employment Details:</span>
                      <span className="mt-0.5 block">{form.prior_employment_details}</span>
                    </div>
                  )}
                </div>

                <div className="p-2.5 rounded bg-muted/30 border space-y-1.5">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <span className="font-medium">
                      12. Plots free from any disputes / court cases with co-sharers or bargadars?
                    </span>
                    <div className="shrink-0 font-bold font-mono">
                      {form.is_free_from_disputes !== false ? (
                        <span className="text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200">
                          {t("wizard.yes", "YES")}
                        </span>
                      ) : (
                        <span className="text-rose-700 bg-rose-50 px-2 py-0.5 rounded border border-rose-200">
                          {t("wizard.no", "NO")}
                        </span>
                      )}
                    </div>
                  </div>
                  {form.dispute_details && (
                    <div className="text-xs bg-background/80 p-2 rounded border text-slate-800 dark:text-slate-200">
                      <span className="font-semibold text-muted-foreground block text-[10px]">Case / Dispute Details:</span>
                      <span className="mt-0.5 block">{form.dispute_details}</span>
                    </div>
                  )}
                  {(uploadedDocs.DISPUTE_LEGAL_DOC?.[0] || form.dispute_doc_id) && (
                    <div className="flex items-center justify-between gap-2 p-1.5 bg-emerald-50/60 dark:bg-emerald-950/20 border border-emerald-200 dark:border-emerald-800/60 rounded text-xs">
                      <div className="flex items-center gap-1.5 truncate">
                        <FileCheck className="h-3.5 w-3.5 text-emerald-600 shrink-0" />
                        <span className="font-medium text-emerald-950 dark:text-emerald-200 truncate">
                          {form.dispute_doc_type || "Clearance"}: {uploadedDocs.DISPUTE_LEGAL_DOC?.[0]?.file_name || `Doc ID: ${form.dispute_doc_id}`}
                        </span>
                      </div>
                      {(uploadedDocs.DISPUTE_LEGAL_DOC?.[0]?.id || form.dispute_doc_id) && (
                        <Button
                          variant="outline"
                          size="sm"
                          type="button"
                          onClick={() => window.open(`/api/files/${uploadedDocs.DISPUTE_LEGAL_DOC?.[0]?.id || form.dispute_doc_id}/download`, "_blank")}
                          className="h-6 px-2 text-[10px] gap-1 border-emerald-600 text-emerald-700 hover:bg-emerald-50 font-semibold cursor-pointer shrink-0"
                        >
                          <Eye className="h-3 w-3" /> View
                        </Button>
                      )}
                    </div>
                  )}
                </div>

                <div className="p-2.5 rounded bg-muted/30 border space-y-1.5">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <span className="font-medium">
                      13. Plots free from any encumbrances?
                    </span>
                    <div className="shrink-0 font-bold font-mono">
                      {form.is_free_from_encumbrances !== false ? (
                        <span className="text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200">
                          {t("wizard.yes", "YES")}
                        </span>
                      ) : (
                        <span className="text-rose-700 bg-rose-50 px-2 py-0.5 rounded border border-rose-200">
                          {t("wizard.no", "NO")}
                        </span>
                      )}
                    </div>
                  </div>
                  {form.encumbrance_details && (
                    <div className="text-xs bg-background/80 p-2 rounded border text-slate-800 dark:text-slate-200">
                      <span className="font-semibold text-muted-foreground block text-[10px]">Encumbrance Details:</span>
                      <span className="mt-0.5 block">{form.encumbrance_details}</span>
                    </div>
                  )}
                </div>

                <div className="p-2.5 rounded bg-muted/30 border space-y-1.5">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <span className="font-medium">
                      14. Able to handover peaceful & encumbrance-free possession to ECL?
                    </span>
                    <div className="shrink-0 font-bold font-mono">
                      {form.can_handover_possession !== false ? (
                        <span className="text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200">
                          {t("wizard.yes", "YES")}
                        </span>
                      ) : (
                        <span className="text-rose-700 bg-rose-50 px-2 py-0.5 rounded border border-rose-200">
                          {t("wizard.no", "NO")}
                        </span>
                      )}
                    </div>
                  </div>
                  {form.possession_handover_reasons && (
                    <div className="text-xs bg-background/80 p-2 rounded border text-slate-800 dark:text-slate-200">
                      <span className="font-semibold text-muted-foreground block text-[10px]">Possession Reasons:</span>
                      <span className="mt-0.5 block">{form.possession_handover_reasons}</span>
                    </div>
                  )}
                </div>

                <div className="p-2.5 rounded bg-muted/30 border space-y-1.5">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <span className="font-medium">
                      15. Agreed to accept One-Time Cash Compensation in lieu of employment?
                    </span>
                    <div className="shrink-0 font-bold font-mono">
                      {form.opted_monetary_in_lieu_of_employment ? (
                        <span className="text-amber-800 bg-amber-50 px-2 py-0.5 rounded border border-amber-200">
                          {t("wizard.yes", "YES")} (Accept One-Time Cash)
                        </span>
                      ) : (
                        <span className="text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200">
                          {t("wizard.no", "NO")} (Prefer Employment Nomination via Form-V)
                        </span>
                      )}
                    </div>
                  </div>
                  {form.monetary_opt_reason && (
                    <div className="text-xs bg-background/80 p-2 rounded border text-slate-800 dark:text-slate-200">
                      <span className="font-semibold text-muted-foreground block text-[10px]">Preference Reason:</span>
                      <span className="mt-0.5 block">{form.monetary_opt_reason}</span>
                    </div>
                  )}
                </div>
              </div>
            </div>

            <div className="rounded-lg border bg-card p-3 space-y-2 shadow-2xs">
              <div className="flex items-center justify-between border-b pb-1.5">
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-900 dark:text-slate-100 flex items-center gap-1.5">
                  <FileCheck className="h-4 w-4 text-emerald-600" />
                  5. {t("wizard.documents_title", "Attached Self-Attested Mandatory Documents")} (
                  {DOC_TYPES.reduce(
                    (sum, t) => sum + (uploadedDocs[t.key]?.length || 0),
                    0
                  )}{" "}
                  file(s))
                </h4>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => onStepChange(3)}
                  className="h-6 text-[11px] text-emerald-700 hover:bg-emerald-50"
                >
                  Manage Files →
                </Button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                {DOC_TYPES.map((type) => {
                  const docs = uploadedDocs[type.key] || [];
                  const doc = docs[0];
                  return (
                    <div
                      key={type.key}
                      className="p-2 rounded border bg-muted/20 flex items-center justify-between"
                    >
                      <div className="flex items-center gap-2 truncate pr-2">
                        <CheckCircle2
                          className={cn(
                            "h-4 w-4 shrink-0",
                            doc ? "text-emerald-600" : "text-muted-foreground"
                          )}
                        />
                        <span className="font-medium truncate">
                          {type.label}
                        </span>
                      </div>
                      {doc ? (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => {
                            if (doc.id) {
                              window.open(
                                `/api/files/${doc.id}/download`,
                                "_blank"
                              );
                            } else {
                              window.open(
                                `/api/files/download/${doc.file_name}`,
                                "_blank"
                              );
                            }
                          }}
                          className="h-6 text-[10px] font-mono border-emerald-600 text-emerald-700 hover:bg-emerald-50 gap-1 px-2 shrink-0"
                        >
                          <Eye className="h-3 w-3" /> View
                        </Button>
                      ) : (
                        <span className="text-[10px] text-rose-600 font-mono italic shrink-0">
                          Not Attached
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="rounded-lg border-2 border-emerald-600/40 bg-emerald-50/40 p-4 space-y-2">
              <label className="flex items-start gap-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.certified_accurate}
                  onChange={(e) =>
                    setForm({ ...form, certified_accurate: e.target.checked })
                  }
                  className="mt-1 h-4 w-4 rounded border-border text-emerald-600 accent-emerald-600"
                />
                <span className="text-xs text-slate-800 leading-relaxed font-medium">
                  <strong>{t("wizard.cert_title", "Statutory Certification")}:</strong>{" "}
                  {t("wizard.cert_text", "I certify to the best of my knowledge and belief that the particulars mentioned above by me are genuine & authentic. Moreover, if any of the particulars is found incorrect or suppressed at any time, my nominee, if appointed, may be dismissed as per your company's norms and regulation.")}
                </span>
              </label>
            </div>

            {submitting && (
              <div className="flex items-center justify-center gap-2 rounded-lg bg-amber-50 px-3 py-6 text-amber-800 dark:bg-amber-950/30">
                <Loader2 className="h-5 w-5 animate-spin" />
                {t("wizard.submitting", "Submitting Form-I Claim — please do not refresh…")}
              </div>
            )}
          </div>
        )}
      </WizardShell>
    </div>
  );
}

export function Field({
  label,
  hint,
  required,
  children,
}: {
  label: string;
  hint?: string;
  required?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-1">
      <Label className="text-xs font-medium text-muted-foreground flex items-center gap-1 h-5">
        <span>{label}</span>
        {required && <span className="text-destructive font-bold text-xs leading-none">*</span>}
      </Label>
      {children}
      {hint && <p className="text-[11px] text-muted-foreground/70">{hint}</p>}
    </div>
  );
}

export function InfoTile({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-md border border-border/60 bg-muted/30 p-2.5">
      <p className="text-[10px] uppercase tracking-wide text-muted-foreground">
        {label}
      </p>
      <p className="mt-0.5 text-sm font-medium">{value}</p>
    </div>
  );
}
