import type { UploadedDoc } from "@/shared/components/coalrr";
import { getDisplayPlotNo } from "@/shared/utils/plot.utils";
import { isClaimPublicNoticePublished } from "@/shared/utils/claim.utils";

export { getDisplayPlotNo };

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
  match_status?: string;
  primary_mobile_no?: string;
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
  village_name?: string;
  ps_lgd?: string;
  ps_name?: string;
  police_station?: string;
  state_name?: string;
  district_name?: string;
  block_name?: string;
  caste_certificate_doc_id?: string;
  pincode?: string;
  land_type: string;
  own_share_acres: number | string;
  plots?: any[];
  form_i_claim_plot?: any[];
  plot_entries?: any[];
  plot_count?: number;
  khatian_no?: string;
  khatian_type?: string;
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

export interface PlotShareSlice {
  share_reg_id: string;
  share_id?: bigint | string | null;
  owner_id?: string | null;
  owner_name?: string | null;
  khatian_no?: string | null;
  khatian_type?: string | null;
  share_acres: number;
  share_status?: string | null;
}

export interface PlotItem {
  id: string;
  schedule_id?: string;
  plot_no?: string;
  plot_number: string;
  mouza: string;
  mouza_lgd?: string;
  state_lgd?: string;
  district_lgd?: string;
  block_lgd?: string;
  notification_no?: string;
  area_acres: string;
  available_area?: number;
  total_ror_area?: number;
  land_type: string;
  slices?: PlotShareSlice[];
}

export interface PlotEntry {
  plot_id: string;
  plot_no: string;
  mouza_name?: string;
  state_lgd?: string;
  mouza_lgd?: string;
  khatian_no: string;
  khatian_type?: string;
  own_share_acres: string;
  total_ror_area: string;
  share_reg_id?: string;
  owner_name?: string;
  slices?: PlotShareSlice[];
  opted_monetary_in_lieu_of_employment: boolean;
  opted_monetary_in_lieu?: boolean;
}

function normalizeClaimRecord(raw: any): Claim {
  const plots = Array.isArray(raw?.plots)
    ? raw.plots
    : Array.isArray(raw?.form_i_claim_plot)
    ? raw.form_i_claim_plot
    : [];
  const computedShare = plots.reduce(
    (acc: number, p: any) =>
      acc +
      Number(
        p?.own_share_acres ?? p?.share_area_acres ?? p?.share_acres ?? 0
      ),
    0
  );
  const submittedAt = raw?.submitted_at ?? null;
  const entryTs = raw?.entry_ts ?? submittedAt ?? new Date().toISOString();
  const isNoticePublished = isClaimPublicNoticePublished(raw?.state);
  const twEndsAt = isNoticePublished ? (raw?.transparency_window_ends_at ?? null) : null;

  return {
    ...raw,
    plots,
    plot_count: raw?.plot_count ?? (plots.length > 0 ? plots.length : 1),
    own_share_acres:
      raw?.own_share_acres !== undefined && raw?.own_share_acres !== null
        ? raw.own_share_acres
        : computedShare,
    plot_id: raw?.plot_id ?? plots[0]?.id ?? "",
    plot_number: raw?.plot_number ?? plots[0]?.plot_no ?? "",
    mouza: raw?.mouza ?? plots[0]?.mouza ?? "",
    land_type: raw?.land_type ?? "",
    opted_monetary_in_lieu_of_employment:
      raw?.opted_monetary_in_lieu_of_employment ??
      raw?.opted_monetary_in_lieu ??
      false,
    submitted_at: submittedAt,
    transparency_window_ends_at: twEndsAt,
    daysRemaining:
      raw?.daysRemaining !== undefined
        ? raw.daysRemaining
        : twEndsAt
        ? Math.ceil((new Date(twEndsAt).getTime() - Date.now()) / 86400000)
        : null,
    entry_ts: entryTs,
  };
}

/**
 * Fetches Form-I claims scoped strictly to the caller's portal realm:
 * - Citizen portal (`isCitizen = true`): queries `/api/citizen/claims` (PII-minimized, owner-scoped).
 * - Internal ECL staff (`isCitizen = false`): queries `/api/claims` (staff registry).
 */
export async function fetchClaims(isCitizen = false): Promise<Claim[]> {
  const endpoint = isCitizen ? "/api/citizen/claims" : "/api/claims";
  const r = await fetch(endpoint);
  if (!r.ok) throw new Error("Failed to load claims");
  const json = await r.json();
  const list = Array.isArray(json)
    ? json
    : Array.isArray(json?.data)
    ? json.data
    : Array.isArray(json?.claims)
    ? json.claims
    : [];
  return list.map(normalizeClaimRecord);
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

export interface StaffQueryOptions {
  /** Must remain `false` in citizen portal views (`allowCitizen: false` on backend). */
  enabled?: boolean;
}

/**
 * Staff-only project list query (`/api/projects` enforces `allowCitizen: false`).
 */
export async function fetchProjects(options?: StaffQueryOptions): Promise<any[]> {
  if (options?.enabled === false) return [];
  const r = await fetch("/api/projects");
  if (!r.ok) return [];
  const json = await r.json();
  const list = json.data || json.projects || json.items || json || [];
  return Array.isArray(list) ? list : [];
}

/**
 * Staff-only Form-II inquiry batch query (`/api/document-engine/instances` enforces `allowCitizen: false`).
 */
export async function fetchForm2Batches(options?: StaffQueryOptions): Promise<any[]> {
  if (options?.enabled === false) return [];
  const r = await fetch("/api/document-engine/instances?template_code=FORM_II");
  if (!r.ok) return [];
  const json = await r.json();
  return Array.isArray(json.data) ? json.data : [];
}

/**
 * Staff-only Form-III allotment batch query (`/api/document-engine/instances` enforces `allowCitizen: false`).
 */
export async function fetchForm3Batches(options?: StaffQueryOptions): Promise<any[]> {
  if (options?.enabled === false) return [];
  const r = await fetch("/api/document-engine/instances?template_code=FORM_III");
  if (!r.ok) return [];
  const json = await r.json();
  return Array.isArray(json.data) ? json.data : [];
}

