/**
 * Create Disbursement Batch Use Case (Module 8 / C8).
 *
 * Enforces the Statutory 4-Way Convergence Gate before creating a disbursement batch.
 * Rejects candidate compensation lines fail-closed if any of the 4 pillars is missing:
 * - AwardPublished
 * - PaymentEligible
 * - Possession TAKEN (or DP bypass)
 * - PAF Census LOCKED
 *
 * Only 100% converged line items are accepted for batch creation.
 */

import { IUseCase } from '@/core/interfaces/UseCase.interface'
import { Result, Ok, Fail } from '@/core/result/Result'
import {
  IDisbursementRepository,
  DisbursementOrderDTO,
} from '@/modules/disbursement/interfaces/IDisbursementRepository'
import { IConvergenceService } from '@/modules/disbursement/interfaces/IConvergenceService'
import {
  CreateDisbursementBatchSchema,
  CreateDisbursementBatchInput,
} from '@/shared/schemas/disbursement.schema'
import { disbursementConfig } from '@/core/config/disbursement.config'
import type { ITransactionManager, TxClient } from '@/core/database/ITransactionManager'

export interface CreateDisbursementBatchRequest extends CreateDisbursementBatchInput {
  entry_by: string
}

export class CreateDisbursementBatchUseCase
  implements IUseCase<CreateDisbursementBatchRequest, DisbursementOrderDTO>
{
  constructor(
    private readonly disbursementRepository: IDisbursementRepository,
    private readonly convergenceService?: IConvergenceService,
    private readonly transactionManager: ITransactionManager = {
      runInTransaction: <T>(fn: (tx: TxClient) => Promise<T>) => fn(undefined as unknown as TxClient),
    }
  ) {}

  async execute(request: CreateDisbursementBatchRequest): Promise<Result<DisbursementOrderDTO>> {
    try {
      if (!request.entry_by) {
        return Fail('validation.required_user')
      }

      const { entry_by, ...batchInput } = request
      const parseResult = CreateDisbursementBatchSchema.safeParse(batchInput)
      if (!parseResult.success) {
        return Fail(parseResult.error.issues[0]?.message || 'validation.invalid_input')
      }

      const data = parseResult.data

      // ─── Convergence Gate Enforcement (Pillar 1-4) ───────────────────────────
      // Pillar 2 is resolved from the authoritative claim record, never from the request
      // payload: a caller-supplied claim_state cannot prove a claim is not UNVERIFIED.
      if (!this.convergenceService) {
        return Fail(
          'CONVERGENCE_SERVICE_UNAVAILABLE: Disbursement batch creation requires database-backed convergence verification'
        )
      }

      for (const line of data.lines) {
        const diagnosis = line.claim_id
          ? await this.convergenceService.checkClaim(line.claim_id)
          : await this.convergenceService.checkLine(line.payroll_line_id)

        if (!diagnosis.is_converged) {
          return Fail(
            `Line ${line.payroll_line_id} failed convergence gate. Missing pillars: ${diagnosis.missing_pillars.join(', ')}`
          )
        }
      }

      // ─── Atomic Order & Lines Persistence ────────────────────────────────────
      const createdOrder = await this.transactionManager.runInTransaction(async (tx) => {
        const order = await this.disbursementRepository.createOrder(
          {
            proposal_id: data.proposal_id,
            order_type: data.order_type,
            payee_type: data.payee_type,
            payee_citizen: data.payee_citizen,
            owner_id: data.owner_id,
            payee_pan_hash: data.payee_pan_hash,
            payee_pan_last4: data.payee_pan_last4,
            court_id: data.court_id,
            total_amount: data.total_amount,
            amount_land: data.amount_land,
            amount_rnr: data.amount_rnr,
            // 100% converged items transition directly to CONVERGENCE_VERIFIED
            status: disbursementConfig.orderStatuses.CONVERGENCE_VERIFIED,
            entry_by: request.entry_by,
          },
          tx
        )

        const linesToCreate = data.lines.map((l) => ({
          source_module: l.source_module,
          payroll_id: l.payroll_id,
          payroll_line_id: l.payroll_line_id,
          share_reg_id: l.share_reg_id,
          claim_id: l.claim_id,
          paf_id: l.paf_id,
          covers_land: l.covers_land,
          plots: l.plots,
          monetary_in_lieu: l.monetary_in_lieu ?? false,
          amount: l.amount,
        }))

        const createdLines = await this.disbursementRepository.addOrderLines(
          order.order_id,
          linesToCreate,
          tx
        )

        order.lines = createdLines
        return order
      })

      return Ok(createdOrder)
    } catch (error) {
      return Fail(error instanceof Error ? error.message : String(error))
    }
  }
}
