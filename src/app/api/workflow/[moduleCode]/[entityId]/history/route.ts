import { NextRequest, NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth';
import { workflowActionHistoryService } from '@/core/workflow/services/WorkflowActionHistoryService';
import { normalizeModuleCode } from '@/core/config/module-codes.config';

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ moduleCode: string; entityId: string }> }
) {
  try {
    const authUser = await getCurrentUser();
    if (!authUser) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const { moduleCode, entityId } = await params;
    if (!moduleCode || !entityId) {
      return NextResponse.json({ error: 'Missing moduleCode or entityId' }, { status: 400 });
    }

    const canonicalModule = normalizeModuleCode(moduleCode);

    const { history, parallelTasks } = await workflowActionHistoryService.getEntityHistoryWithFallback(
      canonicalModule,
      entityId
    );

    return NextResponse.json({
      history,
      parallelTasks,
    });
  } catch (err: any) {
    console.error('[WorkflowHistoryAPI] Error fetching history:', err);
    return NextResponse.json(
      { error: 'Failed to load workflow history' },
      { status: 500 }
    );
  }
}
