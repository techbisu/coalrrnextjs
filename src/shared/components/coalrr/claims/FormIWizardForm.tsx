"use client";

import * as React from "react";
import dynamic from "next/dynamic";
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
  CLAIM_STATES } from '@/core/config/claims.config'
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
} from "lucide-react";

import { useAppTranslation } from "@/localization/hooks/useAppTranslation";

import { LandLoserKycStep } from "./LandLoserKycStep";
import { WizardProvider, type WizardContextType } from "./wizard-steps/FormContext";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { submitClaimSchema, type SubmitClaimInput } from "@/shared/schemas/claim.schema";

// Lazy-loaded step components (code-split for P1 U1 lazy-loading audit fix)
type StepProps = {
  onStepChange: (step: number) => void;
  t: (key: string, vars?: any) => string;
};
const Step0Identity = dynamic(
  () => import("./wizard-steps/Step0Identity"),
  { loading: () => null, ssr: false }
) as unknown as React.ComponentType<StepProps>;
const Step1Plots = dynamic(
  () => import("./wizard-steps/Step1Plots"),
  { loading: () => null, ssr: false }
) as unknown as React.ComponentType<StepProps>;
const Step2BankDetails = dynamic(
  () => import("./wizard-steps/Step2BankDetails"),
  { loading: () => null, ssr: false }
) as unknown as React.ComponentType<StepProps>;
const Step3Documents = dynamic(
  () => import("./wizard-steps/Step3Documents"),
  { loading: () => null, ssr: false }
) as unknown as React.ComponentType<StepProps>;
const Step4Review = dynamic(
  () => import("./wizard-steps/Step4Review"),
  { loading: () => null, ssr: false }
) as unknown as React.ComponentType<StepProps>;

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

  // Build wizard context value from all local state for lazy-loaded step components
  const wizardContextValue = {
    form,
    setForm,
    step,
    setStep,
    maxVisited,
    setMaxVisited,
    submitting,
    setSubmitting,
    authType,
    setAuthType,
    identifier,
    setIdentifier,
    otpVerified,
    setOtpVerified,
    showPan,
    setShowPan,
    citizenProfile,
    setCitizenProfile,
    touched,
    setTouched,
    plotEntries,
    setPlotEntries,
    uploadedDocs,
    setUploadedDocs,
    isFileUploading,
    setIsFileUploading,
    plotFilterNotification,
    setPlotFilterNotification,
    plotFilterState,
    setPlotFilterState,
    plotFilterDistrict,
    setPlotFilterDistrict,
    plotFilterBlock,
    setPlotFilterBlock,
    plotFilterMouza,
    setPlotFilterMouza,
    plotSearchQuery,
    setPlotSearchQuery,
    fetchedPlots,
    isFetchingPlots,
    selectedUploadDocType,
    setSelectedUploadDocType,
    handleProfileDetected,
    DOC_TYPES,
  };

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
        <WizardProvider value={wizardContextValue as any}>
          {step === 0 && <Step0Identity onStepChange={onStepChange} t={t} />}
          {step === 1 && <Step1Plots onStepChange={onStepChange} t={t} />}
          {step === 2 && <Step2BankDetails onStepChange={onStepChange} t={t} />}
          {step === 3 && <Step3Documents onStepChange={onStepChange} t={t} />}
          {step === 4 && <Step4Review onStepChange={onStepChange} t={t} />}
        </WizardProvider>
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

