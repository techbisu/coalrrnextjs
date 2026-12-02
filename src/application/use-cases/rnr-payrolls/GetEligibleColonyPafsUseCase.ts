import { IUseCase } from '@/core/interfaces/UseCase.interface'
import { Fail, Ok, Result } from '@/core/result/Result'
import {
  EligibleColonyPafRecord,
  IResettlementCandidateRepository,
} from '@/domain/repositories/IResettlementCandidateRepository'
import { IColonyPlotRepository } from '@/modules/rnr-payrolls/interfaces/IColonyPlotRepository'
import {
  GetEligibleColonyPafsInput,
  GetEligibleColonyPafsSchema,
} from '@/shared/schemas/colony.schema'

export type GetEligibleColonyPafsDto = GetEligibleColonyPafsInput

/**
 * GetEligibleColonyPafsUseCase
 *
 * Resolves the target colony's parent project (`proj_cd`) and returns strictly
 * `rnr.resettlement_candidate` rows in `ELIGIBLE` status (so unpublished awards
 * yield 0 candidates and `CASH_IN_LIEU` / `LUMP_SUM` families are never returned).
 */
export class GetEligibleColonyPafsUseCase
  implements IUseCase<GetEligibleColonyPafsDto, EligibleColonyPafRecord[]>
{
  constructor(
    private readonly colonyPlotRepo: IColonyPlotRepository,
    private readonly resettlementCandidateRepo: IResettlementCandidateRepository
  ) {}

  async execute(
    request: GetEligibleColonyPafsDto
  ): Promise<Result<EligibleColonyPafRecord[]>> {
    const parsed = GetEligibleColonyPafsSchema.safeParse(request)
    if (!parsed.success) {
      return Fail(
        `Validation failed: ${parsed.error.issues.map((i) => i.message).join(', ')}`
      )
    }

    const { colony_code, search } = parsed.data
    const colony = this.colonyPlotRepo.findColonyByCode
      ? await this.colonyPlotRepo.findColonyByCode(colony_code)
      : null

    if (!colony) {
      return Fail(`COLONY_NOT_FOUND: Resettlement colony '${colony_code}' not found`)
    }

    if (!colony.proj_cd) {
      return Ok([])
    }

    try {
      const candidates =
        await this.resettlementCandidateRepo.findEligibleByProjectOrColony({
          projCd: colony.proj_cd,
          search,
        })
      return Ok(candidates)
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err)
      return Fail(`GET_ELIGIBLE_COLONY_PAFS_FAILED: ${message}`)
    }
  }
}
