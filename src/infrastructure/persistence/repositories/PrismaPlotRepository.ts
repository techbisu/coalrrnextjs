import { db } from '@/lib/db'
import { IPlotRepository, PlotData, TagPriorPurchaseParams } from '@/domain/entities/plot/IPlotRepository'
import { ITransactionManager, TxClient } from '@/core/database/ITransactionManager'
import { PrismaTransactionManager } from '@/infrastructure/persistence/PrismaTransactionManager'

export class PrismaPlotRepository implements IPlotRepository {
  private transactionManager: ITransactionManager

  constructor(transactionManager?: ITransactionManager) {
    this.transactionManager = transactionManager ?? new PrismaTransactionManager()
  }

  async findById(id: string): Promise<PlotData | null> {
    const plot = await db.plot_schedule.findFirst({
      where: { plot_no: id }
    })

    if (!plot) return null

    return {
      id: plot.plot_no,
      plot_number: plot.plot_number || plot.plot_no,
      area_acres: '0' // plot_schedule doesn't have area_acres directly mapped here
    }
  }

  async findAllPlots(criteria?: any): Promise<any[]> {
    try {
      const whereClause: any = {
        del_ts: null,
        acq_status: { in: ['APPROVED', 'NOTIFIED', 'VERIFIED', 'PUBLISHED'] },
      };

      if (criteria?.mouza_lgd) {
        const val = criteria.mouza_lgd;
        whereClause.mouza_lgd = typeof val === "bigint" ? val : BigInt(String(val));
      }
      if (criteria?.state_lgd) {
        const val = criteria.state_lgd;
        whereClause.state_lgd = typeof val === "bigint" ? val : BigInt(String(val));
      }
      if (criteria?.district_lgd) {
        const val = criteria.district_lgd;
        whereClause.district_lgd = typeof val === "bigint" ? val : BigInt(String(val));
      }
      if (criteria?.block_lgd) {
        const val = criteria.block_lgd;
        whereClause.block_lgd = typeof val === "bigint" ? val : BigInt(String(val));
      }
      if (criteria?.search && String(criteria.search).trim()) {
        const searchVal = String(criteria.search).trim();
        const cleanPlot = searchVal.replace(/[^0-9a-zA-Z]/g, '');
        whereClause.AND = [
          {
            OR: [
              { plot_no: { contains: searchVal, mode: "insensitive" } },
              { plot_number: { contains: searchVal, mode: "insensitive" } },
              ...(cleanPlot && cleanPlot !== searchVal ? [{ plot_no: { contains: cleanPlot, mode: "insensitive" } }] : []),
              { jl_no: { contains: searchVal, mode: "insensitive" } },
              { mouza: { mouza_en: { contains: searchVal, mode: "insensitive" } } },
            ],
          },
        ];
      }

      const takeLimit = criteria?.limit ? Number(criteria.limit) : (criteria?.mouza_lgd ? 500 : 200);

      const plots = await db.plot_schedule.findMany({
        where: whereClause,
        take: takeLimit,
        include: {
          mouza: true,
          acq_proposal: true,
        },
        orderBy: [{ plot_no: "asc" }],
      });

      const scheduleIds = plots.map((p) => p.schedule_id);
      const slices = scheduleIds.length > 0
        ? await db.share_register.findMany({
            where: {
              schedule_id: { in: scheduleIds },
            },
            include: {
              khatian_share: {
                include: {
                  khatian: true,
                  land_owner: true,
                },
              },
            },
            orderBy: [{ entry_ts: "asc" }],
          })
        : [];

      return plots.map((plot) => {
        const plotSlices = slices
          .filter((s) => s.schedule_id === plot.schedule_id)
          .map((s) => ({
            share_reg_id: s.share_reg_id,
            share_id: s.share_id ? String(s.share_id) : null,
            owner_id: s.owner_id,
            owner_name: s.khatian_share?.land_owner?.full_name || null,
            khatian_no: s.khatian_share?.khatian?.khatian_no || null,
            khatian_type: s.khatian_share?.khatian?.khatian_type || null,
            share_acres: Number(s.khatian_share?.share_acres ?? (s as any).share_acres ?? 0),
            share_status: s.share_status,
          }));

        return {
          id: String(plot.schedule_id),
          schedule_id: String(plot.schedule_id),
          plot_no: plot.plot_no,
          plot_number: plot.plot_no || plot.plot_number || `Plot #${plot.schedule_id}`,
          khata_number: plot.jl_no ? `JL-${plot.jl_no}` : "N/A",
          mouza: plot.mouza?.mouza_en || (plot.jl_no ? `JL-${plot.jl_no} Mouza` : "Approved Mouza"),
          mouza_lgd: plot.mouza_lgd ? String(plot.mouza_lgd) : undefined,
          state_lgd: plot.state_lgd ? String(plot.state_lgd) : undefined,
          district_lgd: plot.district_lgd ? String(plot.district_lgd) : undefined,
          block_lgd: plot.block_lgd ? String(plot.block_lgd) : undefined,
          ps_lgd: plot.ps_lgd ? String(plot.ps_lgd) : undefined,
          notification_no: plot.acq_proposal?.proposal_no || "ECL/LA/2026/NOT-01",
          land_type: plot.plot_ty || "Agricultural",
          area_acres: plot.to_be_acquired_area ? plot.to_be_acquired_area.toString() : "0",
          available_area: Number(plot.available_area ?? plot.to_be_acquired_area ?? 0),
          total_ror_area: Number(plot.total_ror_area ?? 0),
          slices: plotSlices,
          exhausted_area_for_jobs: "0",
          remaining_job_quota: 1,
          claimCount: 0,
        };
      });
    } catch (err) {
      console.error("Error fetching plot_schedule rows:", err);
      return [];
    }
  }

