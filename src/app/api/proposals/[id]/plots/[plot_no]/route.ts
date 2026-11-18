import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { authorizeApi } from '@/core/authorization/middleware/authorize';
import { updatePlotUseCase, deletePlotUseCase, acqProposalRepository } from '@/infrastructure/di/Container';
import { PlotScheduleSchema } from '@/shared/schemas/plot-schedule.schema';
import { generatePlotNo } from '@/shared/utils/plot.utils';
import { runWithRequestContext } from '@/core/context/RequestContext';

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string, plot_no: string }> }
) {
  const auth = await authorizeApi('proposal.view');
  if (!auth.success) return auth.response;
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
      const paramsData = await params;
      try {
        const responseData = await acqProposalRepository.getPlotDetails(BigInt(paramsData.plot_no), paramsData.id);
        if (!responseData) {
          return NextResponse.json({ error: 'Plot not found' }, { status: 404 });
        }

        return NextResponse.json(responseData);
      } catch (error) {
        return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
      }
    }
  );
}

export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string, plot_no: string }> }
) {
  const auth = await authorizeApi('proposal.addplot');
  if (!auth.success) return auth.response;
  const user = auth.user;
  const tenantId = user?.tenant_id || 'DEFAULT_TENANT';
  const userId = String(user?.id || user?.email || user?.name || 'system');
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
      const paramsData = await params;
      const proposalId = paramsData.id;

      try {
        const lockCheck = await acqProposalRepository.checkPlotModificationAllowed(proposalId);
        if (!lockCheck.allowed) {
          if (lockCheck.reason === 'NOT_FOUND') {
            return NextResponse.json({ error: 'Proposal not found' }, { status: 404 });
          }
          return NextResponse.json(
            { error: 'Plot schedule is locked. Plot modifications are strictly restricted to the Drafting state.' },
            { status: 409 }
          );
        }

        const body = await request.json();
        const parsed = PlotScheduleSchema.safeParse(body);
        if (!parsed.success) {
          return NextResponse.json({ error: 'Validation failed', details: parsed.error.format() }, { status: 400 });
        }
        const validatedData = parsed.data;

        const mouzaData = await acqProposalRepository.getMouzaDetails(BigInt(validatedData.mouza_lgd));
        const stateLgd = mouzaData?.state_lgd?.toString() || '';
        
        validatedData.plot_no = generatePlotNo({
          stateLgd,
          mouzaLgd: validatedData.mouza_lgd,
          plotTy: validatedData.plot_ty || '',
          plotNumber: validatedData.plot_number || '',
          bataNo: validatedData.bata_no
        });

        const plotDTO = {
          proposal_id: proposalId,
          plot_no: validatedData.plot_no,
          plot_ty: validatedData.plot_ty,
          plot_number: validatedData.plot_number,
          bata_no: validatedData.bata_no,
          opt_plot_ty: validatedData.opt_plot_ty,
          opt_plot: validatedData.opt_plot,
          opt_bata: validatedData.opt_bata,
          mouza_lgd: Number(validatedData.mouza_lgd),
          jl_no: mouzaData?.jl_no || undefined,
          state_lgd: mouzaData?.state_lgd ? Number(mouzaData.state_lgd) : (validatedData.state_lgd ? Number(validatedData.state_lgd) : undefined),
          district_lgd: mouzaData?.district_lgd ? Number(mouzaData.district_lgd) : undefined,
          block_lgd: mouzaData?.block_lgd ? Number(mouzaData.block_lgd) : undefined,
          ps_lgd: (mouzaData as any)?.ps_lgd ? Number((mouzaData as any).ps_lgd) : undefined,
          total_ror_area: validatedData.total_ror_area || 0,
          previously_purchased_area: validatedData.previously_purchased_area || 0,
          to_be_acquired_area: validatedData.to_be_acquired_area || 0,
          acq_status: validatedData.acq_status,
          entry_by: userId
        };

        const landTypesDTO = validatedData.land_types.flatMap(lt => 
          lt.sub_types.map(sub => ({
            schedule_id: paramsData.plot_no,
            landt_id: Number(lt.landt_id),
            sub_landt_id: Number(sub.sub_landt_id),
            area: lt.area,
            area_to_acquire: sub.area_to_acquire,
            use_purpose: lt.use_purpose || 'EXCAVATION'
          }))
        );

        const plotInfo = await acqProposalRepository.getPlotScheduleById(BigInt(paramsData.plot_no));
        if (!plotInfo) return NextResponse.json({ error: 'Plot not found' }, { status: 404 });

        const result = await updatePlotUseCase.execute({
          proposalId,
          plotNo: plotInfo.plot_no,
          plotData: plotDTO,
          landTypesData: landTypesDTO,
          userId: userId,
          tenantId,
          tenantContext,
        });

        if (result.isFailure) {
          return NextResponse.json({ error: result.error }, { status: 409 });
        }

        return NextResponse.json({ message: 'Plot updated successfully' }, { status: 200 }); 
      } catch (error: any) {
        if (error instanceof z.ZodError) {
          return NextResponse.json({ error: 'Validation failed', details: (error as any).errors }, { status: 400 });
        }
        return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
      }
    }
  );
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string, plot_no: string }> }
) {
  const auth = await authorizeApi('proposal.addplot');
  if (!auth.success) return auth.response;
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
      const paramsData = await params;
      const proposalId = paramsData.id;

      try {
        const lockCheck = await acqProposalRepository.checkPlotModificationAllowed(proposalId);
        if (!lockCheck.allowed) {
          if (lockCheck.reason === 'NOT_FOUND') {
            return NextResponse.json({ error: 'Proposal not found' }, { status: 404 });
          }
          return NextResponse.json(
            { error: 'Plot schedule is locked. Plot modifications are strictly restricted to the Drafting state.' },
            { status: 409 }
          );
        }

        const plotInfo = await acqProposalRepository.getPlotScheduleById(BigInt(paramsData.plot_no));
        if (!plotInfo) return NextResponse.json({ error: 'Plot not found' }, { status: 404 });

        const result = await deletePlotUseCase.execute({
          proposalId,
          plotNo: plotInfo.plot_no,
          userId: userId,
          tenantId,
          tenantContext,
        });

        if (result.isFailure) {
          return NextResponse.json({ error: result.error }, { status: 409 });
        }

        return NextResponse.json({ message: 'Plot deleted successfully' }, { status: 200 }); 
      } catch (error) {
        return NextResponse.json({ error: 'Failed to delete plot' }, { status: 500 });
      }
    }
  );
}
