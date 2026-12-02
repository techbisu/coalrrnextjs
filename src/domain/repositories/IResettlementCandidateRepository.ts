/**
 * IResettlementCandidateRepository
 *
 * Domain repository contract for the Resettlement Colony Candidate Pipeline (`rnr.resettlement_candidate`).
 * Populated when R&R awards are published (RNR_AWARD_PUBLISHED) and queried for colony plot allotment.
 */

export type ResettlementCandidateStatus =
  | 'ELIGIBLE'
  | 'DOCKET_DRAFTED'
  | 'ALLOTTED'
  | 'CANCELLED'

export interface ResettlementCandidateRecord {
  candidate_id: string
  paf_id: string
  payroll_id: string
  proposal_id: string
  proj_cd: string | null
  award_no: string | null
  status: ResettlementCandidateStatus
  created_at: string
  updated_at: string
  created_by: string | null
}

export interface EligibleColonyPafRecord {
  candidate_id?: string
  paf_id: string
  family_head_name: string
  category: string
  sc_st_obc?: string | null
  is_bpl?: boolean | null
  members_count: number
  proj_cd?: string | null
  proposal_id?: string | null
  award_no?: string | null
  resettlement_option?: string | null
}

export interface PopulateResettlementCandidatesParams {
  payrollId: string
  proposalId: string
  projCd: string
  awardNo: string
  actorId?: string
}

export interface PopulateResettlementCandidatesResult {
  payroll_id: string
  proposal_id: string
  proj_cd: string
  award_no: string
  inserted_count: number
  updated_count: number
  skipped_count: number
  candidate_paf_ids: string[]
}

export interface IResettlementCandidateRepository {
  populateFromPublishedAward(
    params: PopulateResettlementCandidatesParams
  ): Promise<PopulateResettlementCandidatesResult>

  findEligibleByProjectOrColony(params: {
    projCd: string
    search?: string
  }): Promise<EligibleColonyPafRecord[]>

  markStatus(pafId: string, status: ResettlementCandidateStatus, tx?: unknown): Promise<void>

  findCandidateByPafId(pafId: string): Promise<ResettlementCandidateRecord | null>
}