  async countByProposalId(proposalId: string): Promise<number> {
    if (!proposalId) return 0;

    // Is it a valid UUID format?
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(proposalId);
    let resolvedUuid = isUuid ? proposalId : null;

    if (!resolvedUuid) {
      // Find the UUID proposal_id from acq_proposal using proposal_no or ID
      const prop = await db.acq_proposal.findFirst({
        where: { OR: [{ proposal_no: proposalId }, { proposal_id: proposalId }] },
        select: { proposal_id: true }
      }).catch(() => null);

      if (prop?.proposal_id) {
        resolvedUuid = prop.proposal_id;
      }
    }

    if (!resolvedUuid) return 0;

    return db.plot_schedule.count({
      where: {
        proposal_id: resolvedUuid,
        OR: [{ del_ts: null }, { del_ts: 0 }],
      },
    }).catch(async () => {
      // Fallback without del_ts filter
      return db.plot_schedule.count({
        where: { proposal_id: resolvedUuid },
      }).catch(() => 0);
    });
  }

  /**
     * Atomic update of plot_schedule + master.plot_purchase_status (ADR DEC-2)
     */
    async tagPriorPurchase(params: TagPriorPurchaseParams): Promise<any> {
      return await this.transactionManager.runInTransaction(async (tx: TxClient) => {
        // Record attested source in master.plot_purchase_status
        await tx.$executeRaw`
          INSERT INTO master.plot_purchase_status (
            plot_id, gis_plot_id, acquired_area, source_proposal_id, source_schedule_id,
            purchase_basis, entry_by
          ) VALUES (
            ${params.plotId}, ${params.plotId ? BigInt(params.plotId) : BigInt(0)},
            ${params.priorPurchasedArea}, ${params.proposalId}::uuid, ${params.scheduleId},
            'CROSS_COLLIERY_ATTESTATION', ${params.userId}
          )
        `;

        // Update plot_schedule (available_area and annexure_state are GENERATED STORED in DB)
        return await tx.plot_schedule.update({
          where: { schedule_id: params.scheduleId },
          data: {
            previously_purchased_area: params.priorPurchasedArea,
            to_be_acquired_area: params.toBeAcquiredArea,
            ...(params.acqStatus ? { acq_status: params.acqStatus } : {}),
            ...(params.possStatus ? { poss_status: params.possStatus } : {}),
            annexure_b_exhausted_area: params.priorPurchasedArea,
            annexure_b_source_mine: params.sourceMine,
            remarks: params.remarks,
            updt_by: params.userId,
          },
        });
      });
    }

