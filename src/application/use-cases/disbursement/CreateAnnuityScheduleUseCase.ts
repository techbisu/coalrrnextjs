/**
 * Create Annuity Schedule Use Case (Module 8).
 *
 * Establishes an active annuity schedule and pre-generates monthly installments.
 * Adheres to Clean Architecture and validation.md.
 */

import { IUseCase } from '@/core/interfaces/UseCase.interface'
import { Result, Ok, Fail } from '@/core/result/Result'
import {
  IDisbursementRepository,
  AnnuityScheduleDTO,
} from '@/modules/disbursement/interfaces/IDisbursementRepository'
import {
  CreateAnnuityScheduleSchema,
  CreateAnnuityScheduleInput,
} from '@/shared/schemas/disbursement.schema'

export interface CreateAnnuityScheduleRequest extends CreateAnnuityScheduleInput {
  entry_by: string
}

export class CreateAnnuityScheduleUseCase
  implements IUseCase<CreateAnnuityScheduleRequest, AnnuityScheduleDTO> {
  constructor(private readonly disbursementRepository: IDisbursementRepository) {}

  async execute(request: CreateAnnuityScheduleRequest): Promise<Result<AnnuityScheduleDTO>> {
    try {
      if (!request.entry_by) {
        return Fail('validation.required_user')
      }

      const { entry_by, ...inputData } = request
      const parseResult = CreateAnnuityScheduleSchema.safeParse(inputData)
      if (!parseResult.success) {
        return Fail(parseResult.error.issues[0]?.message || 'validation.invalid_input')
      }

      const data = parseResult.data

      const schedule = await this.disbursementRepository.createAnnuitySchedule({
        award_line_id: data.award_line_id,
        monthly_amount: data.monthly_amount,
        total_months: data.total_months,
        start_date: data.start_date,
        current_payee_citizen: data.current_payee_citizen,
        current_payee_pan_hash: data.current_payee_pan_hash,
        entry_by,
      })

      return Ok(schedule)
    } catch (error) {
      return Fail(error instanceof Error ? error.message : String(error))
    }
  }
}
