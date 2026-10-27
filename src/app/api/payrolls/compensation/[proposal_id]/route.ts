import { ok, notFound, serverError } from '../../../_lib';
import type { NextRequest } from 'next/server';
import { authorizeApi } from '@/core/authorization/middleware/authorize';
import { payrollsRepository } from '@/infrastructure/di/Container';

type Ctx = { params: Promise<{ proposal_id: string }> };

export async function GET(_req: NextRequest, ctx: Ctx) {
  try {
    const auth = await authorizeApi('payroll.view');
    if (!auth.success) return auth.response;

    const { proposal_id } = await ctx.params;
    if (!proposal_id) return notFound('Proposal ID is required');

    const payroll = await payrollsRepository.findPayrollByProposalId(proposal_id);
    if (!payroll) {
      return notFound(`Compensation payroll not found for proposal: ${proposal_id}`);
    }

    const lines = payroll.compensation_payroll_line || [];

    return ok({
      payroll,
      lines,
      summary: {
        payroll_id: payroll.id,
        payroll_code: payroll.payroll_code,
        proposal_id: payroll.proposal_id,
        project_id: payroll.project_id,
        acq_mode_id: payroll.acq_mode_id,
        award_no: payroll.award_no,
        state: payroll.state,
        landowner_count: payroll.landowner_count || lines.length,
        total_award: payroll.total_award,
        multiplication_factor: payroll.multiplication_factor,
        is_s14_agreed: payroll.is_s14_agreed,
      },
    });
  } catch (e) {
    return serverError('Failed to fetch compensation payroll for proposal', e instanceof Error ? e.message : String(e));
  }
}
