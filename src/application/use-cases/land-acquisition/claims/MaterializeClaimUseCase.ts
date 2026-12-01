import { IUseCase } from '@/core/interfaces/UseCase.interface'
import { Result, Ok, Fail } from '@/core/result/Result'
import type { ITransactionManager } from '@/core/database/ITransactionManager'
import { IKhatianRepository } from '@/modules/land-acquisition/interfaces/IKhatianRepository'
import { IKhatianPlotRepository } from '@/modules/land-acquisition/interfaces/IKhatianPlotRepository'
import { IKhatianShareRepository } from '@/modules/land-acquisition/interfaces/IKhatianShareRepository'
import { IShareRegisterRepository } from '@/modules/land-acquisition/interfaces/IShareRegisterRepository'
import { EventBus } from '@/core/notifications/EventBus'
import { nowEpoch } from '@/shared/utils/epoch'
import { getPlotTypeCode, extractCleanPlotNumber, resolveCompositePlotId } from '@/shared/utils/plot.utils'
import { randomUUID } from 'crypto'
import { isClaimUnverified } from '@/shared/utils/claim.utils'
import { CLAIM_STATES } from '@/core/config/claims.config'

export interface MaterializeClaimDTO {
  claim_id: string
  actor: string
}

export interface MaterializeClaimResult {
  claim_id: string
  share_reg_id: string
  khatian_share_id: string
  owner_id: string
  plot_id: string
}

export class MaterializeClaimUseCase implements IUseCase<MaterializeClaimDTO, MaterializeClaimResult> {
  constructor(
    private readonly transactionManager: ITransactionManager,
    private readonly khatianRepo: IKhatianRepository,
    private readonly khatianPlotRepo: IKhatianPlotRepository,
    private readonly khatianShareRepo: IKhatianShareRepository,
    private readonly shareRegisterRepo: IShareRegisterRepository
  ) {}

