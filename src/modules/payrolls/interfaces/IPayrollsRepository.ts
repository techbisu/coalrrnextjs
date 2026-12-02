export interface PayrollHeader {
  id: string;
  payroll_code: string;
  proposal_id?: string | null;
  proj_cd?: string;
  project_id?: string;
  acq_mode_id?: number | bigint | null;
  award_no?: string | null;
  multiplication_factor: string | number;
  is_s14_agreed: boolean;
  state: string;
  landowner_count: number;
  total_award: string;
  meta?: string | null;
  entry_by?: string | null;
  entry_ts?: Date | string;
  updt_ts?: Date | string | null;
  updt_by?: string | null;
  compensation_payroll_line?: PayrollLine[];
  mst_project?: any;
  acq_proposal?: any;
}

export interface PayrollLine {
  id: string;
  payroll_id: string;
  share_reg_id?: string | null;
  claim_id?: string | null;
  form_i_claim_plot_id?: string | null;
  owner_id?: string | null;
  payee_pan_hash?: string | null;
  payee_pan_last4?: string | null;
  payee_type?: string | null;
  monetary_in_lieu?: boolean | null;
  landowner_name?: string | null;
  plot_reference?: string | null;
  plot_no?: string | null;
  khatian_no?: string | null;
  mouza_lgd?: number | bigint | null;
  own_share_acres?: string | number | any | null;
  base_market_value?: string | number | any | null;
  land_value: string | number;
  asset_value: string | number;
  solatium_amount: string | number;
  escalation_amount: string | number;
  total_award: string | number;
  years_since_notification: number;
  escalation_from_ts?: number | bigint | null;
  rate_snapshot?: any;
  formula_snapshot: string;
  valuation_cert_file_ids?: string[];
  entry_ts?: Date | string;
  updt_ts?: Date | string | null;
  entry_by?: string | null;
  updt_by?: string | null;
}

export interface EligibleShare {
  share_reg_id: string;
  owner_id: string;
  owner_name: string;
  pan_last4?: string;
  owner_type: string;
  payee_type: string;
  plot_no: string;
  mouza_lgd?: number;
  khatian_no?: string;
  share_acres: number;
  share_status: string;
  claim_id?: string;
  monetary_in_lieu: boolean;
  already_in_payroll: boolean;
  escalation_from?: Date | string | null;
}

export interface DoubleAwardResult {
  is_duplicated: boolean;
  prior_payroll_id: string;
  prior_payroll_state: string;
  prior_award_no?: string;
}

export interface StatutoryRateConfig {
  rate_id: string;
  rate_code: string;
  acq_mode_id: number;
  statute_ref: string;
  rate_type: string;
  rate_value: number;
  applies_to: string;
  effective_from: Date | string;
  effective_to?: Date | string | null;
}

export interface CompRateConfigMap {
  solatium: StatutoryRateConfig;
  escalation: StatutoryRateConfig;
}

export interface ClaimCompensationState {
  id: string;
  state: string;
  claim_code: string;
  match_status?: string | null;
  share_reg_id?: string | null;
  opted_monetary_in_lieu_of_employment?: boolean | null;
}

export interface IPayrollsRepository {
  /** Optional Prisma `where` (e.g. org-scope fragment from ScopeEnforcement). */
  findAllPayrollsWithDetails(where?: Record<string, unknown>): Promise<PayrollHeader[]>;
  findProjectById(id: string): Promise<any | null>;
  createPayroll(data: Partial<PayrollHeader>): Promise<PayrollHeader>;
  findPayrollByIdWithDetails(id: string): Promise<PayrollHeader | null>;
  findPayrollByProposalId?(proposal_id: string): Promise<PayrollHeader | null>;
  findProposalWithSchedules?(proposal_id: string): Promise<any | null>;
  findPayrollById(id: string): Promise<PayrollHeader | null>;
  updatePayrollFactor(id: string, factor: string): Promise<PayrollHeader>;
  createPayrollLine(data: Partial<PayrollLine>): Promise<PayrollLine>;
  findPayrollLines(payroll_id: string): Promise<PayrollLine[]>;
  updatePayrollTotals(id: string, count: number, total: string): Promise<PayrollHeader>;
  updatePayrollState(id: string, state: string, meta?: any, award_no?: string): Promise<PayrollHeader>;
  deletePayrollLine(lineId: string): Promise<void>;
  findEligibleShares(proposal_id: string): Promise<EligibleShare[]>;
  isShareRegisterLocked?(proposalId: string): Promise<boolean>;
  checkDoubleAward(share_reg_id: string): Promise<DoubleAwardResult | null>;
  allocateAwardNo(project_id: string): Promise<string>;
  findRateConfig(acqModeId: number, asOfDate?: Date): Promise<CompRateConfigMap>;
  createClaimWindowDeadline(payrollId: string, dueDate: Date, entryBy: string): Promise<void>;
  findPlotSchedule(plotNo: string, proposalId?: string): Promise<{
    annexure_state?: string;
    acq_status?: string;
    previously_purchased_area?: number;
    total_ror_area?: number;
    available_area?: number;
  } | null>;
  findClaimStateForCompensation?(params: {
    claimId?: string | null;
    shareRegId?: string | null;
  }): Promise<ClaimCompensationState | null>;
}
