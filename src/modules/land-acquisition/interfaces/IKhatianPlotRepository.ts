import { TxClient } from '@/core/database/ITransactionManager'

export interface KhatianPlotDTO {
  khatian_plot_id: string
  khatian_id: string
  plot_id: bigint
  plot_share_acres: number
  entry_by?: string
  entry_ts?: bigint
  updt_by?: string | null
  updt_ts?: bigint | null
}

export interface IKhatianPlotRepository {
  findById(khatianPlotId: string, tx?: TxClient): Promise<any | null>
  findByKhatianAndPlot(khatianId: string, plotId: bigint, tx?: TxClient): Promise<any | null>
  findByPlot(plotId: bigint, tx?: TxClient): Promise<any[]>
  findByKhatian(khatianId: string, tx?: TxClient): Promise<any[]>
  getOrCreate(params: {
    khatianId: string
    plotId: bigint
    plotShareAcres: number
    actor?: string
  }, tx?: TxClient): Promise<any>
}
