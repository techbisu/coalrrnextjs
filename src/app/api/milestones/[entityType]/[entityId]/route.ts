import { NextRequest, NextResponse } from 'next/server';
import { authorizeApi } from '@/core/authorization/middleware/authorize';
import { db } from '@/lib/db';
import { manualMilestoneService } from '@/core/workflow/services/ManualMilestoneService';
import { registerMilestoneHook } from '@/core/workflow/interfaces/IWorkflowMilestoneHook';
import { landAcqWorkflowService } from '@/modules/land-acquisition/services/LandAcqWorkflowService';
import { withRequestContext } from '@/app/api/_server';
import { normalizeCheckableEntityType, CHECKABLE_ENTITY_TYPES } from '@/core/config/module-codes.config';

// Composition boundary: the land-acq module registers its milestone hook so
// core's ManualMilestoneService can auto-complete matching workflow tasks
// without importing domain services (dependency arrow points inward).
// Map semantics make re-registration idempotent.
registerMilestoneHook(CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE, {
  onMilestoneRecorded: (entityId, milestoneCode, actorUserId) =>
    landAcqWorkflowService.onMilestoneRecorded(entityId, milestoneCode, actorUserId),
});
// Also register alias 'proposal' for backwards compatibility
registerMilestoneHook('proposal', {
  onMilestoneRecorded: (entityId, milestoneCode, actorUserId) =>
    landAcqWorkflowService.onMilestoneRecorded(entityId, milestoneCode, actorUserId),
});
// Register milestone hook for employment application offline milestones (CMD Sanction, Board Resolution, etc.)
registerMilestoneHook(CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION, {
  onMilestoneRecorded: async (entityId, milestoneCode, actorUserId) => {
    console.log(`[MilestoneHook:EMPLOYMENT_APP] Application ${entityId} milestone recorded: ${milestoneCode} by actor ${actorUserId}`);
    return Promise.resolve();
  },
});

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ entityType: string; entityId: string }> }
) {
  return withRequestContext(request, async () => {
    const auth = await authorizeApi(['proposal.view', 'payroll.view', 'workflow.view', 'rnr.view', 'employment.view']);
    if (!auth.success) return auth.response;

    const { entityType, entityId } = await params;
    const canonicalType = normalizeCheckableEntityType(entityType);

    try {
      const milestones = await db.manual_milestone.findMany({
        where: {
          entity_type: { in: Array.from(new Set([canonicalType, entityType])) },
          entity_id: entityId
        },
        orderBy: { sent_at: 'desc' }
      });

      const formattedMilestones = milestones.map(m => ({
        id: m.id,
        milestone_type: m.milestone_type,
        authority: m.authority_name,
        reference_no: m.reference_no,
        milestone_date: m.sent_at
          ? m.sent_at.toISOString()
          : (m.received_at
            ? m.received_at.toISOString()
            : new Date(Number(m.entry_ts || 0) * 1000).toISOString()),
        outcome: m.outcome,
        remarks: m.remarks,
        document_id: m.document_id,
        entry_ts: m.entry_ts.toISOString(),
        entry_by: m.entry_by || 'system'
      }));

      return NextResponse.json(formattedMilestones, { status: 200 });
    } catch (error: any) {
      console.error('Error fetching milestones:', error);
      return NextResponse.json({ error: 'Internal server error', message: error.message }, { status: 500 });
    }
  });
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ entityType: string; entityId: string }> }
) {
  return withRequestContext(request, async () => {
    const auth = await authorizeApi([
      'proposal.edit',
      'payroll.edit',
      'workflow.edit',
      'rnr.edit',
      'rnr.create',
      'rnr.assemble',
      'rnr.area_vet',
      'rnr.hq_vet',
      'employment.edit',
    ]);
    if (!auth.success) return auth.response;

    const { entityType, entityId } = await params;
    try {
      const body = await request.json();
      const { milestone_type, authority, reference_no, outcome, remarks, document_id } = body;

      const canonicalType = normalizeCheckableEntityType(entityType);

      // ── DB-driven dependency validation via ManualMilestoneService ────────
      const result = await manualMilestoneService.recordMilestone({
        entity_type: canonicalType,
        entity_id: entityId,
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
