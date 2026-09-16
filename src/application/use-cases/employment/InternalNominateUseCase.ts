import { IUseCase } from '@/core/interfaces/UseCase.interface';
import { Result } from '@/core/result/Result';
import { INomineePoolRepository } from '@/modules/employment/interfaces/INomineePoolRepository';
import { InternalNominateSchema } from '@/shared/schemas/nominee-pool.schema';
import { db } from '@/lib/db';
import { Decimal } from 'decimal.js';
import { employmentConfig } from '@/core/config/employment.config';

export class InternalNominateUseCase implements IUseCase<any, any> {
  constructor(private readonly poolRepository: INomineePoolRepository) {}

  async execute(request: any): Promise<Result<any>> {
    const parsed = InternalNominateSchema.safeParse(request);
    if (!parsed.success) {
      return Result.fail(parsed.error.issues[0].message);
    }
    const data = parsed.data;

    // INTERNAL path: resolve share acres from form_i_claim_plot (RoR reference).
    // No Form-I exists for this path — form_i_claim_id will be NULL.
    // form_i_claim_plot is @@ignore in schema.prisma (raw-SQL-only during PR-5 cut-over), so no typed delegate exists.
    // The `?.` + .catch(() => null) keeps this graceful until the model is un-ignored and typed.
    // eslint-disable-next-line no-restricted-syntax -- raw-SQL-only model (see M51/audit report)
    const sharePlot = await (db as any).form_i_claim_plot?.findFirst({
      where: { share_reg_id: data.share_reg_id },
      select: { own_share_acres: true },
    }).catch(() => null);
    if (!sharePlot || sharePlot.own_share_acres == null) {
      return Result.fail('SHARE_NOT_FOUND_IN_REGISTER');
    }
    const resolvedAcres = new Decimal(sharePlot.own_share_acres.toString());

    let pool = await this.poolRepository.findByNomineePan(data.nominee_pan_hash);
    if (!pool) {
      pool = await this.poolRepository.create({
        nominee_pan_hash: data.nominee_pan_hash,
        nominee_name: data.nominee_name,
        proj_cd: data.proj_cd,   // proj_cd from InternalNominateSchema (optional — guard throws if absent)
        entry_by: request.actor_id
      });
    }

    await this.poolRepository.addContribution({
      pool_id: pool.pool_id ?? pool.id,
      share_reg_id: data.share_reg_id,   // mandatory FK — share_reg_id goes to share_reg_id
      // form_i_claim_id intentionally omitted (INTERNAL path has no Form-I)
      share_acres: resolvedAcres,
      source: employmentConfig.nominationSources.INTERNAL,
      entry_by: request.actor_id
    });

    return Result.ok({ pool_id: pool.pool_id ?? pool.id });
  }
}
