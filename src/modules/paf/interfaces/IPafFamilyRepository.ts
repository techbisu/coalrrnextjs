/**
 * IPafFamilyRepository Interface
 *
 * All PAF DB operations go through this interface.
 * No Prisma imports in UseCases or routes.
 */
import type { PafFamily, PafFamilyProps } from '@/domain/entities/paf/PafFamily'
import type { Result } from '@/core/result/Result'
import type { PafCensusState } from '@/core/config/paf.config'

export type PafMatchedSource = 'LAND_OWNER' | 'CITIZEN' | 'NOMINEE' | 'CLAIM' | 'PAF'

export interface PreverifiedProfile {
  family_head_name?: string | null
  gender?: string | null
  contact_number?: string | null
  address?: string | null
  date_of_birth?: string | null
  father_spouse_name?: string | null
  caste_category?: string | null
  occupation?: string | null
  bank_details?: {
    bank_name?: string | null
    account_number?: string | null
    ifsc_code?: string | null
    branch_name?: string | null
    account_type?: string | null
  } | null
}

export interface PafDuplicatePanResult {
  status: 'ok' | 'DUPLICATE_IN_PROPOS' | 'WARNING_CROSS_PROJECT'
  existing_paf_id?: string
  existing_paf_ids?: string[]
  is_preverified?: boolean
  matched_source?: PafMatchedSource
  matched_owner_id?: string | null
  profile?: PreverifiedProfile
}

export interface PafFamilyListItem {
  paf_id: string
  proposal_id: string
  proj_cd: string
  family_head_name: string
  pan_last4: string
  pan_verified: boolean
  category: string
  census_state: PafCensusState
  entry_ts: bigint
  asset_count: number
  member_count: number
}

export interface PafCensusStats {
  total: number
  verified: number
  locked: number
  pending: number
}

export interface PafFamilyDetail extends PafFamilyProps {
  assets: PafAssetRow[]
  members: PafMemberRow[]
  category_description?: string | null
  owner_id?: string | null
}

export interface PafAssetRow {
  asset_id: string
  paf_id: string
  asset_class: string
  asset_type: string
  description?: string | null
  schedule_id?: bigint | null
  mouza_lgd?: bigint | null
  plot_no?: string | null
  geometry?: unknown
  quantity: number
  unit: string
  dimensions?: unknown
  freeze_status: string
  justification?: string | null
  asset_state: string
  entry_ts: bigint
  entry_by: string
}

export interface PafMemberRow {
  member_id: string
  paf_id: string
  member_name: string
  relation: string
  age?: number | null
  gender?: string | null
  aadhaar_last4?: string | null
  pan_last4?: string | null
  pan_hash?: string | null
  is_dependent: boolean
  owner_id?: string | null
  entry_ts: bigint
}

export interface CreateAssetDto {
  asset_id: string
  paf_id: string
  asset_class: string
  asset_type: string
  description?: string | null
  schedule_id?: number | null
  mouza_lgd?: number | null
  plot_no?: string | null
  geometry?: unknown
  quantity: number
  unit: string
  dimensions?: unknown
  freeze_status: string
  justification?: string | null
  entry_by: string
  entry_ts: bigint
}

export interface CreateMemberDto {
  member_id: string
  paf_id: string
  member_name: string
  relation: string
  age?: number | null
  gender?: string | null
  aadhaar_hash?: string | null
  aadhaar_last4?: string | null
  pan_hash?: string | null
  pan_last4?: string | null
  is_dependent: boolean
  owner_id?: string | null
  entry_by: string
  entry_ts: bigint
}

export interface UpdateMemberDto {
  member_name?: string
  relation?: string
  age?: number | null
  gender?: string | null
  aadhaar_hash?: string | null
  aadhaar_last4?: string | null
  pan_hash?: string | null
  pan_last4?: string | null
  is_dependent?: boolean
  owner_id?: string | null
}

export interface UpdateAssetDto {
  asset_class?: string
  asset_type?: string
  description?: string | null
  quantity?: number
  unit?: string
  plot_no?: string | null
  schedule_id?: number | bigint | null
  mouza_lgd?: number | null
  dimensions?: unknown
  geometry?: unknown
  justification?: string | null
  updt_by?: string
  updt_ts?: bigint
}

export interface IPafFamilyRepository {
  /**
   * Allocates a 16-digit numeric PAF ID (DEC-11, BR-36) with embedded area code.
   * Returns Fail('PAF_ID_AREA_REQUIRED') if area code cannot be resolved.
   */
  allocatePafId(areaOrProposalId: string): Promise<Result<string, string>>

  /**
   * Resolves the project code (master.project.proj_cd) for a proposal.
   * Satisfies fk_paf_family_project foreign key constraint.
   */
  findProjectCodeByProposalId(proposalId: string): Promise<string | null>

  /** Create family + initial assets/members in a single transaction */
  create(props: PafFamilyProps): Promise<Result<PafFamilyDetail, string>>

