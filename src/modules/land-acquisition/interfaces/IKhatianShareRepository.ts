import { TxClient } from '@/core/database/ITransactionManager'

export interface KhatianShareDTO {
  share_id: string
  khatian_id: string
  khatian_plot_id?: string | null
  owner_id: string
  share_acres: number
  status: string
  entry_by?: string
  entry_ts?: bigint
  updt_by?: string | null
  updt_ts?: bigint | null
}

export interface IKhatianShareRepository {
  findById(shareId: string, tx?: TxClient): Promise<any | null>
  findByKhatianPlotAndOwner(khatianPlotId: string, ownerId: string, tx?: TxClient): Promise<any | null>
  findByKhatianPlot(khatianPlotId: string, tx?: TxClient): Promise<any[]>
  findByOwner(ownerId: string, tx?: TxClient): Promise<any[]>
  getSharesForPlot(plotId: bigint, tx?: TxClient): Promise<any[]>
  create(params: {
    khatianId: string
    khatianPlotId: string
    ownerId: string
    shareAcres: number
    status?: string
    actor?: string
  }, tx?: TxClient): Promise<any>
}
