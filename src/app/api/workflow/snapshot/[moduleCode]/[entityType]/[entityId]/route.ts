import { NextRequest, NextResponse } from 'next/server';
import { getCurrentUser } from '@/lib/auth';
import { workflowSnapshotQueryService } from '@/core/workflow/services/WorkflowSnapshotQueryService';
import { normalizeModuleCode, normalizeCheckableEntityType } from '@/core/config/module-codes.config';

export async function GET(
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

    const canonicalModule = normalizeModuleCode(moduleCode);
    const canonicalEntityType = normalizeCheckableEntityType(entityType);

    const authUser = await getCurrentUser();

    // Authorization context is built ONLY from the server-resolved identity.
    // The client's x-user-role header may SELECT among the user's own roles
    // (UI convenience for multi-role officers) but can never INJECT a role the
    // user does not hold — foreign header values are ignored.
    const providedRole = req.headers.get('x-user-role');
    const serverRoles: string[] = authUser?.roles || [];
    const requestedRole = providedRole && serverRoles.some(r => r.toLowerCase() === providedRole.toLowerCase())
      ? providedRole
      : undefined;
    const userRoleCandidates = [
      ...serverRoles,
      ...(authUser?.designation ? [authUser.designation] : [])
    ];

    const { RoleHierarchyResolver } = await import('@/core/authorization/services/RoleHierarchyResolver');
    const { ROLE_NAMES, TIER_PERMISSION_CODES } = await import('@/core/config/rbac.config');
    const userPerms = authUser?.permissions || [];
    const matchingRole = userRoleCandidates.find((r) =>
      RoleHierarchyResolver.matches(r, ROLE_NAMES.GM_LRE, userPerms) ||
      RoleHierarchyResolver.matches(r, ROLE_NAMES.LAND_OFFICER_LRE, userPerms) ||
      RoleHierarchyResolver.matches(r, TIER_PERMISSION_CODES.AREA_OFFICE, userPerms)
    );

    const userRole =
      requestedRole ||
      matchingRole ||
      userRoleCandidates.find((r) => r && r !== TIER_PERMISSION_CODES.UNIT_OFFICE) ||
      userRoleCandidates[0] ||
      ROLE_NAMES.UNIT_SURVEYOR;
    const userId = authUser?.id;
    const numericUserId = userId && !isNaN(Number(userId)) ? Number(userId) : undefined;
    const userName = authUser?.name;
    const userEmail = authUser?.email ?? undefined;

    const userAreaName = authUser?.scope?.area_name || authUser?.scope?.area_cd || undefined;
    const userCollieryName = authUser?.scope?.mine_name || authUser?.scope?.mine_cd || undefined;

    const snapshot = await workflowSnapshotQueryService.getSnapshot(
      canonicalModule,
      canonicalEntityType,
      entityId,
      {
        userId: numericUserId,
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

    if (snapshot.currentState.stateCode === 'NOT_FOUND') {
      return NextResponse.json(
        { error: `Workflow entity not found for ${entityType}/${entityId}` },
        { status: 404 }
      );
    }

    return NextResponse.json(snapshot);
  } catch (error: any) {
    console.error('[WorkflowSnapshotAPI] Error generating snapshot:', error);
    return NextResponse.json(
      { error: error?.message || 'Failed to generate workflow snapshot' },
      { status: 500 }
    );
  }
}
