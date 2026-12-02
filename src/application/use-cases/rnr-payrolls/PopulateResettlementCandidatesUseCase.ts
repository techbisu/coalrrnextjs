import { IUseCase } from '@/core/interfaces/UseCase.interface'
import { Fail, Ok, Result } from '@/core/result/Result'
import {
  IResettlementCandidateRepository,
  PopulateResettlementCandidatesResult,
} from '@/domain/repositories/IResettlementCandidateRepository'
import { IRnrPayrollRepository } from '@/modules/rnr-payrolls/interfaces/IRnrPayrollRepository'
import {
  PopulateResettlementCandidatesInput,
  PopulateResettlementCandidatesSchema,
} from '@/shared/schemas/colony.schema'

export type PopulateResettlementCandidatesDto = PopulateResettlementCandidatesInput

/**
 * PopulateResettlementCandidatesUseCase
 *
 * Triggered when an R&R Award is published (`RNR_AWARD_PUBLISHED`).
 * Materializes eligible displaced PAFs (who opted for `'PLOT'` and did not take cash-in-lieu
 * or already receive a plot allotment) into `rnr.resettlement_candidate`.
 */
export class PopulateResettlementCandidatesUseCase
  implements
    IUseCase<PopulateResettlementCandidatesDto, PopulateResettlementCandidatesResult>
{
  constructor(
    private readonly resettlementCandidateRepo: IResettlementCandidateRepository,
    private readonly rnrPayrollRepo?: IRnrPayrollRepository
  ) {}

  async execute(
    request: PopulateResettlementCandidatesDto
  ): Promise<Result<PopulateResettlementCandidatesResult>> {
    const parsed = PopulateResettlementCandidatesSchema.safeParse(request)
    if (!parsed.success) {
      return Fail(
        `Validation failed: ${parsed.error.issues.map((i) => i.message).join(', ')}`
      )
    }

    const input = parsed.data
    let proposalId = input.proposal_id ?? ''
    let projCd = input.proj_cd ?? ''
    let awardNo = input.award_no ?? ''

    // Backfill missing proposal/project/award metadata from payroll if needed
    if ((!proposalId || !projCd || !awardNo) && this.rnrPayrollRepo) {
      const payroll = await this.rnrPayrollRepo.findById(input.payroll_id)
      if (payroll) {
        proposalId = proposalId || payroll.proposal_id || ''
        projCd = projCd || payroll.proj_cd || ''
        awardNo = awardNo || payroll.rr_award_no || ''
      }
    }

    if (!proposalId) {
      return Fail(`PROPOSAL_ID_REQUIRED: Cannot resolve proposal_id for payroll '${input.payroll_id}'`)
    }
    if (!projCd) {
      return Fail(`PROJ_CD_REQUIRED: Cannot resolve proj_cd for payroll '${input.payroll_id}'`)
    }

    try {
      const result = await this.resettlementCandidateRepo.populateFromPublishedAward({
        payrollId: input.payroll_id,
        proposalId,
        projCd,
        awardNo,
        actorId: input.actor_id || 'system',
      })
      return Ok(result)
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err)
      return Fail(`POPULATE_RESETTLEMENT_CANDIDATES_FAILED: ${message}`)
    }
  }
}
