import { IUseCase } from '@/core/interfaces/UseCase.interface'
import { Result, Ok, Fail } from '@/core/result/Result'
import type { ITransactionManager } from '@/core/database/ITransactionManager'
import { IShareRegisterRepository } from '@/modules/land-acquisition/interfaces/IShareRegisterRepository'
import { nowEpoch } from '@/shared/utils/epoch'

export interface LockShareRegisterDTO {
  proposal_id: string
  actor?: string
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

      const result = await this.transactionManager.runInTransaction(async (tx) => {
        const count = await tx.share_register.count({
          where: { proposal_id: proposalId },
        })

        if (count === 0) {
          throw new Error('Cannot lock empty share register. Populate entries first.')
        }

        // Validate that no schedule has registered slice acreage exceeding available_area
        const schedules = await tx.plot_schedule.findMany({
          where: { proposal_id: proposalId, del_ts: null },
          select: { schedule_id: true, available_area: true, plot_no: true },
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
            (sum, s) => sum + (Number(s.khatian_share?.share_acres) || 0),
            0
          )
          const avail = Number(sched.available_area) || 0

          if (registeredAcres > avail + 0.0001) {
            throw new Error(
              `Lock Rejected: Plot ${sched.plot_no} registered slice total (${registeredAcres.toFixed(4)} ac) ` +
              `exceeds available schedule area (${avail.toFixed(4)} ac)`
            )
          }
        }

        const lockedCount = await this.shareRegisterRepo.lockRegister(proposalId, lockedTs, actor, tx)

        return {
          proposal_id: proposalId,
          locked_count: lockedCount,
          locked_ts: lockedTs.toString(),
        }
      })

      return Ok(result)
    } catch (err: any) {
      console.error('[LockShareRegisterUseCase] Error:', err)
      return Fail(err.message || 'Failed to lock share register')
    }
  }
}
