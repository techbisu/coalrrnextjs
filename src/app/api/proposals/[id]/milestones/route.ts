import { NextRequest, NextResponse } from 'next/server';
import { authorizeApi } from '@/core/authorization/middleware/authorize';
import { manualMilestoneService } from '@/core/workflow/services/ManualMilestoneService';
import { registerMilestoneHook } from '@/core/workflow/interfaces/IWorkflowMilestoneHook';
import { landAcqWorkflowService } from '@/modules/land-acquisition/services/LandAcqWorkflowService';
import { withRequestContext } from '@/app/api/_server';

import { CHECKABLE_ENTITY_TYPES } from '@/core/config/module-codes.config';

// Composition boundary: the land-acq module registers its milestone hook so
// core's ManualMilestoneService can auto-complete matching workflow tasks
// without importing domain services (dependency arrow points inward).
// Map semantics make re-registration idempotent.
registerMilestoneHook(CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE, {
  onMilestoneRecorded: (entityId, milestoneCode, actorUserId) =>
    landAcqWorkflowService.onMilestoneRecorded(entityId, milestoneCode, actorUserId),
});
registerMilestoneHook('proposal', {
  onMilestoneRecorded: (entityId, milestoneCode, actorUserId) =>
    landAcqWorkflowService.onMilestoneRecorded(entityId, milestoneCode, actorUserId),
});

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  return withRequestContext(request, async () => {
    const auth = await authorizeApi('proposal.view');
    if (!auth.success) return auth.response;

    const { id } = await params;

    try {
      const result = await manualMilestoneService.getMilestones(CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE, id);
      if (!result.isSuccess) {
        return NextResponse.json({ error: 'Failed to fetch milestones', message: result.error }, { status: 500 });
      }

      return NextResponse.json(result.value, { status: 200 });
    } catch (error: any) {
      console.error('Error fetching milestones:', error);
      return NextResponse.json({ error: 'Internal server error', message: error.message }, { status: 500 });
    }
  });
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  return withRequestContext(request, async () => {
    const auth = await authorizeApi('proposal.edit');
    if (!auth.success) return auth.response;

    const { id } = await params;
    try {
      const body = await request.json();
      const { milestone_type, authority, reference_no, outcome, remarks, document_id } = body;

      // ── DB-driven dependency validation via ManualMilestoneService ────────
      const result = await manualMilestoneService.recordMilestone({
        entity_type: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
        entity_id: id,
        milestone_type: milestone_type || 'GENERAL_MILESTONE',
        authority,
        reference_no,
        milestone_date: new Date(),
        outcome: outcome || 'COMPLETED',
        remarks,
        proof_document_id: document_id,
        user_id: String(auth.user?.id || 'system'),
      }, auth.user);

      if (!result.isSuccess) {
        const isForbidden = result.error.includes('claimed') || result.error.includes('terminal state');
        return NextResponse.json(
          { error: isForbidden ? 'Forbidden' : 'Validation Error', message: result.error },
          { status: isForbidden ? 403 : 400 }
        );
      }

      return NextResponse.json(result.value, { status: 201 });
    } catch (error: any) {
      console.error('Error creating milestone:', error);
      return NextResponse.json({ error: 'Failed to create milestone', message: error.message }, { status: 500 });
    }
  });
}
