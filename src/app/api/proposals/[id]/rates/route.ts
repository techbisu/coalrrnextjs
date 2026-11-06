import { NextRequest, NextResponse } from 'next/server';
import { authorizeApi } from '@/core/authorization/middleware/authorize';
import { updateProposalRatesUseCase, acqProposalRepository } from '@/infrastructure/di/Container';
import { UpdateProposalRatesSchema } from '@/shared/schemas/proposal.schema';

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await authorizeApi('proposal.view');
  if (!auth.success) return auth.response;

  try {
    const { id } = await params;
    const proposal = await acqProposalRepository.getProposalById(id);
    if (!proposal) {
      return NextResponse.json({ error: 'Proposal not found' }, { status: 404 });
    }

    return NextResponse.json({
      success: true,
      data: {
        proposal_id: id,
        rate_tenancy_land_with_emp: proposal.rate_tenancy_land_with_emp ?? 0,
        rate_tenancy_land_no_emp: proposal.rate_tenancy_land_no_emp ?? 0,
        rate_govt_land: proposal.rate_govt_land ?? 0,
        rate_forest_land: proposal.rate_forest_land ?? 0,
      }
    });
  } catch (error: any) {
    console.error('Error fetching proposal rates:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await authorizeApi('proposal.edit');
  if (!auth.success) return auth.response;

  try {
    const { id } = await params;
    const body = await request.json();

    const parsed = UpdateProposalRatesSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: 'Invalid input', details: parsed.error.flatten() },
        { status: 400 }
      );
    }

    const result = await updateProposalRatesUseCase.execute({
      proposalId: id,
      rates: parsed.data,
      userId: auth.user!.id,
    });

    if (result.isFailure) {
      const errorMsg = String(result.error);
      const status = errorMsg.includes('locked') ? 409 : 400;
      return NextResponse.json({ error: errorMsg }, { status });
    }

    // Auto-complete cost calc task if present
    try {
      const { LandAcqWorkflowService } = await import('@/modules/land-acquisition/services/LandAcqWorkflowService');
      const landAcqSvc = new LandAcqWorkflowService();
      await landAcqSvc.onCostCalcSubmitted(id, auth.user.id, { user: auth.user, isPrivileged: true });
    } catch (err) {
      console.warn('[ProposalRatesAPI] Auto-complete cost calc task warning:', err);
    }

    // Publish WORKFLOW_UPDATED to trigger real-time SSE refresh
    try {
      const { EventBus } = await import('@/core/notifications/EventBus');
      const { MODULE_CODES } = await import('@/core/config/module-codes.config');
      await EventBus.publish({
        event_name: 'WORKFLOW_UPDATED',
        module: MODULE_CODES.LAND_SCHEDULE,
        entity_id: id,
        user_id: auth.user!.id,
        data: { action: 'rates_updated', proposal_id: id }
      });
    } catch (err) {
      console.warn('[ProposalRatesAPI] EventBus publish warning:', err);
    }

    return NextResponse.json({
      success: true,
      data: result.value,
      message: 'Per-acre valuation rates updated successfully',
    });
  } catch (error: any) {
    console.error('Error updating proposal rates:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
}

export async function PUT(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  return PATCH(request, context);
}
