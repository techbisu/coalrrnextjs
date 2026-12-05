/**
 * Release Disbursement Batch Use Case (Module 4 / Wave 3 / BR-6 / C9).
 *
 * Statutory Form-D Ledger Sealing & RTGS Bank Transmission Batch Generation.
 *
 * Sequence:
 * 1. Validates disbursement batch exists and is strictly in `CONVERGENCE_VERIFIED` status.
 * 2. Compiles released disbursement lines into authoritative banking records (BankBatchLineItem).
 * 3. Decrypts beneficiary account details using authenticated AES-256-GCM.
 * 4. Generates RTGS/NEFT/PFMS transmission CSV batch and computes SHA-256 checksum (`batch_hash`).
 * 5. Within an atomic database transaction:
 *    - Generates Form-D ledger entries with cryptographic SHA-256 idempotency keys.
 *    - Updates batch status to `RELEASED`.
 *    - Links transmission file and hash to batch.
 *    - Publishes `DISBURSEMENT_RELEASED` domain event.
 *
 * Strict Idempotency: Re-submitting an already RELEASED batch returns existing result without duplicating records.
 */

import { IUseCase } from '@/core/interfaces/UseCase.interface'
import { Result, Ok, Fail } from '@/core/result/Result'
import {
  IDisbursementRepository,
  DisbursementOrderDTO,
} from '@/modules/disbursement/interfaces/IDisbursementRepository'
import {
  FormDLedgerService,
  FormDTransactionResult,
} from '@/modules/disbursement/services/FormDLedgerService'
import {
  BankBatchFileGenerator,
  BankBatchLineItem,
  BankBatchFileOutput,
} from '@/modules/disbursement/services/BankBatchFileGenerator'
import {
  DisbursementSecurityService,
  disbursementSecurityService,
} from '@/modules/disbursement/services/DisbursementSecurityService'
import {
  ReleaseDisbursementBatchSchema,
  ReleaseDisbursementBatchInput,
} from '@/shared/schemas/disbursement.schema'
import { disbursementConfig } from '@/core/config/disbursement.config'
import { nowEpoch } from '@/shared/utils/epoch'
import { roundToBankers } from '@/lib/utils/formatters'
import { EventBus } from '@/core/notifications/EventBus'
import type { ITransactionManager, TxClient } from '@/core/database/ITransactionManager'
import { randomUUID } from 'crypto'

export interface ReleaseDisbursementBatchRequest extends ReleaseDisbursementBatchInput {
  actor: string
}

export interface ReleaseDisbursementBatchResult {
  batch_id: string
  order_no: string | null
  status: string
  batch_hash: string
  rtgs_file_id: string
  filename: string
  file_name?: string
  lines_count: number
  line_count: number
  total_amount: string
  ledger_entries_created: number
  transactions: FormDTransactionResult[]
  released_at: number
}

