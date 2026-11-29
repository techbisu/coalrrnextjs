/**
 * Plot Repository Interface - Contract for plot persistence.
 * Defined in the domain layer, implemented in infrastructure layer.
 */

// Since we don't have a full Plot Aggregate Root yet, we use a simple DTO interface.
export interface PlotData {
  id: string
  plot_number: string
  area_acres: string
}

export interface TagPriorPurchaseParams {
  plotId: string | null
  gisPlotId?: bigint
  scheduleId: bigint
  proposalId: string
  priorPurchasedArea: number
  toBeAcquiredArea: number
  acqStatus?: string
  possStatus?: string
  sourceMine?: string | null
  remarks?: string | null
  userId: string
}

export interface IPlotRepository {
  findById(id: string): Promise<PlotData | null>
  findAllPlots(where?: any): Promise<any[]>
  /** Count plot schedule entries for a specific proposal */
  countByProposalId(proposalId: string): Promise<number>
  /** Record prior purchase status in master catalog and update plot_schedule atomically */
  tagPriorPurchase(params: TagPriorPurchaseParams): Promise<any>
  /** Find a plot schedule row for a proposal by schedule_id or plot_no */
  findPlotForProposal(proposalId: string, plotIdentifier: string): Promise<any | null>
  /** Update plot schedule status and land types atomically or sequentially */
  updatePlotScheduleStatus(params: {
    scheduleId: bigint
    dataToUpdate: {
      acq_status: string
      total_poss_area?: number
      remarks?: string
    }
    landTypeAdjustments?: Array<{ land_type_name: string; area_to_acquire: number }>
    to_be_acquired_area?: number
    total_ror_area?: number | null
  }): Promise<any>
  getLandRecordsPurchasedAcres(params: {
    plotId?: bigint | null
    mouzaLgd?: bigint | null
    plotNo?: string | null
    plotType?: string | null
    stateLgd?: bigint | null
  }): Promise<number>
  getAttestedPurchasedAcres(plotId: bigint): Promise<number>
  getAttestedPriorPurchaseFromSchedule(
    plotNo: string,
    mouzaLgd: bigint,
    excludeProposalId?: string,
    plotId?: bigint | null,
    stateLgd?: bigint | null
  ): Promise<number>
  getPlotsForAnnexureSummary(proposalId: string, inactiveStatuses: readonly string[] | string[]): Promise<any[]>
  getPlotsForReconciliation(proposalId?: string): Promise<any[]>
}
