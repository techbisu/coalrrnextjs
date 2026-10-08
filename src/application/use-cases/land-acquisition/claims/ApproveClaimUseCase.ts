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

      // 4. Upsert/Copy to master.land_owner
      let landOwnerCreated = false
      let ownerRecord = await db.land_owner.findUnique({
        where: { pan_hash: panHash },
      })

      const claimantFullName = (claim.claimant_name || citizenAcc?.full_name || 'Land Loser').trim().slice(0, 200)

      if (ownerRecord) {
        ownerRecord = await db.land_owner.update({
          where: { owner_id: ownerRecord.owner_id },
          data: {
            full_name: claimantFullName,
            pan_last4: panLast4,
          },
        })
      } else {
        const newOwnerId = randomUUID()
        const ownerCode = `LO-${panLast4}-${newOwnerId.slice(0, 8).toUpperCase()}`
        ownerRecord = await db.land_owner.create({
          data: {
            owner_id: newOwnerId,
            pan_hash: panHash,
            pan_last4: panLast4,
            full_name: claimantFullName,
            owner_type: 'PERSON',
            owner_code: ownerCode,
            entry_by: approver,
            entry_ts: nowEpoch,
          },
        })
        landOwnerCreated = true
      }

      const resolvedOwnerId = ownerRecord.owner_id

      // 5. Update claims.form_i_claim with owner_id and APPROVED status
      await db.form_i_claim.update({
        where: { id: claim.id },
        data: {
          ecl_approval_status: 'APPROVED',
          ecl_approved_at: new Date(),
          ecl_approved_by: approver,
          state: 'APPROVED',
          status: 'APPROVED',
          owner_id: resolvedOwnerId,
          updt_ts: new Date(),
          updt_by: approver,
        },
      })

      // 6. Update citizen.account with owner_id
      if (citizenAcc) {
        await db.account.update({
          where: { id: citizenAcc.id },
          data: {
            owner_id: resolvedOwnerId,
            updt_ts: nowEpoch,
            updt_by: approver,
          },
        })
      } else if (panHash) {
        await db.account.updateMany({
          where: { pan_hash: panHash },
          data: {
            owner_id: resolvedOwnerId,
            updt_ts: nowEpoch,
            updt_by: approver,
          },
        })
      }

      // 7. Copy bank details from claims.form_i_claim to public.bank_account
      let bankAccountCreated = false
      const rawAccNo = (claim.bank_account_number || '').trim()

      if (rawAccNo) {
        const maskAcc = rawAccNo.length > 4
          ? `XXXX-XXXX-${rawAccNo.slice(-4)}`
          : `XXXX-${rawAccNo}`

        const encToken = IdentityCryptoService.encrypt(rawAccNo) || rawAccNo
        const accEncBuffer = Buffer.from(encToken, 'utf-8')
        const holderName = claimantFullName.slice(0, 255)
        const ifscCode = (claim.bank_ifsc || 'SBIN0000000').trim().toUpperCase().slice(0, 11)

        // Check if active bank account already exists for this PAN hash and masked account
        const existingBanks = await db.$queryRaw<{ account_id: string; bank_name: string | null; branch_name: string | null; verification_file_id: string | null }[]>`
          SELECT account_id, bank_name, branch_name, verification_file_id
          FROM public.bank_account
          WHERE pan_hash = ${panHash}::char(64)
            AND account_number_mask = ${maskAcc}
            AND is_active = true
          LIMIT 1
        `

        if (existingBanks.length > 0) {
          const existingBank = existingBanks[0]
          const finalBankName = claim.bank_name || existingBank.bank_name || null
          const finalBranchName = claim.bank_branch || existingBank.branch_name || null
          const finalDocId = claim.passbook_doc_id || existingBank.verification_file_id || null

          await db.$executeRaw`
            UPDATE public.bank_account
            SET
              account_holder_name = ${holderName},
              account_number_enc = ${accEncBuffer},
              ifsc_code = ${ifscCode},
              bank_name = ${finalBankName},
              branch_name = ${finalBranchName},
              verification_file_id = ${finalDocId},
              is_verified = true,
              verified_ts = ${nowEpoch},
              verified_by = ${approver},
              is_primary = true,
              updt_by = ${approver},
              updt_ts = ${nowEpoch}
            WHERE account_id = ${existingBank.account_id}::uuid
          `
        } else {
          const bankName = claim.bank_name || null
          const branchName = claim.bank_branch || null
          const verificationFileId = claim.passbook_doc_id || null

          await db.$executeRaw`
            INSERT INTO public.bank_account (
              account_id,
              pan_hash,
              pan_last4,
              account_number_enc,
              account_number_mask,
              account_holder_name,
              ifsc_code,
              bank_name,
              branch_name,
              account_type,
              source,
              verification_file_id,
              is_verified,
              verified_ts,
              verified_by,
              is_primary,
              is_active,
              entry_by,
              entry_ts,
              updt_by,
              updt_ts
            ) VALUES (
              gen_random_uuid(),
              ${panHash}::char(64),
              ${panLast4},
              ${accEncBuffer},
              ${maskAcc},
              ${holderName},
              ${ifscCode},
              ${bankName},
              ${branchName},
              'SAVINGS',
              'INTERNAL',
              ${verificationFileId},
              true,
              ${nowEpoch},
              ${approver},
              true,
              true,
              ${approver},
              ${nowEpoch},
              ${approver},
              ${nowEpoch}
            )
          `
          bankAccountCreated = true
        }
      }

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