  async findPlotForProposal(proposalId: string, plotIdentifier: string): Promise<any | null> {
    const rawPlotNo = decodeURIComponent(plotIdentifier).trim()
    const cleanPlotNo = rawPlotNo.replace(/^(LR|RS|CS)\s+/i, '')

    return db.plot_schedule.findFirst({
      where: {
        proposal_id: proposalId,
        OR: [
          ...(isNaN(Number(rawPlotNo)) ? [] : [{ schedule_id: BigInt(rawPlotNo) }]),
          { plot_no: rawPlotNo },
          { plot_number: rawPlotNo },
          { plot_no: cleanPlotNo },
          { plot_number: cleanPlotNo },
        ],
      },
    })
  }

  async updatePlotScheduleStatus(params: {
    scheduleId: bigint
    dataToUpdate: {
      acq_status: string
      total_poss_area?: number
      remarks?: string
    }
    landTypeAdjustments?: Array<{ land_type_name: string; area_to_acquire: number }>
    to_be_acquired_area?: number
    total_ror_area?: number | null
  }): Promise<any> {
    const { scheduleId, dataToUpdate, landTypeAdjustments, to_be_acquired_area, total_ror_area } = params

    const updated = await db.plot_schedule.update({
      where: { schedule_id: scheduleId },
      data: dataToUpdate,
    })

    if (Array.isArray(landTypeAdjustments) && landTypeAdjustments.length > 0) {
      const ltList = await db.plot_schedule_land_type.findMany({
        where: { schedule_id: scheduleId },
        include: { landtype: true },
      })

      for (const adj of landTypeAdjustments) {
        const match = ltList.find(
          (lt) => lt.landtype?.land_type?.toLowerCase() === adj.land_type_name.toLowerCase()
        )
        if (match) {
          await db.plot_schedule_land_type.update({
            where: { schedule_land_type_id: match.schedule_land_type_id },
            data: { area_to_acquire: Number(adj.area_to_acquire) },
          })
        }
      }
    } else if (to_be_acquired_area !== undefined && total_ror_area && Number(total_ror_area) > 0) {
      const netArea = Number(to_be_acquired_area)
      const totalRor = Number(total_ror_area)
      const ratio = Math.min(1, Math.max(0, netArea / totalRor))

      const ltList = await db.plot_schedule_land_type.findMany({
        where: { schedule_id: scheduleId },
      })

      for (const lt of ltList) {
        const originalArea = Number(lt.area || 0)
        const updatedLandTypeAreaToAcquire = Number((originalArea * ratio).toFixed(4))
        await db.plot_schedule_land_type.update({
          where: { schedule_land_type_id: lt.schedule_land_type_id },
          data: { area_to_acquire: updatedLandTypeAreaToAcquire },
        })
      }
    }

    return updated
  }

