import { db } from '@/lib/db'
import { Decimal } from 'decimal.js'
import { randomUUID } from 'crypto'
import { 
  INomineePoolRepository, 
  PoolDashboardDto, 
  CreatePoolInput, 
  AddContributionInput 
} from '@/modules/employment/interfaces/INomineePoolRepository'
import { employmentConfig } from '@/core/config/employment.config'

export class PrismaNomineePoolRepository implements INomineePoolRepository {
  async findAllPools(): Promise<any[]> {
    return db.employment_nominee_pool.findMany({
      include: {
        _count: {
          select: { nominee_pool_contribution: true }
        },
      },
      orderBy: { entry_ts: 'desc' }
    })
  }

  async findPoolById(id: string): Promise<any | null> {
    return db.employment_nominee_pool.findUnique({
      where: { pool_id: id },
      include: {
        nominee_pool_contribution: true,
      }
    })
  }

  async findByNomineePan(panHash: string): Promise<any | null> {
    return db.employment_nominee_pool.findFirst({
      where: { nominee_pan_hash: panHash },
      include: {
        nominee_pool_contribution: true,
      }
    })
  }

  async listContributions(poolId: string): Promise<any[]> {
    return db.employment_nominee_pool_contribution.findMany({
      where: { pool_id: poolId },
      orderBy: { entry_ts: 'desc' }
    })
  }

  async getPoolDashboard(poolId: string): Promise<PoolDashboardDto | null> {
    const pool = await db.employment_nominee_pool.findUnique({
      where: { pool_id: poolId },
      include: {
        nominee_pool_contribution: true,
      }
    })

    if (!pool) return null

    const contributions = pool.nominee_pool_contribution.map((c) => ({
      id: c.id,
      share_acres: new Decimal(c.share_acres.toString()),
      source: c.nomination_source || employmentConfig.nominationSources.PORTAL,
      status: c.status || employmentConfig.contributionStatuses.ACTIVE
    }))

    return {

      id: pool.pool_id,
      nominee_name: pool.nominee_name || '',
      pooled_acreage: new Decimal(pool.pooled_acreage.toString()),
      status: pool.status,
      contributions
    }
  }

  async create(data: CreatePoolInput): Promise<any> {
    if (!data.proj_cd) {
      throw new Error('proj_cd is required to create a nominee pool')
    }
    const pool_id = randomUUID()
    return db.employment_nominee_pool.create({
      data: {
        pool_id,
        proj_cd: data.proj_cd,   // proj_cd VarChar(30), e.g. 'PROJ-2024-001'
        nominee_pan_hash: data.nominee_pan_hash,
        nominee_name: data.nominee_name,
        pooled_acreage: 0,
        apply_button_unlocked: false,
        updt_ts: BigInt(Math.floor(Date.now() / 1000)),
        entry_by: data.entry_by ?? 'system',
        status: employmentConfig.poolStatuses.FORMING
      }
    })
  }

  async updateStatus(poolId: string, status: string): Promise<void> {
    await db.employment_nominee_pool.update({
      where: { pool_id: poolId },
      data: {
        status,
        apply_button_unlocked: status === employmentConfig.poolStatuses.THRESHOLD_MET,
        updt_ts: BigInt(Math.floor(Date.now() / 1000))
      }
    })
  }

