import { NextRequest, NextResponse } from 'next/server';
import { AddPlotsSchema } from '@/core/validation/schemas/plot-schedule.schema';
import { addPlotsToProposalUseCase } from '@/infrastructure/di/Container';
import { generatePlotNo } from '@/shared/utils/plot.utils';
import { db } from '@/lib/db';
import { authorizeApi } from '@/core/authorization/middleware/authorize';
import { withRequestContext } from '@/app/api/_server';
import { CHECKABLE_ENTITY_TYPES, isDraftingState } from '@/core/config/module-codes.config';

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  return withRequestContext(request, async () => {
    const auth = await authorizeApi(['proposal.view', 'paf.view']);
    if (!auth.success) return auth.response;

    try {
      const { id: proposalId } = await params;
      const plots = await db.plot_schedule.findMany({
        where: {
          proposal_id: proposalId,
          del_ts: null,
          acq_status: { notIn: ['CANCELLED', 'WITHDRAWN', 'CLOSED'] }
        },
        select: {
          schedule_id: true,
          plot_no: true,
          mouza_lgd: true,
          to_be_acquired_area: true,
          acq_status: true,
        },
        orderBy: { plot_no: 'asc' }
      });

      const mouzaLgds = Array.from(new Set(plots.map((p) => p.mouza_lgd)));
      const mouzas = mouzaLgds.length > 0
        ? await db.mouza.findMany({
            where: { mouza_lgd: { in: mouzaLgds } },
            select: { mouza_lgd: true, mouza_en: true }
          })
        : [];
      const mouzaMap = new Map(mouzas.map((m) => [m.mouza_lgd.toString(), m.mouza_en]));

      return NextResponse.json({
        success: true,
        data: plots.map((p) => ({
          schedule_id: Number(p.schedule_id),
          plot_no: p.plot_no,
          mouza_lgd: Number(p.mouza_lgd),
          mouza_name: mouzaMap.get(p.mouza_lgd.toString()) || '',
          area_acres: Number(p.to_be_acquired_area),
          acq_status: p.acq_status,
        }))
      });
    } catch (error: any) {
      console.error('Error fetching proposal plots:', error);
      return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
    }
  });
}

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  return withRequestContext(request, async () => {
    const auth = await authorizeApi('proposal.addplot');
    if (!auth.success) return auth.response;
    const userId = auth.user?.id || auth.user?.email || auth.user?.name || 'system';

  try {
    const paramsData = await params;
    const proposalId = paramsData.id;

    const proposal = await db.acq_proposal.findUnique({
      where: { proposal_id: proposalId },
      include: { area: { select: { state_lgd: true } } }
    });

    if (!proposal) {
      return NextResponse.json({ error: 'Proposal not found' }, { status: 404 });
    }

    const flag = await db.entity_flag.findUnique({
      where: {
        entity_type_entity_id_flag_code: {
          entity_type: CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
          entity_id: proposalId,
          flag_code: 'plots_locked',
        }
      }
    }).catch(() => null);

    const isLimitBreached = proposal.overall_status === 'LimitBreached' || proposal.current_stage_cd === 'LimitBreached' || (proposal as any).is_limit_breached === true;
    const isPlotsLocked = (flag?.flag_value === true || (proposal as any).plots_locked === true) && !isLimitBreached;
    const isDrafting = (isDraftingState(proposal.overall_status) || isDraftingState(proposal.current_stage_cd) || isLimitBreached) && !isPlotsLocked;
    if (!isDrafting) {
      return NextResponse.json(
        { error: 'Plot schedule is locked. Plot modifications are strictly restricted to the Drafting state.' },
        { status: 409 }
      );
    }

    const body = await request.json();
    
    const parseResult = AddPlotsSchema.safeParse(body);
    if (!parseResult.success) {
      return NextResponse.json(
        { error: 'Invalid input', details: parseResult.error.flatten() }, 
        { status: 400 }
      );
    }

    const validatedData = parseResult.data;
    const mouzaLgd = Number(validatedData.plots[0].mouza_lgd);

    const mouzaData = await db.mouza.findUnique({
      where: { mouza_lgd: BigInt(mouzaLgd) },
      select: {
        jl_no: true,
        state_lgd: true,
        district_lgd: true,
        block_lgd: true
      }
    });

    let stateLgd = mouzaData?.state_lgd?.toString();

    // Fallback to proposal's area state_lgd if mouza is missing it
    if (!stateLgd) {
      stateLgd = proposal?.area?.state_lgd?.toString();
    }
    
    // If still missing, check if UI passed it
    if (!stateLgd && validatedData.plots[0].state_lgd) {
      stateLgd = validatedData.plots[0].state_lgd.toString();
    }
    
    stateLgd = stateLgd || '';

    // Map to DTOs
    const plotDTOs = validatedData.plots.map(p => {
      const actualPlotNo = generatePlotNo({
        stateLgd,
        mouzaLgd: p.mouza_lgd,
        plotTy: p.plot_ty || '',
        plotNumber: p.plot_number || '',
        bataNo: p.bata_no
      });
      // Override the frontend plot_no with the backend generated one just in case
      p.plot_no = actualPlotNo;

      return {
        proposal_id: proposalId,
        plot_no: actualPlotNo,
        plot_ty: p.plot_ty,
        plot_number: p.plot_number,
        bata_no: p.bata_no,
        opt_plot_ty: p.opt_plot_ty,
        opt_plot: p.opt_plot,
        opt_bata: p.opt_bata,
        mouza_lgd: Number(p.mouza_lgd),
        jl_no: mouzaData?.jl_no || undefined,
        state_lgd: mouzaData?.state_lgd ? Number(mouzaData.state_lgd) : (p.state_lgd ? Number(p.state_lgd) : undefined),
        district_lgd: mouzaData?.district_lgd ? Number(mouzaData.district_lgd) : undefined,
        block_lgd: mouzaData?.block_lgd ? Number(mouzaData.block_lgd) : undefined,
        ps_lgd: (mouzaData as any)?.ps_lgd ? Number((mouzaData as any).ps_lgd) : undefined,
        total_ror_area: p.total_ror_area || 0,
        to_be_acquired_area: p.to_be_acquired_area || 0,
        acq_status: p.acq_status,
        entry_by: userId
      };
    });

    const landTypeDTOs = validatedData.plots.flatMap(p => 
      (p.land_types || []).flatMap(lt => 
        (lt.sub_types || []).map(sub => ({
          schedule_id: p.plot_no,
          landt_id: Number(lt.landt_id),
          sub_landt_id: Number(sub.sub_landt_id),
          area: lt.area || p.to_be_acquired_area || p.total_ror_area || 0,
          area_to_acquire: sub.area_to_acquire || lt.area || p.to_be_acquired_area || p.total_ror_area || 0,
          use_purpose: lt.use_purpose || 'EXCAVATION'
        }))
      )
    );

    const result = await addPlotsToProposalUseCase.execute({
      proposalId,
      plots: plotDTOs,
      landTypes: landTypeDTOs,
      mouzaLgd,
      userId: userId
    });

    if (result.isFailure) {
      return NextResponse.json({ error: result.error }, { status: 409 });
    }

    return NextResponse.json({ success: true }, { status: 201 });
  } catch (error: any) {
    console.error('Error adding plots:', error);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
  }
  });
}
