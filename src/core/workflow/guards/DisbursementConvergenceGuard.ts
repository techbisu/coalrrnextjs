/**
 * Disbursement Convergence Workflow Guard.
 *
 * Verifies that a disbursement order satisfies statutory convergence join (C8 / BR-4 / BR-5):
 * - Mode 1 (CBA Act): requires M4 award, 21-day public window, and locked M5 possession.
 * - Mode 2 (RFCTLARR Act §38): advance Collector/Treasury deposit orders bypass M5 possession pre-requisite.
 * - Mode 6 (Direct Purchase): requires registered sale deed (deed_reg_no), bypassing physical possession.
 */

import { Result, Ok, Fail } from '@/core/result/Result'
import { IDisbursementRepository, ConvergenceCheckResult } from '@/modules/disbursement/interfaces/IDisbursementRepository'
import { disbursementConfig } from '@/core/config/disbursement.config'

export class DisbursementConvergenceGuard {
  constructor(private readonly disbursementRepo: IDisbursementRepository) {}

  async checkOrderConvergence(orderId: string): Promise<Result<ConvergenceCheckResult>> {
    const order = await this.disbursementRepo.findOrderById(orderId)
    if (!order) {
      return Fail('validation.disbursement.order_not_found')
    }

    if (order.status !== disbursementConfig.orderStatuses.DRAFT && order.status !== disbursementConfig.orderStatuses.CONVERGENCE_VERIFIED) {
      return Fail('validation.disbursement.order_not_draft')
    }

    const check = await this.disbursementRepo.checkConvergence(orderId)
    if (!check.can_proceed) {
      return Fail(`Disbursement order unconverged: ${check.failures.join(', ')}`)
    }

    return Ok(check)
  }
}
