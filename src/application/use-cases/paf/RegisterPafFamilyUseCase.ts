/**
 * RegisterPafFamilyUseCase
 *
 * Replaces the orphaned CreatePafRecordUseCase.
 * Allocates PAF ID atomically, hashes PAN, checks for duplicates,
 * and registers the family.
 */
import { nowEpoch } from '@/shared/utils/epoch';
import type { IUseCase } from '@/core/interfaces/UseCase.interface'
import { Ok, Fail, type Result } from '@/core/result/Result'
import type { IPafFamilyRepository } from '@/modules/paf/interfaces/IPafFamilyRepository'
import { RegisterPafFamilySchema, type RegisterPafFamilyInput } from '@/shared/schemas/paf.schema'
import { PanNumber, hashAadhaar } from '@/domain/value-objects/PanNumber'
import { PafFamily } from '@/domain/entities/paf/PafFamily'
import { pafWorkflowService } from '@/modules/paf/services/PafWorkflowService'

import { MergeCensusIntoPafUseCase } from './MergeCensusIntoPafUseCase'

export type RegisterPafFamilyRequest = RegisterPafFamilyInput & {
  proj_cd: string
  actor_user_id: string
}

export class RegisterPafFamilyUseCase implements IUseCase<RegisterPafFamilyRequest, { paf_id: string }> {
  private readonly mergeCensusUseCase: MergeCensusIntoPafUseCase

  constructor(
    private readonly repo: IPafFamilyRepository,
    mergeCensusUseCase?: MergeCensusIntoPafUseCase
  ) {
    this.mergeCensusUseCase = mergeCensusUseCase ?? new MergeCensusIntoPafUseCase(repo)
  }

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

    // 2. Parse and hash PAN (server-side — PAN never escapes this block)
    const panResult = PanNumber.create(step1.pan as string)
    if (panResult.isFailure) return Fail(panResult.error)
    const { pan_hash, pan_last4 } = panResult.value.toStorable()

    // 3. Hard deduplication check (same proposal)
    const dupCheck = await this.repo.findDuplicatePan(proposal_id, pan_hash)
    if (dupCheck.status === 'DUPLICATE_IN_PROPOS') {
      if (dupCheck.existing_paf_id && typeof this.repo.findById === 'function') {
        const existing = await this.repo.findById(dupCheck.existing_paf_id)
        if (existing && existing.source === 'FORM_I_VERIFIED' && existing.census_state === 'AWAITING_CENSUS') {
          return this.mergeCensusUseCase.execute({
            paf_id: existing.paf_id,
            proposal_id,
            actor_user_id: request.actor_user_id,
            step2: normalized.step2,
            step3: normalized.step3,
            step4: normalized.step4,
            sync_id: normalized.sync_id,
            client_ts: normalized.client_ts,
          })
        }
      }
      return Fail(`paf.duplicate_pan_in_proposal:${dupCheck.existing_paf_id}`)
    }
    // Cross-proposal warning is a soft check — registration proceeds, UI shows banner

    // 4. Allocate unique Card-style PAF ID with embedded area code (e.g. D763-4101-E9FD-ADC9)
    // Passes proposal_id so allocator extracts proposal area_cd
    const allocParam = request.proj_cd && request.proj_cd !== 'ECL' ? request.proj_cd : proposal_id
    const allocResult = await this.repo.allocatePafId(allocParam)
    if (allocResult.isFailure) return Fail(allocResult.error)
    const pafId = allocResult.value

    // Resolve project code for proposal (satisfies fk_paf_family_project)
    let projCd = request.proj_cd
    if (!projCd || projCd === 'ECL') {
      if (typeof this.repo.findProjectCodeByProposalId === 'function') {
        const resolved = await this.repo.findProjectCodeByProposalId(proposal_id)
        if (resolved) projCd = resolved
      }
    }
    if (!projCd || projCd === 'ECL') {
      projCd = '204999M9990001'
    }

    // 5. Hash Aadhaar if provided
    let aadhaarHashable: { aadhaar_hash: string; aadhaar_last4: string } | null = null
    if (step1.aadhaar) {
      aadhaarHashable = hashAadhaar(step1.aadhaar as string)
    }

    // 6. Build family entity (validates business rules)
    const nowTs = nowEpoch()
    const s1 = step1 as any
    const isPanPreverified = Boolean(s1.pan_verified || dupCheck.is_preverified)
    const panVerified = isPanPreverified
    const panVerifiedBy = panVerified ? (request.actor_user_id || 'AUTO_CROSS_DB') : null
    const panVerifiedTs = panVerified ? BigInt(nowTs) : null
    const ownerId = dupCheck.matched_owner_id || s1.owner_id || null

    const familyResult = PafFamily.create({
      paf_id: pafId,
      proposal_id,
      proj_cd: projCd,
      family_head_name: step1.family_head_name,
      pan_hash,
      pan_last4,
      pan_verified: panVerified,
      pan_verified_by: panVerifiedBy,
      pan_verified_ts: panVerifiedTs,
      owner_id: ownerId,
      aadhaar_hash: aadhaarHashable?.aadhaar_hash ?? null,
      aadhaar_last4: aadhaarHashable?.aadhaar_last4 ?? null,
      category: step1.category,
      sc_st_obc: step1.sc_st_obc ?? null,
      is_bpl: step1.is_bpl ?? false,
      is_female_headed: step1.is_female_headed ?? false,
      has_disabled_member: step1.has_disabled_member ?? false,
      income_source: step1.income_source ?? null,
      occupation: step1.occupation ?? null,
      socioeconomic: {
        ...(step1.pan_card_file_id ? { pan_card_file_id: step1.pan_card_file_id } : {}),
        ...(step1.caste_cert_file_id ? { caste_cert_file_id: step1.caste_cert_file_id } : {}),
        ...(step1.bpl_cert_file_id ? { bpl_cert_file_id: step1.bpl_cert_file_id } : {}),
        ...(step1.disability_cert_file_id ? { disability_cert_file_id: step1.disability_cert_file_id } : {}),
        ...(step1.passbook_file_id ? { passbook_file_id: step1.passbook_file_id } : {}),
        ...(step1.bank_name || step1.account_number || step1.ifsc_code ? {
          bank_details: {
            bank_name: step1.bank_name || null,
            account_number: step1.account_number || null,
            ifsc_code: step1.ifsc_code || null,
            branch_name: step1.branch_name || null,
            account_type: step1.account_type || 'SAVINGS',
            verification_file_id: step1.verification_file_id || null,
            passbook_file_id: step1.passbook_file_id || null,
          },
        } : {}),
      },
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
    // The family row is already committed, so a projection failure must not
    // roll back registration; PafWorkflowService.ensureProcess() re-creates the
    // instance lazily on the next submit/verify/lock. Surface it, never swallow it.
    const workflowResult = await pafWorkflowService.initPafWorkflow(
      pafId,
      request.actor_user_id,
    )
    if (workflowResult.isFailure) {
      console.error(
        '[RegisterPafFamilyUseCase] registered PAF but workflow init failed:',
        workflowResult.error,
      )
    }

    return Ok({ paf_id: pafId })
  }
}
