/**
 * RegisterPafFamilyUseCase
 *
 * Replaces the orphaned CreatePafRecordUseCase.
 * Allocates PAF ID atomically, hashes PAN, checks for duplicates,
 * and registers the family.
 */
import type { IUseCase } from '@/core/interfaces/UseCase.interface'
import { Ok, Fail, type Result } from '@/core/result/Result'
import type { IPafFamilyRepository } from '@/modules/paf/interfaces/IPafFamilyRepository'
import { RegisterPafFamilySchema, type RegisterPafFamilyInput } from '@/shared/schemas/paf.schema'
import { PanNumber, hashAadhaar } from '@/domain/value-objects/PanNumber'
import { PafFamily } from '@/domain/entities/paf/PafFamily'
import { pafWorkflowService } from '@/modules/paf/services/PafWorkflowService'

export type RegisterPafFamilyRequest = RegisterPafFamilyInput & {
  proj_cd: string
  actor_user_id: string
}

export class RegisterPafFamilyUseCase implements IUseCase<RegisterPafFamilyRequest, { paf_id: string }> {
  constructor(private readonly repo: IPafFamilyRepository) {}

  async execute(request: RegisterPafFamilyRequest): Promise<Result<{ paf_id: string }>> {
    // Normalize input to support both flat payload and nested step1 payload
    const raw = request as any
    const step1Data = request.step1 || {
      family_head_name: raw.family_head_name,
      pan: raw.pan,
      aadhaar: raw.aadhaar,
      category: raw.category,
      category_description: raw.category_description,
      sc_st_obc: raw.sc_st_obc,
      is_bpl: raw.is_bpl,
      is_female_headed: raw.is_female_headed,
      has_disabled_member: raw.has_disabled_member,
      income_source: raw.income_source,
      occupation: raw.occupation,
    }
    const normalized = {
      ...request,
      step1: step1Data,
      proj_cd: request.proj_cd || 'ECL',
    }

    // 1. Validate input
    const parsed = RegisterPafFamilySchema.safeParse(normalized)
    if (!parsed.success) {
      return Fail(parsed.error.issues[0]?.message ?? 'validation.invalid_input')
    }

    const { proposal_id, step1 } = parsed.data
    const projCd = normalized.proj_cd

    // 2. Parse and hash PAN (server-side — PAN never escapes this block)
    const panResult = PanNumber.create(step1.pan as string)
    if (panResult.isFailure) return Fail(panResult.error)
    const { pan_hash, pan_last4 } = panResult.value.toStorable()

    // 3. Hard deduplication check (same proposal)
    const dupCheck = await this.repo.findDuplicatePan(proposal_id, pan_hash)
    if (dupCheck.status === 'DUPLICATE_IN_PROPOS') {
      return Fail(`paf.duplicate_pan_in_proposal:${dupCheck.existing_paf_id}`)
    }
    // Cross-proposal warning is a soft check — registration proceeds, UI shows banner

    // 4. Allocate PAF ID (atomic upsert to sequence table)
    const allocResult = await this.repo.allocatePafId(proposal_id, projCd)
    if (allocResult.isFailure) return Fail(allocResult.error)
    const pafId = allocResult.value

    // 5. Hash Aadhaar if provided
    let aadhaarHashable: { aadhaar_hash: string; aadhaar_last4: string } | null = null
    if (step1.aadhaar) {
      aadhaarHashable = hashAadhaar(step1.aadhaar as string)
    }

    // 6. Build family entity (validates business rules)
    const nowTs = BigInt(Date.now())
    const familyResult = PafFamily.create({
      paf_id: pafId,
      proposal_id,
      proj_cd: projCd,
      family_head_name: step1.family_head_name,
      pan_hash,
      pan_last4,
      pan_verified: false,
      aadhaar_hash: aadhaarHashable?.aadhaar_hash ?? null,
      aadhaar_last4: aadhaarHashable?.aadhaar_last4 ?? null,
      category: step1.category,
      sc_st_obc: step1.sc_st_obc ?? null,
      is_bpl: step1.is_bpl ?? false,
      is_female_headed: step1.is_female_headed ?? false,
      has_disabled_member: step1.has_disabled_member ?? false,
      income_source: step1.income_source ?? null,
      occupation: step1.occupation ?? null,
      dependency_years: null,
      socioeconomic: {},
      census_state: 'INTAKE',
      source: 'FIELD_APP',
      entry_by: request.actor_user_id,
      entry_ts: nowTs,
    }, request.actor_user_id)

    if (familyResult.isFailure) return Fail(familyResult.error)

    // 7. Persist
    const createResult = await this.repo.create(familyResult.value.props)
    if (createResult.isFailure) return Fail(createResult.error)

    // 8. Initialise Workflow
    await pafWorkflowService.initPafWorkflow(pafId, request.actor_user_id)

    return Ok({ paf_id: pafId })
  }
}
