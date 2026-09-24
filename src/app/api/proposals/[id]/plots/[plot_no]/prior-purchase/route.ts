import { NextRequest, NextResponse } from 'next/server';
import { authorizeApi } from '@/core/authorization/middleware/authorize';
import { withRequestContext } from '@/app/api/_server';
import { PriorPurchaseTaggingSchema } from '@/core/validation/schemas/plot-schedule.schema';
import { PriorPurchaseResolutionService } from '@/application/services/PriorPurchaseResolutionService';
import { db } from '@/lib/db';
import { auditQueue as AuditQueue } from '@/infrastructure/di/modules/core.di';

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string; plot_no: string }> }
) {
  return withRequestContext(request, async () => {
    // Amendment A6: caller must have edit access (adjacent colliery role or proposal editor)
    const auth = await authorizeApi('proposal.edit');
    if (auth.error) return auth.error;

    try {
      const { id, plot_no } = await params;
      const body = await request.json();

      const parseResult = PriorPurchaseTaggingSchema.safeParse(body);
      if (!parseResult.success) {
        return NextResponse.json(
          { error: 'Validation failed', details: parseResult.error.flatten() },
          { status: 400 }
        );
      }

      const { previously_purchased_area, source_mine, remarks } = parseResult.data;
      const rawPlotNo = decodeURIComponent(plot_no).trim();
      const cleanPlotNo = rawPlotNo.replace(/^(LR|RS|CS)\s+/i, '');

      // Resolve proposal
      const proposal = await db.acq_proposal.findFirst({
        where: { OR: [{ proposal_id: id }, { proposal_no: id }] },
        select: { proposal_id: true, current_stage_cd: true }
      });

      if (!proposal) {
        return NextResponse.json({ error: 'Proposal not found' }, { status: 404 });
      }

      // Amendment A6: Allowed ONLY when workflow_state = 'CrossCollieryVerification' (or Drafting for audited correction)
      const allowedStages = ['CrossCollieryVerification', 'CROSS_COLLIERY_VERIFICATION', 'Drafting', 'DRAFT', 'INITIATION', 'PREPARATION'];
      const currentStage = (proposal.current_stage_cd || '').toUpperCase();
      const isAllowedStage = allowedStages.some(s => currentStage.includes(s.toUpperCase()));

      if (!isAllowedStage) {
        return NextResponse.json(
          {
            error: `Prior purchase tagging is not allowed in stage '${proposal.current_stage_cd}'. Allowed only during CrossCollieryVerification or Drafting.`
          },
          { status: 403 }
        );
      }

      // Find plot in proposal
      const plot = await db.plot_schedule.findFirst({
        where: {
          proposal_id: proposal.proposal_id,
          del_ts: null,
          OR: [
            ...(isNaN(Number(rawPlotNo)) ? [] : [{ schedule_id: BigInt(rawPlotNo) }]),
            { plot_no: rawPlotNo },
            { plot_number: rawPlotNo },
            { plot_no: cleanPlotNo },
            { plot_number: cleanPlotNo }
          ]
        }
      });

      if (!plot) {
        return NextResponse.json({ error: `Plot '${rawPlotNo}' not found in proposal.` }, { status: 404 });
      }

      const T = Number(plot.total_ror_area || 0);
      const P = Number(previously_purchased_area);

      if (P < 0 || P > T) {
        return NextResponse.json(
          { error: `Prior purchased area (${P} ac) cannot exceed Total RoR Area (${T} ac).` },
          { status: 400 }
        );
      }

      const avail = Math.max(0, T - P);
      const state = PriorPurchaseResolutionService.deriveAnnexureState(P, T);

      // Amendment A3: Repository/DB ownership of to_be_acquired_area
      let finalToAcquire = Number(plot.to_be_acquired_area || 0);
      let finalAcqStatus = plot.acq_status;
      let finalPossStatus = plot.poss_status;

      if (state === 'A') {
        finalToAcquire = finalToAcquire > 0 ? Math.min(finalToAcquire, T) : T;
      } else if (state === 'B') {
        finalToAcquire = 0;
        finalAcqStatus = 'DROPPED';
        finalPossStatus = 'N/A';
      } else if (state === 'C') {
        finalToAcquire = Math.min(finalToAcquire > 0 ? finalToAcquire : avail, avail);
      }

      const userId = auth.user?.id || 'system';

      // Atomic update of plot_schedule + master.plot_purchase_status
      const result = await db.$transaction(async (tx) => {
        // Record attested source in master.plot_purchase_status
        await tx.$executeRaw`
          INSERT INTO master.plot_purchase_status (
            plot_id, gis_plot_id, acquired_area, source_proposal_id, source_schedule_id,
            purchase_basis, entry_by
          ) VALUES (
            ${plot.plot_id}, ${plot.plot_id ? BigInt(plot.plot_id) : BigInt(0)},
            ${P}, ${proposal.proposal_id}::uuid, ${plot.schedule_id},
            'CROSS_COLLIERY_ATTESTATION', ${userId}
          )
        `;

        // Update plot_schedule (available_area and annexure_state are GENERATED STORED in DB)
        const updated = await tx.plot_schedule.update({
          where: { schedule_id: plot.schedule_id },
          data: {
            previously_purchased_area: P,
            to_be_acquired_area: finalToAcquire,
            acq_status: finalAcqStatus,
            poss_status: finalPossStatus,
            annexure_b_exhausted_area: P,
            annexure_b_source_mine: source_mine || (plot as any).annexure_b_source_mine,
            remarks: remarks || plot.remarks,
            updt_by: userId
          }
        });

        return updated;
      });

      // Audit log
      AuditQueue.push({
        event_type: 'TAG_PRIOR_PURCHASE',
        entity_name: 'plot_schedule',
        entity_id: plot.schedule_id.toString(),
        user_id: userId,
        remarks: `Tagged prior purchase P=${P} ac on plot ${plot.plot_no} (State=${state}, Available=${avail} ac).`
      });

      return NextResponse.json({
        success: true,
        message: 'Prior purchase area updated successfully',
        data: {
          schedule_id: result.schedule_id.toString(),
          plot_no: result.plot_no,
          total_ror_area: T,
          previously_purchased_area: P,
          available_area: avail,
          to_be_acquired_area: finalToAcquire,
          annexure_state: state,
          acq_status: finalAcqStatus
        }
      });
    } catch (error: any) {
      console.error('[PriorPurchase Tagging API] Error:', error);
      return NextResponse.json({ error: error.message || 'Internal server error' }, { status: 500 });
    }
  });
}
