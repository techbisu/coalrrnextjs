/**
 * src/modules/land-acquisition/interfaces/ILandPurchaseTallyRepository.ts
 *
 * Domain repository contract for Land Purchase Tally & Benefit Reconciliation Report (DEC-41).
 * Adheres strictly to Clean Architecture / DDD layering (DEC-2).
 */

export interface LandPurchaseTallyRow {
  proposal_id: string;
  proposal_no: string;
  proj_cd: string;
  project_name: string;
  schedule_id: string;
  mouza_lgd: string;
  mouza_name: string;
  jl_no: string | null;
  plot_no: string;
  plot_ty: string;
  bata_no: string | null;
  plot_gross_ror_acres: number;
  plot_acquired_acres: number;
  annexure_state: string;
  plot_acq_status: string;

  share_reg_id: string | null;
  khatian_no: string | null;
  khatian_type: string | null;
  legal_share_acres: number | null;
  share_status: string | null;
  owner_id: string | null;
  landowner_name: string | null;
  owner_type: string | null;
  pan_last4: string | null;
  pan_hash: string | null;

  award_land_value: number;
  award_asset_value: number;
  award_solatium: number;
  award_escalation: number;
  total_award_determined: number;
  monetary_in_lieu_flag: boolean;

  total_disbursed_amount: number;
  undisbursed_balance: number;
  disbursement_order_nos: string | null;
  latest_disbursement_ts: number | null;

  emp_application_code: string | null;
  emp_job_serial_code: string | null;
  emp_nominee_name: string | null;
  employment_state: string | null;

  rnr_cash_awarded: number;
  rnr_colony_plot_ref: string | null;
  rnr_colony_name: string | null;

  financial_tally_status: 'FULLY_DISBURSED' | 'PARTIALLY_DISBURSED' | 'AWARDED_PENDING_PAYMENT' | 'UNCLAIMED_OR_PRE_AWARD';
  employment_tally_status: 'JOB_APPOINTED' | 'MONEY_IN_LIEU_EXHAUSTED' | 'EMPLOYMENT_IN_PROCESS' | 'NO_EMPLOYMENT_CLAIM';
}

export interface LandPurchaseTallyKPI {
  totalPlots: number;
  totalAcquiredAcres: number;
  totalAwardDetermined: number;
  totalDisbursedAmount: number;
  undisbursedBalance: number;
  employmentAppointedCount: number;
  moneyInLieuCount: number;
  rnrTotalCashAwarded: number;
}

export interface LandPurchaseTallyFilter {
  proposalId?: string;
  projCd?: string;
  mouzaLgd?: number;
  financialStatus?: string;
  employmentStatus?: string;
  search?: string;
  limit?: number;
  offset?: number;
}

export interface LandPurchaseTallyReportResult {
  rows: LandPurchaseTallyRow[];
  kpi: LandPurchaseTallyKPI;
  totalCount: number;
}

export interface ILandPurchaseTallyRepository {
  getTallyReport(filter: LandPurchaseTallyFilter): Promise<LandPurchaseTallyReportResult>;
}
