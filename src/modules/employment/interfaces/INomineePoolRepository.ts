import { Decimal } from 'decimal.js';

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
  pool_id: string
  share_reg_id: string          // mandatory FK to claims.share_register
  form_i_claim_id?: string      // optional — absent for INTERNAL path
  share_acres: Decimal
  source: string
  entry_by: string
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
  actorId?: string;
}

export interface INomineePoolRepository {
  findAllPools(): Promise<any[]>;
  findPoolById(id: string): Promise<any | null>;
  findByNomineePan(panHash: string): Promise<any | null>;
  listContributions(poolId: string): Promise<any[]>;
  getPoolDashboard(poolId: string): Promise<PoolDashboardDto | null>;
  create(data: CreatePoolInput): Promise<any>;
  updateStatus(poolId: string, status: string): Promise<void>;
  addContribution(data: AddContributionInput): Promise<any>;
  revokeContribution(contributionId: string, reason: string, actorId?: string): Promise<void>;
  revokeAllForShare(shareRegId: string, reason: string): Promise<number>;
  nominateClaim(data: NominateEmploymentInput): Promise<any>;
  saveNominationFormD(data: FormDNominationInput): Promise<any>;
  updateSignedFormADocId(poolId: string, signedFormADocId: string, actorId?: string): Promise<void>;
  getNominationFormDOverview(userFilter?: { userId?: string; userEmail?: string; userAadhaarHash?: string; isCitizen?: boolean }): Promise<any>;
}
