/**
 * Check Convergence Use Case (Module 8).
 *
 * Runs the per-payee convergence guard on a disbursement order.
 * Checks that land lines have published M4 awards, cleared 21-day public windows,
 * and proven M5 possession; and R&R lines have approved M7 awards and locked census.
 * Disputed lines are flagged for tribunal transformation rather than blocking.
 */

import { IUseCase } from '@/core/interfaces/UseCase.interface'
import { Result, Ok, Fail } from '@/core/result/Result'
import {
  IDisbursementRepository,
  ConvergenceCheckResult,
} from '@/modules/disbursement/interfaces/IDisbursementRepository'
import {
  CheckConvergenceSchema,
  CheckConvergenceInput,
} from '@/shared/schemas/disbursement.schema'
import { disbursementConfig } from '@/core/config/disbursement.config'

export class CheckConvergenceUseCase implements IUseCase<CheckConvergenceInput, ConvergenceCheckResult> {
  constructor(private readonly disbursementRepository: IDisbursementRepository) {}

  async execute(request: CheckConvergenceInput): Promise<Result<ConvergenceCheckResult>> {
    try {
      // 1. Validate input strictly using Zod (.safeParse)
      const parseResult = CheckConvergenceSchema.safeParse(request)
      if (!parseResult.success) {
        return Fail(parseResult.error.issues[0]?.message || 'validation.invalid_input')
      }

      const { order_id } = parseResult.data

      // 2. Fetch the order
      const order = await this.disbursementRepository.findOrderById(order_id)
      if (!order) {
        return Fail('validation.disbursement.order_not_found')
      }

      // 6-state machine: Convergence check is only permissible for orders in DRAFT status
      if (order.status !== disbursementConfig.orderStatuses.DRAFT) {
        return Fail('validation.disbursement.order_not_draft')
      }

      // 3. Execute convergence check
      const checkResult = await this.disbursementRepository.checkConvergence(order_id)

      // 4. Update status if converged
      if (checkResult.can_proceed) {
        await this.disbursementRepository.updateOrderStatus(
          order_id,
          disbursementConfig.orderStatuses.CONVERGENCE_VERIFIED
        )
      }

      return Ok(checkResult)
    } catch (error) {
      return Fail(error instanceof Error ? error.message : String(error))
    }
  }
}
