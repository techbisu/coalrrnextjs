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

  async findAllPlots(where?: any): Promise<any[]> {
    return db.plot_schedule.findMany({
      where,
      orderBy: [{ plot_no: 'asc' }],
    })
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
}
