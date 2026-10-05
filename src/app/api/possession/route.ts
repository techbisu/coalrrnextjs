import { NextRequest, NextResponse } from 'next/server';
import {
  possessionRepository,
  checkUnlockGateUseCase,
  dispatchPossessionUseCase,
  syncPossessionOfflineCaptureUseCase,
  lockPossessionUseCase,
} from '@/infrastructure/di/Container';
import { db } from '@/lib/db';
import { authorizeApi } from '@/core/authorization/middleware/authorize';

export async function GET(req: NextRequest) {
  try {
    const auth = await authorizeApi(['possession.view', 'proposal.view', 'acquisition.view']);
    if (!auth.success) {
      return auth.response;
    }

    const { searchParams } = new URL(req.url);
    const proposalId = searchParams.get('proposal_id');

    // List view: return proposals with possession metrics if no proposal_id provided
    if (!proposalId) {
      const proposals = await db.acq_proposal.findMany({
        select: {
          proposal_id: true,
          proposal_no: true,
          purpose_justification: true,
          acq_mode_id: true,
          tot_acq_area: true,
          plot_schedule: {
            select: {
              schedule_id: true,
              plot_no: true,
              poss_status: true,
              to_be_acquired_area: true,
            },
          },
        },
        orderBy: { entry_ts: 'desc' },
        take: 100,
      });

      const list = await Promise.all(
        proposals.map(async (p) => {
          const status = await possessionRepository.getStatus(p.proposal_id);
          const totalPlots = p.plot_schedule.length;
          const possessedPlots = p.plot_schedule.filter((s) => s.poss_status === 'TAKEN').length;
          return {
            proposal_id: p.proposal_id,
            proposal_code: p.proposal_no || p.proposal_id.slice(0, 8),
            proposal_title: p.purpose_justification,
            acq_mode_id: Number(p.acq_mode_id || 1),
            total_plots: totalPlots,
            plots_possessed: possessedPlots,
            total_area_acres: Number(p.tot_acq_area || 0),
            status: status.latest_status || (possessedPlots === totalPlots && totalPlots > 0 ? 'SIGNED_LOCKED' : 'AWAITING_DISPATCH'),
            last_action_ts: status.latest_taken_ts,
          };
        })
      );

      return NextResponse.json({ data: list });
    }

    const action = searchParams.get('action');

    if (action === 'plots') {
      const plots = await db.plot_schedule.findMany({
        where: { proposal_id: proposalId },
        select: {
          schedule_id: true,
          plot_no: true,
          to_be_acquired_area: true,
          poss_status: true,
          mouza_lgd: true,
        },
        orderBy: { schedule_id: 'asc' },
      });

      return NextResponse.json({
        data: plots.map((p) => ({
          schedule_id: p.schedule_id.toString(),
          plot_no: p.plot_no,
          mouza: `Mouza LGD: ${p.mouza_lgd}`,
          area_acres: Number(p.to_be_acquired_area || 0),
          poss_status: p.poss_status || 'PENDING',
        })),
      });
    }

    if (action === 'unlock_gate') {
      const result = await checkUnlockGateUseCase.execute({ proposal_id: proposalId });
      if (!result.isSuccess) {
        return NextResponse.json({ error: result.error }, { status: 400 });
      }
      return NextResponse.json({ data: result.value });
    }

    if (action === 'status') {
      const status = await possessionRepository.getStatus(proposalId);
      return NextResponse.json({ data: status });
    }

    const records = await possessionRepository.findByProposalId(proposalId);
    return NextResponse.json({ data: records });
  } catch (error: any) {
    return NextResponse.json({ error: error.message || 'Internal Server Error' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { action, ...payload } = body;

    if (action === 'dispatch') {
      const auth = await authorizeApi('possession.dispatch');
      if (!auth.success) {
      return auth.response;
    }
      const result = await dispatchPossessionUseCase.execute(payload);
      if (!result.isSuccess) {
        return NextResponse.json({ error: result.error }, { status: 400 });
      }
      return NextResponse.json({ data: result.value }, { status: 201 });
    }

    if (action === 'sync') {
      const auth = await authorizeApi('mobile.sync.submit');
      if (!auth.success) {
      return auth.response;
    }
      const result = await syncPossessionOfflineCaptureUseCase.execute(payload);
      if (!result.isSuccess) {
        return NextResponse.json({ error: result.error }, { status: 400 });
      }
      return NextResponse.json({ data: result.value }, { status: 200 });
    }

    if (action === 'lock') {
      const auth = await authorizeApi('possession.sign_manager');
      if (!auth.success) {
      return auth.response;
    }
      const result = await lockPossessionUseCase.execute(payload);
      if (!result.isSuccess) {
        return NextResponse.json({ error: result.error }, { status: 400 });
      }
      return NextResponse.json({ data: result.value }, { status: 200 });
    }

    return NextResponse.json({ error: `Unknown action: '${action}'` }, { status: 400 });
  } catch (error: any) {
    return NextResponse.json({ error: error.message || 'Internal Server Error' }, { status: 500 });
  }
}
