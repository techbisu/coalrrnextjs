import { db } from '@/lib/db'
import { IKhatianPlotRepository } from '@/modules/land-acquisition/interfaces/IKhatianPlotRepository'
import type { TxClient } from '@/core/database/ITransactionManager'
import { nowEpoch } from '@/shared/utils/epoch'

export class PrismaKhatianPlotRepository implements IKhatianPlotRepository {
  private getDb(tx?: TxClient) {
    return (tx as any) ?? db
  }

  async findById(khatianPlotId: string, tx?: TxClient): Promise<any | null> {
    const client = this.getDb(tx)
    return client.khatian_plot.findUnique({
      where: { khatian_plot_id: khatianPlotId },
      include: {
        khatian: true,
        land_plot: true,
        khatian_share: true,
      },
    })
  }

  async findByKhatianAndPlot(khatianId: string, plotId: bigint, tx?: TxClient): Promise<any | null> {
    const client = this.getDb(tx)
    return client.khatian_plot.findUnique({
      where: {
        khatian_id_plot_id: {
          khatian_id: khatianId,
          plot_id: plotId,
        },
      },
      include: {
        khatian: true,
        land_plot: true,
        khatian_share: true,
      },
    })
  }

  async findByPlot(plotId: bigint, tx?: TxClient): Promise<any[]> {
    const client = this.getDb(tx)
    return client.khatian_plot.findMany({
      where: { plot_id: plotId },
      include: {
        khatian: true,
        khatian_share: true,
      },
    })
  }

  async findByKhatian(khatianId: string, tx?: TxClient): Promise<any[]> {
    const client = this.getDb(tx)
    return client.khatian_plot.findMany({
      where: { khatian_id: khatianId },
      include: {
        land_plot: true,
        khatian_share: true,
      },
    })
  }

  async getOrCreate(params: {
    khatianId: string
    plotId: bigint
    plotShareAcres: number
    actor?: string
  }, tx?: TxClient): Promise<any> {
    const client = this.getDb(tx)
    const epoch = nowEpoch()
    const actor = params.actor || 'system'

    const existing = await client.khatian_plot.findUnique({
      where: {
        khatian_id_plot_id: {
          khatian_id: params.khatianId,
          plot_id: params.plotId,
        },
      },
    })

    if (existing) {
      return existing
    }

    return client.khatian_plot.create({
      data: {
        khatian_id: params.khatianId,
        plot_id: params.plotId,
        plot_share_acres: params.plotShareAcres,
        entry_by: actor,
        entry_ts: epoch,
      },
    })
  }
}
