import { Proposal } from './Proposal';

export interface ProposalDTO {
  proposal_id?: string;
  proposal_no: string;
  proposal_dt: Date;
  mine_cd: string;
  area_cd: string;
  proj_cd: string;
  acq_mode_id: number;
  purpose_justification: string;
  pr_scheme_ref_no?: string;
  is_within_pr_limit: boolean;
  cmd_admin_approval_ref?: string;
  requires_board_approval: boolean;
  cross_colliery_cds?: string[];
  total_land_cost_est?: number;
  total_rehab_cost_est?: number;
  total_employment_cost_est?: number;
  registration_cost_est?: number;
  mutation_cost_est?: number;
  other_costs_est?: number;
  grand_total_cost_est?: number;
  revenue_plan_doc_id?: string;
  overall_status: string;
  tot_acq_area?: number;
  tot_aprv_area?: number;
  proposal_type?: string;
  rate_tenancy_land_with_emp?: number;
  rate_tenancy_land_no_emp?: number;
  rate_govt_land?: number;
  rate_forest_land?: number;
  employment_proposed_count?: number;
  employment_system?: string;
  has_debottar_land?: boolean;
  has_tribal_land?: boolean;
  is_disputed_land?: boolean;
  has_formal_negotiation?: boolean;
  /**
   * Derived domain/runtime lock flag computed from `!isDraftingState(state)` and entity_flag.
   * NOT a persisted DB column on `acquisition.acq_proposal` (removed in M73).
   */
  plots_locked?: boolean;
  entry_by: string;
}

export interface PlotScheduleDTO {
  schedule_id?: string;
  proposal_id: string;
  plot_id?: string | bigint | number | null;
  plot_no: string;
  plot_ty?: string;
  plot_number?: string;
  bata_no?: string | null;
  opt_plot_ty?: string | null;
  opt_plot?: string | null;
  opt_bata?: string | null;
  mouza_lgd: number;
  jl_no?: string;
  total_ror_area: number;
  to_be_acquired_area: number;
  acq_status: string;
  remarks?: string;
  entry_by: string;
  district_lgd?: number;
  state_lgd?: number;
  block_lgd?: number;
  ps_lgd?: number;
  previously_purchased_area?: number;
  available_area?: number;
  annexure_state?: 'A' | 'B' | 'C' | string;
}

export type PlotPayload = string | {
  plot_no: string;
  mouza_lgd?: number | bigint | string;
  to_be_acquired_area?: number | string | any;
  total_ror_area?: number | string | any;
  previously_purchased_area?: number | string | any;
  available_area?: number | string | any;
  area?: number | string | any;
  requested_area?: number | string | any;
  [key: string]: any;
};

export interface PlotScheduleLandTypeDTO {
  schedule_land_type_id?: number;
  schedule_id: string;
  landt_id: number;
  sub_landt_id?: number;
  area: number;
  area_to_acquire: number;
  area_acquired?: number;
  use_purpose?: string;
}

export interface MouzaAbstractRowDTO {
  mouza_lgd: string;
  mouza_name: string;
  jl_no: string;
  plot_count: number;
  land_type_areas: Record<string, number>;
  total_area_acres: number;
}

export interface MouzaAbstractResultDTO {
  proposal_id: string;
  schedule_code: string;
  land_types: string[];
  mouza_abstracts: MouzaAbstractRowDTO[];
  grand_totals: {
    total_mouzas: number;
    total_plots: number;
    land_type_areas: Record<string, number>;
    total_area_acres: number;
  };
}

export interface ProposalCostSheetData {
  total_land_cost_est?: number;
  total_rehab_cost_est?: number;
  total_employment_cost_est?: number;
  registration_cost_est?: number;
  mutation_cost_est?: number;
  other_costs_est?: number;
  grand_total_cost_est?: number;
  rate_tenancy_land_with_emp?: number;
  rate_tenancy_land_no_emp?: number;
  rate_govt_land?: number;
  rate_forest_land?: number;
}

export interface IProposalRepository {
  // --- Rich Domain Model Interface ---
  save(proposal: Proposal): Promise<void>;
  findById(id: string): Promise<Proposal | null>;
  findByProposalNo(proposalNo: string): Promise<Proposal | null>;
  addPlotToProposal(proposalId: string, plotId: string, annexureTag: string): Promise<void>;
  updatePlotAnnexure(proposalId: string, plotId: string, annexureTag: string): Promise<void>;
  removePlotFromProposal(proposalId: string, plotId: string): Promise<void>;

  // --- DTO Procedural Interface (Hybrid for now) ---
  createProposal(data: {
    proposal: ProposalDTO;
    plots: PlotScheduleDTO[];
    landTypes: PlotScheduleLandTypeDTO[];
  }): Promise<string>;
  
  getProposalById(proposalId: string): Promise<ProposalDTO | null>;
  getAllProposals(filter?: any): Promise<any[]>;
  getPlotsByProposalId(proposalId: string): Promise<PlotScheduleDTO[]>;
  getLandTypesByScheduleId(scheduleId: string): Promise<PlotScheduleLandTypeDTO[]>;
  getLandTypeDetails(landtIds: (string | number)[]): Promise<any[]>;
  checkDuplicatePlots(
    plotNosOrPlotsOrProposalId: string | (string | PlotScheduleDTO | PlotPayload)[],
    mouzaLgdOrPlots?: number | bigint | (string | PlotScheduleDTO | PlotPayload)[],
    excludeProposalId?: string
  ): Promise<boolean>;
  getProposalDetailsWithPlots(proposalId: string): Promise<any>;
  getMouzaAbstract(proposalId: string): Promise<MouzaAbstractResultDTO | null>;
  updateProposalCostSheet(proposalId: string, costData: ProposalCostSheetData): Promise<ProposalDTO>;
  updateProposalRates(proposalId: string, rates: {
    rate_tenancy_land_with_emp?: number;
    rate_tenancy_land_no_emp?: number;
    rate_govt_land?: number;
    rate_forest_land?: number;
  }): Promise<ProposalDTO>;

  addPlots(proposalId: string, plots: PlotScheduleDTO[], landTypes: PlotScheduleLandTypeDTO[]): Promise<void>;
  updatePlot(proposalId: string, plotNo: string, plotData: PlotScheduleDTO, landTypesData: PlotScheduleLandTypeDTO[]): Promise<void>;
  deletePlot(proposalId: string, plotNo: string): Promise<void>;
  /** Returns derived plot lock state (`plots_locked` computed from spine state / entity_flag, not a DB column). */
  getProposalLockInfo(proposalId: string): Promise<{ proposal_id: string; overall_status: string; plots_locked: boolean; plot_count: number } | null>;
    lockPlotSchedule(proposalId: string): Promise<void>;
    checkPlotModificationAllowed(proposalId: string): Promise<{ allowed: boolean; reason?: 'NOT_FOUND' | 'LOCKED' | 'NOT_DRAFTING' }>;
    getPlotsSummary(proposalId: string): Promise<any[]>;
    getPlotDetails(scheduleId: bigint, proposalId: string): Promise<any | null>;
    getMouzaDetails(mouzaLgd: bigint): Promise<any | null>;
    getProposalStateLgd(proposalId: string): Promise<string | null>;
    getPlotScheduleById(scheduleId: bigint): Promise<{ schedule_id: bigint; plot_no: string; proposal_id: string } | null>;
    checkAnnexureBExhausted(proposalId: string): Promise<{ exhausted: boolean; remainingBPlots: number; totalBPlots: number }>;
}
