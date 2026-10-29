import { NextRequest, NextResponse } from 'next/server'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { acqProposalRepository, updateProposalCostSheetUseCase } from '@/infrastructure/di/Container'
import { MODULE_CODES, resolveWorkflowCode } from '@/core/config/module-codes.config'
import { resolveCurrentState } from '@/core/workflow/services/resolveCurrentState'
import { workflowStateService } from '@/core/workflow/services/WorkflowStateService'

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await authorizeApi('proposal.view')
  if (!auth.success) {
      return auth.response;
    }

  try {
    const { id } = await params
    const proposal = await acqProposalRepository.getProposalById(id)

    if (!proposal) {
      return NextResponse.json({ error: `Proposal '${id}' not found` }, { status: 404 })
    }

    return NextResponse.json({
      success: true,
      proposal_id: id,
      cost_sheet: {
        total_land_cost_est: proposal.total_land_cost_est ?? 0,
        total_rehab_cost_est: proposal.total_rehab_cost_est ?? 0,
        total_employment_cost_est: proposal.total_employment_cost_est ?? 0,
        registration_cost_est: proposal.registration_cost_est ?? 0,
        mutation_cost_est: proposal.mutation_cost_est ?? 0,
        other_costs_est: proposal.other_costs_est ?? 0,
        grand_total_cost_est: proposal.grand_total_cost_est ?? 0,
        rate_tenancy_land_with_emp: proposal.rate_tenancy_land_with_emp ?? 0,
        rate_tenancy_land_no_emp: proposal.rate_tenancy_land_no_emp ?? 0,
        rate_govt_land: proposal.rate_govt_land ?? 0,
        rate_forest_land: proposal.rate_forest_land ?? 0,
        employment_proposed_count: proposal.employment_proposed_count ?? 0,
      }
    })
  } catch (error: any) {
    console.error('Error fetching proposal cost sheet:', error)
    return NextResponse.json(
      { error: 'Failed to fetch proposal cost sheet' },
      { status: 500 }
    )
  }
}

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await authorizeApi('proposal.edit')
  if (!auth.success) {
      return auth.response;
    }

  try {
    const { id } = await params
    const proposal = await acqProposalRepository.getProposalById(id)
    if (!proposal) {
      return NextResponse.json({ error: `Proposal '${id}' not found` }, { status: 404 })
    }

    const wfCode = resolveWorkflowCode(MODULE_CODES.LAND_SCHEDULE, proposal.acq_mode_id);
    const state = await resolveCurrentState(id).catch(() => proposal.overall_status);
    const isEditable = await workflowStateService.allowsEdit(wfCode, state);
    if (!isEditable) {
      return NextResponse.json(
        { error: 'Calculation sheet is locked. Cost calculations can only be edited during the Drafting or LimitBreached state.' },
        { status: 409 }
      )
    }

    const body = await request.json()

    const result = await updateProposalCostSheetUseCase.execute(id, body)

    if (!result.isSuccess) {
      const errorMsg = typeof result.error === 'string' ? result.error : result.error?.message || 'Failed to update cost sheet'
      const status = errorMsg.includes('locked') ? 409 : 400
      return NextResponse.json(
        { error: errorMsg },
        { status }
      )
    }

    const updatedProp = result.value

    // Auto-complete workflow task if present
    try {
      const rawUserId = auth.user?.id;
      const numericUserId = rawUserId !== undefined && rawUserId !== null && !isNaN(Number(rawUserId))
        ? Number(rawUserId)
        : null;

      if (numericUserId !== null) {
        const { LandAcqWorkflowService } = await import('@/modules/land-acquisition/services/LandAcqWorkflowService');
        const landAcqSvc = new LandAcqWorkflowService();
        await landAcqSvc.onCostCalcSubmitted(id, numericUserId, { user: auth.user, isPrivileged: true });
      } else {
        console.warn(`[ProposalCostSheetAPI] Skipping workflow onCostCalcSubmitted: invalid or missing numeric user ID for proposal ${id}`, { userId: rawUserId });
      }
    } catch(err) {
       console.error('Failed to auto-complete cost calc task', err);
    }

    return NextResponse.json({
      success: true,
      proposal_id: id,
      cost_sheet: {
        total_land_cost_est: updatedProp.total_land_cost_est ?? 0,
        total_rehab_cost_est: updatedProp.total_rehab_cost_est ?? 0,
        total_employment_cost_est: updatedProp.total_employment_cost_est ?? 0,
        registration_cost_est: updatedProp.registration_cost_est ?? 0,
        mutation_cost_est: updatedProp.mutation_cost_est ?? 0,
        other_costs_est: updatedProp.other_costs_est ?? 0,
        grand_total_cost_est: updatedProp.grand_total_cost_est ?? 0,
        rate_tenancy_land_with_emp: updatedProp.rate_tenancy_land_with_emp ?? 0,
        rate_tenancy_land_no_emp: updatedProp.rate_tenancy_land_no_emp ?? 0,
        rate_govt_land: updatedProp.rate_govt_land ?? 0,
        rate_forest_land: updatedProp.rate_forest_land ?? 0,
        employment_proposed_count: updatedProp.employment_proposed_count ?? 0,
      }
    })
  } catch (error: any) {
    console.error('Error updating proposal cost sheet:', error)
    return NextResponse.json(
      { error: 'Failed to update proposal cost sheet' },
      { status: 500 }
    )
  }
}

export async function PUT(
  request: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  return PATCH(request, context)
}
