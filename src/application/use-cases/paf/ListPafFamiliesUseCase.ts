/**
 * ListPafFamiliesUseCase
 *
 * Org-scoped paginated list. No PAN hash in response.
 */
import type { IUseCase } from '@/core/interfaces/UseCase.interface'
import { Ok, type Result } from '@/core/result/Result'
import type { IPafFamilyRepository, PafFamilyListItem, PafCensusStats } from '@/modules/paf/interfaces/IPafFamilyRepository'

export interface ListPafFamiliesRequest {
  proposal_id?: string
  page?: number
  page_size?: number
  census_state?: string
  search?: string
}

export interface ListPafFamiliesResponse {
  items: PafFamilyListItem[]
  total: number
  page: number
  page_size: number
  stats: PafCensusStats
}

export class ListPafFamiliesUseCase implements IUseCase<ListPafFamiliesRequest, ListPafFamiliesResponse> {
  constructor(private readonly repo: IPafFamilyRepository) {}

  async execute(request: ListPafFamiliesRequest): Promise<Result<ListPafFamiliesResponse>> {
    const page = Math.max(1, request.page ?? 1)
    const pageSize = Math.min(100, Math.max(10, request.page_size ?? 25))

    const hasOptions = Boolean(request.census_state || request.search)
    const { items, total, stats } = hasOptions
      ? await (this.repo.listByProposal as any)(
          request.proposal_id,
          page,
          pageSize,
          { censusState: request.census_state, search: request.search }
        )
      : await this.repo.listByProposal(
          request.proposal_id,
          page,
          pageSize
        )

    const resolvedStats: PafCensusStats = stats ?? {
      total,
      verified: items.filter((i: any) => i.census_state === 'VERIFIED' || i.census_state === 'VERIFICATION').length,
      locked: items.filter((i: any) => i.census_state === 'LOCKED').length,
      pending: items.filter((i: any) => i.census_state === 'INTAKE' || i.census_state === 'FIELDSURVEY' || i.census_state === 'AWAITING_CENSUS').length,
    }

    return Ok({ items, total, page, page_size: pageSize, stats: resolvedStats })
  }
}