  async getLandRecordsPurchasedAcres(params: {
    plotId?: bigint | null
    mouzaLgd?: bigint | null
    plotNo?: string | null
    plotType?: string | null
    stateLgd?: bigint | null
  }): Promise<number> {
    try {
      let resolvedPlotId = params.plotId ?? null
      const mouzaLgdBigInt = params.mouzaLgd ?? null
      let resolvedStateLgd = params.stateLgd ?? null
      const plotType = params.plotType ?? null
      const cleanPlotNo = (params.plotNo || '').trim()

      let parsedPlotNumber = cleanPlotNo
      let parsedBataNo = ''
      if (cleanPlotNo.includes('/')) {
        const slashIdx = cleanPlotNo.indexOf('/')
        parsedPlotNumber = cleanPlotNo.substring(0, slashIdx).trim()
        parsedBataNo = cleanPlotNo.substring(slashIdx + 1).trim()
      }

      // If plotId was not supplied directly, resolve plot_id using the full cadastral composite key:
      // (state_lgd + mouza_lgd + plot_type + plot_number + bata_no = plot_id)
      if (!resolvedPlotId && cleanPlotNo && mouzaLgdBigInt) {
        // If state_lgd is not supplied directly, resolve it from master.mouza
        if (!resolvedStateLgd) {
          try {
            const mouzaRows: any[] = await db.$queryRaw`
              SELECT state_lgd FROM master.mouza WHERE mouza_lgd = ${mouzaLgdBigInt} LIMIT 1;
            `
            if (mouzaRows && mouzaRows.length > 0 && mouzaRows[0].state_lgd) {
              resolvedStateLgd = BigInt(mouzaRows[0].state_lgd)
            }
          } catch {
            // Fall through
          }
        }

        try {
          const lpRows: any[] = await db.$queryRaw`
            SELECT plot_id
            FROM master.land_plot lp
            WHERE lp.mouza_lgd = ${mouzaLgdBigInt}
              AND (${resolvedStateLgd}::bigint IS NULL OR lp.state_lgd = ${resolvedStateLgd})
              AND (${plotType}::varchar IS NULL OR lp.plot_ty = ${plotType})
              AND (
                (lp.plot_number = ${parsedPlotNumber} AND (lp.bata_no = ${parsedBataNo} OR (${parsedBataNo} = '' AND (lp.bata_no IS NULL OR lp.bata_no = ''))))
                OR lp.plot_number = ${cleanPlotNo}
                OR CONCAT(lp.plot_number, '/', lp.bata_no) = ${cleanPlotNo}
              )
              AND lp.del_ts IS NULL
            ORDER BY 
              CASE WHEN ${resolvedStateLgd}::bigint IS NOT NULL AND lp.state_lgd = ${resolvedStateLgd} THEN 0 ELSE 1 END,
              CASE WHEN lp.plot_ty = 'LR' THEN 1 WHEN lp.plot_ty = 'RS' THEN 2 ELSE 3 END
            LIMIT 1;
          `
          if (lpRows && lpRows.length > 0 && lpRows[0].plot_id) {
            resolvedPlotId = BigInt(lpRows[0].plot_id)
          }
        } catch {
          // Fall through
        }
      }

      if (!resolvedPlotId) {
        // Without an unambiguous plot_id, we fail safe and cannot query master.khatian_plot
        return 0
      }

      // Query ECL shares in master.khatian_share joining master.khatian_plot kp directly on plot_id
      const landRecordsCheck: any[] = await db.$queryRaw`
        SELECT
          COALESCE(SUM(ks.share_acres), 0)::numeric as active_shares,
          COALESCE((
            SELECT SUM(ms.mutated_acres)
            FROM master.mutation_share ms
            JOIN master.mutation m ON m.mutation_id = ms.mutation_id
            WHERE ms.share_id = ks.share_id
              AND m.status IN ('APPLIED', 'PROCESSED')
          ), 0)::numeric as pending_mutation_acres
        FROM master.khatian_share ks
        JOIN master.khatian_plot kp ON (
          ks.khatian_plot_id = kp.khatian_plot_id 
          OR (ks.khatian_plot_id IS NULL AND kp.khatian_id = ks.khatian_id)
        )
        JOIN master.land_owner lo ON lo.owner_id  = ks.owner_id
        WHERE kp.plot_id = ${resolvedPlotId}
          AND lo.owner_code LIKE 'ECL%'
          AND ks.status = 'ACTIVE'
        GROUP BY ks.share_id;
      `

      if (landRecordsCheck && landRecordsCheck.length > 0) {
        let totalP = 0
        for (const row of landRecordsCheck) {
          totalP += Number(row.active_shares || 0) + Number(row.pending_mutation_acres || 0)
        }
        return Number(totalP.toFixed(4))
      }
    } catch {
      // Land records tables might not be populated
    }
    return 0
  }

  async getAttestedPurchasedAcres(plotId: bigint): Promise<number> {
    try {
      const ppsRows: any[] = await db.$queryRaw`
        SELECT COALESCE(SUM(acquired_area), 0)::numeric as attested_acres
        FROM master.plot_purchase_status
        WHERE plot_id = ${plotId};
      `
      if (ppsRows && ppsRows.length > 0 && Number(ppsRows[0].attested_acres) > 0) {
        return Number(Number(ppsRows[0].attested_acres).toFixed(4))
      }
    } catch {
      // Fall through
    }
    return 0
  }

