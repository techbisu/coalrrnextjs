import { NextRequest, NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth';
import { workflowRepairService } from '@/core/workflow/services/WorkflowRepairService';

/**
 * POST /api/workflow/snapshot/[moduleCode]/[entityType]/[entityId]/repair
 * Route-parameterized explicit workflow repair endpoint.
 */
export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ moduleCode: string; entityType: string; entityId: string }> }
) {
  try {
    const { moduleCode, entityType, entityId } = await params;
    if (!moduleCode || !entityType || !entityId) {
      return NextResponse.json(
        { error: 'Missing required parameters: moduleCode, entityType, and entityId are required' },
        { status: 400 }
      );
    }

    const authUser = await getCurrentUser();
    if (!authUser) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const userId = authUser.id && !isNaN(Number(authUser.id)) ? Number(authUser.id) : undefined;

    const result = await workflowRepairService.repairWorkflow({
      moduleCode,
      entityType,
      entityId,
      userId,
      role: authUser.roles?.[0],
    });

    if (result.isFailure) {
      return NextResponse.json({ error: String(result.error) }, { status: 400 });
    }

    return NextResponse.json({ ok: true, ...result.value });
  } catch (error: any) {
    console.error('[WorkflowSnapshotRepairAPI] Error executing repair:', error);
    return NextResponse.json(
      { error: error?.message || 'Failed to execute workflow repair' },
      { status: 500 }
    );
  }
}
