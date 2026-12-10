import { db } from '@/lib/db'
import { Decimal } from 'decimal.js'
import { employmentConfig } from '@/core/config/employment.config'
import { nowEpoch } from '@/shared/utils/epoch'

/**
 * Safety-net job: scans open pools (excluding CONSUMED, APPLICATION_SUBMITTED, and CANCELLED)
 * and corrects any drift between pooled_acreage / threshold_met / apply_button_unlocked that
 * the DB trigger (trg_pool_progress) may have missed. Never reverts submitted/consumed/cancelled
 * pools back to THRESHOLD_MET or FORMING.
 */
export async function poolThresholdCheckJob(_payload?: unknown): Promise<{ corrected: number }> {
  let corrected = 0

  const protectedStatuses: readonly string[] = [
    employmentConfig.poolStatuses.CONSUMED,
    employmentConfig.poolStatuses.APPLICATION_SUBMITTED,
    employmentConfig.poolStatuses.CANCELLED,
  ]

  const pools = await db.employment_nominee_pool.findMany({
    where: {
      status: { notIn: [...protectedStatuses] },
    },
    include: {
      nominee_pool_contribution: true,
    },
  })

  for (const pool of pools) {
    // Defensive guard for mocked tests or stale snapshots
    if (protectedStatuses.includes(pool.status)) {
      continue
    }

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
          updt_ts: nowEpoch(),
        },
      })
      corrected++
    }
  }

  return { corrected }
}

