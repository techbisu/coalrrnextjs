/**
 * Transform To Tribunal Use Case (Module 8).
 *
 * Handles disputed land/R&R claims: transforms a regular payment order into a
 * court/tribunal deposit order. Personal bank details are stripped, and payment
 * is redirected to the District Legal Tribunal court account.
 */

import { IUseCase } from '@/core/interfaces/UseCase.interface'
import { Result, Ok, Fail } from '@/core/result/Result'
import {
  IDisbursementRepository,
  TribunalTransformResult,
} from '@/modules/disbursement/interfaces/IDisbursementRepository'
import {
  TransformToTribunalSchema,
  TransformToTribunalInput,
} from '@/shared/schemas/disbursement.schema'
import { disbursementConfig } from '@/core/config/disbursement.config'
import { EventBus } from '@/core/notifications/EventBus'
import {
  ClaimDisputeDetectionService,
  claimDisputeDetectionService,
} from '@/modules/disbursement/services/ClaimDisputeDetectionService'

export interface TransformToTribunalRequest extends TransformToTribunalInput {
  actor: string
}

export class TransformToTribunalUseCase implements IUseCase<TransformToTribunalRequest, TribunalTransformResult> {
  constructor(
    private readonly disbursementRepository: IDisbursementRepository,
    private readonly disputeDetectionService: ClaimDisputeDetectionService = claimDisputeDetectionService
  ) {}

  async execute(request: TransformToTribunalRequest): Promise<Result<TribunalTransformResult>> {
    try {
      if (!request.actor) {
        return Fail('validation.required_user')
      }

      const { actor, ...transformInput } = request
      const parseResult = TransformToTribunalSchema.safeParse(transformInput)
      if (!parseResult.success) {
        return Fail(parseResult.error.issues[0]?.message || 'validation.invalid_input')
      }

      let { order_id, court_id, reason } = parseResult.data

      // 2. Fetch order
      const order = await this.disbursementRepository.findOrderById(order_id)
      if (!order) {
        return Fail('validation.disbursement.order_not_found')
      }

      // If generic or default reason, attempt to auto-enrich from claims.grievance
      if (!reason || reason === 'Active title dispute referred to Judicial Tribunal') {
        if (order.lines && order.lines.length > 0) {
          const disputeInfo = await this.disputeDetectionService.detectDisputeForLines(
            order.lines,
            order.payee_citizen
          )
          if (disputeInfo.is_disputed && disputeInfo.dispute_reason) {
            reason = disputeInfo.dispute_reason
          }
        }
      }

      // 6-state machine: Tribunal transformation is only allowed from DRAFT or CONVERGENCE_VERIFIED
      if (
        order.status !== disbursementConfig.orderStatuses.DRAFT &&
        order.status !== disbursementConfig.orderStatuses.CONVERGENCE_VERIFIED
      ) {
        return Fail('validation.disbursement.order_cannot_transform_tribunal')
      }

      // 3. Execute tribunal transformation
      const transformResult = await this.disbursementRepository.transformToTribunal(
        order_id,
        court_id,
        reason,
        request.actor
      )

      await EventBus.publish({
        event_name: 'DISBURSEMENT_TRIBUNAL_TRANSFORMED',
        module: 'disbursement',
        user_id: request.actor,
        entity_id: order_id,
        data: {
          order_id,
          court_id,
          reason,
          previous_type: transformResult.previous_type,
          skipped_claim_ids: transformResult.skipped_claim_ids,
        },
      })

      return Ok(transformResult)
    } catch (error) {
      return Fail(error instanceof Error ? error.message : String(error))
    }
  }
}
