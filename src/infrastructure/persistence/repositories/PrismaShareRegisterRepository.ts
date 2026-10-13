import { db } from '@/lib/db'
import { IShareRegisterRepository } from '@/modules/land-acquisition/interfaces/IShareRegisterRepository'
import type { TxClient } from '@/core/database/ITransactionManager'
import { nowEpoch } from '@/shared/utils/epoch'

export class PrismaShareRegisterRepository implements IShareRegisterRepository {
  private getDb(tx?: TxClient) {
    return (tx as any) ?? db
  }

  async findById(shareRegId: string, tx?: TxClient): Promise<any | null> {
    const client = this.getDb(tx)
    return client.share_register.findUnique({
      where: { share_reg_id: shareRegId },
      include: {
        khatian_share: {
          include: {
            khatian: true,
            khatian_plot: {
              include: {
                land_plot: true,
              },
            },
            land_owner: true,
          },
        },
      },
    })
  }

  async findByProposal(proposalId: string, tx?: TxClient): Promise<any[]> {
    const client = this.getDb(tx)
    return client.share_register.findMany({
      where: { proposal_id: proposalId },
      include: {
        khatian_share: {
          include: {
            khatian: true,
            khatian_plot: {
              include: {
                land_plot: true,
              },
            },
            land_owner: true,
          },
        },
      },
      orderBy: { entry_ts: 'asc' },
    })
  }

  async findBySlice(proposalId: string, khatianShareId: string, tx?: TxClient): Promise<any | null> {
    const client = this.getDb(tx)
    return client.share_register.findFirst({
      where: {
        proposal_id: proposalId,
        khatian_share_id: khatianShareId,
      },
      include: {
        khatian_share: {
          include: {
            land_owner: true,
            khatian_plot: true,
          },
        },
      },
    })
  }

  async create(data: {
    shareRegId: string
    proposalId: string
    scheduleId: bigint
    acqModeId: bigint
    plotId: bigint
    khatianId?: string | null
    khatianShareId?: string | null
    ownerId?: string | null
    ownerType?: string
    deptCode?: string | null
    deptName?: string | null
    shareStatus?: string
    claimId?: string | null
    claimSource?: string | null
    panHash?: string | null
    actor?: string
  }, tx?: TxClient): Promise<any> {
    const client = this.getDb(tx)
    const epoch = nowEpoch()
    const actor = data.actor || 'system'

    return client.share_register.create({
      data: {
        share_reg_id: data.shareRegId,
        proposal_id: data.proposalId,
        schedule_id: data.scheduleId,
        acq_mode_id: data.acqModeId,
        plot_id: data.plotId,
        khatian_id: data.khatianId || null,
        khatian_share_id: data.khatianShareId || null,
        owner_id: data.ownerId || null,
        owner_type: data.ownerType || 'CITIZEN',
        dept_code: data.deptCode || null,
        dept_name: data.deptName || null,
        share_status: data.shareStatus || 'UNCLAIMED',
        claim_id: data.claimId || null,
        claim_source: data.claimSource || null,
        pan_hash: data.panHash || null,
        entry_by: actor,
        entry_ts: epoch,
      },
    })
  }

  async createMany(entries: Array<{
    share_reg_id: string
    proposal_id: string
    schedule_id: bigint
    acq_mode_id: bigint
    plot_id: bigint
    khatian_id?: string | null
    khatian_share_id?: string | null
    owner_id?: string | null
    owner_type?: string
    share_status?: string
    pan_hash?: string | null
    entry_by: string
  }>, tx?: TxClient): Promise<number> {
    const client = this.getDb(tx)
    const epoch = nowEpoch()
    const mapped = entries.map((e) => ({
      ...e,
      entry_ts: epoch,
    }))

    const result = await client.share_register.createMany({
      data: mapped,
    })
    return result.count
  }

  async updateStatus(shareRegId: string, shareStatus: string, claimId?: string, actor?: string, tx?: TxClient): Promise<any> {
    const client = this.getDb(tx)
    const epoch = nowEpoch()
    return client.share_register.update({
      where: { share_reg_id: shareRegId },
      data: {
        share_status: shareStatus,
        ...(claimId ? { claim_id: claimId } : {}),
        updt_by: actor || 'system',
        updt_ts: epoch,
      },
    })
  }

  async backfillPan(shareRegId: string, panHash: string, actor?: string, tx?: TxClient): Promise<any> {
    const client = this.getDb(tx)
    const epoch = nowEpoch()
    return client.share_register.update({
      where: { share_reg_id: shareRegId },
      data: {
        pan_hash: panHash,
        updt_by: actor || 'system',
        updt_ts: epoch,
      },
    })
  }

  async lockRegister(proposalId: string, lockedTs: bigint, actor?: string, tx?: TxClient): Promise<number> {
    const client = this.getDb(tx)
    const result = await client.share_register.updateMany({
      where: { proposal_id: proposalId },
      data: {
        register_locked_ts: lockedTs,
        updt_by: actor || 'system',
        updt_ts: lockedTs,
      },
    })
    return result.count
  }
}
