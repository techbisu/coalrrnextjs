/**
 * Execute Disbursement Payment Use Case (Module 8).
 *
 * Seals payment execution upon receiving confirmed RTGS UTR reference and acknowledgment scan.
 * Performs hash-chained permanent Form-D ledger writing (tamper-evident, append-only).
 * Fires post-payment reactions:
 * - Claim marked as paid
 * - XOR burn: if compensation is monetary-in-lieu of employment, permanently burns employment quota
 */

import { IUseCase } from '@/core/interfaces/UseCase.interface'
import { Result, Ok, Fail } from '@/core/result/Result'
import {
  IDisbursementRepository,
  PaymentRecordResult,
} from '@/modules/disbursement/interfaces/IDisbursementRepository'
import {
  RecordPaymentExecutionSchema,
  RecordPaymentExecutionInput,
} from '@/shared/schemas/disbursement.schema'
import { disbursementConfig } from '@/core/config/disbursement.config'

import { EventBus } from '@/core/notifications/EventBus'
import type { ITransactionManager, TxClient } from '@/core/database/ITransactionManager'

export interface ExecuteDisbursementPaymentRequest extends RecordPaymentExecutionInput {
  actor: string
}

export class ExecuteDisbursementPaymentUseCase implements IUseCase<ExecuteDisbursementPaymentRequest, PaymentRecordResult> {
  constructor(
    private readonly disbursementRepository: IDisbursementRepository,
    private readonly transactionManager: ITransactionManager = {
      runInTransaction: <T>(fn: (tx: TxClient) => Promise<T>) => fn(undefined as unknown as TxClient),
    }
  ) {}

  async execute(request: ExecuteDisbursementPaymentRequest): Promise<Result<PaymentRecordResult>> {
    try {
      if (!request.actor) {
        return Fail('validation.required_user')
      }

      const { actor, ...paymentInput } = request
      const parseResult = RecordPaymentExecutionSchema.safeParse(paymentInput)
      if (!parseResult.success) {
        return Fail(parseResult.error.issues[0]?.message || 'validation.invalid_input')
      }

      const { order_id, rtgs_urn, rtgs_ack_file_id } = parseResult.data

      // 2. Fetch order
      const order = await this.disbursementRepository.findOrderById(order_id)
      if (!order) {
        return Fail('validation.disbursement.order_not_found')
      }

      // 3. Status gate — must have passed finance approval (Finding A.3).
      //    Execution is strictly gated on FINANCE_APPROVED status only.
      //    DRAFT, CONVERGENCE_VERIFIED, and FAILED_EXECUTION orders cannot be executed directly.
      //    Applies to ALL order types including TRIBUNAL (no emergency bypass).
      if (
        order.status === disbursementConfig.orderStatuses.EXECUTED ||
        order.status === disbursementConfig.orderStatuses.RECONCILED
      ) {
        return Fail('validation.disbursement.order_already_executed')
      }
      if (order.status !== disbursementConfig.orderStatuses.FINANCE_APPROVED) {
        return Fail('validation.disbursement.order_not_ready_for_execution')
      }

      // 4. Wrap payment recording, ledger sealing, freeze clear, XOR burn, and outbox event in an atomic transaction
      const paymentResult = await this.transactionManager.runInTransaction(async (tx) => {
        const res = await this.disbursementRepository.recordPayment(
          order_id,
          rtgs_urn,
          request.actor,
          rtgs_ack_file_id,
          tx
        )

        // Finding C.1: When order is TRIBUNAL, clear possession freeze upon execution (NOT at transform time)
        if (order.order_type === disbursementConfig.orderTypes.TRIBUNAL) {
          await this.disbursementRepository.clearTribunalPossessionFreeze(order.order_id, request.actor, tx)
        }

        // 5. Post-payment reactions: XOR burn for monetary-in-lieu lines ONLY.
        //    CRITICAL (Finding E.1): Only burn employment eligibility when the claimant
        //    EXPLICITLY chose cash in lieu of employment (Field 15 = monetary_in_lieu: true).
        //    If monetary_in_lieu is false/null, the claimant retains their statutory job right.
        if (order.lines && order.lines.length > 0) {
          for (const line of order.lines) {
            if (line.share_reg_id && order.payee_pan_hash && line.monetary_in_lieu === true) {
              const burnRes = await this.disbursementRepository.exhaustForMonetary(
                line.share_reg_id,
                line.payroll_line_id,
                order.payee_pan_hash,
                request.actor,
                tx
              )
              if (!burnRes.success && !burnRes.already_burned) {
                throw new Error(`XOR burn failed for share register ${line.share_reg_id}`)
              }
            }
          }
        }

        await EventBus.publish({
          event_name: 'DISBURSEMENT_COMPLETED',
          module: 'disbursement',
          user_id: request.actor,
          entity_id: order_id,
          data: {
            order_id,
            rtgs_urn,
            lines: order.lines,
            payee_pan_hash: order.payee_pan_hash,
          },
        }, tx)

        return res
      })

      return Ok(paymentResult)
    } catch (error) {
      return Fail(error instanceof Error ? error.message : String(error))
    }
  }
}
