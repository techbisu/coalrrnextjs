/**
 * Check Convergence Use Case (Module 8).
 *
 * Runs the per-payee convergence guard on a disbursement order.
 * Checks that land lines have published M4 awards, cleared 21-day public windows,
 * and proven M5 possession; and R&R lines have approved M7 awards and locked census.
 * Disputed lines are flagged for tribunal transformation rather than blocking.
 */

import { IUseCase } from '@/core/interfaces/UseCase.interface'
import { Result } from '@/core/result/Result'
import {
  IDisbursementRepository,
  ConvergenceCheckResult,
} from '@/modules/disbursement/interfaces/IDisbursementRepository'
import {
  CheckConvergenceInput,
} from '@/shared/schemas/disbursement.schema'
import { VerifyDisbursementConvergenceUseCase } from './VerifyDisbursementConvergenceUseCase'

export class CheckConvergenceUseCase implements IUseCase<CheckConvergenceInput, ConvergenceCheckResult> {
  private readonly verifyUseCase: VerifyDisbursementConvergenceUseCase

  constructor(private readonly disbursementRepository: IDisbursementRepository) {
    this.verifyUseCase = new VerifyDisbursementConvergenceUseCase(disbursementRepository)
  }

  async execute(request: CheckConvergenceInput): Promise<Result<ConvergenceCheckResult>> {
    return this.verifyUseCase.execute(request)
  }
}
