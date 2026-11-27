import { NextRequest, NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth';
import { workflowRepairService } from '@/core/workflow/services/WorkflowRepairService';
import { normalizeModuleCode, normalizeCheckableEntityType } from '@/core/config/module-codes.config';
import { z } from 'zod';

/**
 * POST /api/workflow/snapshot/[moduleCode]/[entityType]/[entityId]/repair
 * Route-parameterized explicit workflow repair endpoint.
 */
export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ moduleCode: string; entityType: string; entityId: string }> }
) {
  // SECURITY: Explicit workflow repair endpoint is restricted to development environments only.
  if (process.env.NODE_ENV !== 'development') {
    return NextResponse.json({ error: 'Not Found' }, { status: 404 })
  }
  try {
    const { moduleCode, entityType, entityId } = await params;
    if (!moduleCode || !entityType || !entityId) {
      return NextResponse.json(
        { error: 'Missing required parameters: moduleCode, entityType, and entityId are required' },
        { status: 400 }
      );
    }

    const canonicalModule = normalizeModuleCode(moduleCode);
    const canonicalEntityType = normalizeCheckableEntityType(entityType);

    const authUser = await getCurrentUser();
    if (!authUser) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    // Body-safeParse (empty body expected)
    const body = await req.json().catch(() => ({}))
    const parsed = z.object({}).optional().safeParse(body)
    if (!parsed.success) {
      return NextResponse.json({ error: 'Invalid request body' }, { status: 400 })
    }

    const userId = authUser.id && !isNaN(Number(authUser.id)) ? Number(authUser.id) : undefined;

    const result = await workflowRepairService.repairWorkflow({
      moduleCode: canonicalModule,
      entityType: canonicalEntityType,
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
