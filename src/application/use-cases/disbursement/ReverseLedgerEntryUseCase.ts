/**
 * Reverse Ledger Entry Use Case (Module 8 - I.1).
 *
 * Appends a cryptographically signed negative reversal row to Form-D ledger,
 * preserving SHA-256 hash-chain integrity without modifying historical entries.
 */

import { IUseCase } from '@/core/interfaces/UseCase.interface'
import { Result, Ok, Fail } from '@/core/result/Result'
import {
  IDisbursementRepository,
  AppendLedgerResult,
} from '@/modules/disbursement/interfaces/IDisbursementRepository'
import {
  ReverseLedgerEntrySchema,
  ReverseLedgerEntryInput,
} from '@/shared/schemas/disbursement.schema'

export interface ReverseLedgerEntryRequest extends ReverseLedgerEntryInput {
  actor: string
}

export class ReverseLedgerEntryUseCase
  implements IUseCase<ReverseLedgerEntryRequest, AppendLedgerResult> {
  constructor(private readonly disbursementRepository: IDisbursementRepository) {}

  async execute(request: ReverseLedgerEntryRequest): Promise<Result<AppendLedgerResult>> {
    try {
      if (!request.actor) {
        return Fail('validation.required_user')
      }

      const { actor, ...inputData } = request
      const parseResult = ReverseLedgerEntrySchema.safeParse(inputData)
      if (!parseResult.success) {
        return Fail(parseResult.error.issues[0]?.message || 'validation.invalid_input')
      }

      const data = parseResult.data

      const result = await this.disbursementRepository.reverseLedgerEntry(
        {
          entry_id: data.entry_id,
          reversal_reason: data.reversal_reason,
        },
        actor
      )

      if (!result.success) {
        return Fail(`Failed to reverse ledger entry ${data.entry_id}`)
      }

      return Ok(result)
    } catch (error) {
      return Fail(error instanceof Error ? error.message : String(error))
    }
  }
}
