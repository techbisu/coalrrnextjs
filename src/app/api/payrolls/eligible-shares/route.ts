import { ok, badRequest, serverError } from '../../_lib';
import type { NextRequest } from 'next/server';
import { authorizeApi } from '@/core/authorization/middleware/authorize';
import { getEligibleSharesUseCase } from '@/infrastructure/di/Container';

export async function GET(req: NextRequest) {
  try {
    const auth = await authorizeApi('payroll.view');
    if (!auth.success) return auth.response;

    const { searchParams } = new URL(req.url);
    const proposalId = searchParams.get('proposal_id');

    if (!proposalId) {
      return badRequest('proposal_id query parameter is required');
    }

    const result = await getEligibleSharesUseCase.execute(proposalId);
    if (result.isFailure) {
      return serverError('Failed to fetch eligible shares', result.error);
    }

    return ok(result.value);
  } catch (e) {
    return serverError('Failed to fetch eligible shares', e instanceof Error ? e.message : String(e));
  }
}