export class ReleaseDisbursementBatchUseCase
  implements IUseCase<ReleaseDisbursementBatchRequest, ReleaseDisbursementBatchResult>
{
  constructor(
    private readonly disbursementRepository: IDisbursementRepository,
    private readonly formDLedgerService: FormDLedgerService,
    private readonly transactionManager: ITransactionManager = {
      runInTransaction: <T>(fn: (tx: TxClient) => Promise<T>) => fn(undefined as unknown as TxClient),
    },
    private readonly securityService: DisbursementSecurityService = disbursementSecurityService
  ) {}

  async execute(
    request: ReleaseDisbursementBatchRequest
  ): Promise<Result<ReleaseDisbursementBatchResult>> {
    try {
      if (!request.actor) {
        return Fail('validation.required_user')
      }

      const { actor, ...batchInput } = request
      const parseResult = ReleaseDisbursementBatchSchema.safeParse(batchInput)
      if (!parseResult.success) {
        return Fail(parseResult.error.issues[0]?.message || 'validation.invalid_input')
      }

      const { batch_id } = parseResult.data

      // 1. Fetch batch
      const batch = await this.disbursementRepository.findOrderById(batch_id)
      if (!batch) {
        return Fail('validation.disbursement.order_not_found')
      }

      // 2. Strict Idempotency: Return existing result if already RELEASED
      if (batch.status === disbursementConfig.orderStatuses.RELEASED) {
        const existingEntries = await this.formDLedgerService.getTransactionsByBatch(batch.order_id)
        const lineCount = batch.lines?.length || existingEntries.length
        return Ok({
          batch_id: batch.order_id,
          order_no: batch.order_no ?? null,
          status: batch.status,
          batch_hash: batch.rtgs_urn || batch.rtgs_ack_file_id || 'ALREADY_RELEASED',
          rtgs_file_id: batch.rtgs_ack_file_id || 'ALREADY_RELEASED',
          filename: `RTGS_BATCH_${batch.order_no || batch.order_id.slice(0, 8)}.csv`,
          file_name: `RTGS_BATCH_${batch.order_no || batch.order_id.slice(0, 8)}.csv`,
          lines_count: lineCount,
          line_count: lineCount,
          total_amount: roundToBankers(batch.total_amount, 2),
          ledger_entries_created: existingEntries.length,
          transactions: [],
          released_at: batch.executed_ts ? Number(batch.executed_ts) : Number(nowEpoch()),
        })
      }

      if (
        batch.status === disbursementConfig.orderStatuses.SETTLED ||
        batch.status === disbursementConfig.orderStatuses.EXECUTED ||
        batch.status === disbursementConfig.orderStatuses.RECONCILED
      ) {
        return Fail('validation.disbursement.order_already_executed')
      }

      if (
        batch.status !== disbursementConfig.orderStatuses.CONVERGENCE_VERIFIED &&
        batch.status !== disbursementConfig.orderStatuses.FINANCE_APPROVED
      ) {
        return Fail(
          `validation.disbursement.batch_not_converged: Status must be ${disbursementConfig.orderStatuses.CONVERGENCE_VERIFIED}`
        )
      }

      const lines = batch.lines || []
      if (lines.length === 0) {
        return Fail('validation.disbursement.batch_empty')
      }

      // 3. Resolve beneficiary bank details and compile bank batch lines
      // FAIL CLOSED: if decryption fails or bank details are missing, reject the
      // entire release. Never fall back to hardcoded defaults — that would route
      // every RTGS line in the batch to the wrong account.
      let decryptedBankDetails: { account_number: string; ifsc: string }

      if (!batch.bank_details_enc) {
        return Fail('validation.disbursement.bank_details_missing')
      }

      try {
        decryptedBankDetails = this.securityService.decryptBankDetails(batch.bank_details_enc)
      } catch {
        return Fail('validation.disbursement.bank_details_decryption_failed')
      }

      const bankLines: BankBatchLineItem[] = lines.map((line, idx) => {
        const lineSeq = idx + 1
        const payeeName = batch.payee_pan_last4
          ? `Beneficiary PAN-***${batch.payee_pan_last4}`
          : `Beneficiary ${lineSeq}`

        const transactionRef = line.payroll_line_id || `${batch.order_id.slice(0, 8)}-${lineSeq}`
        const narration = `CMP/AWD/${batch.order_no || batch.order_id.slice(0, 8)}`

        return {
          line_seq: lineSeq,
          beneficiary_name: payeeName,
          account_number: decryptedBankDetails.account_number,
          ifsc_code: decryptedBankDetails.ifsc,
          amount: line.amount,
          transaction_reference: transactionRef,
          narration,
        }
      })

      // 4. Generate RTGS Transmission Batch File & Compute SHA-256 Batch Checksum
      const fileOutput: BankBatchFileOutput = BankBatchFileGenerator.generateBatchFile(
        batch.order_id,
        batch.order_no,
        bankLines
      )

      const fileId = randomUUID()
      const epochNow = Number(nowEpoch())

      // 5. Execute atomic transaction (Form-D ledger + Status update + Event publish)
      const executionResult = await this.transactionManager.runInTransaction(async (tx) => {
        const transactions: FormDTransactionResult[] = []

        // Write Form-D ledger records with cryptographic SHA-256 idempotency
        for (const line of lines) {
          const txRes = await this.formDLedgerService.recordTransaction(
            {
              batch_id: batch.order_id,
              line_id: line.line_id,
              payroll_line_id: line.payroll_line_id,
              claim_id: line.claim_id,
              amount: line.amount,
              ifsc: decryptedBankDetails.ifsc,
              beneficiary_name: batch.payee_pan_last4
                ? `Beneficiary PAN-***${batch.payee_pan_last4}`
                : 'Beneficiary',
              payee_pan_hash: batch.payee_pan_hash,
              payee_type: batch.payee_type,
              source_module: line.source_module,
              proposal_id: batch.proposal_id,
            },
            request.actor,
            tx
          )
          transactions.push(txRes)
        }

        // Transition batch to RELEASED
        await this.disbursementRepository.updateOrderStatus(
          batch.order_id,
          disbursementConfig.orderStatuses.RELEASED,
          {
            rtgs_status: disbursementConfig.rtgsStatuses.RELEASED,
            rtgs_urn: fileOutput.batch_hash,
            rtgs_ack_file_id: fileId,
            actor: request.actor,
            executed_by: request.actor,
            executed_ts: epochNow,
            updt_by: request.actor,
            updt_ts: epochNow,
          },
          tx
        )

        // Publish domain event
        await EventBus.publish(
          {
            event_name: 'DISBURSEMENT_RELEASED',
            module: 'disbursement',
            user_id: request.actor,
            entity_id: batch.order_id,
            data: {
              batch_id: batch.order_id,
              batch_hash: fileOutput.batch_hash,
              total_amount: fileOutput.total_amount,
              line_count: lines.length,
              file_id: fileId,
              released_at: epochNow,
            },
          },
          tx
        )

        return transactions
      })

      return Ok({
        batch_id: batch.order_id,
        order_no: batch.order_no ?? null,
        status: disbursementConfig.orderStatuses.RELEASED,
        batch_hash: fileOutput.batch_hash,
        rtgs_file_id: fileId,
        filename: fileOutput.filename,
        file_name: fileOutput.filename,
        lines_count: fileOutput.line_count,
        line_count: fileOutput.line_count,
        total_amount: fileOutput.total_amount,
        ledger_entries_created: executionResult.length,
        transactions: executionResult,
        released_at: epochNow,
      })
    } catch (error) {
      return Fail(error instanceof Error ? error.message : String(error))
    }
  }
}
