import { IUseCase } from '@/core/interfaces/UseCase.interface'
import { Result, Ok, Fail } from '@/core/result/Result'
import type { ITransactionManager } from '@/core/database/ITransactionManager'
import { IKhatianRepository } from '@/modules/land-acquisition/interfaces/IKhatianRepository'
import { IKhatianPlotRepository } from '@/modules/land-acquisition/interfaces/IKhatianPlotRepository'
import { IKhatianShareRepository } from '@/modules/land-acquisition/interfaces/IKhatianShareRepository'
import { nowEpoch } from '@/shared/utils/epoch'
import { getPlotTypeCode, extractCleanPlotNumber, resolveCompositePlotId } from '@/shared/utils/plot.utils'
import { randomUUID } from 'crypto'

export interface RorOwnerEntry {
  full_name: string
  father_name?: string
  share_acres: number
}

export interface RorPlotKhatianEntry {
  khatian_no: string
  khatian_type?: string
  plot_share_acres: number
  owners: RorOwnerEntry[]
}

export interface RorPlotEntry {
  plot_no: string
  plot_ty?: string
  total_ror_area: number
  khatians: RorPlotKhatianEntry[]
}

export interface ImportRorScheduleDTO {
  mouza_lgd: number | bigint
  plots: RorPlotEntry[]
  actor: string
}

export interface ImportRorScheduleResult {
  mouza_lgd: string
  plots_count: number
  khatians_count: number
  shares_count: number
  total_area: number
}

export class ImportRorScheduleUseCase implements IUseCase<ImportRorScheduleDTO, ImportRorScheduleResult> {
  constructor(
    private readonly transactionManager: ITransactionManager,
    private readonly khatianRepo: IKhatianRepository,
    private readonly khatianPlotRepo: IKhatianPlotRepository,
    private readonly khatianShareRepo: IKhatianShareRepository
  ) {}