  async addContribution(data: AddContributionInput): Promise<any> {
    return db.$transaction(async (tx) => {
      const pool = await tx.employment_nominee_pool.findUnique({
        where: { pool_id: data.pool_id }
      })
      if (!pool) throw new Error('Pool not found')

      const existing = await tx.employment_nominee_pool_contribution.findFirst({
        where: {
          pool_id: data.pool_id,
          share_reg_id: data.share_reg_id
        }
      })
      if (existing) throw new Error('Contribution already exists')

      const created = await tx.employment_nominee_pool_contribution.create({
        data: {
          id: randomUUID(),
          pool_id: data.pool_id,
          share_reg_id: data.share_reg_id,
          form_i_claim_id: data.form_i_claim_id || null,
          share_acres: new Decimal(data.share_acres.toString()).toString(),
          updt_ts: BigInt(Math.floor(Date.now() / 1000)),
          entry_by: data.entry_by,
          nomination_source: data.source,
          status: employmentConfig.contributionStatuses.ACTIVE
        }
      })

      // Recalculate pool progress (safety net until M49 trigger is deployed to DB).
      // Only ACTIVE contributions count toward the threshold.
      if (pool.status !== employmentConfig.poolStatuses.CONSUMED) {
        const allContributions = await tx.employment_nominee_pool_contribution.findMany({
          where: { pool_id: data.pool_id }
        })
        const activeTotal = allContributions
          .filter((c) => c.status === employmentConfig.contributionStatuses.ACTIVE)
          .reduce(
            (acc: Decimal, c) => acc.add(new Decimal(c.share_acres.toString())),
            new Decimal(0)
          )
        const isThresholdMet = activeTotal.gte(employmentConfig.minPoolAcreage)
        await tx.employment_nominee_pool.update({
          where: { pool_id: data.pool_id },
          data: {
            pooled_acreage: activeTotal.toString(),
            threshold_met: isThresholdMet,
            apply_button_unlocked: isThresholdMet,
            status: isThresholdMet
              ? employmentConfig.poolStatuses.THRESHOLD_MET
              : employmentConfig.poolStatuses.FORMING,
            updt_ts: BigInt(Math.floor(Date.now() / 1000)),
          }
        })
      }

      return created
    })
  }


  async revokeContribution(contributionId: string, reason: string, actorId?: string): Promise<void> {
    await db.$transaction(async (tx) => {
      const contribution = await tx.employment_nominee_pool_contribution.findUnique({
        where: { id: contributionId }
      })
      if (!contribution) throw new Error('Contribution not found')

      await tx.employment_nominee_pool_contribution.update({
        where: { id: contributionId },
        data: {
          updt_by: actorId,
          updt_ts: BigInt(Math.floor(Date.now() / 1000)),
          status: employmentConfig.contributionStatuses.REVOKED,
          revoked_reason: reason,
          revoked_at: BigInt(Math.floor(Date.now() / 1000))
        }
      })

      const pool = await tx.employment_nominee_pool.findUnique({
        where: { pool_id: contribution.pool_id }
      })

      if (!pool) return

      // CONSUMED guard
      if (pool.status === employmentConfig.poolStatuses.CONSUMED) {
        return
      }

      const contributions = await tx.employment_nominee_pool_contribution.findMany({
        where: { pool_id: contribution.pool_id }
      })
      const activeContributions = contributions.filter(
        (c) => c.status === employmentConfig.contributionStatuses.ACTIVE
      )
      const newTotal = activeContributions.reduce(
        (acc: Decimal, c) => acc.add(new Decimal(c.share_acres.toString())),
        new Decimal(0)
      )

      let newStatus = pool.status
      if (newTotal.lt(employmentConfig.minPoolAcreage)) {
        newStatus = employmentConfig.poolStatuses.FORMING
      } else {
        newStatus = employmentConfig.poolStatuses.THRESHOLD_MET
      }

      await tx.employment_nominee_pool.update({
        where: { pool_id: contribution.pool_id },
        data: {
          pooled_acreage: newTotal.toString(),
          apply_button_unlocked: newTotal.gte(employmentConfig.minPoolAcreage),
          updt_ts: BigInt(Math.floor(Date.now() / 1000)),
          status: newStatus
        }
      })
    })
  }

  async revokeAllForShare(shareRegId: string, reason: string): Promise<number> {
    const toRevoke = await db.employment_nominee_pool_contribution.findMany({
      where: {
        share_reg_id: shareRegId,
        status: { not: employmentConfig.contributionStatuses.REVOKED }
      }
    })

    let revokedCount = 0
    for (const contribution of toRevoke) {
      await this.revokeContribution(contribution.id, reason)
      revokedCount++
    }
    return revokedCount
  }
}