  /** Partial update (draft save) */
  saveDraft(pafId: string, patch: Partial<PafFamilyProps>): Promise<Result<void, string>>

  /**
   * Update census_state.
   * `tx` lets the caller run the flip inside `db.$transaction` so the census lock
   * (state + FULL card + outbox event) commits or rolls back as one unit.
   * Implementations MUST fail when no non-superseded row was updated.
   */
  updateCensusState(
    pafId: string,
    state: PafCensusState,
    updtBy: string,
    tx?: unknown
  ): Promise<Result<void, string>>

  /** Mark pan_verified = true */
  markPanVerified(pafId: string, verifiedBy: string, verifiedTs: bigint): Promise<Result<void, string>>

  /** Full family detail (no pan_hash — never returned to API) */
  findById(pafId: string): Promise<PafFamilyDetail | null>

  /** Find active family by proposal and PAN hash */
  findByPanHash(proposalId: string, panHash: string): Promise<PafFamilyDetail | null>

  /** Find all active families belonging to a citizen (by PAN hash or land owner ID) */
  findByCitizen(panHash: string, ownerId?: string | null): Promise<PafFamilyDetail[]>

  /** Auto-link land_owner by pan_hash */
  findLandOwnerByPanHash(panHash: string): Promise<{ owner_id: string } | null>

  /** Org-scoped list by proposal (or all active families if proposalId is omitted) */
  listByProposal(
    proposalId?: string,
    page?: number,
    pageSize?: number,
    options?: { censusState?: string; search?: string }
  ): Promise<{
    items: PafFamilyListItem[]
    total: number
    stats?: PafCensusStats
  }>

  /**
   * Hard dedupe: same proposal, same pan_hash (non-superseded)
   * Soft dedupe: cross-proposal same pan_hash
   */
  findDuplicatePan(proposalId: string, panHash: string, currentPafId?: string): Promise<PafDuplicatePanResult>

  /** Asset operations */
  addAsset(dto: CreateAssetDto): Promise<Result<PafAssetRow, string>>
  updateAsset(assetId: string, dto: UpdateAssetDto): Promise<Result<PafAssetRow, string>>
  removeAsset(assetId: string, isLocked: boolean, removedBy: string, ts: bigint, reason?: string): Promise<Result<void, string>>
  updateAssetJustification(assetId: string, justification: string, updtBy: string): Promise<Result<void, string>>

  /** Member operations */
  addMember(dto: CreateMemberDto): Promise<Result<PafMemberRow, string>>
  updateMember(memberId: string, dto: UpdateMemberDto): Promise<Result<PafMemberRow, string>>
  removeMember(memberId: string, removedBy: string): Promise<Result<void, string>>
  /** Bulk save members: delete existing, insert new set */
  saveMembers(pafId: string, members: CreateMemberDto[]): Promise<Result<void, string>>
  /** Bulk save assets: delete existing, insert new set */
  saveAssets(pafId: string, assets: CreateAssetDto[]): Promise<Result<void, string>>

  /** Supersede a family (soft delete) */
  supersede(pafId: string, newPafId: string, updtBy: string): Promise<Result<void, string>>

  /**
   * Runs `fn` inside a single database transaction, passing the transaction
   * client so multi-step writes (census lock set) commit or roll back atomically.
   * Keeps UseCases free of direct Prisma imports.
   */
  transaction?<T>(fn: (tx: unknown) => Promise<T>): Promise<T>

  /** Card operations */
  getActiveCard(pafId: string, tx?: unknown): Promise<PafCardRow | null>
  getActiveCardByPafId(pafId: string, tx?: unknown): Promise<PafCardRow | null>
  createCard(dto: CreatePafCardDto, tx?: unknown): Promise<Result<PafCardRow, string>>
  supersedeCard(
    oldCardId: string,
    newCardId: string,
    updtBy: string,
    tx?: unknown
  ): Promise<Result<void, string>>
}

export interface PafCardRow {
  card_id: string
  paf_id: string
  card_no: string
  card_type: 'ORIGINAL' | 'DUPLICATE' | 'REPLACEMENT'
  card_status: 'ACTIVE' | 'EXPIRED' | 'REVOKED' | 'REPLACED'
  issued_ts: bigint | null
  issued_by: string | null
  card_data: Record<string, unknown>
  qr_code_data: string | null
  superseded_by: string | null
  entry_by: string
  entry_ts: bigint
  updt_by?: string | null
  updt_ts?: bigint | null
}

export interface CreatePafCardDto {
  card_id?: string
  paf_id: string
  card_no: string
  card_type?: 'ORIGINAL' | 'DUPLICATE' | 'REPLACEMENT'
  card_status?: 'ACTIVE' | 'EXPIRED' | 'REVOKED' | 'REPLACED'
  issued_ts?: bigint | null
  issued_by: string
  card_data: Record<string, unknown>
  qr_code_data?: string | null
  entry_by: string
  entry_ts: bigint
}
