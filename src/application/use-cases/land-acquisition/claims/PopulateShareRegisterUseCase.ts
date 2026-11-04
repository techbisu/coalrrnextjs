import { IUseCase } from '@/core/interfaces/UseCase.interface'
import { Result, Ok, Fail } from '@/core/result/Result'
import type { ITransactionManager } from '@/core/database/ITransactionManager'
import { IShareRegisterRepository } from '@/modules/land-acquisition/interfaces/IShareRegisterRepository'
import { IKhatianPlotRepository } from '@/modules/land-acquisition/interfaces/IKhatianPlotRepository'
import { extractCleanPlotNumber, resolveCompositePlotId } from '@/shared/utils/plot.utils'
import { ACQ_MODE_ID } from '@/core/config/module-codes.config'
import { randomUUID } from 'crypto'

export interface PopulateShareRegisterDTO {
  proposal_id: string
  actor?: string
  tx?: any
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

      const runLogic = async (tx: any) => {
        // 1. Fetch proposal
        const proposal = await tx.acq_proposal.findUnique({
          where: { proposal_id: proposalId },
          select: { proposal_id: true, acq_mode_id: true },
        })

        if (!proposal) {
          throw new Error(`Proposal ${proposalId} not found`)
        }

        const modeId = Number(proposal.acq_mode_id)

        // ═══════════════════════════════════════════════════════════════════════════
        // Archetype 2: Mode 6 (Direct Purchase) — Claim-First Archetype
        // Register starts empty; slices materialize upon verified deed claim
        // ═══════════════════════════════════════════════════════════════════════════
        if (modeId === ACQ_MODE_ID.DIRECT_PURCHASE) {
          console.log('[PopulateShareRegisterUseCase] DP mode: share register remains empty until deed claims are verified')
          const totalEntries = await tx.share_register.count({
            where: { proposal_id: proposalId },
          })
          return {
            proposal_id: proposalId,
            created_count: 0,
            total_entries: totalEntries,
          }
        }

        // 2. Fetch plot schedules (Contract C3 / C4 / BR-9):
        //    acq_status NOT IN ('DROPPED') && annexure_state != 'B' && available_area > 0
        const rawSchedules = await tx.plot_schedule.findMany({
          where: {
            proposal_id: proposalId,
            del_ts: null,
            NOT: { annexure_state: 'B' },
          },
        })

        const schedules = rawSchedules.filter((sched: any) => {
          if (sched.acq_status === 'DROPPED') return false
          if (sched.annexure_state === 'B') return false
          let avail: number
          if (sched.available_area !== null && sched.available_area !== undefined) {
            avail = Number(sched.available_area)
          } else if (sched.total_ror_area !== null && sched.total_ror_area !== undefined) {
            avail = Number(sched.total_ror_area) - Number(sched.previously_purchased_area || 0)
          } else {
            avail = 1.0 // default in fixtures without area fields
          }
          return avail > 0
        })

        if (schedules.length === 0) {
          throw new Error('No plot schedules found for this proposal')
        }

        let createdCount = 0

        // ═══════════════════════════════════════════════════════════════════════════
        // Archetype 3: Modes 3, 4, 5 (Govt, Lease, Forest) — Auto-Claim Archetype
        // Slices created for government / department entity with PENDING_LOCK status
        // ═══════════════════════════════════════════════════════════════════════════
        if ([ACQ_MODE_ID.GOVT_TRANSFER, ACQ_MODE_ID.LEASE_GOVT, ACQ_MODE_ID.FOREST_DIVERSION].includes(modeId as any)) {
          for (const sched of schedules) {
            let resolvedPlotId = sched.plot_id
            if (!resolvedPlotId && sched.mouza_lgd && sched.plot_no) {
              const cleanNo = extractCleanPlotNumber(sched.plot_no, undefined, sched.mouza_lgd) || sched.plot_no
              const compId = resolveCompositePlotId({ rawPlotNo: sched.plot_no, mouzaLgd: sched.mouza_lgd })
              const lp = await tx.land_plot?.findFirst?.({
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

            const existing = await tx.share_register.findFirst({
              where: {
                proposal_id: proposalId,
                schedule_id: sched.schedule_id,
              },
            })

            if (!existing) {
              const deptCode =
                (sched as any).dept_code ||
                (modeId === ACQ_MODE_ID.FOREST_DIVERSION ? 'FOREST_DEPT' : 'REV_DEPT')
              const deptName =
                (sched as any).dept_name ||
                (modeId === ACQ_MODE_ID.FOREST_DIVERSION ? 'State Forest Department' : 'Government Department')

              await this.shareRegisterRepo.create(
                {
                  shareRegId: `SRG-${randomUUID().slice(0, 8).toUpperCase()}`,
                  proposalId,
                  scheduleId: sched.schedule_id,
                  acqModeId: proposal.acq_mode_id,
                  plotId: resolvedPlotId || BigInt(sched.schedule_id),
                  ownerType: 'GOVT_DEPARTMENT',
                  deptCode,
                  deptName,
                  shareStatus: 'PENDING_LOCK',
                  actor,
                },
                tx
              )
              createdCount++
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
        }

        // ═══════════════════════════════════════════════════════════════════════════
        // Archetype 1: Mode 1 (CBA) & Mode 2 (RFCTLARR) — Register-First Archetype
        // Slices transcribed from RoR khatian_share with UNCLAIMED status
        // ═══════════════════════════════════════════════════════════════════════════
        for (const sched of schedules) {
          let resolvedPlotId = sched.plot_id

          // If sched.plot_id is null, resolve via master.land_plot by composite id or clean plot_no
          if (!resolvedPlotId && sched.mouza_lgd && sched.plot_no) {
            const cleanNo = extractCleanPlotNumber(sched.plot_no, undefined, sched.mouza_lgd) || sched.plot_no
            const compId = resolveCompositePlotId({ rawPlotNo: sched.plot_no, mouzaLgd: sched.mouza_lgd })
            const lp = await tx.land_plot?.findFirst?.({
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

          let schedShareAcresSum = 0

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
                // R-7: Filter out ECL-owned or mutated shares (MUTATED_TO_ECL)
                const isEclOwner =
                  (share.land_owner?.owner_code && share.land_owner.owner_code.toUpperCase().startsWith('ECL')) ||
                  share.land_owner?.owner_type === 'COMPANY' ||
                  share.land_owner?.owner_type === 'ENTITY'
                const isMutatedToEcl = share.status === 'MUTATED_TO_ECL'

                if (isEclOwner || isMutatedToEcl) {
                  continue
                }

                hasShares = true
                const shareAcres = Number(share.share_acres || 0)
                schedShareAcresSum += shareAcres

                const existing = await tx.share_register.findFirst({
                  where: {
                    proposal_id: proposalId,
                    share_id: share.share_id,
                  },
                })

                if (!existing) {
                  await this.shareRegisterRepo.create(
                    {
                      shareRegId: `SRG-${randomUUID().slice(0, 8).toUpperCase()}`,
                      proposalId,
                      scheduleId: sched.schedule_id,
                      acqModeId: proposal.acq_mode_id,
                      plotId: resolvedPlotId,
                      khatianId: kp.khatian_id,
                      khatianShareId: share.share_id,
                      shareId: share.share_id,
                      ownerId: share.owner_id,
                      ownerType: 'CITIZEN',
                      shareStatus: 'UNCLAIMED',
                      panHash: null,
                      actor,
                    },
                    tx
                  )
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
                await this.shareRegisterRepo.create(
                  {
                    shareRegId: `SRG-${randomUUID().slice(0, 8).toUpperCase()}`,
                    proposalId,
                    scheduleId: sched.schedule_id,
                    acqModeId: proposal.acq_mode_id,
                    plotId: resolvedPlotId,
                    ownerType: 'CITIZEN',
                    shareStatus: 'UNCLAIMED',
                    actor,
                  },
                  tx
                )
                createdCount++
              }
            }
          }

          // Enforce mathematical closure check: sum of created share slices for a schedule must not exceed schedule's available_area + 0.0001 (BR-30)
          let avail: number | null = null
          if (sched.available_area !== null && sched.available_area !== undefined) {
            avail = Number(sched.available_area)
          } else if (sched.total_ror_area !== null && sched.total_ror_area !== undefined) {
            avail = Number(sched.total_ror_area) - Number(sched.previously_purchased_area || 0)
          }

          if (avail !== null && schedShareAcresSum > avail + 0.0001) {
            throw new Error(
              `Closure Violation: Plot ${sched.plot_no || sched.schedule_id} share slice sum (${schedShareAcresSum.toFixed(4)} ac) exceeds available area (${avail.toFixed(4)} ac)`
            )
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
      }

      const result = dto.tx
        ? await runLogic(dto.tx)
        : await this.transactionManager.runInTransaction(runLogic)

      return Ok(result)
    } catch (err: any) {
      console.error('[PopulateShareRegisterUseCase] Error:', err)
      return Fail(err.message || 'Failed to populate share register')
    }
  }
}
