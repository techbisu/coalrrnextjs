import { IUseCase } from '@/core/interfaces/UseCase.interface'
import { Result, Ok, Fail } from '@/core/result/Result'
import type { ITransactionManager } from '@/core/database/ITransactionManager'
import { IShareRegisterRepository } from '@/modules/land-acquisition/interfaces/IShareRegisterRepository'
import { IKhatianPlotRepository } from '@/modules/land-acquisition/interfaces/IKhatianPlotRepository'
import { extractCleanPlotNumber, resolveCompositePlotId } from '@/shared/utils/plot.utils'
import { randomUUID } from 'crypto'

export interface PopulateShareRegisterDTO {
  proposal_id: string
  actor?: string
}

export interface PopulateShareRegisterResult {
  proposal_id: string
  created_count: number
  total_entries: number
}

export class PopulateShareRegisterUseCase implements IUseCase<PopulateShareRegisterDTO, PopulateShareRegisterResult> {
  constructor(
    private readonly transactionManager: ITransactionManager,
    private readonly shareRegisterRepo: IShareRegisterRepository,
    private readonly khatianPlotRepo: IKhatianPlotRepository
  ) {}

  async execute(dto: PopulateShareRegisterDTO): Promise<Result<PopulateShareRegisterResult>> {
    try {
      if (!dto.proposal_id) return Fail('proposal_id is required')

      const proposalId = dto.proposal_id
      const actor = dto.actor || 'system'

      const result = await this.transactionManager.runInTransaction(async (tx) => {
        // 1. Fetch proposal
        const proposal = await tx.acq_proposal.findUnique({
          where: { proposal_id: proposalId },
          select: { proposal_id: true, acq_mode_id: true },
        })

        if (!proposal) {
          throw new Error(`Proposal ${proposalId} not found`)
        }

        // 2. Fetch plot schedules (excluding Annexure B per BR-9 Golden Invariant)
        const schedules = await tx.plot_schedule.findMany({
          where: {
            proposal_id: proposalId,
            del_ts: null,
            NOT: { annexure_state: 'B' },
          },
        })

        if (schedules.length === 0) {
          throw new Error('No plot schedules found for this proposal')
        }

        let createdCount = 0

        for (const sched of schedules) {
          let resolvedPlotId = sched.plot_id

          // If sched.plot_id is null, resolve via master.land_plot by composite id or clean plot_no
          if (!resolvedPlotId && sched.mouza_lgd && sched.plot_no) {
            const cleanNo = extractCleanPlotNumber(sched.plot_no, undefined, sched.mouza_lgd) || sched.plot_no
            const compId = resolveCompositePlotId({ rawPlotNo: sched.plot_no, mouzaLgd: sched.mouza_lgd })
            const lp = await tx.land_plot.findFirst({
              where: {
                OR: [
                  { plot_id: compId },
                  { mouza_lgd: sched.mouza_lgd, plot_number: cleanNo },
                  { mouza_lgd: sched.mouza_lgd, plot_number: sched.plot_no },
                ],
              },
              select: { plot_id: true },
            })
            if (lp) resolvedPlotId = lp.plot_id
          }

          if (resolvedPlotId) {
            // Find khatian_plots and khatian_shares for this plot
            const khatianPlots = await tx.khatian_plot.findMany({
              where: { plot_id: resolvedPlotId },
              include: {
                khatian: true,
                khatian_share: {
                  where: { status: 'ACTIVE' },
                  include: {
                    land_owner: true,
                  },
                },
              },
            })

            let hasShares = false
            for (const kp of khatianPlots) {
              for (const share of kp.khatian_share) {
                hasShares = true
                const existing = await tx.share_register.findFirst({
                  where: {
                    proposal_id: proposalId,
                    share_id: share.share_id,
                  },
                })

                const isDept =
                  share.land_owner?.owner_type === 'DEPARTMENT' ||
                  Boolean(share.land_owner?.owner_code?.startsWith('DEPT')) ||
                  Boolean(share.land_owner?.full_name?.toLowerCase().includes('government')) ||
                  Boolean(share.land_owner?.full_name?.toLowerCase().includes('department'))

                const ownerType = isDept ? 'GOVT_DEPARTMENT' : 'CITIZEN'
                const shareStatus = isDept ? 'AUTO_CLAIMED' : 'UNCLAIMED'
                const deptCode = isDept ? (share.land_owner?.owner_code || 'REV_DEPT') : null
                const deptName = isDept ? (share.land_owner?.full_name || 'Government Department') : null

                if (!existing) {
                  await this.shareRegisterRepo.create({
                    shareRegId: `SRG-${randomUUID().slice(0, 8).toUpperCase()}`,
                    proposalId,
                    scheduleId: sched.schedule_id,
                    acqModeId: proposal.acq_mode_id,
                    plotId: resolvedPlotId,
                    khatianId: kp.khatian_id,
                    khatianShareId: share.share_id,
                    ownerId: share.owner_id,
                    ownerType,
                    deptCode,
                    deptName,
                    shareStatus,
                    panHash: null,
                    actor,
                  }, tx)
                  createdCount++
                }
              }
            }

            if (!hasShares) {
              // Create default unclaimed row for schedule pending RoR transcription
              const existingSched = await tx.share_register.findFirst({
                where: {
                  proposal_id: proposalId,
                  schedule_id: sched.schedule_id,
                },
              })
              if (!existingSched) {
                await this.shareRegisterRepo.create({
                  shareRegId: `SRG-${randomUUID().slice(0, 8).toUpperCase()}`,
                  proposalId,
                  scheduleId: sched.schedule_id,
                  acqModeId: proposal.acq_mode_id,
                  plotId: resolvedPlotId,
                  ownerType: 'CITIZEN',
                  shareStatus: 'UNCLAIMED',
                  actor,
                }, tx)
                createdCount++
              }
            }
          }
        }

        const totalEntries = await tx.share_register.count({
          where: { proposal_id: proposalId },
        })

        return {
          proposal_id: proposalId,
          created_count: createdCount,
          total_entries: totalEntries,
        }
      })

      return Ok(result)
    } catch (err: any) {
      console.error('[PopulateShareRegisterUseCase] Error:', err)
      return Fail(err.message || 'Failed to populate share register')
    }
  }
}
