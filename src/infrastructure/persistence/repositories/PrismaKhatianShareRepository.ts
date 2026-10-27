import { db } from '@/lib/db'
import { IKhatianShareRepository } from '@/modules/land-acquisition/interfaces/IKhatianShareRepository'
import type { TxClient } from '@/core/database/ITransactionManager'
import { nowEpoch } from '@/shared/utils/epoch'
import { randomUUID } from 'crypto'

export class PrismaKhatianShareRepository implements IKhatianShareRepository {
  private getDb(tx?: TxClient) {
    return (tx as any) ?? db
  }

  async findById(shareId: string, tx?: TxClient): Promise<any | null> {
    const client = this.getDb(tx)
    return client.khatian_share.findUnique({
      where: { share_id: shareId },
      include: {
        khatian: true,
        khatian_plot: true,
        land_owner: true,
      },
    })
  }

  async findByKhatianPlotAndOwner(khatianPlotId: string, ownerId: string, tx?: TxClient): Promise<any | null> {
    const client = this.getDb(tx)
    return client.khatian_share.findFirst({
      where: {
        khatian_plot_id: khatianPlotId,
        owner_id: ownerId,
        status: 'ACTIVE',
      },
      include: {
        khatian: true,
        khatian_plot: true,
        land_owner: true,
      },
    })
  }

  async findByKhatianPlot(khatianPlotId: string, tx?: TxClient): Promise<any[]> {
    const client = this.getDb(tx)
    return client.khatian_share.findMany({
      where: {
        khatian_plot_id: khatianPlotId,
      },
      include: {
        land_owner: true,
      },
    })
  }

  async findByOwner(ownerId: string, tx?: TxClient): Promise<any[]> {
    const client = this.getDb(tx)
    return client.khatian_share.findMany({
      where: {
        owner_id: ownerId,
      },
      include: {
        khatian: true,
        khatian_plot: {
          include: {
            land_plot: true,
          },
        },
      },
    })
  }

  async getSharesForPlot(plotId: bigint, tx?: TxClient): Promise<any[]> {
    const client = this.getDb(tx)
    return client.khatian_share.findMany({
      where: {
        khatian_plot: {
          plot_id: plotId,
        },
        status: 'ACTIVE',
      },
      include: {
        khatian: true,
        khatian_plot: true,
        land_owner: true,
      },
    })
  }

  async create(params: {
    khatianId: string
    khatianPlotId: string
    ownerId: string
    shareAcres: number
    status?: string
    actor?: string
  }, tx?: TxClient): Promise<any> {
    const client = this.getDb(tx)
    const epoch = nowEpoch()
    const actor = params.actor || 'system'

    return client.khatian_share.create({
      data: {
        share_id: randomUUID(),
        khatian_id: params.khatianId,
        khatian_plot_id: params.khatianPlotId,
        owner_id: params.ownerId,
        share_acres: params.shareAcres,
        status: params.status || 'ACTIVE',
        entry_by: actor,
        entry_ts: epoch,
      },
    })
  }
}
