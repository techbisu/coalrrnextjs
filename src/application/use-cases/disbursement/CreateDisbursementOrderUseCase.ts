/**
 * Create Disbursement Order Use Case (Module 8).
 *
 * Creates a payment order for a single person/entity (PAN-keyed or department-keyed).
 * Bundles compensation lines from M4 and/or M7.
 */

import { IUseCase } from '@/core/interfaces/UseCase.interface'
import { Result, Ok, Fail } from '@/core/result/Result'
import {
  IDisbursementRepository,
  DisbursementOrderDTO,
} from '@/modules/disbursement/interfaces/IDisbursementRepository'
import {
  CreateDisbursementOrderSchema,
  CreateDisbursementOrderInput,
} from '@/shared/schemas/disbursement.schema'
import { disbursementConfig } from '@/core/config/disbursement.config'
import type { ITransactionManager, TxClient } from '@/core/database/ITransactionManager'

export interface CreateDisbursementOrderRequest extends CreateDisbursementOrderInput {
  entry_by: string
}

export class CreateDisbursementOrderUseCase implements IUseCase<CreateDisbursementOrderRequest, DisbursementOrderDTO> {
  constructor(
    private readonly disbursementRepository: IDisbursementRepository,
    private readonly transactionManager: ITransactionManager = {
      runInTransaction: <T>(fn: (tx: TxClient) => Promise<T>) => fn(undefined as unknown as TxClient),
    }
  ) {}

  async execute(request: CreateDisbursementOrderRequest): Promise<Result<DisbursementOrderDTO>> {
    try {
      if (!request.entry_by) {
        return Fail('validation.required_user')
      }

      const { entry_by, ...orderInput } = request
      const parseResult = CreateDisbursementOrderSchema.safeParse(orderInput)
      if (!parseResult.success) {
        return Fail(parseResult.error.issues[0]?.message || 'validation.invalid_input')
      }

      const data = parseResult.data

      // Persist order header and lines atomically
      const createdOrder = await this.transactionManager.runInTransaction(async (tx) => {
        const order = await this.disbursementRepository.createOrder({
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
          status: disbursementConfig.orderStatuses.DRAFT,
          entry_by: request.entry_by,
        }, tx)

        if (data.lines && data.lines.length > 0) {
          const linesToCreate = data.lines.map((l) => ({
            source_module: l.source_module,
            payroll_id: l.payroll_id,
            payroll_line_id: l.payroll_line_id,
            share_reg_id: l.share_reg_id,
            claim_id: l.claim_id,
            paf_id: l.paf_id,
            covers_land: l.covers_land,
            plots: l.plots,
            // Form-I Field 15: propagate the claimant's employment/cash choice to the stored line.
            // This is the value that gates the XOR burn at payment execution time.
            monetary_in_lieu: l.monetary_in_lieu ?? false,
            amount: l.amount,
          }))

          const createdLines = await this.disbursementRepository.addOrderLines(
            order.order_id,
            linesToCreate,
            tx
          )

          order.lines = createdLines
        }

        return order
      })

      return Ok(createdOrder)
    } catch (error) {
      return Fail(error instanceof Error ? error.message : String(error))
    }
  }
}
