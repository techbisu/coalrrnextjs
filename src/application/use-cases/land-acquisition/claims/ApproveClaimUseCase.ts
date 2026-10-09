import { IUseCase } from '@/core/interfaces/UseCase.interface'
import { Result, Ok, Fail } from '@/core/result/Result'
import { db } from '@/lib/db'
import { IdentityCryptoService } from '@/core/security/IdentityCryptoService'
import { EventBus } from '@/core/notifications/EventBus'
import crypto, { randomUUID } from 'crypto'

export interface ApproveClaimRequest {
  claim_id: string
  approved_by?: string
}

export interface ApproveClaimResponse {
  success: boolean
  claim_id: string
  claim_code: string
  owner_id: string
  ecl_approval_status: string
  bank_account_created: boolean
  land_owner_created: boolean
}

export class ApproveClaimUseCase implements IUseCase<ApproveClaimRequest, ApproveClaimResponse> {
  async execute(request: ApproveClaimRequest): Promise<Result<ApproveClaimResponse>> {
    try {
      const claimId = request.claim_id
      if (!claimId) {
        return Fail('Claim ID is required')
      }

      // 1. Fetch claim from claims.form_i_claim
      const claim = await db.form_i_claim.findUnique({
        where: { id: claimId },
        include: { form_i_claim_plot: true },
      })

      if (!claim) {
        return Fail('Claim not found')
      }

      // 2. Check title approval status of associated plots
      const plots = claim.form_i_claim_plot || []
      const unapprovedPlots = plots.filter((p) => p.title_approval_status !== 'APPROVED')
      if (unapprovedPlots.length > 0) {
        return Fail(`Cannot approve claim: ${unapprovedPlots.length} plot(s) are not yet title-approved.`)
      }

      const approver = request.approved_by || 'ECL_LEGAL_LAWYER'
      const nowEpoch = BigInt(Math.floor(Date.now() / 1000))

      // 3. Resolve PAN, pan_hash, and pan_last4
      let plainPan = ''
      let panHash = ''

      let citizenAcc: any = null
      if (claim.citizen_id) {
        citizenAcc = await db.account.findUnique({
          where: { id: claim.citizen_id },
        })
      }

      if (citizenAcc) {
        panHash = (citizenAcc.pan_hash || '').trim()
        if (citizenAcc.pan_number_enc) {
          try {
            plainPan = IdentityCryptoService.decrypt(citizenAcc.pan_number_enc) || ''
          } catch {}
        }
      }

      if (!plainPan && claim.meta) {
        try {
          const metaObj = typeof claim.meta === 'string' ? JSON.parse(claim.meta) : claim.meta
          if (metaObj?.pan) plainPan = String(metaObj.pan).trim().toUpperCase()
          if (!panHash && metaObj?.pan_hash) panHash = String(metaObj.pan_hash).trim()
        } catch {}
      }

      if (!panHash && claim.citizen_id_hash) {
        panHash = claim.citizen_id_hash.trim()
      }

      if (plainPan) {
        const canonicalHash = IdentityCryptoService.hashPAN(plainPan)
        if (canonicalHash) panHash = canonicalHash
      }

      // If panHash was a legacy 16-char hash, look up full hash from citizen.account
      if (panHash && panHash.length !== 64) {
        const matchAcc = await db.account.findFirst({
          where: {
            OR: [
              { pan_hash: panHash },
              ...(citizenAcc ? [{ id: citizenAcc.id }] : []),
            ],
          },
        })
        if (matchAcc?.pan_hash && matchAcc.pan_hash.length === 64) {
          panHash = matchAcc.pan_hash
          if (!citizenAcc) citizenAcc = matchAcc
        }
      }

      // Ensure valid 64-character panHash for database constraints
      if (!panHash) {
        panHash = crypto.createHash('sha256').update(claim.id).digest('hex')
      } else if (panHash.length < 64) {
        panHash = crypto.createHash('sha256').update(panHash).digest('hex')
      } else if (panHash.length > 64) {
        panHash = panHash.slice(0, 64)
      }

      const panLast4 = plainPan && plainPan.length >= 4
        ? plainPan.slice(-4).toUpperCase()
        : (panHash.length >= 4 ? panHash.slice(-4).toUpperCase() : 'XXXX')

      // 4. Update claims.form_i_claim with APPROVED status
      await db.form_i_claim.update({
        where: { id: claim.id },
        data: {
          ecl_approval_status: 'APPROVED',
          ecl_approved_at: new Date(),
          ecl_approved_by: approver,
          state: 'APPROVED',
          status: 'APPROVED',
          updt_ts: new Date(),
          updt_by: approver,
        },
      })

      // 5. Delegate synchronization to SyncVerifiedLandOwnerUseCase / LandOwnerRepository
      const { syncVerifiedLandOwnerUseCase } = await import('@/infrastructure/di/modules/land.di')
      const syncResult = await syncVerifiedLandOwnerUseCase.execute({
        claimId: claim.id,
        actor: approver,
      })

      if (syncResult.isFailure) {
        return Fail(syncResult.error)
      }

      const resolvedOwnerId = syncResult.value.owner_id
      const landOwnerCreated = true
      const bankAccountCreated = true


      // 8. Update claims.share_register if linked
      await db.share_register.updateMany({
        where: {
          OR: [
            { claim_id: claim.id },
            ...(claim.share_reg_id ? [{ share_reg_id: claim.share_reg_id }] : []),
          ],
        },
        data: {
          owner_id: resolvedOwnerId,
          share_status: 'CLAIMED',
          updt_ts: nowEpoch,
          updt_by: approver,
        },
      }).catch(() => {})

      // 9. Publish domain event
      try {
        await EventBus.publish({
          event_name: 'CLAIM_APPROVED',
          module: 'land-acquisition',
          entity_id: claim.id,
          user_id: approver,
          data: {
            claim_id: claim.id,
            claim_code: claim.claim_code,
            owner_id: resolvedOwnerId,
            citizen_id: claim.citizen_id,
            pan_hash: panHash,
          },
        })
      } catch (err) {
        console.warn('[ApproveClaimUseCase] EventBus publish warning:', err)
      }

      return Ok({
        success: true,
        claim_id: claim.id,
        claim_code: claim.claim_code,
        owner_id: resolvedOwnerId,
        ecl_approval_status: 'APPROVED',
        bank_account_created: bankAccountCreated,
        land_owner_created: landOwnerCreated,
      })
    } catch (error: any) {
      console.error('[ApproveClaimUseCase] Error approving claim:', error)
      return Fail(error.message || 'Failed to approve Form-I claim')
    }
  }
}
