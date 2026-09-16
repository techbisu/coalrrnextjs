/**
 * Approve Disbursement Order Use Case (Module 8).
 *
 * Enforces Layer 4 Finance Approval gate in the 6-state disbursement machine.
 * Validates that the order has passed convergence checks (CONVERGENCE_VERIFIED),
 * advances status to FINANCE_APPROVED, and publishes DISBURSEMENT_ORDER_APPROVED.
 */

import { IUseCase } from '@/core/interfaces/UseCase.interface'
import { Result, Ok, Fail } from '@/core/result/Result'
import {
  IDisbursementRepository,
  DisbursementOrderDTO,
} from '@/modules/disbursement/interfaces/IDisbursementRepository'
import {
  ApproveDisbursementOrderSchema,
  ApproveDisbursementOrderInput,
} from '@/shared/schemas/disbursement.schema'
import { disbursementConfig } from '@/core/config/disbursement.config'
import { EventBus } from '@/core/notifications/EventBus'

export interface ApproveDisbursementOrderRequest extends ApproveDisbursementOrderInput {
  actor: string
}

export class ApproveDisbursementOrderUseCase implements IUseCase<ApproveDisbursementOrderRequest, DisbursementOrderDTO> {
  constructor(private readonly disbursementRepository: IDisbursementRepository) {}

  async execute(request: ApproveDisbursementOrderRequest): Promise<Result<DisbursementOrderDTO>> {
    try {
      if (!request.actor) {
        return Fail('validation.required_user')
      }

      const { actor, ...input } = request
      const parseResult = ApproveDisbursementOrderSchema.safeParse(input)
      if (!parseResult.success) {
        return Fail(parseResult.error.issues[0]?.message || 'validation.invalid_input')
      }

      const { order_id, remarks } = parseResult.data

      const order = await this.disbursementRepository.findOrderById(order_id)
      if (!order) {
        return Fail('validation.disbursement.order_not_found')
      }

      if (order.status !== disbursementConfig.orderStatuses.CONVERGENCE_VERIFIED) {
        return Fail('validation.disbursement.order_not_convergence_verified')
      }

      const approvedOrder = await this.disbursementRepository.approveOrder(
        order_id,
        actor,
        remarks
      )

      await EventBus.publish({
        event_name: 'DISBURSEMENT_ORDER_APPROVED',
        module: 'disbursement',
        user_id: actor,
        entity_id: order_id,
        data: {
          order_id,
          approver: actor,
          remarks,
          total_amount: approvedOrder.total_amount,
        },
      })

      return Ok(approvedOrder)
    } catch (error) {
      return Fail(error instanceof Error ? error.message : String(error))
    }
  }
}
