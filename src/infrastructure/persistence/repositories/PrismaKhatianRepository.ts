import { db } from '@/lib/db'
import { IKhatianRepository } from '@/modules/land-acquisition/interfaces/IKhatianRepository'
import type { TxClient } from '@/core/database/ITransactionManager'
import { nowEpoch } from '@/shared/utils/epoch'

export class PrismaKhatianRepository implements IKhatianRepository {
  private getDb(tx?: TxClient) {
    return (tx as any) ?? db
  }

  async findById(khatianId: string, tx?: TxClient): Promise<any | null> {
    const client = this.getDb(tx)
    return client.khatian.findUnique({
      where: { khatian_id: khatianId },
      include: {
        khatian_plot: true,
        khatian_share: true,
      },
    })
  }

  async findByMouzaAndNo(mouzaLgd: bigint, khatianNo: string, tx?: TxClient): Promise<any | null> {
    const client = this.getDb(tx)
    return client.khatian.findFirst({
      where: {
        mouza_lgd: mouzaLgd,
        khatian_no: khatianNo.trim(),
      },
      include: {
        khatian_plot: true,
        khatian_share: true,
      },
    })
  }

  async getOrCreate(params: {
    mouzaLgd: bigint
    khatianNo: string
    khatianType?: string
    actor?: string
  }, tx?: TxClient): Promise<any> {
    const client = this.getDb(tx)
    const cleanNo = params.khatianNo.trim()
    const khatianType = params.khatianType || 'TENANCY'
    const khatianId = `${params.mouzaLgd}-${khatianType}-${cleanNo}`
    const epoch = nowEpoch()
    const actor = params.actor || 'system'

    const existing = await client.khatian.findFirst({
      where: {
        mouza_lgd: params.mouzaLgd,
        khatian_no: cleanNo,
      },
    })

    if (existing) {
      return existing
    }

    return client.khatian.create({
      data: {
        khatian_id: khatianId,
        khatian_no: cleanNo,
        mouza_lgd: params.mouzaLgd,
        khatian_type: khatianType,
        total_area: 0,
        entry_by: actor,
        entry_ts: epoch,
      },
    })
  }
}
