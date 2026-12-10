import { Decimal } from 'decimal.js';

export interface NomineePoolListItem {
  pool_id: string;
  nominee_pan_hash: string;
  nominee_pan_last4: string | null;
  nominee_name: string;
  proj_cd: string;
  project_name: string;
  pooled_acreage: string;
  threshold_met: boolean;
  status: string;
  contribution_count: number;
  signed_form_a_count: number;
  active_contribution_count: number;
  all_form_a_uploaded: boolean;
  application: {
    application_id: string;
    application_code: string;
    state: string;
    job_serial_code?: string | null;
  } | null;
  entry_ts: number;
}

export interface NomineePoolDetailDto {
  pool_id: string;
  nominee_pan_hash: string;
  nominee_pan_last4: string | null;
  nominee_name: string;
  proj_cd: string;
  project_name: string;
  relationship_with_landloser: string | null;
  pooled_acreage: string;
  threshold_met: boolean;
  status: string;
  eligibility: {
    br1_clear: boolean;
    br1_message: string;
    br2_clear: boolean;
    br2_message: string;
  };
  contributing_plots: Array<{
    contribution_id: string;
    plot_no: string;
    khata_no: string;
    mouza_name: string;
    village_name: string;
    share_acres: string;
    poss_status: string;
    xor_exhausted: boolean;
    status: string;
    signed_form_a_doc_id: string | null;
  }>;
  nominating_pafs: Array<{
    paf_id: string;
    family_head_name: string;
    village_name: string;
    claim_code: string;
    claimant_name: string;
    relationship: string;
  }>;
  application: {
    application_id: string;
    application_code: string;
    state: string;
    job_serial_code?: string | null;
    job_serial_no?: number | null;
    entry_ts: number;
  } | null;
  entry_ts: number;
  threshold_met_ts: number | null;
  signed_form_a_count: number;
  active_contribution_count: number;
  all_form_a_uploaded: boolean;
}

export interface PoolDashboardDto {
  id: string;
  nominee_name: string;
  pooled_acreage: Decimal;
  status: string;
  contributions: Array<{
    id: string;
    share_acres: Decimal;
    source: string;
    status: string;
  }>;
}

export interface CreatePoolInput {
  nominee_pan_hash: string;
  nominee_name: string;
  /** proj_cd VarChar(30) — references Project.projCd, NOT a UUID */
  proj_cd?: string;
  entry_by?: string;
}

export interface AddContributionInput {
  pool_id: string;
  share_reg_id: string;          // mandatory FK to claims.share_register
  form_i_claim_id?: string;      // optional — absent for INTERNAL path
  share_acres: Decimal;
  source: string;
  entry_by: string;
}

export interface NominateEmploymentInput {
  nomineeHash: string;
  nomineeName: string;
  relationship?: string | null;
  claimId: string;
  shareAcres: Decimal | number | string;
  shareRegId?: string;
  projCd?: string;
  actorId?: string;
}

export interface FormDNominationInput {
  claimId: string;
  nomineeName: string;
  relationshipWithLandloser: string;
  nomineeAadhaarEpic: string;
  nomineePanNo?: string;
  panNo?: string;
  nominatedShareAcres?: number;
  plotAllocations?: Array<{ plot_id: string; allocated_share_acres?: number; plot_number?: string }>;
  selectedPlotIds?: string[];
  plotId?: string;
  proj_cd?: string;
  project_id?: string;
  actorId?: string;
}

export interface CreateNomineePoolContributionInput {
  share_reg_id: string;
  share_acres: Decimal;
  owner_id?: string;
  plot_id?: string;
  form_i_claim_id?: string;
}

export interface CreateNomineePoolParams {
  pool_id?: string;
  proj_cd: string;
  nominee_name: string;
  nominee_pan_hash: string;
  nominee_pan_last4?: string;
  relationship_with_landloser: string;
  owner_id?: string;
  pooled_acreage: Decimal;
  threshold_met: boolean;
  apply_button_unlocked: boolean;
  status: string;
  entry_by: string;
  contributions: CreateNomineePoolContributionInput[];
}

export interface PaginatedNomineePoolsResult {
  pools: any[];
  total: number;
}

export interface INomineePoolRepository {
  findAllPools(params?: { proj_cd?: string; status?: string; search?: string }): Promise<any[]>
  findPoolById(id: string): Promise<any | null>
  findByNomineePan(panHash: string): Promise<any | null>
  listContributions(poolId: string): Promise<any[]>
  getPoolDashboard(poolId: string): Promise<PoolDashboardDto | null>
  create(data: CreatePoolInput): Promise<any>
  updateStatus(poolId: string, status: string): Promise<void>
  addContribution(data: AddContributionInput): Promise<any>
  revokeContribution(contributionId: string, reason: string, actorId?: string): Promise<void>
  revokeAllForShare(shareRegId: string, reason: string): Promise<number>
  nominateClaim(data: NominateEmploymentInput): Promise<any>
  saveNominationFormD(data: FormDNominationInput): Promise<any>
  updateSignedFormADocId(poolId: string, signedFormADocId: string, actorId?: string): Promise<void>
  getNominationFormDOverview(userFilter?: { userId?: string; userEmail?: string; userAadhaarHash?: string; isCitizen?: boolean }): Promise<any>

  // Wave 3 Aggregation & Verification Methods
  createNomineePoolWithContributions(params: CreateNomineePoolParams, tx?: any): Promise<any>
  findActiveContributionByShare(shareRegId: string, tx?: any): Promise<any | null>
  verifyPool(poolId: string, actorId: string, remarks?: string, tx?: any): Promise<any>
  findPoolsPaginated(query: { page: number; limit: number; status?: string; proj_cd?: string; search?: string }): Promise<PaginatedNomineePoolsResult>
  findPoolDetail(poolId: string): Promise<any | null>

  // Eligibility Verification Methods (BR-1, BR-2, Land & Possession Guards)
  hasAppointedApplication(nomineePanHash: string): Promise<boolean>
  hasJobConsumed(nomineePanHash: string): Promise<boolean>
  isMonetaryExhausted(params: { nomineePanHash?: string; shareRegId?: string }): Promise<boolean>
  hasMonetaryInLieuOpted(claimId: string): Promise<boolean>
  getShareAndPlotStatus(shareRegId: string): Promise<{ shareStatus: string; possStatus?: string | null } | null>
  hasCandidateJobConsumed(candidateHashes: string[]): Promise<boolean>
  hasCandidateAppointedApplication(candidateHashes: string[]): Promise<boolean>
  hasActiveNomineePoolForCandidates(candidateHashes: string[]): Promise<boolean>
  isPafMemberUnderage(candidateHashes: string[]): Promise<boolean>
  isShareMonetaryExhausted(shareRegId: string): Promise<{ isExhausted: boolean; reason?: 'LEDGER_MONETARY' | 'SHARE_STATUS' | 'OPTED_MONETARY_IN_LIEU' }>
  hasShareOptedMonetaryInLieu(shareRegId: string): Promise<boolean>
  findSharePlotDetails(query: { form_i_claim_id?: string; share_reg_id?: string }): Promise<{ own_share_acres: any; opted_monetary_in_lieu: boolean | null } | null>

  // Form-A attachment verification (BR-56, Plan 16.05)
  countSignedFormAContributions(poolId: string, tx?: any): Promise<number>
  countActiveContributions(poolId: string, tx?: any): Promise<number>
}
