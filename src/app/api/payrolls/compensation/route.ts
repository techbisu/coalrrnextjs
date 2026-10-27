import { ok, badRequest, serverError, readJson } from '../../_lib';
import type { NextRequest } from 'next/server';
import { authorizeApi } from '@/core/authorization/middleware/authorize';
import { calculateProposalCompensationUseCase } from '@/infrastructure/di/Container';
import { CalculateProposalCompensationSchema } from '@/shared/schemas/compensation-payroll.schema';

export async function POST(req: NextRequest) {
  try {
    const auth = await authorizeApi(['payroll.create', 'payroll.edit']);
    if (!auth.success) return auth.response;

    const body = await readJson<Record<string, unknown>>(req);
    if (!body) return badRequest('Invalid JSON request body');

    const parsed = CalculateProposalCompensationSchema.safeParse({
      ...body,
      created_by: auth.user.id,
    });

    if (!parsed.success) {
      return badRequest(
        `Validation failed: ${parsed.error.issues.map((i) => i.message).join(', ')}`
      );
    }

    const result = await calculateProposalCompensationUseCase.execute(parsed.data);

    if (result.isFailure) {
      return badRequest(String(result.error));
    }

    return ok(result.value);
  } catch (e) {
    return serverError('Failed to calculate proposal compensation', e instanceof Error ? e.message : String(e));
  }
}