  async execute(dto: ImportRorScheduleDTO): Promise<Result<ImportRorScheduleResult>> {
    try {
      if (!dto.mouza_lgd) return Fail('mouza_lgd is required')
      if (!dto.plots || dto.plots.length === 0) return Fail('At least one plot is required for RoR import')

      const mouzaLgd = BigInt(String(dto.mouza_lgd))
      const actor = dto.actor || 'system'
      const epoch = nowEpoch()

      // ── STEP 1: CLOSURE CHECKS (BR-21) ── Fail loud before any DB mutation
      let totalMouzaArea = 0
      for (const plot of dto.plots) {
        const plotNo = String(plot.plot_no).trim()
        const totalRorArea = Number(plot.total_ror_area) || 0
        if (totalRorArea <= 0) {
          return Fail(`Plot ${plotNo} total_ror_area must be positive (received: ${totalRorArea})`)
        }

        totalMouzaArea += totalRorArea
        let plotShareSum = 0

        for (const khat of plot.khatians) {
          const khatianNo = String(khat.khatian_no).trim()
          const plotExtent = Number(khat.plot_share_acres) || 0
          if (plotExtent <= 0) {
            return Fail(`Khatian ${khatianNo} on plot ${plotNo} plot_share_acres must be positive`)
          }

          let khatianOwnerSum = 0
          for (const owner of khat.owners) {
            const ownerAcres = Number(owner.share_acres) || 0
            if (ownerAcres <= 0) {
              return Fail(`Owner ${owner.full_name} under khatian ${khatianNo} plot ${plotNo} share_acres must be positive`)
            }
            khatianOwnerSum += ownerAcres
          }

          // Per-khatian extent closure check
          const khatianDiff = Math.abs(khatianOwnerSum - plotExtent)
          if (khatianDiff > 0.0001) {
            return Fail(
              `RoR Closure Error: Khatian ${khatianNo} on Plot ${plotNo} sum of owner shares (${khatianOwnerSum.toFixed(4)} ac) ` +
              `does not match khatian plot extent (${plotExtent.toFixed(4)} ac)`
            )
          }

          plotShareSum += plotExtent
        }

        // Per-plot closure check
        const plotDiff = Math.abs(plotShareSum - totalRorArea)
        if (plotDiff > 0.0001) {
          return Fail(
            `RoR Closure Error: Plot ${plotNo} sum of shares (${plotShareSum.toFixed(4)} ac) ` +
            `does not match gross total_ror_area (${totalRorArea.toFixed(4)} ac)`
          )
        }
      }

      // ── STEP 2: ATOMIC DATABASE INGESTION ──
      const result = await this.transactionManager.runInTransaction(async (tx) => {
        let createdPlots = 0
        let createdKhatians = 0
        let createdShares = 0

        for (const plot of dto.plots) {
          const rawPlotNo = String(plot.plot_no).trim()
          const plotTy = getPlotTypeCode(plot.plot_ty) || '1'
          const totalRorArea = Number(plot.total_ror_area)

          const cleanPlotNumber = extractCleanPlotNumber(rawPlotNo, undefined, mouzaLgd, plotTy) || rawPlotNo
          const compositePlotId = resolveCompositePlotId({
            rawPlotNo,
            mouzaLgd,
            plotTy,
            plotNumber: cleanPlotNumber,
          })

          // 2a. Land Plot Get-or-Create
          let landPlot = await tx.land_plot.findFirst({
            where: {
              OR: [
                { plot_id: compositePlotId },
                {
                  mouza_lgd: mouzaLgd,
                  plot_number: cleanPlotNumber,
                  plot_ty: plotTy,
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
                plot_ty: plotTy,
                bata_no: '',
                total_ror_area: totalRorArea,
                entry_by: actor,
                entry_ts: epoch,
              },
            })
            createdPlots++
          }

          const plotId = landPlot.plot_id

          for (const khat of plot.khatians) {
            const khatianNo = String(khat.khatian_no).trim()
            const khatianType = getPlotTypeCode(khat.khatian_type) || '1'

            // 2b. Khatian Get-or-Create
            const khatian = await this.khatianRepo.getOrCreate({
              mouzaLgd,
              khatianNo,
              khatianType,
              actor,
            }, tx)
            createdKhatians++

            // 2c. Khatian-Plot Get-or-Create (The Document Extent)
            const khatianPlot = await this.khatianPlotRepo.getOrCreate({
              khatianId: khatian.khatian_id,
              plotId,
              plotShareAcres: Number(khat.plot_share_acres),
              actor,
            }, tx)

            for (const owner of khat.owners) {
              const fullName = owner.full_name.trim()
              const fatherName = owner.father_name ? owner.father_name.trim() : null
              const shareAcres = Number(owner.share_acres)

              // 2d. Land Owner Get-or-Create (RoR spelling, pan_hash NULL)
              let landOwner = await tx.land_owner.findFirst({
                where: {
                  full_name: fullName,
                  village_lgd: mouzaLgd,
                  owner_type: 'PERSON',
                  pan_hash: null,
                },
              })

              if (!landOwner) {
                const ownerId = randomUUID()
                landOwner = await tx.land_owner.create({
                  data: {
                    owner_id: ownerId,
                    full_name: fullName,
                    owner_type: 'PERSON',
                    village_lgd: mouzaLgd,
                    pan_hash: null,
                    entry_by: actor,
                    entry_ts: epoch,
                  },
                })
              }

              // 2e. Khatian Share (The Ownership Slice)
              let existingShare = await tx.khatian_share.findFirst({
                where: {
                  khatian_plot_id: khatianPlot.khatian_plot_id,
                  owner_id: landOwner.owner_id,
                  status: 'ACTIVE',
                },
              })

              if (!existingShare) {
                await this.khatianShareRepo.create({
                  khatianId: khatian.khatian_id,
                  khatianPlotId: khatianPlot.khatian_plot_id,
                  ownerId: landOwner.owner_id,
                  shareAcres,
                  status: 'ACTIVE',
                  actor,
                }, tx)
                createdShares++
              }
            }
          }
        }

        return {
          mouza_lgd: mouzaLgd.toString(),
          plots_count: createdPlots,
          khatians_count: createdKhatians,
          shares_count: createdShares,
          total_area: totalMouzaArea,
        }
      })

      return Ok(result)
    } catch (err: any) {
      console.error('[ImportRorScheduleUseCase] Error:', err)
      return Fail(err.message || 'Failed to import RoR schedule')
    }
  }
}
