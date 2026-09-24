import { db } from '@/lib/db'
import { Decimal } from 'decimal.js'
import { employmentConfig } from '@/core/config/employment.config'

/**
 * Safety-net job: scans all non-CONSUMED pools and corrects any drift between
 * pooled_acreage / threshold_met / apply_button_unlocked that the DB trigger
 * (trg_pool_progress, M49) may have missed. Should be a rare no-op in production.
 * Never deletes pools — indefinite pool lifecycle is a design invariant.
 */
export async function poolThresholdCheckJob(payload?: any): Promise<{ corrected: number }> {
  let corrected = 0

  const pools = await db.employment_nominee_pool.findMany({
    where: {
      // CONSUMED pools are terminal — never touch them
      status: { not: employmentConfig.poolStatuses.CONSUMED }
    },
    include: {
      nominee_pool_contribution: true,
    },
  })

  for (const pool of pools) {
    // Only ACTIVE contributions count toward the threshold.
    const activeContributions = pool.nominee_pool_contribution.filter(
      (c) => c.status === employmentConfig.contributionStatuses.ACTIVE
    )

    const activeSum = activeContributions.reduce(
      (sum: Decimal, c) => sum.plus(new Decimal(c.share_acres.toString() || '0')),
      new Decimal(0)
    )

    const isThresholdMet = activeSum.gte(employmentConfig.minPoolAcreage)
    const expectedStatus = isThresholdMet
      ? employmentConfig.poolStatuses.THRESHOLD_MET
      : employmentConfig.poolStatuses.FORMING

    const needsCorrection =
      pool.apply_button_unlocked !== isThresholdMet ||
      pool.threshold_met !== isThresholdMet ||
      pool.status !== expectedStatus

    if (needsCorrection) {
      await db.employment_nominee_pool.update({
        where: { pool_id: pool.pool_id },
        data: {
          pooled_acreage: activeSum.toNumber(),
          threshold_met: isThresholdMet,
          apply_button_unlocked: isThresholdMet,
          status: expectedStatus,
          updt_ts: BigInt(Math.floor(Date.now() / 1000)),
        },
      })
      corrected++
    }
  }

  return { corrected }
}

