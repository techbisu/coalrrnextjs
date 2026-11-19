import type { IUseCase } from '@/core/interfaces/UseCase.interface'
import { Ok, Fail, type Result } from '@/core/result/Result'
import {
  RegisterPafCensusSchema,
  type RegisterPafCensusInput,
} from '@/shared/schemas/paf-census.schema'
import {
  RegisterPafCensusUseCase,
  type RegisterPafCensusRequest,
  type RegisterPafCensusResponse,
} from './RegisterPafCensusUseCase'

export type IntakePAFRequest = RegisterPafCensusRequest

export type IntakePAFResponse = RegisterPafCensusResponse

export class IntakePAFUseCase implements IUseCase<IntakePAFRequest, IntakePAFResponse> {
  private readonly registerCensusUseCase: RegisterPafCensusUseCase

  constructor(registerCensusUseCase?: RegisterPafCensusUseCase) {
    this.registerCensusUseCase = registerCensusUseCase ?? new RegisterPafCensusUseCase()
  }

  async execute(request: IntakePAFRequest): Promise<Result<IntakePAFResponse>> {
    const validation = RegisterPafCensusSchema.safeParse(request)
    if (!validation.success) {
      return Fail(validation.error.issues[0]?.message ?? 'validation.invalid_input')
    }

    return this.registerCensusUseCase.execute(request)
  }
}
