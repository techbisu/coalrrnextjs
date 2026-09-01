/**
 * ListPafFamiliesUseCase
 *
 * Org-scoped paginated list. No PAN hash in response.
 */
import type { IUseCase } from '@/core/interfaces/UseCase.interface'
import { Ok, Fail, type Result } from '@/core/result/Result'
import type { IPafFamilyRepository, PafFamilyListItem } from '@/modules/paf/interfaces/IPafFamilyRepository'

export interface ListPafFamiliesRequest {
  proposal_id: string
  page?: number
  page_size?: number
}

export interface ListPafFamiliesResponse {
  items: PafFamilyListItem[]
  total: number
  page: number
  page_size: number
}

export class ListPafFamiliesUseCase implements IUseCase<ListPafFamiliesRequest, ListPafFamiliesResponse> {
  constructor(private readonly repo: IPafFamilyRepository) {}

  async execute(request: ListPafFamiliesRequest): Promise<Result<ListPafFamiliesResponse>> {
    if (!request.proposal_id) return Fail('validation.required')

    const page = Math.max(1, request.page ?? 1)
    const pageSize = Math.min(100, Math.max(10, request.page_size ?? 25))

    const { items, total } = await this.repo.listByProposal(request.proposal_id, page, pageSize)

    return Ok({ items, total, page, page_size: pageSize })
  }
}