  async execute(dto: MaterializeClaimDTO): Promise<Result<MaterializeClaimResult>> {
    try {
      if (!dto.claim_id) return Fail('claim_id is required')

      const claimId = dto.claim_id
      const actor = dto.actor || 'system'
      const epoch = nowEpoch()

      const result = await this.transactionManager.runInTransaction(async (tx) => {
        // 1. Fetch claim
        const claim = await tx.form_i_claim.findUnique({
          where: { id: claimId },
          include: { form_i_claim_plot: true },
        })

        if (!claim) {
          throw new Error(`Claim ${claimId} not found`)
        }

        // Hard stop: an UNVERIFIED claim (claimant absent from the share register) must
        // never materialise register rows from the citizen's own declaration.
        if (isClaimUnverified((claim as any).match_status)) {
          throw new Error(
            'claims.adjudication_required: This claim is UNVERIFIED. Link an existing register slice through adjudication; the register is never fabricated from a citizen claim.'
          )
        }

        const plots = claim.form_i_claim_plot || []
        if (plots.length === 0) {
          throw new Error(`Claim ${claimId} has no declared plots`)
        }

        const claimantPanHash = claim.citizen_id_hash
        if (!claimantPanHash) {
          throw new Error(`Claim ${claimId} lacks verified citizen identity pan_hash`)
        }
        const claimantPanLast4 = claimantPanHash.slice(-4).toUpperCase()

        let primaryShareRegId = ''
        let primaryShareId = ''
        let primaryOwnerId = ''
        let primaryPlotId = ''

        for (const p of plots) {
          const rawPlotNo = String(p.plot_no || '0').trim()
          const khatianNo = String(p.khatian_no || '1').trim()
          const khatianTypeCode = getPlotTypeCode(p.khatian_type) || '1'
          const deedArea = Number(p.own_share_acres) || 0

          // Resolve Mouza LGD
          let mouzaLgd = BigInt(0)
          if (claim.village_lgd) mouzaLgd = BigInt(String(claim.village_lgd))
          if (claim.district_lgd && mouzaLgd === BigInt(0)) mouzaLgd = BigInt(String(claim.district_lgd))
          if (mouzaLgd === BigInt(0)) mouzaLgd = BigInt(1)

          const cleanPlotNumber = extractCleanPlotNumber(rawPlotNo, undefined, mouzaLgd, khatianTypeCode) || rawPlotNo
          const compositePlotId = resolveCompositePlotId({
            rawPlotNo,
            mouzaLgd,
            plotTy: khatianTypeCode,
            plotNumber: cleanPlotNumber,
          })

          // 1. master.land_plot get-or-create
          let landPlot = await tx.land_plot.findFirst({
            where: {
              OR: [
                { plot_id: compositePlotId },
                {
                  mouza_lgd: mouzaLgd,
                  plot_number: cleanPlotNumber,
                  plot_ty: khatianTypeCode,
                },
                {
                  mouza_lgd: mouzaLgd,
                  plot_number: rawPlotNo,
                },
              ],
            },
          })

          if (!landPlot) {
            landPlot = await tx.land_plot.create({
              data: {
                plot_id: compositePlotId,
                mouza_lgd: mouzaLgd,
                plot_number: cleanPlotNumber,
                plot_ty: khatianTypeCode,
                bata_no: '',
                total_ror_area: deedArea,
                entry_by: actor,
                entry_ts: epoch,
              },
            })
          }

          const plotId = landPlot.plot_id
          primaryPlotId = plotId.toString()

          // 2. master.khatian get-or-create
          const khatian = await this.khatianRepo.getOrCreate({
            mouzaLgd: landPlot.mouza_lgd,
            khatianNo,
            khatianType: khatianTypeCode,
            actor,
          }, tx)

          // 3. master.khatian_plot get-or-create
          const khatianPlot = await this.khatianPlotRepo.getOrCreate({
            khatianId: khatian.khatian_id,
            plotId,
            plotShareAcres: deedArea,
            actor,
          }, tx)

          // 4. master.land_owner get-or-create (born with claimant PAN immediately)
          let landOwner = await tx.land_owner.findFirst({
            where: { pan_hash: claimantPanHash },
          })

          if (!landOwner) {
            const newOwnerId = randomUUID()
            landOwner = await tx.land_owner.create({
              data: {
                owner_id: newOwnerId,
                pan_hash: claimantPanHash,
                pan_last4: claimantPanLast4,
                full_name: claim.claimant_name || 'Verified Land Owner',
                owner_type: 'PERSON',
                village_lgd: landPlot.mouza_lgd,
                nationality: claim.nationality || 'Indian',
                entry_by: actor,
                entry_ts: epoch,
              },
            })
          }
          primaryOwnerId = landOwner.owner_id

          // 5. master.khatian_share get-or-create
          let share: any = await tx.khatian_share.findFirst({
            where: {
              khatian_plot_id: khatianPlot.khatian_plot_id,
              owner_id: landOwner.owner_id,
              status: 'ACTIVE',
            },
          })

          if (!share) {
            share = await this.khatianShareRepo.create({
              khatianId: khatian.khatian_id,
              khatianPlotId: khatianPlot.khatian_plot_id,
              ownerId: landOwner.owner_id,
              shareAcres: deedArea,
              status: 'ACTIVE',
              actor,
            }, tx)
          }
          primaryShareId = share.share_id

          // 6. claims.share_register born CLAIMED
          const newShareRegId = `SRG-D${randomUUID().slice(0, 7).toUpperCase()}`
          primaryShareRegId = newShareRegId

          const schedId = p.plot_schedule_id ? BigInt(p.plot_schedule_id) : BigInt(0)
          const acqMode = claim.acq_mode_id ?? BigInt(6) // Direct Purchase default
          const isDirectPurchase = Number(acqMode) === 6

          await this.shareRegisterRepo.create({
            shareRegId: newShareRegId,
            proposalId: claim.proposal_id || randomUUID(),
            scheduleId: schedId,
            acqModeId: acqMode,
            plotId,
            khatianId: isDirectPurchase ? null : khatian.khatian_id,
            khatianShareId: share.share_id,
            ownerId: landOwner.owner_id,
            ownerType: 'CITIZEN',
            shareStatus: 'CLAIMED',
            panHash: claimantPanHash,
            claimId: claim.id,
            claimSource: 'CITIZEN',
            actor,
          }, tx)

          // 7. Update form_i_claim_plot title status
          await tx.form_i_claim_plot.update({
            where: { id: p.id },
            data: {
              share_reg_id: newShareRegId,
              khatian_id: isDirectPurchase ? null : khatian.khatian_id,
              plot_id: plotId,
              title_approval_status: 'CLEAR',
              title_verified_by: actor,
              title_verified_ts: new Date(),
              updt_ts: new Date(),
            },
          })
        }

        // 8. Retro-attach claim
        await tx.form_i_claim.update({
          where: { id: claim.id },
          data: {
            share_reg_id: primaryShareRegId,
            owner_id: primaryOwnerId,
            state: CLAIM_STATES.TITLE_CLEARED,
            match_status: 'MATCH',
            match_score: 1.0000,
            ecl_approval_status: 'CLEAR',
            updt_ts: new Date(),
            updt_by: actor,
          },
        })

        // 9. Link citizen.account.owner_id if citizen_id present
        if (claim.citizen_id) {
          await tx.account.update({
            where: { id: claim.citizen_id },
            data: {
              owner_id: primaryOwnerId,
              updt_ts: epoch,
              updt_by: actor,
            },
          })
        }

        return {
          claim_id: claimId,
          share_reg_id: primaryShareRegId,
          khatian_share_id: primaryShareId,
          owner_id: primaryOwnerId,
          plot_id: primaryPlotId,
        }
      })

      // Publish outbox event
      try {
        await EventBus.publish({
          event_name: 'SHARE_REGISTER_MATERIALIZED',
          module: 'land-acquisition',
          entity_id: claimId,
          user_id: actor,
          data: {
            claim_id: claimId,
            share_reg_id: result.share_reg_id,
            slice_id: result.khatian_share_id,
            owner_id: result.owner_id,
          },
        })
      } catch (e) {
        console.warn('[MaterializeClaimUseCase] EventBus publish warning:', e)
      }

      return Ok(result)
    } catch (err: any) {
      console.error('[MaterializeClaimUseCase] Error:', err)
      return Fail(err.message || 'Failed to materialize claim')
    }
  }
}
