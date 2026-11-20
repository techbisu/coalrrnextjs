import { IUseCase } from '@/core/interfaces/UseCase.interface'
import { Result, Ok, Fail } from '@/core/result/Result'
import { IdentityCryptoService } from '@/core/security/IdentityCryptoService'
import { EventBus } from '@/core/notifications/EventBus'
import { randomUUID } from 'crypto'
import { nowEpoch } from '@/shared/utils/epoch'
import type { ITransactionManager } from '@/core/database/ITransactionManager'
import { PrismaTransactionManager } from '@/infrastructure/persistence/PrismaTransactionManager'
import type { MaterializeClaimUseCase } from './MaterializeClaimUseCase'
import type { IClaimRepository } from '@/modules/land-acquisition/interfaces/IClaimRepository'
import { PrismaClaimRepository } from '@/infrastructure/persistence/repositories/PrismaClaimRepository'

export interface ApproveClaimRequest {
  claim_id: string
  approved_by?: string
  heir_verified?: boolean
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
  constructor(
    private readonly transactionManager: ITransactionManager = new PrismaTransactionManager(),
    private readonly materializeClaimUseCase?: MaterializeClaimUseCase,
    private readonly claimRepository: IClaimRepository = new PrismaClaimRepository()
  ) {}

  async execute(request: ApproveClaimRequest): Promise<Result<ApproveClaimResponse>> {
    try {
      const claimId = request.claim_id
      if (!claimId) {
        return Fail('Claim ID is required')
      }

      // 1. Fetch claim from claims.form_i_claim
      const claim = await this.claimRepository.findClaimById(claimId)

      if (!claim) {
        return Fail('Claim not found')
      }

      const approver = request.approved_by || 'ECL_LEGAL_LAWYER'
      const epochSeconds = nowEpoch()
      const plots = claim.form_i_claim_plot || []

      // 2. Heir Scrutiny: Enforce BLRO heir auth check for inherited claims
      if ((claim.ownership_source || '').toUpperCase() === 'INHERITED') {
        const hasHeirDoc = Boolean(
          claim.magistrate_affidavit_doc_id ||
          claim.title_deed_doc_id ||
          request.heir_verified
        )
        if (!hasHeirDoc) {
          return Fail(
            'ERR_HEIR_DOCUMENT_REQUIRED: Cannot clear title for inherited claim: missing legal heir succession certificate or BL&LRO genealogical authorization'
          )
        }
      }

      // 3. Case B: Direct Purchase / Claim-First (no pre-populated share_reg_id)
      const hasPrepopulatedShareReg = Boolean(
        claim.share_reg_id || plots.some((p) => Boolean(p.share_reg_id))
      )

      if (!hasPrepopulatedShareReg && this.materializeClaimUseCase) {
        const matResult = await this.materializeClaimUseCase.execute({
          claim_id: claim.id,
          actor: approver,
        })

        if (matResult.isFailure) {
          return Fail(matResult.error)
        }

        return Ok({
          success: true,
          claim_id: claim.id,
          claim_code: claim.claim_code,
          owner_id: matResult.value.owner_id,
          ecl_approval_status: 'APPROVED',
          bank_account_created: true,
          land_owner_created: true,
        })
      }

      // 4. Resolve PAN, pan_hash, and pan_last4
      let plainPan = ''
      let panHash = ''

      let citizenAcc: any = null
      if (claim.citizen_id) {
        citizenAcc = await this.claimRepository.findAccountByOwnerId(claim.citizen_id)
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
        const matchAcc = await this.claimRepository.findAccountByOwnerId(panHash)
        if (matchAcc?.pan_hash && matchAcc.pan_hash.length === 64) {
          panHash = matchAcc.pan_hash
          if (!citizenAcc) citizenAcc = matchAcc
        }
      }

      // Ensure valid 64-character panHash for database constraints
      if (!panHash) {
        panHash = IdentityCryptoService.hashPAN(claim.id)!
      } else if (panHash.length !== 64) {
        panHash = IdentityCryptoService.hashPAN(panHash)!


      }

      const panLast4 = plainPan && plainPan.length >= 4
        ? plainPan.slice(-4).toUpperCase()
        : (panHash.length >= 4 ? panHash.slice(-4).toUpperCase() : 'XXXX')

      // 5. Execute Atomic Title Scrutiny Transition in Transaction
      const execResult = await this.transactionManager.runInTransaction(async (tx) => {
        // Resolve primary share register entry
        let primaryShareRegId = claim.share_reg_id || plots.find((p) => p.share_reg_id)?.share_reg_id || ''
        let shareReg: any = null

        if (primaryShareRegId) {
          shareReg = await tx.share_register.findUnique({
            where: { share_reg_id: primaryShareRegId },
          })
        }

        if (!shareReg) {
          shareReg = await tx.share_register.findFirst({
            where: { claim_id: claim.id },
          })
          if (shareReg) primaryShareRegId = shareReg.share_reg_id
        }

        const isInherited = (claim.ownership_source || '').toUpperCase() === 'INHERITED'
        let resolvedOwnerId = ''

        if (isInherited) {
          // For INHERITED claims:
          // The claimant is a legal heir claiming the estate of a deceased ancestor.
          // The ancestor's row in master.land_owner (shareReg?.owner_id) must remain intact and NEVER be overwritten.
          // Resolve or create master.land_owner for the legal heir by pan_hash.
          let ownerRecord = await tx.land_owner.findFirst({
            where: { pan_hash: panHash },
          })

          if (!ownerRecord) {
            const newOwnerId = randomUUID()
            const ownerCode = `LO-${panLast4}-${newOwnerId.slice(0, 8).toUpperCase()}`
            const createdRecord = await tx.land_owner.create({
              data: {
                owner_id: newOwnerId,
                pan_hash: panHash,
                pan_last4: panLast4,
                full_name: claim.claimant_name || 'Land Owner',
                owner_type: 'PERSON',
                owner_code: ownerCode,
                nationality: claim.nationality || 'Indian',
                entry_by: approver,
                entry_ts: epochSeconds,
              },
            })
            ownerRecord = createdRecord || { owner_id: newOwnerId }
          }
          resolvedOwnerId = ownerRecord.owner_id
        } else {
          // For RECORDED_OWNER claims: First-write-wins PAN backfill on master.land_owner
          resolvedOwnerId = claim.owner_id || shareReg?.owner_id || ''

          if (shareReg?.owner_id) {
            const recordedOwner = await tx.land_owner.findUnique({
              where: { owner_id: shareReg.owner_id },
            })

            if (recordedOwner) {
              // Guard against PAN collisions on verified land owners
              if (recordedOwner.pan_hash && recordedOwner.pan_hash !== panHash) {
                throw new Error(
                  `ERR_IDENTITY_CONFLICT: Identity Conflict: Recorded owner (${recordedOwner.owner_id}) already bound to verified PAN ending in ` +
                  `${recordedOwner.pan_last4 || recordedOwner.pan_hash.slice(-4)}. Cannot overwrite with claimant PAN ending in ${panLast4}.`
                )
              }

              // Atomic backfill on existing recorded owner
              await tx.land_owner.update({
                where: { owner_id: recordedOwner.owner_id },
                data: {
                  pan_hash: panHash,
                  pan_last4: panLast4,
                  full_name: (!recordedOwner.full_name || recordedOwner.full_name === 'Land Owner')
                    ? (claim.claimant_name || recordedOwner.full_name)
                    : recordedOwner.full_name,
                  nationality: claim.nationality || recordedOwner.nationality || 'Indian',
                  religion: claim.religion ?? recordedOwner.religion,
                  caste_category: claim.caste_category ?? recordedOwner.caste_category,
                  occupation: claim.occupation ?? recordedOwner.occupation,
                  present_address: claim.present_address ?? recordedOwner.present_address,
                  permanent_address: claim.permanent_address ?? recordedOwner.permanent_address,
                  pincode: claim.pincode ?? recordedOwner.pincode,
                  updt_by: approver,
                  updt_ts: epochSeconds,
                },
              })
              resolvedOwnerId = recordedOwner.owner_id
            }
          }

          if (!resolvedOwnerId) {
            // Find or create land_owner with claimant pan_hash
            let ownerRecord = await tx.land_owner.findFirst({
              where: { pan_hash: panHash },
            })

            if (!ownerRecord) {
              const newOwnerId = randomUUID()
              const ownerCode = `LO-${panLast4}-${newOwnerId.slice(0, 8).toUpperCase()}`
              const createdRecord = await tx.land_owner.create({
                data: {
                  owner_id: newOwnerId,
                  pan_hash: panHash,
                  pan_last4: panLast4,
                  full_name: claim.claimant_name || 'Land Owner',
                  owner_type: 'PERSON',
                  owner_code: ownerCode,
                  nationality: claim.nationality || 'Indian',
                  entry_by: approver,
                  entry_ts: epochSeconds,
                },
              })
              ownerRecord = createdRecord || { owner_id: newOwnerId }
            }
            resolvedOwnerId = ownerRecord.owner_id
          }
        }

        // Update claims.share_register
        if (shareReg) {
          await tx.share_register.update({
            where: { share_reg_id: shareReg.share_reg_id },
            data: {
              pan_hash: panHash,
              owner_id: resolvedOwnerId,
              share_status: 'CLAIMED',
              updt_by: approver,
              updt_ts: epochSeconds,
            },
          })
        }

        // Update citizen.account.owner_id
        if (citizenAcc) {
          await tx.account.update({
            where: { id: citizenAcc.id },
            data: {
              owner_id: resolvedOwnerId,
              updt_ts: epochSeconds,
              updt_by: approver,
            },
          })
        } else if (panHash) {
          await tx.account.updateMany({
            where: { pan_hash: panHash },
            data: {
              owner_id: resolvedOwnerId,
              updt_ts: epochSeconds,
              updt_by: approver,
            },
          })
        }

        // Update claims.form_i_claim to TitleCleared state
        await this.claimRepository.updateClaimApprovalStatus(
          claim.id,
          {
            state: 'TitleCleared',
            ecl_approval_status: 'APPROVED',
            ecl_approved_at: new Date(),
            ecl_approved_by: approver,
            owner_id: resolvedOwnerId,
            ...(primaryShareRegId ? { share_reg_id: primaryShareRegId } : {}),
            updt_ts: new Date(),
            updt_by: approver,
          },
          tx
        )

        // Update claims.form_i_claim_plot title statuses to CLEAR
        for (const p of plots) {
          await tx.form_i_claim_plot.update({
            where: { id: p.id },
            data: {
              title_approval_status: 'CLEAR',
              title_verified_by: approver,
              title_verified_ts: new Date(),
              updt_ts: new Date(),
            },
          })
        }

        // Upsert public.bank_account if provided
        const rawAccNo = (claim.bank_account_number || '').trim()
        if (rawAccNo && claim.bank_ifsc) {
          const maskAcc = rawAccNo.length > 4 ? `XXXX-XXXX-${rawAccNo.slice(-4)}` : `XXXX-${rawAccNo}`
          const encToken = IdentityCryptoService.encrypt(rawAccNo) || rawAccNo
          const accEncBuffer = Buffer.from(encToken, 'utf-8')

          const existingBank = await tx.bank_account.findFirst({
            where: {
              pan_hash: panHash,
              account_number_mask: maskAcc,
            },
          })

          if (!existingBank) {
            await tx.bank_account.create({
              data: {
                pan_hash: panHash,
                pan_last4: panLast4,
                account_number_enc: accEncBuffer,
                account_number_mask: maskAcc,
                account_holder_name: (claim.claimant_name || 'Land Owner').slice(0, 255),
                ifsc_code: claim.bank_ifsc.slice(0, 11),
                bank_name: claim.bank_name || null,
                branch_name: claim.bank_branch || null,
                account_type: 'SAVINGS',
                source: 'CLAIM_VERIFIED',
                is_verified: true,
                verified_ts: epochSeconds,
                verified_by: approver,
              },
            })
          } else {
            await tx.bank_account.update({
              where: { account_id: existingBank.account_id },
              data: {
                is_verified: true,
                verified_ts: epochSeconds,
                verified_by: approver,
                bank_name: claim.bank_name || existingBank.bank_name,
                branch_name: claim.bank_branch || existingBank.branch_name,
              },
            })
          }
        }

        return {
          owner_id: resolvedOwnerId,
          share_reg_id: primaryShareRegId,
        }
      })

      // 6. Publish domain outbox events
      try {
        if (execResult.share_reg_id) {
          await EventBus.publish({
            event_name: 'REGISTER_PAN_LINKED',
            module: 'land-acquisition',
            entity_id: execResult.share_reg_id,
            user_id: approver,
            data: {
              share_reg_id: execResult.share_reg_id,
              owner_id: execResult.owner_id,
              pan_hash: panHash,
              claim_id: claim.id,
            },
          })
        }

        await EventBus.publish({
          event_name: 'CLAIM_APPROVED',
          module: 'land-acquisition',
          entity_id: claim.id,
          user_id: approver,
          data: {
            claim_id: claim.id,
            claim_code: claim.claim_code,
            owner_id: execResult.owner_id,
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
        owner_id: execResult.owner_id,
        ecl_approval_status: 'APPROVED',
        bank_account_created: true,
        land_owner_created: true,
      })
    } catch (error: any) {
      console.error('[ApproveClaimUseCase] Error approving claim:', error)
      return Fail(error.message || 'Failed to approve Form-I claim')
    }
  }
}
