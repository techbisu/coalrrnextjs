/**
 * Settle Disbursement Batch Use Case (Module 4 / Wave 3 / BR-6).
 *
 * Acknowledges banking settlement with UTR (Unique Transaction Reference) codes.
 *
 * Sequence:
 * 1. Validates batch is in `RELEASED` status.
 * 2. Maps incoming UTR acknowledgments across all batch lines.
 * 3. Inside an atomic database transaction:
 *    - Transitions batch and Form-D ledger records to `SETTLED`.
 *    - Updates linked `claims.form_i_claim` to `Paid` (`claim_state = 'Paid'`, `settled_at = nowEpoch()`).
 *    - Publishes `DISBURSEMENT_SETTLED` outbox event.
 *
 * Strict Idempotency: Returns existing settlement result if already SETTLED.
 */

import { IUseCase } from '@/core/interfaces/UseCase.interface'
import { Result, Ok, Fail } from '@/core/result/Result'
import {
  IDisbursementRepository,
} from '@/modules/disbursement/interfaces/IDisbursementRepository'
import { FormDLedgerService } from '@/modules/disbursement/services/FormDLedgerService'
import {
  SettleDisbursementBatchSchema,
  SettleDisbursementBatchInput,
} from '@/shared/schemas/disbursement.schema'
import { disbursementConfig } from '@/core/config/disbursement.config'
import { nowEpoch } from '@/shared/utils/epoch'
import { EventBus } from '@/core/notifications/EventBus'
import type { ITransactionManager, TxClient } from '@/core/database/ITransactionManager'

export interface SettleDisbursementBatchRequest extends SettleDisbursementBatchInput {
  actor: string
}

export interface SettleDisbursementBatchResult {
  batch_id: string
  batch_utr?: string | null
  status: string
  lines_settled: number
  settled_lines_count: number
  claims_marked_paid: number
  settled_at: number
  plots_synced?: number
}

