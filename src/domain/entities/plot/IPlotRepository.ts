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
}
