/**
 * Create Disbursement Order Use Case (Module 8).
 *
 * Creates a payment order for a single person/entity (PAN-keyed or department-keyed).
 * Bundles compensation lines from M4 and/or M7.
 *
 * Supports:
 * - Institutional payee routing for Mode 4 Forest / CAMPA (NPV & CA)
 * - Auto-dispute detection linking claims.grievance to tribunal transforms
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
import {
  ClaimDisputeDetectionService,
  claimDisputeDetectionService,
  ClaimDisputeInfo,
} from '@/modules/disbursement/services/ClaimDisputeDetectionService'
import {
  DisbursementSecurityService,
  disbursementSecurityService,
} from '@/modules/disbursement/services/DisbursementSecurityService'

export interface CreateDisbursementOrderRequest extends CreateDisbursementOrderInput {
  entry_by: string
}

export class CreateDisbursementOrderUseCase implements IUseCase<CreateDisbursementOrderRequest, DisbursementOrderDTO> {
  constructor(
    private readonly disbursementRepository: IDisbursementRepository,
    private readonly transactionManager: ITransactionManager = {
      runInTransaction: <T>(fn: (tx: TxClient) => Promise<T>) => fn(undefined as unknown as TxClient),
    },
    private readonly disputeDetectionService: ClaimDisputeDetectionService = claimDisputeDetectionService,
    private readonly securityService: DisbursementSecurityService = disbursementSecurityService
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

      // Institutional Payee Routing (Mode 4 Forest / CAMPA)
      const isInstitutional =
        data.payee_type === disbursementConfig.payeeTypes.GOVERNMENT ||
        data.payee_type === disbursementConfig.payeeTypes.INSTITUTIONAL

      // 1. Detect disputes on linked claims from claims.grievance
      let disputeInfo: ClaimDisputeInfo = {
        is_disputed: false,
        dispute_reason: null,
        suggested_action: 'PROCEED',
      }

      if (data.lines && data.lines.length > 0) {
        disputeInfo = await this.disputeDetectionService.detectDisputeForLines(
          data.lines,
          data.payee_citizen
        )
      } else if (data.payee_citizen) {
        disputeInfo = await this.disputeDetectionService.detectDisputeForClaim(
          null,
          data.payee_citizen
        )
      }

      // 2. Determine effective order type & payee type (automated tribunal transform if requested or disputed)
      let effectiveOrderType = data.order_type
      let effectivePayeeType = data.payee_type
      let effectiveCourtId = data.court_id

      if (data.auto_transform_disputed && disputeInfo.is_disputed) {
        effectiveOrderType = disbursementConfig.orderTypes.TRIBUNAL
        effectivePayeeType = disbursementConfig.payeeTypes.TRIBUNAL
      }

      // 3. Encrypt bank or institutional account details if present (and not TRIBUNAL)
      let bankDetailsEnc: string | null = null
      if (effectiveOrderType !== disbursementConfig.orderTypes.TRIBUNAL) {
        if (isInstitutional && (data.account_details || data.payee_dept_code || data.challan_ref || data.sanction_ref)) {
          bankDetailsEnc = this.securityService.encryptInstitutionalDetails({
            account_number: data.account_details?.account_number,
            ifsc: data.account_details?.ifsc,
            bank_name: data.account_details?.bank_name,
            branch: data.account_details?.branch,
            dept_code: data.payee_dept_code,
            challan_ref: data.challan_ref,
            sanction_ref: data.sanction_ref,
          })
        } else if (data.account_details?.account_number && data.account_details?.ifsc) {
          bankDetailsEnc = this.securityService.encryptBankDetails({
            account_number: data.account_details.account_number,
            ifsc: data.account_details.ifsc,
            bank_name: data.account_details.bank_name,
            branch: data.account_details.branch,
          })
        }
      }

      // Persist order header and lines atomically
      const createdOrder = await this.transactionManager.runInTransaction(async (tx) => {
        const order = await this.disbursementRepository.createOrder({
          proposal_id: data.proposal_id,
          order_type: effectiveOrderType,
          payee_type: effectivePayeeType,
          payee_citizen: data.payee_citizen || null,
          owner_id: data.owner_id || null,
          payee_pan_hash: data.payee_pan_hash || null,
          payee_pan_last4: data.payee_pan_last4 || null,
          court_id: effectiveCourtId || null,
          payee_dept_code: data.payee_dept_code || null,
          challan_ref: data.challan_ref || null,
          sanction_ref: data.sanction_ref || null,
          account_details: data.account_details || null,
          bank_details_enc: bankDetailsEnc,
          is_disputed: disputeInfo.is_disputed,
          dispute_reason: disputeInfo.dispute_reason,
          suggested_action: disputeInfo.suggested_action,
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

        order.is_disputed = disputeInfo.is_disputed
        order.dispute_reason = disputeInfo.dispute_reason
        order.suggested_action = disputeInfo.suggested_action
        order.payee_dept_code = data.payee_dept_code || null
        order.challan_ref = data.challan_ref || null
        order.sanction_ref = data.sanction_ref || null
        order.account_details = data.account_details || null

        return order
      })

      return Ok(createdOrder)
    } catch (error) {
      return Fail(error instanceof Error ? error.message : String(error))
    }
  }
}
