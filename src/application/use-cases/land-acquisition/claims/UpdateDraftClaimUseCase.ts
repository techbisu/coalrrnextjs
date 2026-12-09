import { IUseCase } from '@/core/interfaces/UseCase.interface'
import { Result, Ok, Fail } from '@/core/result/Result'
import { IClaimRepository } from '@/modules/land-acquisition/interfaces/IClaimRepository'
import { CLAIM_STATES } from '@/core/config/claims.config'
import { WORKFLOW_STAGE } from '@/core/config/workflow-stages'
import { CLAIMS_STATES } from '@/core/workflow/flows/claims.flow'
import { updateDraftClaimSchema } from '@/shared/schemas/claim.schema'
import { isCitizenClaimOwner } from '@/shared/utils/claim.utils'

export interface UpdateDraftClaimActor {
  id: string
  isCitizen: boolean
  panHash?: string | null
  panHashes?: readonly string[]
  ownerId?: string | null
}

export interface UpdateDraftClaimDTO {
  id: string
  body: Record<string, any>
  actor: UpdateDraftClaimActor
}

export interface ClaimUpdateAuditLogger {
  logCustomAction(options: {
    activity: string
    userId?: string
    metadata?: Record<string, unknown>
  }): Promise<unknown>
}

const DRAFT_EDITABLE_STATES = new Set<string>([
  CLAIM_STATES.DRAFTING,
  WORKFLOW_STAGE.DRAFT,
  WORKFLOW_STAGE.DRAFTING,
])

const SIGNED_UPLOAD_ALLOWED_STATES = new Set<string>([
  CLAIM_STATES.DRAFTING,
  CLAIM_STATES.UNIT_SUBMITTED,
  CLAIMS_STATES.CITIZEN_SUBMITTED,
  WORKFLOW_STAGE.DRAFT,
  WORKFLOW_STAGE.DRAFTING,
  WORKFLOW_STAGE.SUBMITTED,
])

export class UpdateDraftClaimUseCase implements IUseCase<UpdateDraftClaimDTO, any> {
  constructor(
    private claimRepository: IClaimRepository,
    private auditService?: ClaimUpdateAuditLogger
  ) {}

  async execute(req: UpdateDraftClaimDTO): Promise<Result<any>> {
    try {
      const { id, body, actor } = req
      if (!id || !body) return Fail('Invalid body')
      if (!actor || !actor.id) return Fail('Forbidden: actor identity is required')

      const parsed = updateDraftClaimSchema.safeParse(body)
      if (!parsed.success) {
        return Fail(
          `Validation failed: ${parsed.error.issues.map((i) => i.message).join(', ')}`
        )
      }

      const claim = await this.claimRepository.findById(id)
      if (!claim) return Fail('Claim not found')

      if (actor.isCitizen) {
        const isOwner = isCitizenClaimOwner(claim, {
          id: actor.id,
          panHash: actor.panHash ?? null,
          panHashes: actor.panHashes,
          ownerId: actor.ownerId ?? null,
        })
        if (!isOwner) {
          return Fail('Forbidden: you do not own this claim')
        }
      }

      const currentState = String(claim.state || '').trim().toUpperCase()
      const eclApprovalStatus = String(claim.ecl_approval_status || '').trim().toUpperCase()

      if (eclApprovalStatus === WORKFLOW_STAGE.APPROVED) {
        return Fail('Claim is locked and cannot be edited')
      }

      // Once a signed Form-I document is persisted on the claim, all edits and re-uploads are locked.
      if (claim.signed_form_i_doc_id) {
        return Fail('Claim is locked and cannot be edited')
      }

      const payloadKeys = Object.keys(parsed.data)
      const isSignedFormIUploadOnly =
        payloadKeys.length === 1 &&
        payloadKeys[0] === 'signed_form_i_doc_id' &&
        Boolean(parsed.data.signed_form_i_doc_id)

      const isDraftState = DRAFT_EDITABLE_STATES.has(currentState)
      const isAllowedSignedUpload =
        isSignedFormIUploadOnly && SIGNED_UPLOAD_ALLOWED_STATES.has(currentState)

      if (!isDraftState && !isAllowedSignedUpload) {
        return Fail('Claim is locked and cannot be edited')
      }

      // Strip non-persisted identity helper inputs before repository update
      const { panNumber: _pn, aadhaarNumber: _an, ...sanitizedUpdate } = parsed.data
      const updated = await this.claimRepository.update(id, sanitizedUpdate)

      if (isSignedFormIUploadOnly && this.auditService) {
        try {
          await this.auditService.logCustomAction({
            activity: `Signed Form-I submitted for claim ${claim.claim_code || id}`,
            userId: actor.id,
            metadata: {
              claim_id: id,
              claim_code: claim.claim_code ?? null,
              signed_form_i_doc_id: parsed.data.signed_form_i_doc_id,
              previous_state: currentState,
              next_state: updated?.state ?? CLAIM_STATES.UNIT_SUBMITTED,
              is_citizen: actor.isCitizen,
            },
          })
        } catch (auditErr) {
          console.warn('[UpdateDraftClaimUseCase] Audit log failed:', auditErr)
        }
      }

      return Ok({ id: updated.id, savedAt: new Date().toISOString() })
    } catch (error: any) {
      return Fail(error.message || 'Failed to save claim step')
    }
  }
}
