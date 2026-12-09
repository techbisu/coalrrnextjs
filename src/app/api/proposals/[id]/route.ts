import { NextRequest, NextResponse } from 'next/server';
import { authorizeApi } from '@/core/authorization/middleware/authorize';
import { getProposalDetailsUseCase, updateProposalUseCase } from '@/infrastructure/di/Container';
import { runWithRequestContext } from '@/core/context/RequestContext';
import { UpdateProposalSchema } from '@/shared/schemas/proposal.schema';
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
        const idParsed = z.string().uuid('validation.invalid_uuid').safeParse(paramsData.id);
        if (!idParsed.success) {
          return NextResponse.json(
            { error: idParsed.error.issues[0]?.message || 'validation.invalid_uuid' },
            { status: 400 }
          );
        }
        const proposalId = idParsed.data;

        const body = await request.json();
        const bodyParsed = UpdateProposalSchema.safeParse(body);
        if (!bodyParsed.success) {
          return NextResponse.json(
            {
              error: bodyParsed.error.issues[0]?.message || 'validation.invalid_input',
              details: bodyParsed.error.flatten(),
            },
            { status: 400 }
          );
        }

        const data = bodyParsed.data;
        const result = await updateProposalUseCase.execute({
          proposalId,
          user_id: userId,
          userId,
          tenantId,
          tenantContext,
          proposalTitle: data.proposal_title ?? data.proposalTitle,
          description: data.description,
          area_office: data.area_office,
          adjacent_collieries: data.adjacent_collieries,
          notification_date: data.notification_date ? new Date(data.notification_date) : undefined,
          rate_tenancy_land_with_emp: data.rate_tenancy_land_with_emp,
          rate_tenancy_land_no_emp: data.rate_tenancy_land_no_emp,
          rate_govt_land: data.rate_govt_land,
          rate_forest_land: data.rate_forest_land,
        });

        if (result.isFailure) {
          if (String(result.error).includes('not found')) {
            return NextResponse.json({ error: 'Proposal not found' }, { status: 404 });
          }
          return NextResponse.json({ error: result.error }, { status: 400 });
        }

        return NextResponse.json({ success: true, data: result.value }, { status: 200 });
      } catch (error: any) {
        console.error('Error updating proposal:', error);
        return NextResponse.json({ error: 'Internal server error', message: error.message }, { status: 500 });
      }
    }
  );
}
