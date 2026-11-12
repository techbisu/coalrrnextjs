import { db } from '@/lib/db'
import { IPafCensusRepository } from '@/modules/paf/interfaces/IPafCensusRepository'
import { ITransactionManager, TxClient } from '@/core/database/ITransactionManager'
import { PrismaTransactionManager } from '@/infrastructure/persistence/PrismaTransactionManager'

export class PrismaPafCensusRepository implements IPafCensusRepository {
  private transactionManager: ITransactionManager

  constructor(transactionManager?: ITransactionManager) {
    this.transactionManager = transactionManager ?? new PrismaTransactionManager()
  }

  async checkJobConsumed(panHash: string): Promise<boolean> {
    try {
      const jobConsumed = await db.entitlement_ledger.findFirst({
        where: {
          payee_pan_hash: panHash,
          delta_type: 'JOB_CONSUMED',
        },
        select: { entry_id: true },
      })
      return !!jobConsumed
    } catch (err: any) {
      if (err?.message?.includes?.('job') || err?.message?.includes?.('BR-1')) {
        return true
      }
      return false
    }
  }

  async findDuplicatePanInProposal(proposalId: string, panHash: string): Promise<any | null> {
    return db.paf_family.findFirst({
      where: {
        proposal_id: proposalId,
        pan_hash: panHash,
        superseded_by: null,
      },
      select: { paf_id: true },
    })
  }

  async findFamilyById(pafId: string): Promise<any | null> {
    return db.paf_family.findUnique({
      where: { paf_id: pafId },
      select: { paf_id: true },
    })
  }

  async saveCensusRecord(data: { familyData: any; memberRows: any[]; assetRows: any[] }): Promise<void> {
    const txManager = this.transactionManager
    await txManager.runInTransaction(async (tx: TxClient) => {
      await tx.paf_family.create({ data: data.familyData })

      if (data.memberRows.length > 0) {
        if (typeof tx.paf_family_member?.createMany === 'function') {
          await tx.paf_family_member.createMany({ data: data.memberRows })
        } else {
          for (const m of data.memberRows) {
            await tx.paf_family_member.create({ data: m })
          }
        }
      }

      if (data.assetRows.length > 0) {
        if (typeof tx.paf_asset?.createMany === 'function') {
          await tx.paf_asset.createMany({ data: data.assetRows })
        } else {
          for (const a of data.assetRows) {
            await tx.paf_asset.create({ data: a })
          }
        }
      }
    })
  }
}
