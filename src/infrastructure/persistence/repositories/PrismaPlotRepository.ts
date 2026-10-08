import { db } from '@/lib/db'
import { IPlotRepository, PlotData, TagPriorPurchaseParams } from '@/domain/entities/plot/IPlotRepository'

export class PrismaPlotRepository implements IPlotRepository {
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
        OR: [{ del_ts: null }, { del_ts: 0 }],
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
        whereClause.AND = [
          {
            OR: [
              { plot_no: { contains: searchVal, mode: "insensitive" } },
              { plot_number: { contains: searchVal, mode: "insensitive" } },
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

      return plots.map((plot) => ({
        id: String(plot.schedule_id),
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
        exhausted_area_for_jobs: "0",
        remaining_job_quota: 1,
        claimCount: 0,
      }));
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
    return await db.$transaction(async (tx) => {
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
}
