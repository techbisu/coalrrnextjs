import { NextRequest, NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth';
import { WorkflowRepairSchema } from '@/shared/schemas/step-tracking.schema';
import { workflowRepairService } from '@/core/workflow/services/WorkflowRepairService';
import { normalizeModuleCode, normalizeCheckableEntityType } from '@/core/config/module-codes.config';

/**
 * POST /api/workflow/repair — Explicit repair endpoint for workflow state healing.
 * Decoupled from read-only snapshot queries to eliminate race conditions and poll-induced writes.
 *
 * SECURITY: This endpoint is restricted to development environments only.
 * It is a 404 in production to prevent unauthorized workflow state manipulation.
 */
export async function POST(req: NextRequest) {
  if (process.env.NODE_ENV !== 'development') {
    return NextResponse.json({ error: 'Not Found' }, { status: 404 })
  }
  try {
    const authUser = await getCurrentUser();
    if (!authUser) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await req.json().catch(() => ({}));
    const parseResult = WorkflowRepairSchema.safeParse(body);
    if (!parseResult.success) {
      return NextResponse.json(
        { error: 'Invalid repair request', details: parseResult.error.format() },
        { status: 400 }
      );
    }

    const { moduleCode, entityType, entityId } = parseResult.data;
    const userId = authUser.id && !isNaN(Number(authUser.id)) ? Number(authUser.id) : undefined;

    const result = await workflowRepairService.repairWorkflow({
      moduleCode: normalizeModuleCode(moduleCode),
      entityType: normalizeCheckableEntityType(entityType),
      entityId,
      userId,
      role: authUser.roles?.[0],
    });

    if (result.isFailure) {
      return NextResponse.json({ error: String(result.error) }, { status: 400 });
    }

    return NextResponse.json({ ok: true, ...result.value });
  } catch (error: any) {
    console.error('[WorkflowRepairAPI] Error executing repair:', error);
    return NextResponse.json(
      { error: error?.message || 'Failed to execute workflow repair' },
      { status: 500 }
    );
  }
}
