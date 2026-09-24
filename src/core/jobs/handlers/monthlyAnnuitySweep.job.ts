/**
 * Monthly Annuity Sweep Background Job (Module 8 - H.1).
 *
 * Scans active annuity schedules, generates monthly payment orders for due installments,
 * and maintains installment sequence states.
 */

import { Result, Fail } from '@/core/result/Result'
import type { ProcessMonthlyAnnuitiesResult } from '@/application/use-cases/disbursement/ProcessMonthlyAnnuitiesUseCase'

export interface MonthlyAnnuitySweepPayload {
  proposal_id?: string
  cutoff_date?: string
  actor?: string
}

export async function monthlyAnnuitySweepJob(
  payload?: MonthlyAnnuitySweepPayload
): Promise<Result<ProcessMonthlyAnnuitiesResult>> {
  try {
    // Lazy-import to break the module-evaluation cycle:
    // CreateProjectUseCase → AuditService → JobDispatcherService → this file →
    // Container → project.di → CreateProjectUseCase (TDZ "not a constructor").
    const { processMonthlyAnnuitiesUseCase } = await import('@/infrastructure/di/Container')
    const result = await processMonthlyAnnuitiesUseCase.execute({
      proposal_id: payload?.proposal_id,
      cutoff_date: payload?.cutoff_date,
      actor: payload?.actor || 'JOB:monthlyAnnuitySweep',
    })

    return result
  } catch (error) {
    return Fail(error instanceof Error ? error.message : String(error))
  }
}