export class SettleDisbursementBatchUseCase
  implements IUseCase<SettleDisbursementBatchRequest, SettleDisbursementBatchResult>
{
  constructor(
    private readonly disbursementRepository: IDisbursementRepository,
    private readonly formDLedgerService: FormDLedgerService,
    private readonly transactionManager: ITransactionManager = {
      runInTransaction: <T>(fn: (tx: TxClient) => Promise<T>) => fn(undefined as unknown as TxClient),
    }
  ) {}

  async execute(
    request: SettleDisbursementBatchRequest
  ): Promise<Result<SettleDisbursementBatchResult>> {
    try {
      if (!request.actor) {
        return Fail('validation.required_user')
      }

      const { actor, ...batchInput } = request
      const parseResult = SettleDisbursementBatchSchema.safeParse(batchInput)
      if (!parseResult.success) {
        return Fail(parseResult.error.issues[0]?.message || 'validation.invalid_input')
      }

      const { batch_id, batch_utr, utr_records } = parseResult.data

      // 1. Fetch batch
      const batch = await this.disbursementRepository.findOrderById(batch_id)
      if (!batch) {
        return Fail('validation.disbursement.order_not_found')
      }

      // Strict Idempotency: return existing result if already SETTLED
      if (batch.status === disbursementConfig.orderStatuses.SETTLED) {
        const lineCount = batch.lines?.length || 0
        const claimsCount = batch.lines?.filter((l) => Boolean(l.claim_id)).length || 0
        return Ok({
          batch_id: batch.order_id,
          batch_utr: batch.rtgs_urn || batch_utr || undefined,
          status: batch.status,
          lines_settled: lineCount,
          settled_lines_count: lineCount,
          claims_marked_paid: claimsCount,
          settled_at: batch.reconciled_ts ? Number(batch.reconciled_ts) : Number(nowEpoch()),
        })
      }

      if (batch.status !== disbursementConfig.orderStatuses.RELEASED) {
        return Fail('validation.disbursement.batch_not_released')
      }

      const lines = batch.lines || []
      const epochNow = Number(nowEpoch())
      const utrMap = new Map<string, string>()

      if (utr_records && utr_records.length > 0) {
        for (const record of utr_records) {
          utrMap.set(record.line_id, record.utr_reference)
          if (record.claim_id) {
            utrMap.set(record.claim_id, record.utr_reference)
          }
        }
      }

      // 2. Execute atomic settlement in transaction
      const settlementData = await this.transactionManager.runInTransaction(async (tx) => {
        let claimsUpdated = 0
        let linesSettled = 0

        for (const line of lines) {
          const lineUtr =
            utrMap.get(line.line_id) ||
            (line.claim_id ? utrMap.get(line.claim_id) : undefined) ||
            batch_utr ||
            batch.rtgs_urn ||
            `UTR-${batch.order_id.slice(0, 8)}-${line.line_id.slice(0, 8)}`

          // Settle Form-D ledger entry
          await this.formDLedgerService.settleTransaction(
            batch.order_id,
            line.line_id,
            lineUtr,
            request.actor,
            tx
          )

          // Also settle directly via repository if available
          if (this.disbursementRepository.settleFormDLedgerRecord) {
            await this.disbursementRepository.settleFormDLedgerRecord(line.line_id, lineUtr, request.actor, tx)
          }

          linesSettled++

          // Update linked claims.form_i_claim to Paid status
          if (line.claim_id) {
            if (this.disbursementRepository.updateClaimPaymentStatus) {
              await this.disbursementRepository.updateClaimPaymentStatus(
                line.claim_id,
                'Paid',
                request.actor,
                tx
              )
            }
            claimsUpdated++
          }

          // XOR burn for monetary-in-lieu lines ONLY (DEC-34 / BR-2)
          if (line.share_reg_id && batch.payee_pan_hash && line.monetary_in_lieu === true) {
            if (this.disbursementRepository.exhaustForMonetary) {
              const burnRes = await this.disbursementRepository.exhaustForMonetary(
                line.share_reg_id,
                line.payroll_line_id,
                batch.payee_pan_hash,
                request.actor,
                tx
              )
              if (!burnRes.success && !burnRes.already_burned) {
                throw new Error(`XOR burn failed for share register ${line.share_reg_id}`)
              }
            }
          }
        }

        // Finding C.1: When order is TRIBUNAL, clear possession freeze upon settlement
        if (
          batch.order_type === disbursementConfig.orderTypes.TRIBUNAL &&
          this.disbursementRepository.clearTribunalPossessionFreeze
        ) {
          await this.disbursementRepository.clearTribunalPossessionFreeze(batch.order_id, request.actor, tx)
        }

        // Transition batch status to SETTLED
        await this.disbursementRepository.updateOrderStatus(
          batch.order_id,
          disbursementConfig.orderStatuses.SETTLED,
          {
            rtgs_status: disbursementConfig.rtgsStatuses.SETTLED,
            rtgs_urn: batch_utr || batch.rtgs_urn,
            reconciled_ts: epochNow,
            actor: request.actor,
            updt_by: request.actor,
            updt_ts: epochNow,
          },
          tx
        )

        // Sync settled batch to master.plot_purchase_status & update plot_schedule (Vulnerability 4)
        let plotsSynced = 0
        if (this.disbursementRepository.syncSettledBatchToPurchaseStatus) {
          const syncRes = await this.disbursementRepository.syncSettledBatchToPurchaseStatus(
            batch.order_id,
            request.actor,
            tx
          )
          plotsSynced = syncRes?.plots_synced || 0
        }

        // Publish DISBURSEMENT_SETTLED Outbox Event
        await EventBus.publish(
          {
            event_name: 'DISBURSEMENT_SETTLED',
            module: 'disbursement',
            user_id: request.actor,
            entity_id: batch.order_id,
            data: {
              batch_id: batch.order_id,
              order_id: batch.order_id,
              lines: batch.lines,
              payee_pan_hash: batch.payee_pan_hash,
              batch_utr: batch_utr || batch.rtgs_urn,
              settled_lines_count: linesSettled,
              lines_settled: linesSettled,
              claims_marked_paid: claimsUpdated,
              plots_synced: plotsSynced,
              settled_at: epochNow,
              status: 'SETTLED',
            },
          },
          tx
        )

        return {
          lines_settled: linesSettled,
          settled_lines_count: linesSettled,
          claims_marked_paid: claimsUpdated,
          plots_synced: plotsSynced,
        }
      })

      return Ok({
        batch_id: batch.order_id,
        batch_utr: batch_utr || batch.rtgs_urn,
        status: disbursementConfig.orderStatuses.SETTLED,
        lines_settled: settlementData.lines_settled,
        settled_lines_count: settlementData.settled_lines_count,
        claims_marked_paid: settlementData.claims_marked_paid,
        plots_synced: settlementData.plots_synced,
        settled_at: epochNow,
      })
    } catch (error) {
      return Fail(error instanceof Error ? error.message : String(error))
    }
  }
}
