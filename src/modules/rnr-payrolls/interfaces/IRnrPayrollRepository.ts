import type { Result } from '../../../core/result/Result';

export interface RnrPayrollData {
  id: string;
  proj_cd?: string;
  projectName?: string;
  payroll_code: string;
  proposal_id?: string | null;
  acq_mode_id?: number | null;
  /**
   * Read-only join: `acquisition.acq_proposal.acq_mode_id` of this payroll's
   * proposal — the statutory source of truth for entitlements (BR-65).
   */
  proposal_acq_mode_id?: number | null;
  rr_award_no?: string | null;
  state: string;
  family_count?: number;
  total_award?: string;
  total_value: string; // Backward compatibility
  is_rfctlarr_mode?: boolean;
  meta?: string | null;
  lineCount?: number;
  entry_by?: string | null;
  entry_ts: string;
  updt_ts: string;
  lines?: RnrPayrollLineData[];
}

export interface RnrPayrollLineData {
  id: string;
  payroll_id: string;
  line_kind?: string; // 'ASSET' | 'SHIFTING' | 'VULNERABLE' | 'ANNUITY_CONVERSION'
  paf_id?: string;
  paf_asset_id?: string | null;
  owner_id?: string | null;
  payee_name?: string;
  beneficiary_name: string; // Backward compatibility
  payee_pan_hash?: string | null;
  payee_pan_last4?: string | null;
  payee_type?: string;
  asset_class?: string | null;
  asset_type_id?: string | null;
  asset_description?: string | null;
  plot_no?: string | null;
  entitlement_type: string; // Backward compatibility
  quantity?: string | number | null;
  unit?: string | null;
  sor_rate_code?: string | null;
  rate_per_unit?: string | null;
  amount?: string;
  valuation_amount: string; // Backward compatibility
  pwd_rate_reference?: string | null; // Backward compatibility
  formula_snapshot: string; // Backward compatibility
  rate_snapshot?: any;
  valuation_cert_file_ids?: string[] | null;
  vulnerability_flag?: string | null;
  supersedes_id?: string | null;
  paf_snapshot?: any;
  entry_by?: string | null;
  entry_ts: string;
  updt_ts?: string;
}

export interface IRnrPayrollRepository {
  findAll(): Promise<RnrPayrollData[]>;
  findById(id: string): Promise<RnrPayrollData | null>;
  findByProposalAndState?(proposalId: string, state: string): Promise<RnrPayrollData | null>;
  count(): Promise<number>;
  findBuilderData(proposalId: string): Promise<any[]>;
  create(data: {
    proposal_id: string;
    payroll_code?: string;
    is_rfctlarr_mode?: boolean | null;
    acq_mode_id?: number | null;
    meta?: string | null;
  }): Promise<Result<RnrPayrollData>>;
  addLine(data: Omit<RnrPayrollLineData, 'id' | 'entry_ts'>): Promise<RnrPayrollLineData>;
  findLineById(lineId: string, payroll_id?: string): Promise<RnrPayrollLineData | null>;
  findLineByAssetId(assetId: string): Promise<RnrPayrollLineData | null>;
  /** Find existing non-GRANT line by (payroll_id, paf_id, line_kind) where supersedes_id IS NULL — prevents duplicate monetary lines. */
  findLineByPayrollPafKind?(payrollId: string, pafId: string, lineKind: string): Promise<RnrPayrollLineData | null>;
  /** Number of existing lines for a family on a payroll — makes CENSUS_LOCKED population idempotent. */
  countLinesForPaf?(payrollId: string, pafId: string): Promise<number>;
  /** Find lines for a family on a specific payroll */
  findLinesByPafId?(payrollId: string, pafId: string): Promise<RnrPayrollLineData[]>;
  updateLine(lineId: string, data: Partial<Omit<RnrPayrollLineData, 'id' | 'entry_ts' | 'payroll_id'>>): Promise<RnrPayrollLineData>;
  deleteLine(lineId: string, payroll_id?: string): Promise<void>;
  generateVulnerabilityLines(payrollId: string, pafId: string): Promise<{ count: number; total_extra?: string }>;
  updateState(id: string, state: string, rrAwardNo?: string, meta?: any): Promise<RnrPayrollData>;
  allocateAwardNo(identifier: string): Promise<string>;
  recomputeTotal(payrollId: string): Promise<{ family_count: number; total_award: string }>;
  delete(id: string): Promise<void>;
  getSorRates?(): Promise<Array<{ code: string; label: string; rate_per_unit: number; unit: string }>>;
  findPafFamilyById?(pafId: string, options?: { includeActiveAssets?: boolean }): Promise<any | null>;
  findPafIdByAssetId?(assetId: string): Promise<string | null>;
  findLockedFamiliesForProposal?(proposalId: string): Promise<any[]>;
}
