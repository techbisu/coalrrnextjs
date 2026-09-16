/**
 * Transfer Annuity Successor Use Case (Module 8 - H.1).
 *
 * Records legal successor continuation upon the death or resolution of the
 * original annuity beneficiary, preserving installment schedule continuity.
 */

import { IUseCase } from '@/core/interfaces/UseCase.interface'
import { Result, Ok, Fail } from '@/core/result/Result'
import {
  IDisbursementRepository,
  AnnuityScheduleDTO,
} from '@/modules/disbursement/interfaces/IDisbursementRepository'
import {
  TransferAnnuitySuccessorSchema,
  TransferAnnuitySuccessorInput,
} from '@/shared/schemas/disbursement.schema'

export interface TransferAnnuitySuccessorRequest extends TransferAnnuitySuccessorInput {
  actor: string
}

export class TransferAnnuitySuccessorUseCase
  implements IUseCase<TransferAnnuitySuccessorRequest, AnnuityScheduleDTO> {
  constructor(private readonly disbursementRepository: IDisbursementRepository) {}

  async execute(request: TransferAnnuitySuccessorRequest): Promise<Result<AnnuityScheduleDTO>> {
    try {
      if (!request.actor) {
        return Fail('validation.required_user')
      }

      const { actor, ...inputData } = request
      const parseResult = TransferAnnuitySuccessorSchema.safeParse(inputData)
      if (!parseResult.success) {
        return Fail(parseResult.error.issues[0]?.message || 'validation.invalid_input')
      }

      const data = parseResult.data

      const updated = await this.disbursementRepository.transferAnnuitySuccessor(
        data.schedule_id,
        data.successor_citizen_id,
        data.reason,
        actor,
        {
          board_reference: data.board_reference,
          successor_pan_hash: data.successor_pan_hash || undefined,
        }
      )

      return Ok(updated)
    } catch (error) {
      return Fail(error instanceof Error ? error.message : String(error))
    }
  }
}
