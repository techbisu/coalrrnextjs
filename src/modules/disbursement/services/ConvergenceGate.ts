/**
 * Convergence Gate (Module 8 / C8).
 *
 * Statutory boundary gate enforcing 100% 4-way convergence.
 * Fails closed if any pillar is unsatisfied.
 */

import {
  ConvergenceCandidateInput,
  ConvergenceDiagnosis,
} from '../interfaces/IConvergenceService'
import { ConvergenceService } from './ConvergenceService'

export class ConvergenceError extends Error {
  constructor(
    message: string,
    public readonly diagnosis: ConvergenceDiagnosis,
    public readonly lineOrClaimId?: string
  ) {
    super(message)
    this.name = 'ConvergenceError'
  }
}

export class ConvergenceGate {
  private static service = new ConvergenceService()

  /**
   * Evaluate a candidate item against the 4-way convergence formula.
   */
  static evaluate(candidate: ConvergenceCandidateInput): ConvergenceDiagnosis {
    return this.service.evaluateCandidate(candidate)
  }

  /**
   * Check a candidate and assert that all 4 pillars are satisfied.
   * Throws ConvergenceError if unconverged.
   */
  static assertConverged(
    candidateOrDiagnosis: ConvergenceCandidateInput | ConvergenceDiagnosis,
    lineOrClaimId?: string
  ): ConvergenceDiagnosis {
    const diagnosis =
      'details' in candidateOrDiagnosis
        ? (candidateOrDiagnosis as ConvergenceDiagnosis)
        : this.evaluate(candidateOrDiagnosis as ConvergenceCandidateInput)

    if (!diagnosis.is_converged) {
      const identifier = lineOrClaimId || 'item'
      throw new ConvergenceError(
        `Line ${identifier} failed convergence gate. Missing pillars: ${diagnosis.missing_pillars.join(', ')}`,
        diagnosis,
        lineOrClaimId
      )
    }

    return diagnosis
  }
}
