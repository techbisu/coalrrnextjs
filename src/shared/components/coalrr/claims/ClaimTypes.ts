import type { UploadedDoc } from "@/shared/components/coalrr";

export interface Claim {
  id: string;
  claim_code: string;
  claimant_name: string;
  father_husband_name?: string;
  present_address?: string;
  permanent_address?: string;
  epic_no?: string;
  epic_no_masked?: string;
  pan_number?: string;
  pan_number_masked?: string;
  citizen_id_hash?: string;
  occupation?: string;
  gender?: string;
  date_of_birth?: string;
  nationality?: string;
  religion?: string;
  caste_category?: string;
  photo_doc_id?: string;
  magistrate_affidavit_doc_id?: string;
  passbook_doc_id?: string;
  title_deed_doc_id?: string;
  signed_form_i_doc_id?: string;
  plot_id: string;
  plot_number: string;
  mouza: string;
  state_lgd?: string;
  district_lgd?: string;
  block_lgd?: string;
  mouza_lgd?: string;
  village_lgd?: string;
  pincode?: string;
  land_type: string;
  own_share_acres: number | string;
  plots?: any[];
  form_i_claim_plot?: any[];
  plot_entries?: any[];
  plot_count?: number;
  khatian_no?: string;
  link_deed_no?: string;
  ownership_date?: string;
  transferor_name?: string;
  opted_monetary_in_lieu_of_employment: boolean;
  opted_monetary_in_lieu?: boolean;
  statutory_declarations?: any[];
  bank_name?: string;
  bank_branch?: string;
  bank_account_number?: string;
  bank_ifsc?: string;
  prior_compensation_received?: boolean;
  prior_compensation_details?: string;
  prior_employment_linked?: boolean;
  prior_employment_details?: string;
  is_free_from_disputes?: boolean;
  dispute_details?: string;
  dispute_doc_id?: string;
  dispute_doc_type?: string;
  is_free_from_encumbrances?: boolean;
  encumbrance_details?: string;
  can_handover_possession?: boolean;
  possession_reason?: string;
  monetary_opt_reason?: string;
  form_v_eligible?: boolean;
  state: string;
  ecl_approval_status?: string;
  ecl_approved_at?: string | null;
  submitted_at: string | null;
  transparency_window_ends_at: string | null;
  daysRemaining: number | null;
  entry_ts: string;
}

export interface PlotItem {
  id: string;
  plot_no?: string;
  plot_number: string;
  mouza: string;
  mouza_lgd?: string;
  state_lgd?: string;
  district_lgd?: string;
  block_lgd?: string;
  notification_no?: string;
  area_acres: string;
  land_type: string;
}

export interface PlotEntry {
  plot_id: string;
  plot_no: string;
  mouza_name?: string;
  state_lgd?: string;
  mouza_lgd?: string;
  khatian_no: string;
  own_share_acres: string;
  total_ror_area: string;
  opted_monetary_in_lieu_of_employment: boolean;
  opted_monetary_in_lieu?: boolean;
}

export async function fetchClaims(): Promise<Claim[]> {
  const r = await fetch("/api/claims");
  if (!r.ok) throw new Error("Failed to load claims");
  return r.json();
}

export interface PlotFilterParams {
  state_lgd?: string;
  district_lgd?: string;
  block_lgd?: string;
  mouza_lgd?: string;
  search?: string;
}

export async function fetchPlots(filters?: PlotFilterParams): Promise<PlotItem[]> {
  const params = new URLSearchParams();
  if (filters?.state_lgd) params.set("state_lgd", filters.state_lgd);
  if (filters?.district_lgd) params.set("district_lgd", filters.district_lgd);
  if (filters?.block_lgd) params.set("block_lgd", filters.block_lgd);
  if (filters?.mouza_lgd) params.set("mouza_lgd", filters.mouza_lgd);
  if (filters?.search) params.set("search", filters.search);

  const qs = params.toString();
  const url = qs ? `/api/plots?${qs}` : `/api/plots`;
  const r = await fetch(url);
  if (!r.ok) throw new Error("Failed to load plots");
  return r.json();
}

