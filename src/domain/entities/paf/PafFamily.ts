/**
 * PafFamily Aggregate Root
 *
 * One PAF ID per family per proposal. Assets and members are line items.
 * Money never lives in the census — only assets are tracked here.
 *
 * Domain events: PafRegistered, PafSubmitted, PafVerified, PafLocked
 */
import { AggregateRoot } from '@/core/base/AggregateRoot'
import { DomainEvent, createDomainEvent } from '@/core/base/DomainEvent'
import type { PafCategory, PafCensusState } from '@/core/config/paf.config'
import { PAF_DEPENDENCY_REQUIRED_CATEGORIES, PAF_MIN_DEPENDENCY_YEARS } from '@/core/config/paf.config'
import { Result, Ok, Fail } from '@/core/result/Result'

// ============================================================
// Domain Events
// ============================================================

export const PafRegistered = (pafId: string, proposalId: string, actorUserId: string): DomainEvent =>
  createDomainEvent('PafRegistered', pafId, { proposalId, actorUserId })

export const PafSubmitted = (pafId: string, actorUserId: string): DomainEvent =>
  createDomainEvent('PafSubmitted', pafId, { actorUserId })

export const PafVerified = (pafId: string, actorUserId: string): DomainEvent =>
  createDomainEvent('PafVerified', pafId, { actorUserId })

export const PafLocked = (pafId: string, actorUserId: string): DomainEvent =>
  createDomainEvent('PafLocked', pafId, { actorUserId })

export const PafCensusLockedEvent = (
  pafId: string,
  payload: { proposalId: string; projCd: string; actorUserId: string; cardNo?: string }
): DomainEvent =>
  createDomainEvent('PafCensusLockedEvent', pafId, payload)

// ============================================================
// Entity props (no full PAN — only hash+last4)
// ============================================================

export interface PafFamilyProps {
  paf_id: string
  proposal_id: string
  proj_cd: string
  family_head_name: string
  pan_hash: string
  pan_last4: string
  pan_verified: boolean
  pan_verified_by?: string | null
  pan_verified_ts?: bigint | null
  aadhaar_hash?: string | null
  aadhaar_last4?: string | null
  owner_id?: string | null
  category: PafCategory
  category_description?: string | null
  dependency_years?: number | null
  sc_st_obc?: string | null
  is_bpl: boolean
  is_female_headed: boolean
  has_disabled_member: boolean
  income_source?: string | null
  occupation?: string | null
  socioeconomic: Record<string, unknown>
  census_state: PafCensusState
  source: string
  superseded_by?: string | null
  supersedes_id?: string | null
  cut_off_date?: string | null
  entry_by: string
  entry_ts: bigint
  updt_by?: string | null
  updt_ts?: bigint | null
}

// ============================================================
// Aggregate Root
// ============================================================

export class PafFamily extends AggregateRoot<string> {
  private _props: PafFamilyProps

  private constructor(props: PafFamilyProps) {
    super(props.paf_id)
    this._props = props
  }

  /**
   * Create a new PAF family — validates business rules.
   * Does NOT allocate the PAF ID (allocator does that in the repository transaction).
   */
  static create(props: PafFamilyProps, userId: string): Result<PafFamily, string> {
    // NOTE: dependency_years check is intentionally NOT here.
    // It is enforced in canSubmit() — at submit-for-verification time — because
    // dependency_years is entered in Step 4 (Socio-Economic), which comes AFTER
    // registration (Step 1). Non-landowner categories can be registered first
    // and must provide dependency_years before submission.

    const family = new PafFamily(props)
    family.addDomainEvent(PafRegistered(props.paf_id, props.proposal_id, userId))
    return Ok(family)
  }

  /**
   * Reconstitute from persistence (no event emitted).
   */
  static reconstitute(props: PafFamilyProps): PafFamily {
    return new PafFamily(props)
  }

  get props(): Readonly<PafFamilyProps> { return this._props }

  get censusState(): PafCensusState { return this._props.census_state }
  get isLocked(): boolean { return this._props.census_state === 'LOCKED' }
  get panVerified(): boolean { return this._props.pan_verified }
  get supersedesId(): string | null | undefined { return this._props.supersedes_id }

  /**
   * Guard: can the family be submitted for verification?
   *
   * `AWAITING_CENSUS` is accepted because a family promoted from a verified
   * Form-I claim enters there; it may either be enriched via the merge path
   * (which jumps straight to VERIFICATION) or completed through the field-survey
   * stepper. Without this, promoted claimants could never be locked.
   */
  canSubmit(): Result<true, string> {
    if (
      this._props.census_state !== 'INTAKE' &&
      this._props.census_state !== 'AWAITING_CENSUS'
    ) {
      return Fail('paf.already_submitted')
    }
    if (!this._props.pan_hash || this._props.pan_last4 === 'LGCY') {
      return Fail('paf.pan_required')
    }
    if (PAF_DEPENDENCY_REQUIRED_CATEGORIES.has(this._props.category)) {
      if (!this._props.dependency_years || this._props.dependency_years < PAF_MIN_DEPENDENCY_YEARS) {
        return Fail('validation.dependency_years_required')
      }
    }
    return Ok(true)
  }

  /** Transition: INTAKE | AWAITING_CENSUS → FIELDSURVEY */
  submitForVerification(actorUserId: string): Result<PafFamily, string> {
    const guard = this.canSubmit()
    if (guard.isFailure) return Fail(guard.error)
    this._props = { ...this._props, census_state: 'FIELDSURVEY' }
    this.addDomainEvent(PafSubmitted(this._props.paf_id, actorUserId))
    return Ok(this)
  }

  /** Transition: FIELDSURVEY → VERIFICATION (after PAN verified) */
  verify(actorUserId: string): Result<PafFamily, string> {
    if (this._props.census_state !== 'FIELDSURVEY') {
      return Fail('paf.invalid_state_for_verify')
    }
    if (!this._props.pan_verified) {
      return Fail('paf.pan_not_verified')
    }
    this._props = { ...this._props, census_state: 'VERIFICATION' }
    this.addDomainEvent(PafVerified(this._props.paf_id, actorUserId))
    return Ok(this)
  }

  /** Transition: VERIFICATION → LOCKED (terminal) */
  lock(actorUserId: string): Result<PafFamily, string> {
    if (this._props.census_state !== 'VERIFICATION') {
      return Fail('paf.invalid_state_for_lock')
    }
    this._props = { ...this._props, census_state: 'LOCKED' }
    this.addDomainEvent(PafLocked(this._props.paf_id, actorUserId))
    return Ok(this)
  }

  /** Mark PAN as verified by officer */
  markPanVerified(verifiedBy: string, verifiedTs: bigint): void {
    this._props = {
      ...this._props,
      pan_verified: true,
      pan_verified_by: verifiedBy,
      pan_verified_ts: verifiedTs,
    }
  }

  /** Patch draft fields (pre-VERIFICATION only) */
  applyDraftPatch(patch: Partial<PafFamilyProps>): Result<PafFamily, string> {
    if (this._props.census_state === 'LOCKED') {
      return Fail('paf.locked_no_edit')
    }
    this._props = { ...this._props, ...patch }
    return Ok(this)
  }
}
