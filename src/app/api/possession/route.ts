import { NextRequest, NextResponse } from 'next/server';
import {
  possessionRepository,
  checkUnlockGateUseCase,
  dispatchPossessionUseCase,
  syncPossessionOfflineCaptureUseCase,
  lockPossessionUseCase,
  recordWebFieldInspectionUseCase,
  recordCollectorPaperSignUseCase,
  verifyGeotagUseCase,
  supersedePossessionRecordUseCase,
  executeDirectPossessionUseCase,
  createCbaPossessionProposalUseCase,
  verifyCbaChecklistItemUseCase,
} from '@/infrastructure/di/Container';
import { authorizeApi } from '@/core/authorization/middleware/authorize';
import { z } from 'zod';

const PossessionPostSchema = z.object({
  action: z.enum([
    'dispatch',
    'web_field_capture',
    'capture',
    'sync',
    'verify_geotag',
    'collector_sign',
    'record_collector_sign',
    'lock',
    'supersede',
    'direct_possession',
    'create_cba_possession_proposal',
    'verify_cba_checklist_item',
    'unlock_gate',
    'cba_parents',
    'plots',
    'plots_detailed',
    'cba_checklist',
    'structures',
    'status',
  ]),
});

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
      const list = await possessionRepository.findProposalsWithMetrics();
      return NextResponse.json({ data: list });
    }

    const action = searchParams.get('action');

    if (action === 'cba_parents') {
      const parents = await possessionRepository.findCbaParentProposals();
      return NextResponse.json({ data: parents });
    }

    if (action === 'plots') {
      const plots = await possessionRepository.findPlotsByProposalId(proposalId);
      return NextResponse.json({ data: plots });
    }

    if (action === 'plots_detailed') {
      const plots = await possessionRepository.findPlotsWithAcquisitionDetails(proposalId);
      return NextResponse.json({ data: plots });
    }

    if (action === 'cba_checklist') {
      const checklist = await possessionRepository.getCbaChecklist(proposalId);
      return NextResponse.json({ data: checklist });
    }

    if (action === 'structures') {
      const structures = await possessionRepository.findPafStructuresForProposal(proposalId);
      return NextResponse.json({ data: structures });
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
    console.error('[GET /api/possession Error]:', error);
    return NextResponse.json({ error: 'Internal server error while retrieving possession data' }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = PossessionPostSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: 'Invalid request body: ' + parsed.error.issues.map(i => i.message).join(', ') }, { status: 400 });
    }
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

    if (action === 'web_field_capture' || action === 'capture') {
      const auth = await authorizeApi('possession.dispatch');
      if (!auth.success) {
        return auth.response;
      }
      const result = await recordWebFieldInspectionUseCase.execute(payload);
      if (!result.isSuccess) {
        return NextResponse.json({ error: result.error }, { status: 400 });
      }
      return NextResponse.json({ data: result.value }, { status: 200 });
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

    if (action === 'verify_geotag') {
      const auth = await authorizeApi('possession.dispatch');
      if (!auth.success) {
        return auth.response;
      }
      const result = await verifyGeotagUseCase.execute(payload);
      if (!result.isSuccess) {
        return NextResponse.json({ error: result.error }, { status: 400 });
      }
      return NextResponse.json({ data: result.value }, { status: 200 });
    }

    if (action === 'collector_sign' || action === 'record_collector_sign') {
      const auth = await authorizeApi('possession.dispatch');
      if (!auth.success) {
        return auth.response;
      }
      const result = await recordCollectorPaperSignUseCase.execute(payload);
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

    if (action === 'supersede') {
      const auth = await authorizeApi(['possession.admin', 'possession.dispatch']);
      if (!auth.success) {
        return auth.response;
      }
      const result = await supersedePossessionRecordUseCase.execute(payload);
      if (!result.isSuccess) {
        return NextResponse.json({ error: result.error }, { status: 400 });
      }
      return NextResponse.json({ data: result.value }, { status: 200 });
    }

    if (action === 'direct_possession') {
      const auth = await authorizeApi(['possession.dispatch', 'possession.sign_manager']);
      if (!auth.success) {
        return auth.response;
      }
      const result = await executeDirectPossessionUseCase.execute(payload);
      if (!result.isSuccess) {
        return NextResponse.json({ error: result.error }, { status: 400 });
      }
      return NextResponse.json({ data: result.value }, { status: 201 });
    }

    if (action === 'create_cba_possession_proposal') {
      const auth = await authorizeApi(['possession.dispatch', 'proposal.create']);
      if (!auth.success) {
        return auth.response;
      }
      const result = await createCbaPossessionProposalUseCase.execute(payload);
      if (!result.isSuccess) {
        return NextResponse.json({ error: result.error }, { status: 400 });
      }
      return NextResponse.json({ data: result.value }, { status: 201 });
    }

    if (action === 'verify_cba_checklist_item') {
      const auth = await authorizeApi('possession.dispatch');
      if (!auth.success) {
        return auth.response;
      }
      const result = await verifyCbaChecklistItemUseCase.execute(payload);
      if (!result.isSuccess) {
        return NextResponse.json({ error: result.error }, { status: 400 });
      }
      return NextResponse.json({ data: result.value }, { status: 200 });
    }

    return NextResponse.json({ error: `Unknown action: '${action}'` }, { status: 400 });
  } catch (error: any) {
    console.error('[POST /api/possession Error]:', error);
    return NextResponse.json({ error: 'Internal server error while executing possession action' }, { status: 500 });
  }
}