export async function fetchProjects(): Promise<any[]> {
  const r = await fetch("/api/projects");
  if (!r.ok) return [];
  const json = await r.json();
  const list = json.data || json.projects || json.items || json || [];
  return Array.isArray(list) ? list : [];
}

export async function fetchForm2Batches(): Promise<any[]> {
  const r = await fetch("/api/document-engine/instances?template_code=FORM_II");
  if (!r.ok) return [];
  const json = await r.json();
  return Array.isArray(json.data) ? json.data : [];
}

export async function fetchForm3Batches(): Promise<any[]> {
  const r = await fetch("/api/document-engine/instances?template_code=FORM_III");
  if (!r.ok) return [];
  const json = await r.json();
  return Array.isArray(json.data) ? json.data : [];
}

export function getCleanOnlyPlotNo(
  plotItem?: any,
  stateLgd?: string | number | null,
  mouzaLgd?: string | number | null
): string {
  if (!plotItem) return "—";

  let rawStr = "";
  let plotTy = "";
  if (typeof plotItem === "object") {
    rawStr = String(
      plotItem.plot_number || plotItem.plot_no || plotItem.display_plot_no || ""
    ).trim();
    plotTy = String(plotItem.plot_ty || plotItem.land_type || "").trim();
    if (!stateLgd) stateLgd = plotItem.state_lgd || plotItem.district_lgd;
    if (!mouzaLgd) mouzaLgd = plotItem.mouza_lgd;
  } else {
    rawStr = String(plotItem).trim();
  }

  if (!rawStr) return "—";

  let str = rawStr;

  // 1. Extract Land Type prefix if present as text (LR, RS, CS, BS)
  const typeMatch = rawStr.match(/\b(LR|RS|CS|BS)\b/i);
  if (typeMatch && !plotTy) {
    plotTy = typeMatch[1].toUpperCase();
  }

  // 2. Strip "Plot #" or "PlotNo" or "Plot " prefixes
  str = str.replace(/^Plot\s*(#|No\.?|Number)?\s*/i, "").trim();

  // 3. Strip State LGD (2 digits) + Mouza LGD (7 digits) prefix e.g. 192802004
  const sLgd = stateLgd ? String(stateLgd).trim() : "";
  const mLgd = mouzaLgd ? String(mouzaLgd).trim() : "";

  if (sLgd && mLgd && str.startsWith(`${sLgd}${mLgd}`)) {
    str = str.slice(`${sLgd}${mLgd}`.length);
  } else if (mLgd && str.startsWith(mLgd)) {
    str = str.slice(mLgd.length);
  } else if (/^\d{9,15}$/.test(str)) {
    // If str has 9+ digits (e.g. 192802004112), strip first 9 LGD digits
    str = str.slice(9);
  }

  // 4. Handle numeric embedded plot_ty code (1=LR, 2=RS, 3=CS) at start of str
  // e.g. str = "112" -> typeCode = 1 (LR), cleanNum = 12
  if (/^[123]\d+$/.test(str)) {
    const typeCode = str[0];
    if (!plotTy) {
      plotTy = typeCode === "1" ? "LR" : typeCode === "2" ? "RS" : "CS";
    }
    str = str.slice(1).replace(/^0+/, "");
  } else {
    str = str.replace(/^[/_\-\s]+/, "").trim();
    str = str.replace(/^(LR|RS|CS|BS)[/_\-\s]*/i, "").trim();

    // Handle slash/hyphen delimited tokens e.g. "19/2802004/1/12"
    const tokens = str.split(/[/_-]+/);
    if (tokens.length >= 2) {
      const lastToken = tokens[tokens.length - 1].trim();
      if (/^\d+[A-Za-z0-9]*$/.test(lastToken)) {
        str = lastToken;
      }
    }
  }

  str = str.replace(/^[/_\-\s]+/, "").trim();
  if (!str) str = rawStr;

  // 5. Re-attach land type prefix e.g. "LR 12", "RS 12", "CS 12"
  const prefix = plotTy ? (plotTy === "1" ? "LR" : plotTy === "2" ? "RS" : plotTy === "3" ? "CS" : plotTy.toUpperCase()) : "LR";
  if (!str.toUpperCase().startsWith(prefix)) {
    return `${prefix} ${str}`;
  }

  return str;
}
