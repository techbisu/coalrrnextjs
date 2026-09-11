/**
 * Plot Repository Interface - Contract for plot persistence.
 * Defined in the domain layer, implemented in infrastructure layer.
 */

export interface PlotData {
  id: string;
  plot_no?: string;
  plot_number: string;
  area_acres: string;
  mouza_name?: string;
  acq_status?: string;
}

export interface PlotFilterCriteria {
  state_lgd?: string | number | bigint;
  district_lgd?: string | number | bigint;
  block_lgd?: string | number | bigint;
  mouza_lgd?: string | number | bigint;
  search?: string;
  limit?: number;
}

export interface IPlotRepository {
  findById(id: string): Promise<PlotData | null>;
  findAllPlots(criteria?: PlotFilterCriteria): Promise<any[]>;
  /** Count plot schedule entries for a specific proposal */
  countByProposalId(proposalId: string): Promise<number>;
}
