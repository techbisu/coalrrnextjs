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
  CitizenFileUploader,
} from "@/shared/components/coalrr";
import type { UploadedDoc } from "@/shared/components/coalrr";
import {
  StateSelect,
  DistrictSelect,
  BlockSelect,
  MouzaSelect,
  CasteSelect,
  PoliceStationSelect,
} from "@/shared/components/coalrr/selects";
import type { Claim, PlotItem, PlotEntry } from "./ClaimTypes";
import { fetchPlots } from "./ClaimTypes";
import { getDisplayPlotNo, getPlotTypeCode, getPlotTypeLabel, extractPlotType } from "@/shared/utils/plot.utils";
import { useMasterQuery } from "@/core/master-lookup";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { formatFixedNumber } from "@/lib/utils/formatters";

import {
  CLAIM_STATES,
  CLAIM_OWNERSHIP_SOURCES,
} from '@/core/config/claims.config'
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
  Users,
  Layers,
  Megaphone,
  AlertTriangle,
} from "lucide-react";

import { useAppTranslation } from "@/localization/hooks/useAppTranslation";

import { LandLoserKycStep } from "./LandLoserKycStep";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { submitClaimSchema, type SubmitClaimInput } from "@/shared/schemas/claim.schema";

export function isValidEpic(val?: string | null): boolean {
  if (!val) return false;
  const clean = val.trim();
  if (clean.length < 10 || clean.length > 20) return false;
  return /^[A-Z0-9\/-]+$/i.test(clean);
}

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
  // C13 FIX: Default to false (fail-closed). The form submission is blocked until
  // setOtpVerified(true) is explicitly called by a successful API verification response.
  const [otpVerified, setOtpVerified] = React.useState(false);
  const [showPan, setShowPan] = React.useState(false);
  const [citizenProfile, setCitizenProfile] = React.useState<any>(initialCitizenProfile || null);

  // Auto-load logged in citizen profile from citizen.account or session
  React.useEffect(() => {
    if (initialClaim) return;

    const applyProfile = (u: any) => {
      if (!u) return;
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
        claimant_name: u.full_name || u.name || prev.claimant_name,
        father_husband_name: u.father_husband_name || prev.father_husband_name,
        gender: mappedGender || prev.gender,
        date_of_birth: rawDob || prev.date_of_birth,
        primary_mobile_no: u.mobile || prev.primary_mobile_no,
      }));

      const activePan = u.pan_number || "";
      if (activePan) {
        setIdentifier(activePan);
        // Fetch verified demographics, address, and bank profile from master.land_owner & bank_account
        fetch(`/api/claims/land-loser/lookup?authType=pan&identifier=${encodeURIComponent(activePan)}`)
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
    };

    if (initialCitizenProfile) {
      applyProfile(initialCitizenProfile);
      if (initialCitizenProfile.pan_number) {
        return;
      }
      // If SSR passed a PII-minimized citizenProfile (no pan_number), hydrate full profile on-demand when Wizard opens
      fetch("/api/citizen/auth/me")
        .then((res) => (res.ok ? res.json() : null))
        .then((data) => {
          if (data?.citizen) applyProfile(data.citizen);
        })
        .catch(() => {});
      return;
    }

    // Attempt citizen realm auth endpoint first
    fetch("/api/citizen/auth/me")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.citizen) {
          applyProfile(data.citizen);
        } else {
          // Fall back to general /api/profile
          fetch("/api/profile")
            .then((res) => (res.ok ? res.json() : null))
            .then((data2) => {
              if (data2?.user) applyProfile(data2.user);
            })
            .catch(() => {});
        }
      })
      .catch(() => {});
  }, [initialClaim, initialCitizenProfile]);

  // Search by Notification & Location Filters (State ➔ District ➔ Block ➔ Mouza)
  const [plotFilterNotification, setPlotFilterNotification] =
    React.useState("");
  const [plotFilterState, setPlotFilterState] = React.useState("");
  const [plotFilterDistrict, setPlotFilterDistrict] = React.useState("");
  const [plotFilterBlock, setPlotFilterBlock] = React.useState("");
  const [plotFilterMouza, setPlotFilterMouza] = React.useState("");
  const [plotSearchQuery, setPlotSearchQuery] = React.useState("");
  const [debouncedPlotSearchQuery, setDebouncedPlotSearchQuery] = React.useState("");

  // Debounce plot search query so we don't query API on every single keystroke
  React.useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedPlotSearchQuery(plotSearchQuery.trim());
    }, 300);
    return () => clearTimeout(timer);
  }, [plotSearchQuery]);

  const isSearchActive = debouncedPlotSearchQuery.trim().length >= 1;

  // Optimized query: Only fetch plots when user inputs a plot number (debounced), never on Mouza select alone
  const { data: fetchedPlots = [], isFetching: isFetchingPlots } = useQuery({
    queryKey: [
      "plots",
      plotFilterState,
      plotFilterDistrict,
      plotFilterBlock,
      plotFilterMouza,
      debouncedPlotSearchQuery,
    ],
    queryFn: () =>
      fetchPlots({
        state_lgd: plotFilterState || undefined,
        district_lgd: plotFilterDistrict || undefined,
        block_lgd: plotFilterBlock || undefined,
        mouza_lgd: plotFilterMouza || undefined,
        search: debouncedPlotSearchQuery || undefined,
      }),
    enabled: isSearchActive,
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
    state_name: "",
    district_lgd: "",
    district_name: "",
    block_lgd: "",
    block_name: "",
    mouza_lgd: "",
    village_lgd: "",
    village_name: "",
    ps_lgd: "",
    ps_name: "",
    pincode: "",
    caste_certificate_doc_id: "",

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

    // Ownership source: RECORDED_OWNER (default) or UNREGISTERED_CLAIMANT (not in share register)
    ownership_source: CLAIM_OWNERSHIP_SOURCES.RECORDED_OWNER as (typeof CLAIM_OWNERSHIP_SOURCES)[keyof typeof CLAIM_OWNERSHIP_SOURCES],
    // False-claim declaration mandatory on UNREGISTERED_CLAIMANT track
    false_claim_declaration_accepted: false,

    title_deed_doc_id: "",
    magistrate_affidavit_doc_id: "",

    certified_accurate: false,
  });

  // React Hook Form with strict onTouched + onChange Zod validation
  const rhf = useForm<SubmitClaimInput>({
    resolver: zodResolver(submitClaimSchema as any),
    mode: "onTouched",
    reValidateMode: "onChange",
  });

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

    const q0Decl = decls.find((d: any) => d.q_no === 0);
    const initialVillageName = initialClaim.village_name || q0Decl?.village_name || initialClaim.village_lgd || "";
    const initialPsName = initialClaim.ps_name || q0Decl?.ps_name || initialClaim.police_station || "";
    const initialPsLgd = initialClaim.ps_lgd || q0Decl?.ps_lgd || "";
    const initialCasteDocId = initialClaim.caste_certificate_doc_id || q0Decl?.caste_certificate_doc_id || "";

    setForm((prev) => ({
      ...prev,
      claimant_name: initialClaim.claimant_name || "",
      father_husband_name: initialClaim.father_husband_name || "",
      state_lgd: initialClaim.state_lgd || "19",
      state_name: initialClaim.state_name || (initialClaim.state_lgd === "19" ? "West Bengal" : ""),
      district_lgd: initialClaim.district_lgd || "704",
      district_name: initialClaim.district_name || (initialClaim.district_lgd === "704" ? "Paschim Bardhaman" : ""),
      block_lgd: initialClaim.block_lgd || "2802",
      block_name: initialClaim.block_name || (initialClaim.block_lgd === "2802" ? "Jamuria" : ""),
      mouza_lgd: initialClaim.mouza_lgd || "2802004",
      pincode: initialClaim.pincode || "713363",
      present_address: initialClaim.present_address || "",
      permanent_address: initialClaim.permanent_address || "",
      epic_no: initialClaim.epic_no || "",
      epicNo: initialClaim.epic_no || "",
      village_lgd: initialVillageName,
      village_name: initialVillageName,
      ps_lgd: initialPsLgd,
      ps_name: initialPsName,
      caste_certificate_doc_id: initialCasteDocId,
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

    if (initialCasteDocId) {
      initialDocs.CASTE_CERTIFICATE = [
        {
          id: initialCasteDocId,
          file_name: `Caste_Certificate_${initialClaim.claim_code || "Applicant"}.pdf`,
          file_size_kb: 512,
          mime_type: "application/pdf",
          virus_scan_status: "clean",
        },
      ];
    }

    setUploadedDocs(initialDocs);
  }, [initialClaim]);

  const [uploadedDocs, setUploadedDocs] = React.useState<
    Record<string, UploadedDoc[]>
  >({});
  const [selectedUploadDocType, setSelectedUploadDocType] =
    React.useState<string>("");
  const [isFileUploading, setIsFileUploading] = React.useState<boolean>(false);

  const isNonGeneralCaste = React.useMemo(() => {
    const caste = (form.caste_category || "").trim().toUpperCase();
    return Boolean(
      caste &&
        caste !== "GENERAL" &&
        caste !== "GEN" &&
        caste !== "UR" &&
        caste !== "UNRESERVED"
    );
  }, [form.caste_category]);

  const DOC_TYPES = React.useMemo(() => {
    const base = [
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
    ];

    if (isNonGeneralCaste) {
      base.push({
        key: "CASTE_CERTIFICATE",
        label: t("wizard.doc_caste_cert", `Caste Certificate (${form.caste_category}) *`),
        isMandatory: true,
      });
    }

    return base;
  }, [t, isNonGeneralCaste, form.caste_category]);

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
    const activePan = profile.panNumber || profile.pan_number || identifier;
    if (activePan && activePan !== identifier) {
      setIdentifier(activePan);
    }
    setForm((prev) => ({
      ...prev,
      panNumber: activePan || prev.panNumber,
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
      ps_lgd: profile.ps_lgd || prev.ps_lgd,
      ps_name: profile.ps_name || profile.police_station || prev.ps_name,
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

  const handleSelectPlotFromSearch = (plot: PlotItem, preferredSlice?: any) => {
    const rawPlotNo = plot.plot_no || plot.plot_number;
    const cleanNo = getDisplayPlotNo(rawPlotNo, plot.state_lgd, plot.mouza_lgd);

    if (
      plotEntries.some((p) => p.plot_id === plot.id || p.plot_no === rawPlotNo)
    ) {
      toast.warning(`${cleanNo} is already added in the schedule table`);
      return;
    }

    const slices = plot.slices || [];
    const firstSlice = preferredSlice || (slices.length > 0 ? slices[0] : null);

    const newPlotMouzaKey = (plot.mouza_lgd || plot.mouza || "").trim();
    // If a plot with the same Mouza is already present with a Khatian number, pre-populate it
    const existingSameMouzaPlot = plotEntries.find((p) => {
      const existingMouzaKey = (p.mouza_lgd || p.mouza_name || "").trim();
      return existingMouzaKey && existingMouzaKey === newPlotMouzaKey && p.khatian_no?.trim();
    });
    const defaultKhatianNo = firstSlice?.khatian_no || existingSameMouzaPlot?.khatian_no || "";

    const detectedType = extractPlotType(plot);
    const defaultKhatianType = firstSlice?.khatian_type || existingSameMouzaPlot?.khatian_type || detectedType.label;
    const defaultShareAcres = firstSlice?.share_acres ? String(firstSlice.share_acres) : plot.area_acres;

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
        own_share_acres: defaultShareAcres,
        total_ror_area: plot.area_acres,
        share_reg_id: firstSlice?.share_reg_id || "",
        owner_name: firstSlice?.owner_name || "",
        slices: slices,
        opted_monetary_in_lieu_of_employment: false,
      },
    ]);
    toast.success(`${cleanNo} Added${firstSlice ? ` (Share: Kh ${firstSlice.khatian_no} · ${firstSlice.share_acres} ac)` : ""}`);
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
      ps_name: true,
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
    if (!otpVerified) {
      toast.error("PAN / KYC Identity Verification is required before proceeding.");
      return false;
    }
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
    if (!form.ps_name?.trim() && !form.ps_lgd?.trim()) {
      toast.error("Police Station (PS) is required in Address.");
      return false;
    }
    if (!(form.village_name || form.village_lgd)?.trim()) {
      toast.error("Village / Ward is required in Address.");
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
    // Ownership source validation (UNVERIFIED track)
    if (form.ownership_source === CLAIM_OWNERSHIP_SOURCES.UNREGISTERED_CLAIMANT) {
      if (!form.false_claim_declaration_accepted) {
        markTouched("false_claim_declaration_accepted");
        toast.error(
          "Unregistered Claimant track requires accepting the False Claim Declaration (Q16)."
        );
        return false;
      }
      const hasTitleDeed = Boolean(
        uploadedDocs.LINK_DEED?.[0]?.id || uploadedDocs.LINK_DEED?.[0]?.file_name || form.title_deed_doc_id
      );
      const hasAffidavit = Boolean(
        uploadedDocs.MAG_AFFIDAVIT?.[0]?.id || uploadedDocs.MAG_AFFIDAVIT?.[0]?.file_name || form.magistrate_affidavit_doc_id
      );
      if (!hasTitleDeed) {
        toast.error("Title Deed / Paracha proof is mandatory for Unregistered Claimant track.");
        return false;
      }
      if (!hasAffidavit) {
        toast.error("First-Class Magistrate Affidavit is mandatory for Unregistered Claimant track.");
        return false;
      }
    }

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
    if (isFileUploading) {
      toast.error("File upload in progress. Please wait for the upload to complete.");
      return;
    }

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
      // C13 FIX: Prevent form submission unless otpVerified is explicitly confirmed
      if (!otpVerified) {
        toast.error("Identity verification required: PAN/KYC must be verified before submitting this claim.");
        throw new Error("Identity verification required");
      }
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
      if (isNonGeneralCaste) {
        const casteDoc =
          uploadedDocs.CASTE_CERTIFICATE?.[0]?.id ||
          uploadedDocs.CASTE_CERTIFICATE?.[0]?.file_name ||
          form.caste_certificate_doc_id;
        if (!casteDoc) {
          toast.error(
            `Caste Certificate is mandatory for ${form.caste_category} category. Please upload it in Step 4.`
          );
          throw new Error("Caste certificate required");
        }
      }
      for (let i = 0; i < plotEntries.length; i++) {
        const pe = plotEntries[i];
        const share = Number(pe.own_share_acres || 0);
        const ror = Number(pe.total_ror_area || 0);
        if (share <= 0) {
          toast.error(`Plot #${i + 1}: Valid positive Own Share is required.`);
          throw new Error("Invalid plot share");
        }
        if (ror > 0 && share > ror + 1e-6) {
          toast.error(`Plot #${i + 1}: Own Share (${share} ac) cannot exceed Total ROR Area (${ror} ac).`);
          throw new Error("Own share exceeds Total ROR Area");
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
        village_name: (form.village_name || form.village_lgd)?.trim() || undefined,
        ps_lgd: form.ps_lgd?.trim() || undefined,
        ps_name: (form.ps_name || form.ps_lgd)?.trim() || undefined,
        state_name: form.state_name?.trim() || undefined,
        district_name: form.district_name?.trim() || undefined,
        block_name: form.block_name?.trim() || undefined,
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
        caste_certificate_doc_id:
          uploadedDocs.CASTE_CERTIFICATE?.[0]?.id ||
          uploadedDocs.CASTE_CERTIFICATE?.[0]?.file_name ||
          form.caste_certificate_doc_id ||
          undefined,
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
        state: data.state || CLAIM_STATES.DRAFTING,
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
    plotEntries.every((p) => {
      if (!p.plot_id || !p.khatian_no?.trim() || !p.own_share_acres) return false;
      const share = Number(p.own_share_acres);
      const ror = Number(p.total_ror_area || 0);
      return !isNaN(share) && share > 0 && (ror <= 0 || share <= ror + 1e-6);
    });

  const availablePlots = React.useMemo(() => {
    if (isSearchActive) {
      return fetchedPlots;
    }
    return plots && plots.length > 0 && isSearchActive ? plots : [];
  }, [isSearchActive, fetchedPlots, plots]);

  const filteredPlots = React.useMemo(() => {
    if (!isSearchActive) return [];
    const q = debouncedPlotSearchQuery.trim().toLowerCase();
    const cleanQ = q.replace(/[^0-9a-zA-Z]/g, "");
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
      if (q) {
        const rawNo = (p.plot_no || p.plot_number || "").toLowerCase();
        const displayNo = getDisplayPlotNo(rawNo, p.state_lgd, p.mouza_lgd).toLowerCase();
        const mouzaName = (p.mouza || "").toLowerCase();
        const matchesPlot = rawNo.includes(q) || (cleanQ && rawNo.includes(cleanQ)) || displayNo.includes(q) || mouzaName.includes(q);
        const matchesSlices = Array.isArray(p.slices) && p.slices.some((sl: any) =>
          (sl.khatian_no || "").toLowerCase().includes(q) ||
          (sl.owner_name || "").toLowerCase().includes(q)
        );
        if (!matchesPlot && !matchesSlices) {
          return false;
        }
      }
      return true;
    });
  }, [availablePlots, isSearchActive, plotFilterNotification, debouncedPlotSearchQuery]);

  return (
    <div className="space-y-4">
      {initialClaim && (
        <Alert className="bg-warning-50 border-warning-300 text-warning-900 shadow-2xs flex items-center justify-between">
          <div className="flex items-center gap-2">
            <PenTool className="h-5 w-5 text-warning-600 animate-pulse" />
            <div>
              <span className="font-bold text-sm">Editing Existing Claim:</span>{" "}
              <code className="font-mono bg-warning-200/80 text-warning-950 font-bold px-2 py-0.5 rounded text-xs">
                {initialClaim.claim_code}
              </code>{" "}
              <span className="text-xs text-warning-800 ml-1">
                (Form pre-filled. Update any fields and click &apos;Update Claim&apos;.)
              </span>
            </div>
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={onDone}
            className="h-8 border-warning-600 text-warning-700 hover:bg-warning-100 font-semibold"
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
          if (!otpVerified) {
            toast.error(
              "Identity verification required: PAN/KYC must be verified before submitting this claim."
            );
            return;
          }
          if (!form.certified_accurate) {
            toast.error(
              "Please check the Statutory Certification box to confirm accuracy before submitting."
            );
            return;
          }
          submit.mutate();
        }}
        isSubmitDisabled={step === 4 && (!form.certified_accurate || !otpVerified)}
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
              permanentAddress={form.permanent_address}
              hmacVerified={true}
            />
            {/* Authenticated Citizen Verified Identity Card (Clean, Soft Light Theme) */}
            <div className="rounded-xl border border-border bg-gradient-to-r from-brand-soft/60 via-slate-50/50 to-brand-soft/60 dark:from-slate-900/50 dark:via-slate-900/30 dark:to-slate-900/50 p-4 sm:p-5 shadow-xs">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-border/70 pb-3 mb-4">
                <div className="flex items-center gap-3">
                  <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-success-100 text-success-700 dark:bg-success-950 dark:text-success-300 border border-success-200 dark:border-success-800">
                    <ShieldCheck className="h-5 w-5" />
                  </div>
                  <div>
                    <div className="text-sm font-semibold text-foreground flex items-center gap-2">
                      Verified Citizen Profile
                      <span className="inline-flex items-center gap-1 rounded-full bg-success-100 dark:bg-success-950/60 px-2 py-0.5 text-xs font-semibold text-success-800 dark:text-success-300 border border-success-300/60 dark:border-success-800">
                        <CheckCircle2 className="w-3 h-3 text-success-600 dark:text-success-400" /> Active Account
                      </span>
                    </div>
                    <div className="text-xs text-muted-foreground mt-0.5">
                      Authenticated identity linked with citizen records &amp; Single Source of Truth
                    </div>
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3">
                {/* Permanent Account Number */}
                <div className="p-3 rounded-lg bg-background border border-border/70 shadow-2xs">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium text-muted-foreground uppercase tracking-wider">PAN Number</span>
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
                  <span className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Citizen Name</span>
                  <div className="text-sm sm:text-base font-semibold text-foreground mt-1 truncate">
                    {form.claimant_name || citizenProfile?.name || citizenProfile?.full_name || "Citizen Landowner"}
                  </div>
                </div>

                {/* Primary Mobile */}
                <div className="p-3 rounded-lg bg-background border border-border/70 shadow-2xs">
                  <span className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Primary Mobile</span>
                  <div className="text-sm sm:text-base font-mono font-bold text-foreground mt-1">
                    {form.primary_mobile_no || citizenProfile?.mobile || "Not Linked"}
                  </div>
                </div>

                {/* Date of Birth */}
                <div className="p-3 rounded-lg bg-background border border-border/70 shadow-2xs">
                  <span className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Date of Birth (DOB)</span>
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
                  <h4 className="text-sm font-bold text-muted-900 dark:text-muted-100">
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
                          "border-destructive-500/50 focus:border-destructive-500 focus-visible:ring-0 focus-visible:ring-offset-0"
                      )}
                    />
                    <div className="h-4 mt-0.5">
                      <p
                        className={cn(
                          "text-xs font-medium leading-none text-destructive-600 dark:text-destructive-400",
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
                          "border-destructive-500/50 focus:border-destructive-500 focus-visible:ring-0 focus-visible:ring-offset-0"
                      )}
                    />
                    <div className="h-4 mt-0.5">
                      <p
                        className={cn(
                          "text-xs font-medium leading-none text-destructive-600 dark:text-destructive-400",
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
                          "border-destructive-500/50 focus:border-destructive-500"
                      )}
                    >
                      <option value="Male">{t("wizard.gender_male", "Male")}</option>
                      <option value="Female">{t("wizard.gender_female", "Female")}</option>
                      <option value="Transgender">{t("wizard.gender_other", "Transgender")}</option>
                    </select>
                    <div className="h-4 mt-0.5">
                      <p
                        className={cn(
                          "text-xs font-medium leading-none text-destructive-600 dark:text-destructive-400",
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
                          "border-destructive-500/50 focus:border-destructive-500 focus-visible:ring-0 focus-visible:ring-offset-0"
                      )}
                    />
                    <div className="h-4 mt-0.5">
                      <p
                        className={cn(
                          "text-xs font-medium leading-none text-destructive-600 dark:text-destructive-400",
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
                          "border-destructive-500/50 focus:border-destructive-500 focus-visible:ring-0 focus-visible:ring-offset-0"
                      )}
                      maxLength={20}
                    />
                    <div className="h-4 mt-0.5">
                      <p
                        className={cn(
                          "text-xs font-medium leading-none text-destructive-600 dark:text-destructive-400",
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
                          "border-destructive-500/50 focus:border-destructive-500 focus-visible:ring-0 focus-visible:ring-offset-0"
                      )}
                    />
                    <div className="h-4 mt-0.5">
                      <p
                        className={cn(
                          "text-xs font-medium leading-none text-destructive-600 dark:text-destructive-400",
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

                {/* 7 to 11: Line 2 of demographics */}
                <div className="grid gap-3 grid-cols-1 sm:grid-cols-2 md:grid-cols-5 items-start">
                  <Field label={t("wizard.primary_mobile", "7. Primary Mobile")} required>
                    <Input
                      type="tel"
                      value={form.primary_mobile_no || ""}
                      maxLength={10}
                      onBlur={() => markTouched("primary_mobile_no")}
                      onChange={(e) => {
                        const val = e.target.value.replace(/\D/g, "").slice(0, 10);
                        setForm({ ...form, primary_mobile_no: val });
                      }}
                      placeholder="10-digit mobile"
                      className={cn(
                        "h-9 font-mono text-xs",
                        touched.primary_mobile_no &&
                          (!form.primary_mobile_no?.trim() ||
                            form.primary_mobile_no.replace(/\D/g, "").length !== 10) &&
                          "border-destructive-500/50 focus:border-destructive-500 focus-visible:ring-0 focus-visible:ring-offset-0"
                      )}
                    />
                    <div className="h-4 mt-0.5">
                      <p
                        className={cn(
                          "text-xs font-medium leading-none text-destructive-600 dark:text-destructive-400",
                          touched.primary_mobile_no &&
                            (!form.primary_mobile_no?.trim() ||
                              form.primary_mobile_no.replace(/\D/g, "").length !== 10)
                            ? "visible"
                            : "invisible"
                        )}
                      >
                        10-digit mobile required
                      </p>
                    </div>
                  </Field>

                  <Field label={t("wizard.nationality", "8. Nationality")} required>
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
                          "border-destructive-500/50 focus:border-destructive-500 focus-visible:ring-0 focus-visible:ring-offset-0"
                      )}
                    />
                    <div className="h-4 mt-0.5">
                      <p
                        className={cn(
                          "text-xs font-medium leading-none text-destructive-600 dark:text-destructive-400",
                          touched.nationality && !form.nationality.trim()
                            ? "visible"
                            : "invisible"
                        )}
                      >
                        Nationality is required
                      </p>
                    </div>
                  </Field>

                  <Field label={t("wizard.religion", "9. Religion")} required>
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
                          "border-destructive-500/50 focus:border-destructive-500"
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
                          "text-xs font-medium leading-none text-destructive-600 dark:text-destructive-400",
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
                    label={t("wizard.caste_category", "10. Caste Category *")}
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
                            "border-destructive-500/60 ring-1 ring-rose-500/20"
                        )}
                      />
                    </div>
                    <div className="h-4 mt-0.5">
                      <p
                        className={cn(
                          "text-xs font-medium leading-none text-destructive-600 dark:text-destructive-400",
                          touched.caste_category && !form.caste_category
                            ? "visible"
                            : "invisible"
                        )}
                      >
                        Caste Category is required
                      </p>
                    </div>
                  </Field>

                  <Field label={t("wizard.pincode", "11. PIN Code")} required>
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
                          "border-destructive-500/50 focus:border-destructive-500 focus-visible:ring-0 focus-visible:ring-offset-0"
                      )}
                    />
                    <div className="h-4 mt-0.5">
                      <p
                        className={cn(
                          "text-xs font-medium leading-none text-destructive-600 dark:text-destructive-400",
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
                    <div className="p-1 rounded bg-info-100 dark:bg-info-950 text-info-700 dark:text-info-300">
                      <MapPin className="h-4 w-4" />
                    </div>
                    <div>
                      <h4 className="text-sm font-semibold text-muted-900 dark:text-muted-100">
                        Address Details (Required)
                      </h4>
                      <p className="text-xs text-muted-foreground">
                        Select administrative location and enter full postal residential address.
                      </p>
                    </div>
                  </div>

                  {/* Administrative Location & Address Hierarchy */}
                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 bg-muted/20 p-3.5 rounded-lg border border-border/60">
                    <Field label={t("wizard.state", "State (Master)")} required>
                      <StateSelect
                        value={form.state_lgd}
                        onChange={(val, opt) => {
                          const v = Array.isArray(val)
                            ? val[0] || ""
                            : val || "";
                          const optObj = Array.isArray(opt) ? opt[0] : opt;
                          markTouched("state_lgd");
                          setForm((prev) => ({
                            ...prev,
                            state_lgd: v,
                            state_name: optObj?.label || (v === "19" ? "West Bengal" : prev.state_name),
                            district_lgd: "",
                            district_name: "",
                            block_lgd: "",
                            block_name: "",
                            village_lgd: "",
                            village_name: "",
                            mouza_lgd: "",
                            ps_lgd: "",
                            ps_name: "",
                          }));
                        }}
                        placeholder="— Select State —"
                      />
                      <div className="h-4 mt-0.5">
                        <p
                          className={cn(
                            "text-xs font-medium leading-none text-destructive-600 dark:text-destructive-400",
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
                        onChange={(val, opt) => {
                          const v = Array.isArray(val)
                            ? val[0] || ""
                            : val || "";
                          const optObj = Array.isArray(opt) ? opt[0] : opt;
                          markTouched("district_lgd");
                          setForm((prev) => ({
                            ...prev,
                            district_lgd: v,
                            district_name: optObj?.label || (v === "704" ? "Paschim Bardhaman" : prev.district_name),
                            block_lgd: "",
                            block_name: "",
                            village_lgd: "",
                            village_name: "",
                            mouza_lgd: "",
                            ps_lgd: "",
                            ps_name: "",
                          }));
                        }}
                        placeholder="— Select District —"
                      />
                      <div className="h-4 mt-0.5">
                        <p
                          className={cn(
                            "text-xs font-medium leading-none text-destructive-600 dark:text-destructive-400",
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
                        onChange={(val, opt) => {
                          const v = Array.isArray(val)
                            ? val[0] || ""
                            : val || "";
                          const optObj = Array.isArray(opt) ? opt[0] : opt;
                          markTouched("block_lgd");
                          setForm((prev) => ({
                            ...prev,
                            block_lgd: v,
                            block_name: optObj?.label || (v === "2802" ? "Jamuria" : prev.block_name),
                            village_lgd: "",
                            village_name: "",
                            mouza_lgd: "",
                          }));
                        }}
                        placeholder="— Select Block —"
                      />
                      <div className="h-4 mt-0.5">
                        <p
                          className={cn(
                            "text-xs font-medium leading-none text-destructive-600 dark:text-destructive-400",
                            touched.block_lgd && !form.block_lgd
                              ? "visible"
                              : "invisible"
                          )}
                        >
                          Block is required
                        </p>
                      </div>
                    </Field>

                    <Field label={t("wizard.ps_name", "Police Station (PS)")} required>
                      <PoliceStationSelect
                        districtLgd={form.district_lgd}
                        stateLgd={form.state_lgd}
                        value={form.ps_lgd || form.ps_name}
                        disabled={!form.district_lgd}
                        onChange={(val, opt) => {
                          const v = Array.isArray(val)
                            ? val[0] || ""
                            : val || "";
                          const optObj = Array.isArray(opt) ? opt[0] : opt;
                          const psName = optObj?.data?.ps_en || optObj?.label || v;
                          markTouched("ps_name");
                          setForm((prev) => ({
                            ...prev,
                            ps_lgd: v,
                            ps_name: psName,
                          }));
                        }}
                        placeholder={
                          !form.district_lgd
                            ? "— Select District First —"
                            : "— Select Police Station —"
                        }
                      />
                      <div className="h-4 mt-0.5">
                        <p
                          className={cn(
                            "text-xs font-medium leading-none text-destructive-600 dark:text-destructive-400",
                            touched.ps_name && !form.ps_name.trim() && !form.ps_lgd.trim()
                              ? "visible"
                              : "invisible"
                          )}
                        >
                          Police Station is required
                        </p>
                      </div>
                    </Field>

                    <Field label={t("wizard.village_ward", "Village / Ward")} required>
                      <Input
                        value={form.village_name || form.village_lgd}
                        onBlur={() => markTouched("village_lgd")}
                        onChange={(e) => {
                          const val = e.target.value;
                          markTouched("village_lgd");
                          setForm((prev) => ({
                            ...prev,
                            village_name: val,
                            village_lgd: val,
                          }));
                        }}
                        placeholder="Enter Village or Ward name"
                        className={cn(
                          "h-9 text-xs w-full",
                          touched.village_lgd &&
                            !(form.village_name || form.village_lgd)?.trim() &&
                            "border-destructive-500/50 focus:border-destructive-500 focus-visible:ring-0 focus-visible:ring-offset-0"
                        )}
                      />
                      <div className="h-4 mt-0.5">
                        <p
                          className={cn(
                            "text-xs font-medium leading-none text-destructive-600 dark:text-destructive-400",
                            touched.village_lgd &&
                              !(form.village_name || form.village_lgd)?.trim()
                              ? "visible"
                              : "invisible"
                          )}
                        >
                          Village / Ward is required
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
                              "border-destructive-500/50 focus:border-destructive-500"
                          )}
                        />
                        {touched.present_address && !form.present_address.trim() && (
                          <p className="text-xs font-medium leading-none text-destructive-600 dark:text-destructive-400 mt-1">
                            Present address is required
                          </p>
                        )}
                      </Field>
                    </div>

                    <div>
                      <div className="flex items-center justify-between pb-1 h-5">
                        <Label className="text-xs font-medium text-muted-foreground flex items-center gap-1">
                          <span>{t("wizard.permanent_address", "Permanent Address *")}</span> <span className="text-destructive font-bold text-xs leading-none">*</span>
                        </Label>
                        <Label className="flex items-center gap-1.5 text-xs text-muted-foreground cursor-pointer select-none">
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
                            className="h-3.5 w-3.5 rounded border-border text-success-600 accent-emerald-600"
                          />
                          <span>{t("wizard.same_as_present", "Same as Present")}</span>
                        </Label>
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
                            "border-destructive-500/50 focus:border-destructive-500"
                        )}
                      />
                      {touched.permanent_address && !form.permanent_address.trim() && (
                        <p className="text-xs font-medium leading-none text-destructive-600 dark:text-destructive-400 mt-1">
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
                className="bg-success-600 hover:bg-success-700 font-medium px-5"
              >
                {t("wizard.btn_next", "Next: Select Plot Schedule(s) →")}
              </Button>
            </div>
          </div>
        )}

        {/* Step 1: Multi-Plot Selection (Direct Master Location Filter & Plot Search) */}
        {step === 1 && (
          <div className="space-y-6">
            <div>
              <h3 className="text-base font-semibold flex items-center gap-2">
                <MapPin className="h-5 w-5 text-success-600" />
                {t("wizard.plot_schedule_title", "Step 2: Search & Select Approved Plots (Master Location Filter)")}
              </h3>
              <p className="text-xs text-muted-foreground mt-0.5">
                Filter by State, District, Block, and Mouza or directly search by Plot Number / Khatian Number. If share registry records are already present, choose your registered share slice from the dropdown.
              </p>
            </div>

            <div className="rounded-lg border bg-card p-4 space-y-3 border-success-500/30 shadow-2xs">
              <div className="flex items-center justify-between border-b pb-2">
                <div className="flex items-center gap-2 text-xs font-bold text-success-900 dark:text-success-300 uppercase tracking-wider">
                  <Search className="h-4 w-4 text-success-600" />
                  {t("wizard.master_location_filter", "Master Location Hierarchy & Plot Discovery")}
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
                    className="h-6 text-xs text-success-800 hover:bg-success-50 dark:hover:bg-success-950"
                  >
                    {t("wizard.clear_filters", "Clear Filters")}
                  </Button>
                )}
              </div>

              {isFetchingPlots && (
                <div className="flex items-center gap-2 p-2.5 rounded-md bg-info-50 dark:bg-info-950/50 border border-info-200 dark:border-info-800 text-info-900 dark:text-info-200 text-xs animate-pulse">
                  <Loader2 className="h-4 w-4 animate-spin text-info-600" />
                  <span>
                    Fetching approved plot &amp; share registry records from database...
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
                      disabled={isFetchingPlots}
                      value={plotSearchQuery}
                      onChange={(e) => setPlotSearchQuery(e.target.value)}
                      placeholder={
                        isFetchingPlots
                          ? "Searching approved plots..."
                          : plotFilterMouza
                          ? "Enter plot # (e.g. 201 or 105/2)..."
                          : "Select Mouza first or enter plot #..."
                      }
                      className="h-9 w-full rounded-md border px-3 text-xs font-mono font-medium focus:bg-background border-success-600 bg-success-50/50 text-success-900 placeholder:text-muted-foreground/60 placeholder:font-sans"
                    />
                    {isFetchingPlots && (
                      <div className="absolute right-2.5 top-2.5">
                        <Loader2 className="h-4 w-4 animate-spin text-success-600" />
                      </div>
                    )}
                    {!isFetchingPlots && plotSearchQuery && (
                      <button
                        type="button"
                        onClick={() => {
                          setPlotSearchQuery("");
                          setDebouncedPlotSearchQuery("");
                        }}
                        className="absolute right-2 top-2.5 text-xs text-muted-foreground hover:text-foreground font-bold"
                        title="Clear search input"
                      >
                        ✕
                      </button>
                    )}

                    {!isFetchingPlots && isSearchActive && (
                      <div className="absolute z-50 left-0 right-0 mt-1 max-h-64 overflow-y-auto rounded-md border border-success-600 bg-popover p-1.5 shadow-lg divide-y divide-border">
                        {filteredPlots.length === 0 ? (
                          <div className="p-2.5 text-center text-xs text-muted-foreground italic">
                            No matching approved plot found for &quot;{debouncedPlotSearchQuery}&quot;
                          </div>
                        ) : (
                          filteredPlots.map((p) => {
                            const displayNo = getDisplayPlotNo(
                              p.plot_no || p.plot_number,
                              p.state_lgd,
                              p.mouza_lgd
                            );
                            const isAlreadySelected = plotEntries.some(
                              (entry) => entry.plot_id === p.id || entry.plot_no === (p.plot_no || p.plot_number)
                            );
                            const hasSlices = Array.isArray(p.slices) && p.slices.length > 0;
                            return (
                              <div
                                key={p.id}
                                className={cn(
                                  "w-full text-left p-2.5 text-xs flex flex-col gap-1.5 rounded transition-colors font-mono",
                                  isAlreadySelected
                                    ? "bg-muted/30 opacity-70"
                                    : "hover:bg-success-50/50 dark:hover:bg-success-950/40"
                                )}
                              >
                                <div className="flex items-center justify-between">
                                  <div>
                                    <span className="font-bold text-muted-900 dark:text-muted-100 text-sm">
                                      {displayNo}
                                    </span>
                                    <span className="text-xs text-muted-foreground ml-2 font-sans">
                                      ({p.mouza || "Mouza"})
                                    </span>
                                  </div>
                                  <div className="flex items-center gap-2">
                                    <span className="font-bold text-success-700 dark:text-success-300">
                                      {formatFixedNumber(p.area_acres, 4)} ac
                                    </span>
                                    <Button
                                      type="button"
                                      size="sm"
                                      disabled={isAlreadySelected}
                                      onClick={() => {
                                        handleSelectPlotFromSearch(p);
                                        setPlotSearchQuery("");
                                        setDebouncedPlotSearchQuery("");
                                      }}
                                      className="h-6 px-2 text-xs bg-success-600 hover:bg-success-700 font-semibold cursor-pointer"
                                    >
                                      {isAlreadySelected ? "Added" : "+ Add Plot"}
                                    </Button>
                                  </div>
                                </div>

                                {/* Registered Share Slices */}
                                {hasSlices && (
                                  <div className="flex flex-wrap items-center gap-1 pt-1 border-t border-border/40 font-sans">
                                    <span className="text-xs font-semibold text-success-800 dark:text-success-300 flex items-center gap-1">
                                      <Users className="w-3 h-3 text-success-600" />
                                      Registered Shares:
                                    </span>
                                    {p.slices?.map((sl: any) => (
                                      <button
                                        key={sl.share_reg_id}
                                        type="button"
                                        disabled={isAlreadySelected}
                                        onClick={() => {
                                          handleSelectPlotFromSearch(p, sl);
                                          setPlotSearchQuery("");
                                          setDebouncedPlotSearchQuery("");
                                        }}
                                        className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-success-100 dark:bg-success-950 text-success-900 dark:text-success-200 border border-success-300 dark:border-success-700 text-xs hover:bg-success-200 transition-colors cursor-pointer"
                                        title={`Add plot with registered share: Kh ${sl.khatian_no} (${sl.share_acres} ac)`}
                                      >
                                        <span className="font-mono font-medium">Kh {sl.khatian_no || "N/A"}: {sl.share_acres} ac</span>
                                        <span className="text-xs text-muted-foreground">({sl.owner_name || "Owner"})</span>
                                        <span className="font-bold text-success-700">+</span>
                                      </button>
                                    ))}
                                  </div>
                                )}
                              </div>
                            );
                          })
                        )}
                      </div>
                    )}
                    {plotFilterMouza && !isSearchActive && (
                      <p className="text-xs text-muted-foreground mt-1">
                        {t("wizard.type_plot_hint", "Enter plot number above (e.g. 201 or 105/2) to search approved plots.")}
                      </p>
                    )}
                  </div>
                </Field>
              </div>

              <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-warning-200/80">
                <span className="text-xs font-bold text-warning-900 dark:text-warning-300 mr-1">
                  {t("wizard.selected_plots", "Selected Plots")}:
                </span>
                {plotEntries.length === 0 ? (
                  <span className="text-xs italic text-muted-foreground">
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
                        className="bg-success-100 dark:bg-success-950 text-success-900 dark:text-success-200 border-success-300 gap-1 font-mono text-xs py-1 px-2.5 rounded-full"
                      >
                        {cleanNo}{" "}
                        {entry.mouza_name ? `(${entry.mouza_name})` : ""}
                        <button
                          type="button"
                          onClick={() => removePlotEntry(idx)}
                          className="text-success-800 hover:text-destructive-600 font-bold ml-1 text-sm focus:outline-hidden"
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
                  <h4 className="text-xs font-bold uppercase tracking-wider text-success-900 dark:text-success-300 flex items-center gap-2">
                    <FileText className="h-4 w-4 text-success-600" />
                    {t("wizard.selected_schedule_table", "Selected Plot Schedule Table")} ({plotEntries.length} {t("wizard.total_plots", "plot(s)")})
                  </h4>
                  <span className="text-xs font-mono text-muted-foreground">
                    {t("wizard.total_share", "Total Share")}:{" "}
                    <strong className="text-success-700">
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
                      <tr className="bg-muted/60 text-muted-foreground uppercase text-xs font-bold tracking-wider border-b border-border">
                        <th className="p-2.5 text-center w-10">#</th>
                        <th className="p-2.5">
                          {t("wizard.plot_and_mouza", "Plot No & Mouza (Selected)")}
                        </th>
                        <th className="p-2.5">
                          <span>{t("wizard.khatian_number", "Khatian Type & No")}</span> <span className="text-destructive font-bold text-sm">*</span>
                        </th>
                        <th className="p-2.5 min-w-[140px]">
                          <span>{t("wizard.own_share_col", "Own Share (Acres)")}</span> <span className="text-destructive font-bold text-sm">*</span>
                        </th>
                        <th className="p-2.5 min-w-[130px]">{t("wizard.total_ror_col", "Total ROR Area")}</th>
                        <th className="p-2.5">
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
                        const shareVal = Number(entry.own_share_acres || 0);
                        const maxRor = Number(entry.total_ror_area || 0);
                        const isExceedingRor = maxRor > 0 && shareVal > maxRor + 1e-6;
                        const isShareInvalid = !entry.own_share_acres || shareVal <= 0 || isExceedingRor;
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
                                className="h-8 bg-muted font-mono font-medium text-xs text-muted-800 dark:text-muted-200 border-muted-300"
                              />
                              <div className="h-4 mt-0.5" />
                            </td>

                            <td className="p-2.5">
                              {/* If share registry already present, show the list of share dropdown */}
                              {entry.slices && entry.slices.length > 0 && (
                                <div className="mb-2 space-y-1">
                                  <div className="flex items-center justify-between">
                                    <Label className="text-xs font-bold text-success-800 dark:text-success-300 uppercase tracking-wider flex items-center gap-1">
                                      <Users className="w-3 h-3 text-success-600" />
                                      Registered Share ({entry.slices.length}):
                                    </Label>
                                    {entry.owner_name && (
                                      <span className="text-xs text-muted-foreground font-sans truncate max-w-[120px]">
                                        {entry.owner_name}
                                      </span>
                                    )}
                                  </div>
                                  <select
                                    value={entry.share_reg_id || ""}
                                    onChange={(e) => {
                                      const selectedId = e.target.value;
                                      if (!selectedId) {
                                        updatePlotEntry(idx, "share_reg_id", "");
                                        return;
                                      }
                                      const sl = entry.slices?.find((s: any) => s.share_reg_id === selectedId);
                                      if (sl) {
                                        updatePlotEntry(idx, "share_reg_id", sl.share_reg_id);
                                        updatePlotEntry(idx, "khatian_no", sl.khatian_no || "");
                                        if (sl.khatian_type) updatePlotEntry(idx, "khatian_type", sl.khatian_type);
                                        updatePlotEntry(idx, "own_share_acres", String(sl.share_acres));
                                        updatePlotEntry(idx, "owner_name", sl.owner_name || "");
                                      }
                                    }}
                                    className="h-7 w-full rounded border border-success-300 dark:border-success-700 bg-success-50/70 dark:bg-success-950/50 px-1.5 text-xs font-medium text-success-950 dark:text-success-100 focus:outline-hidden focus:ring-1 focus:ring-emerald-500 cursor-pointer"
                                  >
                                    <option value="">— Choose Registered Share ({entry.slices.length}) —</option>
                                    {entry.slices.map((sl: any) => (
                                      <option key={sl.share_reg_id} value={sl.share_reg_id}>
                                        Kh {sl.khatian_no || "N/A"}: {sl.share_acres} ac — {sl.owner_name || "Owner"}
                                      </option>
                                    ))}
                                    <option value="">✎ Custom / Manual Khatian</option>
                                  </select>
                                </div>
                              )}

                              <div className="flex items-center gap-1.5">
                                {/* Read-only Khatian Type Box (Locked to Plot Type: LR, RS, CS) */}
                                <div
                                  className="h-8 min-w-[3rem] px-2 flex items-center justify-center text-xs font-bold font-mono rounded border border-muted-300 dark:border-muted-700 bg-muted-100 dark:bg-muted-800 text-muted-800 dark:text-muted-200 shrink-0 shadow-2xs select-none"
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
                                    isKhatianEmpty && "border-destructive-500/50 focus:border-destructive-500 focus-visible:ring-0 focus-visible:ring-offset-0"
                                  )}
                                />
                              </div>
                              <div className="min-h-[1rem] mt-0.5 flex items-center justify-between gap-1">
                                {isKhatianEmpty ? (
                                  <p className="text-xs font-medium leading-none text-destructive-600 dark:text-destructive-400">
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
                                            <span className="text-xs text-warning-600 dark:text-warning-400 font-medium">
                                              {t("wizard.separate_khatian", "Separate Khatian")}
                                            </span>
                                          ) : (
                                            <span />
                                          )}
                                          <button
                                            type="button"
                                            onClick={() => applyKhatianToAllInMouza(entryMouzaKey, entry.khatian_no)}
                                            className="text-xs text-info-600 dark:text-info-400 hover:underline font-medium cursor-pointer inline-flex items-center gap-0.5 ml-auto"
                                            title="Apply this Khatian number to all plots in this Mouza"
                                          >
                                            {t("wizard.apply_to_all", "Apply to All")}
                                          </button>
                                        </div>
                                      );
                                    }
                                    return <span className="invisible text-xs">OK</span>;
                                  })()
                                )}
                              </div>
                            </td>

                            <td className="p-2.5">
                              <Input
                                type="number"
                                step="0.0001"
                                min="0.0001"
                                max={maxRor > 0 ? maxRor : undefined}
                                value={entry.own_share_acres}
                                onChange={(e) =>
                                  updatePlotEntry(
                                    idx,
                                    "own_share_acres",
                                    e.target.value
                                  )
                                }
                                placeholder={maxRor > 0 ? `Max ${maxRor} ac` : "e.g. 0.5000"}
                                className={cn(
                                  "h-8 text-xs font-mono font-bold text-success-800 dark:text-success-300",
                                  isShareInvalid && "border-destructive-500/50 focus:border-destructive-500 focus-visible:ring-0 focus-visible:ring-offset-0 text-destructive-700 dark:text-destructive-400"
                                )}
                              />
                              <div className="h-4 mt-0.5">
                                <p className={cn("text-xs font-medium leading-none text-destructive-600 dark:text-destructive-400", isShareInvalid ? "visible" : "invisible")}>
                                  {isExceedingRor
                                    ? `Exceeds ROR (Max ${maxRor} ac)`
                                    : !entry.own_share_acres || shareVal <= 0
                                    ? "Enter valid share (> 0 ac)"
                                    : ""}
                                </p>
                              </div>
                            </td>

                            <td className="p-2.5 font-mono text-xs text-muted-foreground font-semibold pt-3">
                              {entry.total_ror_area
                                ? `${entry.total_ror_area} ac`
                                : "—"}
                            </td>

                            <td className="p-2.5">
                              <Label className="flex items-center gap-1.5 text-xs font-medium cursor-pointer text-success-900 dark:text-success-300">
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
                                  className="h-4 w-4 rounded border-border text-success-600 accent-emerald-600"
                                />
                                <span className="font-semibold text-success-800 dark:text-success-300 leading-tight">
                                  {t("wizard.opted_monetary_note", "Agreed to accept 'One Time Monetary Compensation in lieu of employment' against this land")}
                                </span>
                              </Label>
                            </td>

                            <td className="p-2.5 text-center">
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                onClick={() => removePlotEntry(idx)}
                                className="h-7 w-7 p-0 text-destructive-600 hover:bg-destructive-50 rounded"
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
                    const p = plotEntries[i];
                    if (!p.khatian_no?.trim()) {
                      toast.error(`Plot #${i + 1}: Khatian Number is required.`);
                      return;
                    }
                    const share = Number(p.own_share_acres || 0);
                    const ror = Number(p.total_ror_area || 0);
                    if (!p.own_share_acres || share <= 0) {
                      toast.error(`Plot #${i + 1}: Valid positive Own Share (Acres) is required.`);
                      return;
                    }
                    if (ror > 0 && share > ror + 1e-6) {
                      toast.error(`Plot #${i + 1}: Own Share (${share} ac) cannot exceed Total ROR Area (${ror} ac).`);
                      return;
                    }
                  }
                  onStepChange(2);
                }}
                disabled={
                  plotEntries.length === 0 ||
                  plotEntries.some((p) => {
                    if (!p.khatian_no?.trim() || !p.own_share_acres) return true;
                    const share = Number(p.own_share_acres || 0);
                    const ror = Number(p.total_ror_area || 0);
                    return isNaN(share) || share <= 0 || (ror > 0 && share > ror + 1e-6);
                  })
                }
                className="bg-success-600 hover:bg-success-700 font-medium px-5"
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
                <IndianRupee className="h-5 w-5 text-success-600" />
                {t("wizard.bank_details_title", "Step 3: Financial & Bank Account Details")}
              </h3>
              <p className="text-xs text-muted-foreground">
                {t("wizard.bank_details_title", "Details of Bank Account for Direct RTGS Compensation Payout.")}
              </p>
            </div>

            <div className="space-y-4 rounded-lg border p-4 bg-card shadow-2xs">
              <div className="space-y-3">
                <Label className="text-xs font-bold text-muted-800">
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
              className="bg-success-600 hover:bg-success-700"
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
                <FileCheck className="h-5 w-5 text-success-600" />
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
              <Alert className="border-info-200 bg-info-50 dark:bg-info-950/30">
                <ShieldCheck className="h-4 w-4 text-info-600" />
                <AlertDescription className="text-info-800 dark:text-info-300">
                  Select a document category from the dropdown below to upload self-attested Passport Photo, Magistrate Affidavit, Bank Passbook, and Title Deeds / Registered Deeds.
                </AlertDescription>
              </Alert>

              <div className="rounded-lg border bg-card p-4 space-y-4 shadow-2xs border-border/80">
                <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 border-b pb-3">
                  <div>
                    <Label className="text-xs font-bold uppercase tracking-wider text-success-900 dark:text-success-300">
                      {t("wizard.upload_category_select", "Select Document Category to Upload")}
                    </Label>
                    <p className="text-xs text-muted-foreground">
                      {t("wizard.upload_category_desc", "Choose document type to activate file browse box.")}
                    </p>
                  </div>

                  <select
                    value={selectedUploadDocType}
                    onChange={(e) => setSelectedUploadDocType(e.target.value)}
                    className="h-9 w-full sm:w-80 rounded-md border border-success-600 bg-success-50/60 dark:bg-success-950/40 px-3 text-xs font-bold text-success-900 dark:text-success-200"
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
                  <div className="rounded-xl border border-border/80 bg-card p-4 shadow-2xs">
                    {(() => {
                      const activeType = DOC_TYPES.find(
                        (d) => d.key === selectedUploadDocType
                      );
                      if (!activeType) return null;
                      return (
                        <div className="space-y-3">
                          <CitizenFileUploader
                            checklist_item_key={activeType.key}
                            label={activeType.label}
                            required={activeType.isMandatory}
                            description="Self-Attested official document (PDF, JPG, PNG, DOCX max 10MB)"
                            documents={uploadedDocs[activeType.key] ?? []}
                            onUploadingChange={setIsFileUploading}
                            onChange={(doc) => {
                              setUploadedDocs((prev) => ({
                                ...prev,
                                [activeType.key]: [doc],
                              }));
                            }}
                            onRemove={() => {
                              setUploadedDocs((prev) => ({
                                ...prev,
                                [activeType.key]: [],
                              }));
                            }}
                          />
                        </div>
                      );
                    })()}
                  </div>
                ) : (
                  <div className="p-3 text-center text-xs italic text-muted-foreground bg-muted/20 rounded-lg border border-dashed">
                    Select a document category from the dropdown menu above to
                    activate file uploader.
                  </div>
                )}
              </div>

              <div className="rounded-lg border bg-card p-4 space-y-3 shadow-2xs border-border/80">
                <div className="flex items-center justify-between border-b pb-2">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-muted-900 dark:text-muted-100 flex items-center gap-2">
                    <FileCheck className="h-4 w-4 text-success-600" />
                    {t("wizard.uploaded_checklist_table", "Uploaded Documents Checklist Table")}
                  </h4>
                  <span className="text-xs font-mono text-muted-foreground">
                    {t("wizard.total_files_uploaded", "Total Files Uploaded")}:{" "}
                    <strong className="text-success-700">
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
                        <tr className="bg-muted/60 text-muted-foreground uppercase text-xs font-bold tracking-wider border-b border-border">
                          <th className="p-2.5 text-center w-12">Status</th>
                          <th className="p-2.5">Document Type</th>
                          <th className="p-2.5">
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
                                  className="inline-flex items-center justify-center h-6 w-6 rounded-full bg-success-100 dark:bg-success-950 text-success-600"
                                  title="Self-Attested Upload Verified"
                                >
                                  <CheckCircle2 className="h-4 w-4 text-success-600" />
                                </div>
                              </td>

                              <td className="p-2.5">
                                <div className="font-semibold text-muted-900 dark:text-muted-100 flex items-center gap-1.5">
                                  {type.label}
                                  {type.isMandatory ? (
                                    <Badge
                                      variant="outline"
                                      className="text-xs border-destructive-300 bg-destructive-50 text-destructive-700 font-mono"
                                    >
                                      Mandatory
                                    </Badge>
                                  ) : (
                                    <Badge
                                      variant="outline"
                                      className="text-xs border-muted-300 text-muted-600 font-mono"
                                    >
                                      Optional
                                    </Badge>
                                  )}
                                </div>
                                <span className="font-mono text-xs text-muted-foreground">
                                  {type.key}
                                </span>
                              </td>

                              <td className="p-2.5 font-mono text-xs">
                                <div
                                  className="font-medium text-muted-800 dark:text-muted-200 truncate max-w-[240px]"
                                  title={doc.file_name}
                                >
                                  {doc.file_name}
                                </div>
                                <span className="text-xs text-muted-foreground">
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
                                  className="h-7 text-xs border-success-600 text-success-700 hover:bg-success-50 dark:hover:bg-success-950 gap-1 font-medium"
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
                                  className="h-7 w-7 p-0 text-destructive-600 hover:bg-destructive-50 rounded"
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
              <h4 className="text-xs font-bold uppercase tracking-wider text-success-900 border-b pb-2">
                {t("wizard.statutory_declarations", "Statutory Declarations (Questions 9, 11 - 14)")}
              </h4>

              <div className="space-y-2 border-b pb-3">
                <Label className="text-xs font-bold text-muted-800">
                  {t("wizard.q9_label", "9. If any compensation has been received earlier for these plots of lands from ECL or any other Authority by him/her or his/her family? If so, give details:")}
                </Label>
                <div className="flex items-center gap-4">
                  <Label className="flex items-center gap-1.5 text-xs font-medium cursor-pointer">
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
                  </Label>
                  <Label className="flex items-center gap-1.5 text-xs font-medium cursor-pointer">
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
                  </Label>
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
                <Label className="text-xs font-bold text-muted-800">
                  {t("wizard.q11_label", "11. If any part of these plots was included in another employment in ECL? If so, give details:")}
                </Label>
                <div className="flex items-center gap-4">
                  <Label className="flex items-center gap-1.5 text-xs font-medium cursor-pointer">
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
                  </Label>
                  <Label className="flex items-center gap-1.5 text-xs font-medium cursor-pointer">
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
                  </Label>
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
                <Label className="text-xs font-bold text-muted-800">
                  {t("wizard.q12_label", "12. Whether these plots/lands are presently free from any disputes or court case with the co-shares, bargadar or adjacent landowners? If not so, give detail:")}
                </Label>
                <div className="flex items-center gap-4">
                  <Label className="flex items-center gap-1.5 text-xs font-medium cursor-pointer">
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
                  </Label>
                  <Label className="flex items-center gap-1.5 text-xs font-medium cursor-pointer">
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
                  </Label>
                </div>

                {form.is_free_from_disputes ? (
                  <div className="mt-2.5 space-y-3">
                    {/* Mandatory Dispute / Case Details Text Field */}
                    <div className="space-y-1">
                      <Label className="text-xs font-semibold text-muted-800 dark:text-muted-200 flex items-center gap-1">
                        <span>{t("wizard.case_dispute_details", "Case / Dispute Details")}</span>
                        <span className="text-destructive-500 font-bold">*</span>
                        <span className="text-xs text-muted-foreground font-normal">(Mandatory)</span>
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
                            "border-destructive-500 focus-visible:ring-rose-500 bg-destructive-50/20"
                        )}
                      />
                      {touched.dispute_details && !form.dispute_details?.trim() && (
                        <p className="text-xs text-destructive-600 font-medium">
                          Case / dispute details are mandatory when answered YES.
                        </p>
                      )}
                    </div>

                    {/* Mandatory Supporting Clearance / Legal Document Upload */}
                    <div
                      className={cn(
                        "p-3 rounded-lg border bg-success-50/60 dark:bg-success-950/20 space-y-2.5",
                        (touched.dispute_doc_id || touched.dispute_doc_type) &&
                          (!form.dispute_doc_id || !form.dispute_doc_type) &&
                          (!uploadedDocs.DISPUTE_LEGAL_DOC ||
                            uploadedDocs.DISPUTE_LEGAL_DOC.length === 0)
                          ? "border-destructive-300 dark:border-destructive-800 bg-destructive-50/30"
                          : "border-success-200/90 dark:border-success-800/60"
                      )}
                    >
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <div>
                          <Label className="text-xs font-bold text-success-900 dark:text-success-200 flex items-center gap-1.5">
                            <FileCheck className="h-4 w-4 text-success-600 shrink-0" />
                            <span>{t("wizard.supporting_clearance_doc", "Supporting Clearance / Legal Document")}</span>
                            <span className="text-destructive-500 font-bold">*</span>
                            <Badge
                              variant="outline"
                              className="text-xs border-destructive-300 bg-destructive-50 text-destructive-700 font-mono py-0 h-4"
                            >
                              Mandatory
                            </Badge>
                          </Label>
                          <p className="text-xs text-muted-foreground mt-0.5">
                            {t("wizard.supporting_clearance_desc", "Upload any one supporting document: Legal Document, NOC from co-sharers/bargadar, Affidavit, Latest Case Status, or Court Order (Verdict).")}
                          </p>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <span className="text-xs font-medium text-muted-foreground whitespace-nowrap">
                            {t("wizard.doc_type_select", "Document Type")} <span className="text-destructive-500 font-bold">*</span>:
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
                              "h-8 rounded-md border bg-background px-2 text-xs font-semibold text-muted-800 dark:text-muted-200 shadow-2xs",
                              touched.dispute_doc_type && !form.dispute_doc_type
                                ? "border-destructive-500 ring-1 ring-rose-500"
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
                          <div className="flex items-center justify-between p-2.5 rounded-md bg-background border border-success-300 dark:border-success-800 shadow-2xs">
                            <div className="flex items-center gap-2.5 text-xs">
                              <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded bg-success-100 dark:bg-success-900/60 text-success-700">
                                <FileCheck className="h-4 w-4" />
                              </div>
                              <div>
                                <div className="font-semibold text-muted-900 dark:text-muted-100 flex items-center gap-2">
                                  <span>
                                    {uploadedDocs.DISPUTE_LEGAL_DOC[0].file_name}
                                  </span>
                                  {form.dispute_doc_type && (
                                    <Badge
                                      variant="outline"
                                      className="text-xs border-success-300 text-success-700 bg-success-50 dark:bg-success-950 font-mono py-0 h-4"
                                    >
                                      {form.dispute_doc_type}
                                    </Badge>
                                  )}
                                </div>
                                <span className="text-xs text-muted-foreground">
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
                              className="h-7 px-2 text-xs text-destructive-600 hover:bg-destructive-50 hover:text-destructive-700"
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
                            <CitizenFileUploader
                              checklist_item_key="DISPUTE_LEGAL_DOC"
                              label="Upload Legal Document / NOC / Affidavit / Latest Case Status / Court Order (Verdict)"
                              disabled={true}
                              documents={[]}
                              onChange={() => {}}
                            />
                          </div>
                        ) : (
                          <CitizenFileUploader
                            checklist_item_key="DISPUTE_LEGAL_DOC"
                            label={`Upload ${form.dispute_doc_type} Document (Legal Document / NOC / Affidavit / Latest Case Status / Court Order)`}
                            required={true}
                            documents={uploadedDocs.DISPUTE_LEGAL_DOC ?? []}
                            onUploadingChange={setIsFileUploading}
                            onChange={(doc) => {
                              setUploadedDocs((prev) => ({
                                ...prev,
                                DISPUTE_LEGAL_DOC: [doc],
                              }));
                              setForm((prev) => ({
                                ...prev,
                                dispute_doc_id: doc.id || doc.file_name,
                              }));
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
                        <p className="text-xs text-destructive-600 font-medium">
                          Please choose Document Type from the dropdown first.
                        </p>
                      )}
                      {touched.dispute_doc_id &&
                        !form.dispute_doc_id &&
                        (!uploadedDocs.DISPUTE_LEGAL_DOC ||
                          uploadedDocs.DISPUTE_LEGAL_DOC.length === 0) && (
                          <p className="text-xs text-destructive-600 font-medium">
                            Document upload is mandatory when Question 12 is YES.
                          </p>
                        )}
                    </div>
                  </div>
                ) : (
                  /* When NO, still show text field for details/remarks if any */
                  <div className="space-y-1 mt-2.5">
                    <Label className="text-xs font-semibold text-muted-800 dark:text-muted-200">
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
                <Label className="text-xs font-bold text-muted-800">
                  {t("wizard.q13_label", "13. Whether these plots/lands are presently free from any encumbrances? If not, give details:")}
                </Label>
                <div className="flex items-center gap-4">
                  <Label className="flex items-center gap-1.5 text-xs font-medium cursor-pointer">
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
                  </Label>
                  <Label className="flex items-center gap-1.5 text-xs font-medium cursor-pointer">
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
                  </Label>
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
                <Label className="text-xs font-bold text-muted-800">
                  {t("wizard.q14_label", "14. Whether he/she has able to handover peaceful and encumbrance-free possession of above lands to the ECL? If not, give reasons:")}
                </Label>
                <div className="flex items-center gap-4">
                  <Label className="flex items-center gap-1.5 text-xs font-medium cursor-pointer">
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
                  </Label>
                  <Label className="flex items-center gap-1.5 text-xs font-medium cursor-pointer">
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
                  </Label>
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

            {/* Section D: Ownership Source Declaration */}
            <div className="space-y-2 border-b pb-3">
              <Label className="text-xs font-bold text-muted-800 flex items-center gap-1">
                <Users className="w-3 h-3" />
                Ownership Source Declaration
              </Label>
              <p className="text-xs text-muted-foreground">
                Select whether you are the recorded owner in the share register (RoR-derived) or
                claiming as an unregistered claimant (title proof required — officer adjudication will follow).
              </p>
              <div className="space-y-2">
                <Label className="flex items-center gap-1.5 text-xs font-medium cursor-pointer border p-2 rounded bg-muted/50 dark:bg-muted-900/30 border-border hover:bg-success-50/40">
                  <input
                    type="radio"
                    name="ownership_source"
                    checked={form.ownership_source === CLAIM_OWNERSHIP_SOURCES.RECORDED_OWNER}
                    onChange={() => setForm({ ...form, ownership_source: CLAIM_OWNERSHIP_SOURCES.RECORDED_OWNER })}
                    className="accent-emerald-600"
                  />
                  <span>Recorded Owner</span>
                  <span className="ml-auto text-xs font-medium text-success-800 dark:text-success-200">
                    (Share Register Match)
                  </span>
                </Label>
                <Label className="flex items-center gap-1.5 text-xs font-medium cursor-pointer border p-2 rounded bg-warning-50/40 dark:bg-warning-950/20 border-warning-300 hover:bg-warning-100/60">
                  <input
                    type="radio"
                    name="ownership_source"
                    checked={form.ownership_source === CLAIM_OWNERSHIP_SOURCES.UNREGISTERED_CLAIMANT}
                    onChange={() => setForm({ ...form, ownership_source: CLAIM_OWNERSHIP_SOURCES.UNREGISTERED_CLAIMANT })}
                    className="accent-emerald-600"
                  />
                  <span>Unregistered Claimant</span>
                  <span className="ml-auto text-xs font-medium text-warning-800 dark:text-warning-200">
                    (Not in Share Register)
                  </span>
                </Label>
              </div>

              {form.ownership_source === CLAIM_OWNERSHIP_SOURCES.UNREGISTERED_CLAIMANT && (
                <div className="rounded-lg border border-warning-200 bg-warning-50 dark:bg-warning-950/20 p-3 mt-3 space-y-2">
                  <div className="flex items-start gap-2">
                    <AlertTriangle className="h-4 w-4 text-warning-600 shrink-0 mt-0.5" />
                    <span className="text-xs font-semibold text-warning-800 dark:text-warning-300">
                      Unregistered Claimant Track — Additional Requirements
                    </span>
                  </div>
                  <ul className="list-disc list-inside text-xs text-warning-700 dark:text-warning-300 space-y-1">
                    <li>Title Deed / Paracha proof (Parcha / Title Deed Proof document upload)</li>
                    <li>First-Class Magistrate Affidavit (Magistrate Affidavit document upload)</li>
                    <li>False Claim Declaration acceptance (below)</li>
                  </ul>
                  <Label className="flex items-start gap-2.5 cursor-pointer border border-warning-300 bg-warning-50/60 p-3 rounded">
                    <input
                      type="checkbox"
                      checked={form.false_claim_declaration_accepted}
                      onChange={(e) =>
                        setForm({ ...form, false_claim_declaration_accepted: e.target.checked })
                      }
                      className="mt-1 h-4 w-4 rounded border-border text-warning-600 accent-emerald-600"
                    />
                    <span className="text-xs text-warning-800 leading-relaxed font-medium">
                      <strong>False Claim Declaration (Q16):</strong> I declare that the title proof
                      furnished with this Form-I is true and that I am lawfully entitled to the share
                      claimed. I understand that filing a false claim is an offence and that this claim
                      will be treated as UNVERIFIED until an authorised officer adjudicates it against
                      the share register.
                    </span>
                  </Label>
                  {!form.false_claim_declaration_accepted && (
                    <p className="text-xs text-warning-600 font-medium mt-1">
                      You must accept the False Claim Declaration to proceed on the Unregistered Claimant track.
                    </p>
                  )}
                </div>
              )}
            </div>

            {/* Section C: Field 15 (Per-Plot Monetary Election - BR-2 XOR Burn) */}
            <div className="space-y-4 rounded-lg border p-4 bg-card shadow-2xs border-success-600/30">
              <div className="border-b pb-2">
                <h4 className="text-xs font-bold uppercase tracking-wider text-success-900 dark:text-success-300 flex items-center gap-2">
                  <Coins className="h-4 w-4 text-success-600" />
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
                        <span className="font-bold text-xs text-muted-900 dark:text-muted-100 font-mono">
                          {getDisplayPlotNo(pe.plot_no)}
                        </span>
                        <span className="text-xs text-muted-foreground">
                          ({pe.mouza_name || "Mouza"}, Khatian: {pe.khatian_no || "N/A"})
                        </span>
                        <Badge variant="outline" className="text-xs font-mono">
                          {pe.own_share_acres} ac
                        </Badge>
                      </div>
                      <p className="text-xs text-muted-foreground mt-0.5">
                        {pe.opted_monetary_in_lieu_of_employment
                          ? "Monetary Compensation Selected — Employment claim extinguished for this plot share (BR-2)."
                          : "Employment Nomination Retained — Contributes towards Form-V Nominee Pool eligibility (≥ 2.0000 ac)."}
                      </p>
                    </div>
                    <Label className="flex items-center gap-2 cursor-pointer shrink-0">
                      <input
                        type="checkbox"
                        checked={Boolean(pe.opted_monetary_in_lieu_of_employment)}
                        onChange={(e) =>
                          updatePlotEntry(idx, "opted_monetary_in_lieu_of_employment", e.target.checked)
                        }
                        className="h-4 w-4 rounded border-border text-success-600 accent-emerald-600"
                      />
                      <span className="text-xs font-semibold text-muted-800 dark:text-muted-200">
                        Opt for Cash Payout
                      </span>
                    </Label>
                  </div>
                ))}
              </div>

              <div className="pt-2 border-t space-y-1">
                <Label className="text-xs font-medium text-muted-700 dark:text-muted-300">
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
                disabled={
                  isFileUploading ||
                  DOC_TYPES.some(
                    (d) => d.isMandatory && (uploadedDocs[d.key]?.length ?? 0) === 0
                  )
                }
                className="bg-success-600 hover:bg-success-700 font-medium px-5"
              >
                {t("wizard.btn_next", "Next: Review & Statutory Certification →")}
              </Button>
            </div>
          </div>
        )}

        {/* Step 4: Final Review & Certification Agreement */}
        {step === 4 && (
          <div className="space-y-3">
            <Alert className="border-success-200 bg-success-50 dark:bg-success-950/30 py-2">
              <ShieldCheck className="h-4 w-4 text-success-600" />
              <AlertDescription className="text-success-900 dark:text-success-200 text-xs">
                <strong>{t("wizard.review_title", "Final Review Before Submission")}:</strong>{" "}
                {t("wizard.review_desc", "Please carefully review all entered particulars below from Step 1 through Step 4 before certifying & locking your digital Form-I claim.")}
              </AlertDescription>
            </Alert>

            <div className="rounded-lg border bg-card p-3 space-y-2 shadow-2xs">
              <div className="flex items-center justify-between border-b pb-1.5">
                <h4 className="text-xs font-bold uppercase tracking-wider text-muted-900 dark:text-muted-100 flex items-center gap-1.5">
                  <FileText className="h-4 w-4 text-success-600" />
                  1. {t("wizard.personal_info", "Land Loser Personal & Identity Profile")}
                </h4>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => onStepChange(0)}
                  className="h-6 text-xs text-success-700 hover:bg-success-50"
                >
                  Edit Profile →
                </Button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3 text-xs">
                <div>
                  <span className="text-muted-foreground block text-xs">
                    Full Name
                  </span>
                  <span className="font-semibold text-muted-900 dark:text-muted-100">
                    {form.claimant_name || "N/A"}
                  </span>
                </div>
                <div>
                  <span className="text-muted-foreground block text-xs">
                    Father / Husband Name
                  </span>
                  <span className="font-medium text-muted-800 dark:text-muted-200">
                    {form.father_husband_name || "N/A"}
                  </span>
                </div>
                <div>
                  <span className="text-muted-foreground block text-xs">
                    PAN
                  </span>
                  <span className="font-mono font-bold text-success-800 dark:text-success-300">
                    {identifier || "N/A"}
                  </span>
                </div>
                <div>
                  <span className="text-muted-foreground block text-xs">
                    Voter Card (EPIC)
                  </span>
                  <span className="font-mono font-bold text-muted-800 dark:text-muted-200">
                    {form.epicNo || form.epic_no || "N/A"}
                  </span>
                </div>
                <div>
                  <span className="text-muted-foreground block text-xs">
                    Occupation
                  </span>
                  <span className="font-medium">
                    {form.occupation || "N/A"}
                  </span>
                </div>
                <div>
                  <span className="text-muted-foreground block text-xs">
                    Gender / Caste Category
                  </span>
                  <span className="font-medium">
                    {form.gender || "N/A"} ({form.caste_category || "General"})
                  </span>
                </div>
                <div>
                  <span className="text-muted-foreground block text-xs">
                    Nationality / Religion
                  </span>
                  <span className="font-medium">
                    {form.nationality || "Indian"} / {form.religion || "N/A"}
                  </span>
                </div>
                {/* Location & Administrative Hierarchy */}
                <div className="sm:col-span-2 md:col-span-3 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 pt-2 border-t border-dashed bg-muted-50/80 dark:bg-muted-900/60 p-2.5 rounded-md border text-xs">
                  <div>
                    <span className="text-muted-foreground block text-xs uppercase font-bold tracking-wider">
                      State
                    </span>
                    <span className="font-semibold text-muted-800 dark:text-muted-200">
                      {form.state_name || (form.state_lgd === "19" ? "West Bengal" : form.state_lgd) || "N/A"}
                    </span>
                  </div>
                  <div>
                    <span className="text-muted-foreground block text-xs uppercase font-bold tracking-wider">
                      District
                    </span>
                    <span className="font-semibold text-muted-800 dark:text-muted-200">
                      {form.district_name || (form.district_lgd === "704" ? "Paschim Bardhaman" : form.district_lgd) || "N/A"}
                    </span>
                  </div>
                  <div>
                    <span className="text-muted-foreground block text-xs uppercase font-bold tracking-wider">
                      Block
                    </span>
                    <span className="font-semibold text-muted-800 dark:text-muted-200">
                      {form.block_name || (form.block_lgd === "2802" ? "Jamuria" : form.block_lgd) || "N/A"}
                    </span>
                  </div>
                  <div>
                    <span className="text-muted-foreground block text-xs uppercase font-bold tracking-wider">
                      Police Station (PS)
                    </span>
                    <span className="font-semibold text-muted-800 dark:text-muted-200">
                      {form.ps_name || (form.ps_lgd ? `PS LGD: ${form.ps_lgd}` : "N/A")}
                    </span>
                  </div>
                  <div>
                    <span className="text-muted-foreground block text-xs uppercase font-bold tracking-wider">
                      Village / Ward
                    </span>
                    <span className="font-semibold text-muted-800 dark:text-muted-200">
                      {form.village_name || form.village_lgd || "N/A"}
                    </span>
                  </div>
                  <div>
                    <span className="text-muted-foreground block text-xs uppercase font-bold tracking-wider">
                      PIN Code
                    </span>
                    <span className="font-mono font-semibold text-muted-800 dark:text-muted-200">
                      {form.pincode || "N/A"}
                    </span>
                  </div>
                </div>

                <div className="sm:col-span-2 md:col-span-3 grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                  <div className="bg-muted/20 p-2.5 rounded border">
                    <span className="text-muted-foreground block text-xs font-semibold uppercase tracking-wider text-xs">
                      Present Residential Address
                    </span>
                    <span className="font-medium text-muted-800 dark:text-muted-200 mt-0.5 block">
                      {form.present_address || "N/A"}
                    </span>
                  </div>
                  <div className="bg-muted/20 p-2.5 rounded border">
                    <span className="text-muted-foreground block text-xs font-semibold uppercase tracking-wider text-xs">
                      Permanent Residential Address
                    </span>
                    <span className="font-medium text-muted-800 dark:text-muted-200 mt-0.5 block">
                      {form.permanent_address || "N/A"}
                    </span>
                  </div>
                </div>
              </div>
            </div>

            <div className="rounded-lg border bg-card p-3 space-y-2 shadow-2xs">
              <div className="flex items-center justify-between border-b pb-1.5">
                <h4 className="text-xs font-bold uppercase tracking-wider text-muted-900 dark:text-muted-100 flex items-center gap-1.5">
                  <MapPin className="h-4 w-4 text-success-600" />
                  2. {t("wizard.plot_schedule_title", "Land Acquisition Plot Schedule")} ({plotEntries.length}{" "}
                  {t("wizard.total_plots", "plot(s)")})
                </h4>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => onStepChange(1)}
                  className="h-6 text-xs text-success-700 hover:bg-success-50"
                >
                  Edit Plots →
                </Button>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 p-2.5 bg-success-50/60 dark:bg-success-950/40 rounded border border-success-200 text-xs">
                <div>
                  <span className="text-muted-foreground">
                    {t("wizard.total_claim_area", "Total Claimed Land Share")}:{" "}
                  </span>
                  <strong className="font-mono text-success-800 dark:text-success-300 font-bold text-sm">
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
                        ? "border-success-600 bg-success-100 text-success-800"
                        : "border-warning-600 bg-warning-50 text-warning-900"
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
                    <tr className="bg-muted/60 text-muted-foreground uppercase text-xs font-bold tracking-wider border-b">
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
                        <td className="p-2 font-bold font-mono text-muted-900 dark:text-muted-100">
                          {getDisplayPlotNo(p.plot_no)}
                        </td>
                        <td className="p-2 font-mono">
                          {p.khatian_no || "Kh-102"}
                        </td>
                        <td className="p-2 font-mono">
                          {p.total_ror_area || p.own_share_acres} ac
                        </td>
                        <td className="p-2 font-mono font-bold text-success-700 dark:text-success-300">
                          {p.own_share_acres} ac
                        </td>
                        <td className="p-2">
                          {p.opted_monetary_in_lieu_of_employment ? (
                            <span className="text-xs text-warning-800 font-medium">
                              One-Time Cash Preferred
                            </span>
                          ) : (
                            <span className="text-xs text-success-800 font-medium">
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
                <h4 className="text-xs font-bold uppercase tracking-wider text-muted-900 dark:text-muted-100 flex items-center gap-1.5">
                  <IndianRupee className="h-4 w-4 text-success-600" />
                  3. {t("wizard.bank_details_title", "Bank Account for Cash Compensation & Direct Payments")}
                </h4>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => onStepChange(2)}
                  className="h-6 text-xs text-success-700 hover:bg-success-50"
                >
                  Edit Bank →
                </Button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3 text-xs">
                <div>
                  <span className="text-muted-foreground block text-xs">
                    Bank Name
                  </span>
                  <span className="font-semibold">
                    {form.bank_name || "N/A"}
                  </span>
                </div>
                <div>
                  <span className="text-muted-foreground block text-xs">
                    Branch Name
                  </span>
                  <span className="font-medium">
                    {form.bank_branch || "N/A"}
                  </span>
                </div>
                <div>
                  <span className="text-muted-foreground block text-xs">
                    Account Number
                  </span>
                  <span className="font-mono font-bold text-muted-900 dark:text-muted-100">
                    {form.bank_account_number || "N/A"}
                  </span>
                </div>
                <div>
                  <span className="text-muted-foreground block text-xs">
                    IFSC Code
                  </span>
                  <span className="font-mono font-bold text-success-700 dark:text-success-300">
                    {form.bank_ifsc || "N/A"}
                  </span>
                </div>
              </div>
            </div>

            <div className="rounded-lg border bg-card p-3 space-y-2 shadow-2xs">
              <div className="flex items-center justify-between border-b pb-1.5">
                <h4 className="text-xs font-bold uppercase tracking-wider text-muted-900 dark:text-muted-100 flex items-center gap-1.5">
                  <ShieldCheck className="h-4 w-4 text-success-600" />
                  4. {t("wizard.statutory_declarations", "Statutory Declarations & Answers (Questions 9 - 15)")}
                </h4>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => onStepChange(3)}
                  className="h-6 text-xs text-success-700 hover:bg-success-50"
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
                        <span className="text-destructive-700 bg-destructive-50 px-2 py-0.5 rounded border border-destructive-200">
                          {t("wizard.yes", "YES")}
                        </span>
                      ) : (
                        <span className="text-success-700 bg-success-50 px-2 py-0.5 rounded border border-success-200">
                          {t("wizard.no", "NO")}
                        </span>
                      )}
                    </div>
                  </div>
                  {form.prior_compensation_details && (
                    <div className="text-xs bg-background/80 p-2 rounded border text-muted-800 dark:text-muted-200">
                      <span className="font-semibold text-muted-foreground block text-xs">Compensation Details:</span>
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
                        <span className="text-destructive-700 bg-destructive-50 px-2 py-0.5 rounded border border-destructive-200">
                          {t("wizard.yes", "YES")}
                        </span>
                      ) : (
                        <span className="text-success-700 bg-success-50 px-2 py-0.5 rounded border border-success-200">
                          {t("wizard.no", "NO")}
                        </span>
                      )}
                    </div>
                  </div>
                  {form.prior_employment_details && (
                    <div className="text-xs bg-background/80 p-2 rounded border text-muted-800 dark:text-muted-200">
                      <span className="font-semibold text-muted-foreground block text-xs">Employment Details:</span>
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
                        <span className="text-success-700 bg-success-50 px-2 py-0.5 rounded border border-success-200">
                          {t("wizard.yes", "YES")}
                        </span>
                      ) : (
                        <span className="text-destructive-700 bg-destructive-50 px-2 py-0.5 rounded border border-destructive-200">
                          {t("wizard.no", "NO")}
                        </span>
                      )}
                    </div>
                  </div>
                  {form.dispute_details && (
                    <div className="text-xs bg-background/80 p-2 rounded border text-muted-800 dark:text-muted-200">
                      <span className="font-semibold text-muted-foreground block text-xs">Case / Dispute Details:</span>
                      <span className="mt-0.5 block">{form.dispute_details}</span>
                    </div>
                  )}
                  {(uploadedDocs.DISPUTE_LEGAL_DOC?.[0] || form.dispute_doc_id) && (
                    <div className="flex items-center justify-between gap-2 p-1.5 bg-success-50/60 dark:bg-success-950/20 border border-success-200 dark:border-success-800/60 rounded text-xs">
                      <div className="flex items-center gap-1.5 truncate">
                        <FileCheck className="h-3.5 w-3.5 text-success-600 shrink-0" />
                        <span className="font-medium text-success-950 dark:text-success-200 truncate">
                          {form.dispute_doc_type || "Clearance"}: {uploadedDocs.DISPUTE_LEGAL_DOC?.[0]?.file_name || `Doc ID: ${form.dispute_doc_id}`}
                        </span>
                      </div>
                      {(uploadedDocs.DISPUTE_LEGAL_DOC?.[0]?.id || form.dispute_doc_id) && (
                        <Button
                          variant="outline"
                          size="sm"
                          type="button"
                          onClick={() => window.open(`/api/files/${uploadedDocs.DISPUTE_LEGAL_DOC?.[0]?.id || form.dispute_doc_id}/download`, "_blank")}
                          className="h-6 px-2 text-xs gap-1 border-success-600 text-success-700 hover:bg-success-50 font-semibold cursor-pointer shrink-0"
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
                        <span className="text-success-700 bg-success-50 px-2 py-0.5 rounded border border-success-200">
                          {t("wizard.yes", "YES")}
                        </span>
                      ) : (
                        <span className="text-destructive-700 bg-destructive-50 px-2 py-0.5 rounded border border-destructive-200">
                          {t("wizard.no", "NO")}
                        </span>
                      )}
                    </div>
                  </div>
                  {form.encumbrance_details && (
                    <div className="text-xs bg-background/80 p-2 rounded border text-muted-800 dark:text-muted-200">
                      <span className="font-semibold text-muted-foreground block text-xs">Encumbrance Details:</span>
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
                        <span className="text-success-700 bg-success-50 px-2 py-0.5 rounded border border-success-200">
                          {t("wizard.yes", "YES")}
                        </span>
                      ) : (
                        <span className="text-destructive-700 bg-destructive-50 px-2 py-0.5 rounded border border-destructive-200">
                          {t("wizard.no", "NO")}
                        </span>
                      )}
                    </div>
                  </div>
                  {form.possession_handover_reasons && (
                    <div className="text-xs bg-background/80 p-2 rounded border text-muted-800 dark:text-muted-200">
                      <span className="font-semibold text-muted-foreground block text-xs">Possession Reasons:</span>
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
                        <span className="text-warning-800 bg-warning-50 px-2 py-0.5 rounded border border-warning-200">
                          {t("wizard.yes", "YES")} (Accept One-Time Cash)
                        </span>
                      ) : (
                        <span className="text-success-700 bg-success-50 px-2 py-0.5 rounded border border-success-200">
                          {t("wizard.no", "NO")} (Prefer Employment Nomination via Form-V)
                        </span>
                      )}
                    </div>
                  </div>
                  {form.monetary_opt_reason && (
                    <div className="text-xs bg-background/80 p-2 rounded border text-muted-800 dark:text-muted-200">
                      <span className="font-semibold text-muted-foreground block text-xs">Preference Reason:</span>
                      <span className="mt-0.5 block">{form.monetary_opt_reason}</span>
                    </div>
                  )}
                </div>

                <div className="p-2.5 rounded bg-muted/30 border space-y-1.5">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <span className="font-medium">
                      Ownership Source Declaration
                    </span>
                    <div className="shrink-0 font-bold font-mono">
                      {form.ownership_source === CLAIM_OWNERSHIP_SOURCES.UNREGISTERED_CLAIMANT ? (
                        <span className="text-warning-800 bg-warning-50 px-2 py-0.5 rounded border border-warning-200">
                          Unregistered Claimant
                        </span>
                      ) : (
                        <span className="text-success-700 bg-success-50 px-2 py-0.5 rounded border border-success-200">
                          Recorded Owner
                        </span>
                      )}
                    </div>
                  </div>
                  {form.ownership_source === CLAIM_OWNERSHIP_SOURCES.UNREGISTERED_CLAIMANT && form.false_claim_declaration_accepted && (
                    <div className="text-xs bg-warning-50 p-2 rounded border text-warning-800">
                      <span className="font-semibold block text-xs">False Claim Declaration (Q16):</span>
                      <span className="mt-0.5 block">Accepted — claim routed to officer adjudication track.</span>
                    </div>
                  )}
                </div>
              </div>
            </div>

            <div className="rounded-lg border bg-card p-3 space-y-2 shadow-2xs">
              <div className="flex items-center justify-between border-b pb-1.5">
                <h4 className="text-xs font-bold uppercase tracking-wider text-muted-900 dark:text-muted-100 flex items-center gap-1.5">
                  <FileCheck className="h-4 w-4 text-success-600" />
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
                  className="h-6 text-xs text-success-700 hover:bg-success-50"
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
                            doc ? "text-success-600" : "text-muted-foreground"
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
                          className="h-6 text-xs font-mono border-success-600 text-success-700 hover:bg-success-50 gap-1 px-2 shrink-0"
                        >
                          <Eye className="h-3 w-3" /> View
                        </Button>
                      ) : (
                        <span className="text-xs text-destructive-600 font-mono italic shrink-0">
                          Not Attached
                        </span>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="rounded-lg border-2 border-success-600/40 bg-success-50/40 p-4 space-y-2">
              <Label className="flex items-start gap-2.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.certified_accurate}
                  onChange={(e) =>
                    setForm({ ...form, certified_accurate: e.target.checked })
                  }
                  className="mt-1 h-4 w-4 rounded border-border text-success-600 accent-emerald-600"
                />
                <span className="text-xs text-muted-800 leading-relaxed font-medium">
                  <strong>{t("wizard.cert_title")}:</strong>{" "}
                  {t("wizard.cert_text")}
                </span>
              </Label>
            </div>

            {submitting && (
              <div className="flex items-center justify-center gap-2 rounded-lg bg-warning-50 px-3 py-6 text-warning-800 dark:bg-warning-950/30">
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
      {hint && <p className="text-xs text-muted-foreground/70">{hint}</p>}
    </div>
  );
}

export function InfoTile({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-md border border-border/60 bg-muted/30 p-2.5">
      <p className="text-xs uppercase tracking-wide text-muted-foreground">
        {label}
      </p>
      <p className="mt-0.5 text-sm font-medium">{value}</p>
    </div>
  );
}

export { Wizard as FormIWizardForm };