  async getAttestedPriorPurchaseFromSchedule(
    plotNo: string,
    mouzaLgd: bigint,
    excludeProposalId?: string,
    plotId?: bigint | null,
    stateLgd?: bigint | null
  ): Promise<number> {
    try {
      let resolvedPlotId = plotId ?? null
      let resolvedStateLgd = stateLgd ?? null
      const cleanPlotNo = (plotNo || '').trim()

      if (!resolvedStateLgd && mouzaLgd) {
        try {
          const mouzaRows: any[] = await db.$queryRaw`
            SELECT state_lgd FROM master.mouza WHERE mouza_lgd = ${mouzaLgd} LIMIT 1;
          `
          if (mouzaRows && mouzaRows.length > 0 && mouzaRows[0].state_lgd) {
            resolvedStateLgd = BigInt(mouzaRows[0].state_lgd)
          }
        } catch {
          // Fall through
        }
      }

      if (!resolvedPlotId && cleanPlotNo) {
        try {
          let parsedPlotNumber = cleanPlotNo
          let parsedBataNo = ''
          if (cleanPlotNo.includes('/')) {
            const slashIdx = cleanPlotNo.indexOf('/')
            parsedPlotNumber = cleanPlotNo.substring(0, slashIdx).trim()
            parsedBataNo = cleanPlotNo.substring(slashIdx + 1).trim()
          }

          const lp = await db.land_plot.findFirst({
            where: {
              mouza_lgd: mouzaLgd,
              ...(resolvedStateLgd ? { state_lgd: resolvedStateLgd } : {}),
              del_ts: null,
              OR: [
                { plot_number: cleanPlotNo },
                { plot_number: parsedPlotNumber, bata_no: parsedBataNo },
              ],
            },
            select: { plot_id: true },
          })
          if (lp?.plot_id) {
            resolvedPlotId = lp.plot_id
          }
        } catch {
          // Fall through
        }
      }

      const orConditions: any[] = [{ plot_no: plotNo, mouza_lgd: mouzaLgd }]
      if (resolvedPlotId) {
        orConditions.push({ plot_id: resolvedPlotId })
      }

      const where: any = {
        OR: orConditions,
        del_ts: null,
      }
      if (excludeProposalId) {
        where.proposal_id = { not: excludeProposalId }
      }

      const schedules = await db.plot_schedule.findMany({
        where,
        select: {
          schedule_id: true,
          proposal_id: true,
          previously_purchased_area: true,
          annexure_b_exhausted_area: true,
          to_be_acquired_area: true,
          poss_status: true,
          acq_status: true,
        },
      })

      if (!schedules || schedules.length === 0) {
        return 0
      }

      // 1. Identify closed/completed proposals where possession was taken
      const closedSchedules = schedules.filter(
        (s) =>
          s.poss_status === 'TAKEN' ||
          ['CLOSED', 'COMPLETED'].includes(s.acq_status?.toUpperCase() || '')
      )

      const closedAcquiredArea = closedSchedules.reduce(
        (sum, s) => sum + Number(s.to_be_acquired_area || 0),
        0
      )

      // 2. Determine attested baseline previously_purchased_area
      // To prevent double-counting: for each schedule, compute the baseline portion not
      // already accounted for by other closed proposals' acquired area.
      let maxBaseline = 0
      for (const s of schedules) {
        const rawP = Number(s.previously_purchased_area || s.annexure_b_exhausted_area || 0)
        const otherClosedArea = closedSchedules
          .filter((cs) => cs.schedule_id !== s.schedule_id)
          .reduce((sum, cs) => sum + Number(cs.to_be_acquired_area || 0), 0)

        const baselineCandidate = Math.max(0, rawP - otherClosedArea)
        if (baselineCandidate > maxBaseline) {
          maxBaseline = baselineCandidate
        }
      }

      const totalPrior = maxBaseline + closedAcquiredArea
      return Number(totalPrior.toFixed(4))
    } catch {
      // Ignore
    }
    return 0
  }

  async getPlotsForAnnexureSummary(proposalId: string, inactiveStatuses: readonly string[] | string[]): Promise<any[]> {
    return db.plot_schedule.findMany({
      where: {
        proposal_id: proposalId,
        del_ts: null,
        acq_status: { notIn: [...inactiveStatuses] },
      },
      orderBy: { plot_no: 'asc' },
    })
  }

  async getPlotsForReconciliation(proposalId?: string): Promise<any[]> {
    const where: any = { del_ts: null }
    if (proposalId) where.proposal_id = proposalId

    return db.plot_schedule.findMany({
      where,
      select: {
        schedule_id: true,
        proposal_id: true,
        plot_no: true,
        plot_id: true,
        mouza_lgd: true,
        previously_purchased_area: true,
      },
    })
  }
}
