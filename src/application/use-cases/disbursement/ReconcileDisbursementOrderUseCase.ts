/**
 * Reconcile Disbursement Order Use Case (Module 8 - I.1).
 *
 * Transitions an EXECUTED payment order to RECONCILED upon bank scroll verification.
 * Adheres to 6-state machine transition rules and audit compliance.
 */

import { IUseCase } from '@/core/interfaces/UseCase.interface'
import { Result, Ok, Fail } from '@/core/result/Result'
import {
  IDisbursementRepository,
  DisbursementOrderDTO,
} from '@/modules/disbursement/interfaces/IDisbursementRepository'
import {
  ReconcileDisbursementOrderSchema,
  ReconcileDisbursementOrderInput,
} from '@/shared/schemas/disbursement.schema'
import { disbursementConfig } from '@/core/config/disbursement.config'

export interface ReconcileDisbursementOrderRequest extends ReconcileDisbursementOrderInput {
  actor: string
}

export class ReconcileDisbursementOrderUseCase
  implements IUseCase<ReconcileDisbursementOrderRequest, DisbursementOrderDTO> {
  constructor(private readonly disbursementRepository: IDisbursementRepository) {}

  async execute(request: ReconcileDisbursementOrderRequest): Promise<Result<DisbursementOrderDTO>> {
    try {
      if (!request.actor) {
        return Fail('validation.required_user')
      }

      const { actor, ...inputData } = request
      const parseResult = ReconcileDisbursementOrderSchema.safeParse(inputData)
      if (!parseResult.success) {
        return Fail(parseResult.error.issues[0]?.message || 'validation.invalid_input')
      }

      const data = parseResult.data

      const order = await this.disbursementRepository.findOrderById(data.order_id)
      if (!order) {
        return Fail(`Order not found: ${data.order_id}`)
      }

      if (order.status !== disbursementConfig.orderStatuses.EXECUTED) {
        return Fail(
          `Invalid state transition: Order ${data.order_id} is in status ${order.status}. Must be in EXECUTED to be reconciled.`
        )
      }

      const reconciledOrder = await this.disbursementRepository.reconcileOrder(
        data.order_id,
        data.bank_scroll_ref,
        actor
      )

      return Ok(reconciledOrder)
    } catch (error) {
      return Fail(error instanceof Error ? error.message : String(error))
    }
  }
}
