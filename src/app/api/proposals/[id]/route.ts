import { NextRequest, NextResponse } from 'next/server';
import { authorizeApi } from '@/core/authorization/middleware/authorize';
import { getProposalDetailsUseCase, updateProposalUseCase } from '@/infrastructure/di/Container';
import { runWithRequestContext } from '@/core/context/RequestContext';
import { z } from 'zod';

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await authorizeApi('proposal.view');
  if (!auth.success) {
      return auth.response;
    }

  const user = auth.user;
  const tenantId = user?.tenant_id || 'DEFAULT_TENANT';
  const userId = String(user?.id || 'system');

  return runWithRequestContext(
    {
      tenantId,
      userId,
      accessMode: 'user',
    },
    async () => {
      try {
        const paramsData = await params;
        const proposalId = paramsData.id;

        const result = await getProposalDetailsUseCase.execute({ proposalId });

        if (result.isFailure) {
          if (String(result.error).includes('not found')) {
            return NextResponse.json({ error: 'Proposal not found' }, { status: 404 });
          }
          return NextResponse.json({ error: result.error }, { status: 400 });
        }

        return NextResponse.json({ data: result.value }, { status: 200 });
      } catch (error: any) {
        console.error('Error fetching proposal details:', error);
        return NextResponse.json({ error: 'Internal server error', message: error.message }, { status: 500 });
      }
    }
  );
}

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await authorizeApi('proposal.edit');
  if (!auth.success) {
      return auth.response;
    }

  const user = auth.user;
  const tenantId = user?.tenant_id || 'DEFAULT_TENANT';
  const userId = String(user?.id || 'system');
  const tenantContext = {
    tenant_id: tenantId,
    user_id: userId,
    access_mode: 'user' as const,
  };

  return runWithRequestContext(
    {
      tenantId,
      userId,
      accessMode: 'user',
    },
    async () => {
      try {
        const paramsData = await params;
        const proposalId = paramsData.id;
        const body = await request.json();

        const result = await updateProposalUseCase.execute({
          proposalId,
          user_id: userId,
          userId,
          tenantId,
          tenantContext,
          ...body
        });

        if (result.isFailure) {
          if (String(result.error).includes('not found')) {
            return NextResponse.json({ error: 'Proposal not found' }, { status: 404 });
          }
          return NextResponse.json({ error: result.error }, { status: 400 });
        }

        // Auto-complete the ADJACENT_MINES_SELECTED workflow task when adjacent
        // mines are part of this update (otherwise the task can never complete and
        // the proposal can never leave the PREPARATION phase).
        if (body && Array.isArray(body.adjacent_collieries) && body.adjacent_collieries.length > 0) {
          try {
            const { LandAcqWorkflowService } = await import('@/modules/land-acquisition/services/LandAcqWorkflowService');
            await new LandAcqWorkflowService().onAdjacentMinesSelected(proposalId, Number(userId) || 1);
          } catch (wfErr: any) {
            console.error('[PATCH /api/proposals/:id] adjacent-mines task completion failed:', wfErr);
          }
        }

        return NextResponse.json({ success: true, data: result.value }, { status: 200 });
      } catch (error: any) {
        console.error('Error updating proposal:', error);
        return NextResponse.json({ error: 'Internal server error', message: error.message }, { status: 500 });
      }
    }
  );
}
