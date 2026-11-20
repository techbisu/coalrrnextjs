import { NextRequest, NextResponse } from 'next/server';
import { authorizeApi } from '@/core/authorization/middleware/authorize';
import { manualMilestoneService } from '@/core/workflow/services/ManualMilestoneService';
import { MILESTONE_ALLOWED_ROLES } from '@/core/config/milestone.config';
import { hasAnyRole, isPrivileged } from '@/core/authorization/utils/auth-user-guards';

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string, milestoneId: string }> }
) {
  const auth = await authorizeApi('proposal.edit');
  if (!auth.success) return auth.response;

  const hasAllowedRole = hasAnyRole(auth.user, MILESTONE_ALLOWED_ROLES as unknown as string[]) || isPrivileged(auth.user);
  if (!hasAllowedRole) {
    return NextResponse.json({ error: 'Forbidden', message: 'You do not have permission to edit milestones' }, { status: 403 });
  }

  const { id, milestoneId } = await params;
  
  try {
    const body = await request.json();
    const { milestone_type, authority, reference_no, outcome, remarks, document_id } = body;

    const result = await manualMilestoneService.updateMilestone(
      id,
      milestoneId,
      {
        milestone_type,
        authority,
        reference_no,
        outcome,
        remarks,
        document_id,
        user_id: String(auth.user?.id || 'system'),
      },
      auth.user
    );

    if (!result.isSuccess) {
      if (result.error === 'Milestone not found') {
        return NextResponse.json({ error: 'Not Found', message: result.error }, { status: 404 });
      }
      const isForbidden = result.error.includes('claimed') || result.error.includes('terminal state');
      return NextResponse.json(
        { error: isForbidden ? 'Forbidden' : 'Failed to update milestone', message: result.error },
        { status: isForbidden ? 403 : 500 }
      );
    }

    return NextResponse.json(result.value, { status: 200 });
  } catch (error: any) {
    console.error('Error updating milestone:', error);
    return NextResponse.json({ error: 'Failed to update milestone', message: error.message }, { status: 500 });
  }
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string, milestoneId: string }> }
) {
  const auth = await authorizeApi('proposal.edit');
  if (!auth.success) return auth.response;

  const hasAllowedRole = hasAnyRole(auth.user, MILESTONE_ALLOWED_ROLES as unknown as string[]) || isPrivileged(auth.user);
  if (!hasAllowedRole) {
    return NextResponse.json({ error: 'Forbidden', message: 'You do not have permission to delete milestones' }, { status: 403 });
  }

  const { id, milestoneId } = await params;

  try {
    const result = await manualMilestoneService.deleteMilestone(
      id,
      milestoneId,
      auth.user?.id,
      auth.user
    );

    if (!result.isSuccess) {
      if (result.error === 'Milestone not found') {
        return NextResponse.json({ error: 'Not Found', message: result.error }, { status: 404 });
      }
      const isForbidden = result.error.includes('claimed') || result.error.includes('terminal state');
      return NextResponse.json(
        { error: isForbidden ? 'Forbidden' : 'Failed to delete milestone', message: result.error },
        { status: isForbidden ? 403 : 500 }
      );
    }

    return NextResponse.json({ success: true }, { status: 200 });
  } catch (error: any) {
    console.error('Error deleting milestone:', error);
    return NextResponse.json({ error: 'Failed to delete milestone', message: error.message }, { status: 500 });
  }
}
