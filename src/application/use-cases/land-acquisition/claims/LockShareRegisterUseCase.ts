import { IUseCase } from '@/core/interfaces/UseCase.interface'
import { Result, Ok, Fail } from '@/core/result/Result'
import type { ITransactionManager } from '@/core/database/ITransactionManager'
import { IShareRegisterRepository } from '@/modules/land-acquisition/interfaces/IShareRegisterRepository'
import { nowEpoch } from '@/shared/utils/epoch'
import { ACQ_MODE_ID, MODULE_CODES } from '@/core/config/module-codes.config'
import { EventBus } from '@/core/notifications/EventBus'
import { randomUUID } from 'crypto'
import { CLAIM_STATES } from '@/core/config/claims.config'

export interface LockShareRegisterDTO {
  proposal_id: string
  actor?: string
  tx?: any
}

export interface LockShareRegisterResult {
  proposal_id: string
  locked_count: number
  locked_ts: string
}

export class LockShareRegisterUseCase implements IUseCase<LockShareRegisterDTO, LockShareRegisterResult> {
  constructor(
    private readonly transactionManager: ITransactionManager,
    private readonly shareRegisterRepo: IShareRegisterRepository
  ) {}

  async execute(dto: LockShareRegisterDTO): Promise<Result<LockShareRegisterResult>> {
    try {
      if (!dto.proposal_id) return Fail('proposal_id is required')

      const proposalId = dto.proposal_id
      const actor = dto.actor || 'system'
      const lockedTs = nowEpoch()

      const runLogic = async (tx: any) => {
        // 1. Fetch proposal to identify acquisition regime
        const proposal = await tx.acq_proposal?.findUnique?.({
          where: { proposal_id: proposalId },
          select: { proposal_id: true, acq_mode_id: true },
        })

        const modeId =
          proposal?.acq_mode_id !== undefined && proposal?.acq_mode_id !== null
            ? Number(proposal.acq_mode_id)
            : ACQ_MODE_ID.CBA

        // 2. Count existing entries
        const count = await tx.share_register.count({
          where: { proposal_id: proposalId },
        })

        // Enforce pre-condition: Mode 1 (CBA) & Mode 2 (RFCTLARR) cannot lock empty register
        if ([ACQ_MODE_ID.CBA, ACQ_MODE_ID.RFCTLARR].includes(modeId as any)) {
          if (count === 0) {
            throw new Error('Cannot lock empty share register. Populate entries first.')
          }
        }

        // Mode 6 (Direct Purchase): Register starts empty; lock allowed even when empty
        // Modes 3, 4, 5 (Govt/Forest/Lease): May be locked after population

        // 3. Mathematical closure check for any registered slices under BR-30
        const schedules = await tx.plot_schedule.findMany({
          where: { proposal_id: proposalId, del_ts: null },
          select: {
            schedule_id: true,
            available_area: true,
            plot_no: true,
            total_ror_area: true,
            previously_purchased_area: true,
          },
        })

        for (const sched of schedules) {
          const shares = await tx.share_register.findMany({
            where: {
              proposal_id: proposalId,
              schedule_id: sched.schedule_id,
            },
            include: {
              khatian_share: { select: { share_acres: true } },
            },
          })

          const registeredAcres = shares.reduce(
            (sum: number, s: any) => sum + (Number(s.khatian_share?.share_acres) || 0),
            0
          )
          const totalRor = Number(sched.total_ror_area || 0)
          const prevPurchased = Number(sched.previously_purchased_area || 0)
          const avail =
            sched.available_area !== null && sched.available_area !== undefined
              ? Number(sched.available_area)
              : totalRor - prevPurchased

          if (registeredAcres > avail + 0.0001) {
            throw new Error(
              `Lock Rejected: Plot ${sched.plot_no} registered slice total (${registeredAcres.toFixed(4)} ac) ` +
              `exceeds available schedule area (${avail.toFixed(4)} ac)`
            )
          }
        }

        // 4. Multi-regime transitions:
        // Modes 3, 4, 5 (Govt, Lease, Forest): Auto-claim reaction (source = 'SYSTEM', state = 'PaymentEligible')
        if ([ACQ_MODE_ID.GOVT_TRANSFER, ACQ_MODE_ID.LEASE_GOVT, ACQ_MODE_ID.FOREST_DIVERSION].includes(modeId as any)) {
          const deptShares = await tx.share_register.findMany({
            where: {
              proposal_id: proposalId,
              owner_type: 'GOVT_DEPARTMENT',
            },
          })

          for (const ds of deptShares) {
            let claimId = ds.claim_id
            if (!claimId) {
              const claimUuid = randomUUID()
              const claimCode = `CLM-SYS-${randomUUID().slice(0, 8).toUpperCase()}`
              if (tx.form_i_claim?.create) {
                const createdClaim = await tx.form_i_claim.create({
                  data: {
                    id: claimUuid,
                    claim_code: claimCode,
                    state: CLAIM_STATES.PAYMENT_ELIGIBLE,
                    ownership_source: 'GOVT_ORDER',
                    payee_type: 'GOVT_DEPARTMENT',
                    claimant_name: ds.dept_name || 'Government Department',
                    proposal_id: proposalId,
                    share_reg_id: ds.share_reg_id,
                    entry_by: 'system',
                  },
                })
                claimId = createdClaim.id
              } else {
                claimId = claimUuid
              }
            } else if (tx.form_i_claim?.update) {
              await tx.form_i_claim.update({
                where: { id: claimId },
                data: {
                  state: CLAIM_STATES.PAYMENT_ELIGIBLE,
                  updt_by: 'system',
                },
              })
            }

            // Update share_register
            if (tx.share_register?.update) {
              await tx.share_register.update({
                where: { share_reg_id: ds.share_reg_id },
                data: {
                  share_status: 'AUTO_CLAIMED',
                  claim_id: claimId,
                  claim_source: 'SYSTEM',
                  updt_by: actor,
                },
              })
            }

            // Emit domain event CLAIM_AUTO_CLAIMED_FOR_GOVT
            await EventBus.publish(
              {
                event_name: 'CLAIM_AUTO_CLAIMED_FOR_GOVT',
                module: MODULE_CODES.FORM_I_CLAIM,
                entity_id: ds.share_reg_id,
                user_id: String(actor),
                data: {
                  proposal_id: proposalId,
                  share_reg_id: ds.share_reg_id,
                  claim_id: claimId,
                  dept_code: ds.dept_code,
                  owner_type: ds.owner_type,
                  share_status: 'AUTO_CLAIMED',
                  state: CLAIM_STATES.PAYMENT_ELIGIBLE,
                  source: 'SYSTEM',
                  actor,
                },
              },
              tx
            )
          }
        }

        // 5. Stamp register_locked_ts = nowEpoch() on claims.share_register
        const lockedCount = await this.shareRegisterRepo.lockRegister(proposalId, lockedTs, actor, tx)

        return {
          proposal_id: proposalId,
          locked_count: lockedCount,
          locked_ts: lockedTs.toString(),
        }
      }

      const result = dto.tx
        ? await runLogic(dto.tx)
        : await this.transactionManager.runInTransaction(runLogic)

      return Ok(result)
    } catch (err: any) {
      console.error('[LockShareRegisterUseCase] Error:', err)
      return Fail(err.message || 'Failed to lock share register')
    }
  }
}
