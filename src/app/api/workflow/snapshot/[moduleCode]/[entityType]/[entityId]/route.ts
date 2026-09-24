import { NextRequest, NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth';
import { db } from '@/lib/db';
import { workflowSnapshotQueryService } from '@/core/workflow/services/WorkflowSnapshotQueryService';

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ moduleCode: string; entityType: string; entityId: string }> }
) {
  try {
    const { moduleCode, entityType, entityId } = await params;
    const authUser = await getCurrentUser();

    const providedRole = req.headers.get('x-user-role');
    const userRoleCandidates = [
      ...(authUser?.roles || []),
      ...(authUser?.designation ? [authUser.designation] : []),
      ...(providedRole ? [providedRole] : [])
    ];

    const { RoleHierarchyResolver } = await import('@/core/authorization/services/RoleHierarchyResolver');
    const userPerms = authUser?.permissions || [];
    const matchingRole = userRoleCandidates.find((r) =>
      RoleHierarchyResolver.matches(r, 'gm_lre', userPerms) ||
      RoleHierarchyResolver.matches(r, 'area_office', userPerms) ||
      RoleHierarchyResolver.matches(r, 'gm_planning', userPerms) ||
      RoleHierarchyResolver.matches(r, 'gm_finance', userPerms) ||
      RoleHierarchyResolver.matches(r, 'board', userPerms)
    );

    const userRole = matchingRole || userRoleCandidates.find((r) => r && r !== 'unit_office') || userRoleCandidates[0] || 'unit_office';
    const userId = authUser?.id;
    const userName = authUser?.name;
    const userEmail = authUser?.email ?? undefined;

    const userAreaName = authUser?.scope?.area_name || authUser?.scope?.area_cd || undefined;
    const userCollieryName = authUser?.scope?.mine_name || authUser?.scope?.mine_cd || undefined;

    const snapshot = await workflowSnapshotQueryService.getSnapshot(
      moduleCode,
      entityType,
      entityId,
      {
        userId: userId ? Number(userId) : undefined,
        userName,
        userEmail,
        role: userRole,
        user: authUser
          ? {
              id: authUser.id,
              name: authUser.name,
              designation: authUser.designation || undefined,
              mobile: authUser.mobile || undefined,
              email: authUser.email || undefined,
              area_name: userAreaName,
              colliery_name: userCollieryName,
              roles: authUser.roles || [],
              permissions: authUser.permissions || [],
            }
          : undefined,
      }
    );

    return NextResponse.json(snapshot);
  } catch (error: any) {
    console.error('[WorkflowSnapshotAPI] Error generating snapshot:', error);
    return NextResponse.json(
      { error: error.message || 'Failed to generate workflow snapshot' },
      { status: 500 }
    );
  }
}
