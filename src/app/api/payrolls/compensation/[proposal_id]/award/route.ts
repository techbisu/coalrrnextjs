import { ok, badRequest, notFound, serverError, readJson } from '../../../../_lib';
import type { NextRequest } from 'next/server';
import { authorizeApi } from '@/core/authorization/middleware/authorize';
import { generateFormXXIIAwardUseCase } from '@/infrastructure/di/Container';
import { GenerateFormXXIIAwardSchema } from '@/shared/schemas/compensation-payroll.schema';

type Ctx = { params: Promise<{ proposal_id: string }> };

export async function POST(req: NextRequest, ctx: Ctx) {
  try {
    const auth = await authorizeApi(['payroll.award.publish', 'payroll.publish', 'payroll.award', 'payroll.edit']);
    if (!auth.success) return auth.response;

    const { proposal_id } = await ctx.params;
    if (!proposal_id) return notFound('Proposal ID is required');

    const body = (await readJson<Record<string, unknown>>(req)) || {};

    const parsed = GenerateFormXXIIAwardSchema.safeParse({
      ...body,
      proposal_id,
      published_by: (body.published_by as string) || auth.user.id,
    });

    if (!parsed.success) {
      return badRequest(
        `Validation failed: ${parsed.error.issues.map((i) => i.message).join(', ')}`
      );
    }

    const result = await generateFormXXIIAwardUseCase.execute({
      proposal_id,
      published_by: parsed.data.published_by,
      comments: parsed.data.comments,
      website_url: parsed.data.website_url || undefined,
      newspaper_references: parsed.data.newspaper_references,
      village_pasting_confirmed: parsed.data.village_pasting_confirmed,
    });

    if (result.isFailure) {
      if (String(result.error).includes('not found')) {
        return notFound(String(result.error));
      }
      return badRequest(String(result.error));
    }

    return ok(result.value);
  } catch (e) {
    return serverError('Failed to generate Form-XXII award', e instanceof Error ? e.message : String(e));
  }
}
