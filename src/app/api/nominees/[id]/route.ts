import { NextRequest } from 'next/server'
import { ok, notFound, serverError } from '../../_lib'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { nomineePoolRepository } from '@/infrastructure/di/Container'
import { NomineePoolThresholdCalculator } from '@/lib/engines'
import { employmentConfig } from '@/core/config/employment.config'

const thresholdCalculator = new NomineePoolThresholdCalculator()

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const auth = await authorizeApi(['employment.view', 'employment.pool.view', 'pool.view'])
    if (!auth.success) return auth.response

    const { id } = await params
    const pool = await nomineePoolRepository.findPoolDetail(id)

    if (!pool) {
      return notFound('employment.pool_not_found')
    }

    const activeContributions = (pool.nominee_pool_contribution || []).filter(
      (c: any) => c.status === employmentConfig.contributionStatuses.ACTIVE
    )
    const shareStrings = activeContributions.map((c: any) => c.share_acres.toString())
    const mathResult = thresholdCalculator.calculate(shareStrings)

    return ok({
      success: true,
      data: {
        ...pool,
        land_math_summary: {
          total_pooled_acres: mathResult.pooled_acreage.format(),
          threshold: mathResult.threshold.format(),
          has_crossed_threshold: mathResult.hasCrossedThreshold,
          remaining_to_threshold: mathResult.remainingToThreshold.format(),
        },
      },
    })
  } catch (error: any) {
    return serverError('employment.failed_to_load_pool_detail', error instanceof Error ? error.message : String(error))
  }
}
