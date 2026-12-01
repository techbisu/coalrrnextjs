import { NextRequest, NextResponse } from 'next/server';
import { authorizeApi } from '@/core/authorization/middleware/authorize';
import { withRequestContext } from '@/app/api/_server';
import { PriorPurchaseTaggingSchema } from '@/shared/schemas/plot-schedule.schema';
import { PriorPurchaseResolutionService } from '@/application/services/PriorPurchaseResolutionService';
import { db } from '@/lib/db';
import { plotRepository } from '@/infrastructure/di/modules/land.di';
import { auditQueue as AuditQueue } from '@/infrastructure/di/modules/core.di';
import { EventBus } from '@/core/notifications/EventBus';
import { resolveCurrentState } from '@/core/workflow/services/resolveCurrentState';

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string; plot_no: string }> }
) {
  return withRequestContext(request, async () => {
    // Amendment A6: caller must have edit access (adjacent colliery role or proposal editor)
    const auth = await authorizeApi('proposal.edit');
    if (!auth.success) return auth.response;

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
        select: { proposal_id: true, overall_status: true }
      });

      if (!proposal) {
        return NextResponse.json({ error: 'Proposal not found' }, { status: 404 });
      }

      // Amendment A6: Allowed ONLY when workflow_state = 'CrossCollieryVerification' (or Drafting for audited correction)
      const PRIOR_PURCHASE_CUTOFF_STAGES = new Set([
        'Drafting',
        'DRAFT',
        'DRAFTING',
        'Preparation',
        'PREPARATION',
        'RFCTLARR_PREPARATION',
        'CBA_PREPARATION',
        'DP_PREPARATION',
        'INITIATION',
        'UnitSubmitted',
        'SUBMITTED',
        'CrossCollieryVerification',
        'CROSS_COLLIERY_VERIFICATION',
      ]);
      let currentStage = proposal.overall_status || '';
      try {
        currentStage = await resolveCurrentState(proposal.proposal_id);
      } catch {
        // Fall back to proposal.overall_status
      }
      const normalizedStage = currentStage.toUpperCase();
      const isAllowedStage = PRIOR_PURCHASE_CUTOFF_STAGES.has(currentStage) || PRIOR_PURCHASE_CUTOFF_STAGES.has(normalizedStage);

      if (!isAllowedStage) {
        return NextResponse.json(
          {
            error: `Prior purchase tagging is not allowed in stage '${currentStage}'. Allowed only during CrossCollieryVerification or Drafting.`,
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

      // Atomic update of plot_schedule + master.plot_purchase_status via PlotRepository (ADR DEC-2)
      const result = await plotRepository.tagPriorPurchase({
        plotId: plot.plot_id ? String(plot.plot_id) : null,
        gisPlotId: plot.plot_id ?? undefined,
        scheduleId: plot.schedule_id,
        proposalId: proposal.proposal_id,
        priorPurchasedArea: P,
        toBeAcquiredArea: finalToAcquire,
        acqStatus: finalAcqStatus,
        possStatus: finalPossStatus,
        sourceMine: source_mine || (plot as any).annexure_b_source_mine,
        remarks: remarks || plot.remarks,
        userId,
      });

      // Audit log
      AuditQueue.push({
        event_type: 'TAG_PRIOR_PURCHASE',
        entity_name: 'plot_schedule',
        entity_id: plot.schedule_id.toString(),
        user_id: userId,
        remarks: `Tagged prior purchase P=${P} ac on plot ${plot.plot_no} (State=${state}, Available=${avail} ac).`,
      });

      // Fix 3: Emit PLOT_PRIOR_PURCHASE_TAGGED event to invalidate stale Form-VII/XVI/XXII
      await EventBus.publish({
        event_name: 'PLOT_PRIOR_PURCHASE_TAGGED',
        module: 'LAND_SCHEDULE',
        entity_id: proposal.proposal_id,
        user_id: userId,
        data: {
          schedule_id: plot.schedule_id.toString(),
          plot_no: plot.plot_no,
          prior_purchased_area: P,
          source_mine,
          annexure_state: state,
          available_area: avail,
        },
      }).catch((e) => console.error('[PriorPurchase] EventBus publish failed:', e));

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
