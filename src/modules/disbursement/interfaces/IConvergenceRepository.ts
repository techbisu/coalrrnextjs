/**
 * Convergence Repository Interface (Module 8 / C8).
 *
 * Provides Clean Architecture data access for 4-way convergence resolution.
 * Strictly abstracts Prisma queries on claims, payroll, possession, and PAF.
 */

import { ConvergenceCandidateInput } from './IConvergenceService'

export interface IConvergenceRepository {
  getClaimConvergenceData(claimId: string): Promise<ConvergenceCandidateInput | null>
  getLineConvergenceData(payrollLineId: string): Promise<ConvergenceCandidateInput | null>
  getProposalClaimsConvergenceData(proposalId: string): Promise<ConvergenceCandidateInput[]>
}
