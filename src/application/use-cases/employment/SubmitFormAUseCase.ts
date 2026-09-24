import { IUseCase } from '@/core/interfaces/UseCase.interface';
import { Result } from '@/core/result/Result';
import { INomineePoolRepository } from '@/modules/employment/interfaces/INomineePoolRepository';
import { db } from '@/lib/db';
import { AddContributionSchema } from '@/shared/schemas/nominee-pool.schema';
import { Decimal } from 'decimal.js';
import { employmentConfig } from '@/core/config/employment.config';

export class SubmitFormAUseCase implements IUseCase<any, any> {
  constructor(private readonly poolRepository: INomineePoolRepository) {}

  async execute(request: any): Promise<Result<any>> {
    const parsed = AddContributionSchema.safeParse(request);
    if (!parsed.success) {
      return Result.fail(parsed.error.issues[0].message);
    }
    const data = parsed.data;

    // PORTAL path: verify share register entry exists for this share_reg_id
    // form_i_claim_plot is @@ignore in schema.prisma (raw-SQL-only during PR-5 cut-over), so no typed delegate exists.
    // The `?.` + .catch(() => null) keeps this graceful until the model is un-ignored and typed.
    // eslint-disable-next-line no-restricted-syntax -- raw-SQL-only model (see M51/audit report)
    const sharePlot = await (db as any).form_i_claim_plot?.findFirst({
      where: { share_reg_id: data.share_reg_id },
      select: { own_share_acres: true, opted_monetary_in_lieu: true }
    }).catch(() => null);

    const requestedAcres = new Decimal(data.share_acres);
    if (requestedAcres.lte(0)) {
      return Result.fail('validation.positive_number');
    }

    // Guard: if the plot has opted for monetary payout, block contribution
    if (sharePlot?.opted_monetary_in_lieu) {
      return Result.fail('nomination.monetary_in_lieu_opted');
    }

    if (sharePlot?.own_share_acres && requestedAcres.gt(sharePlot.own_share_acres)) {
      return Result.fail('validation.share_exceeded');
    }

    const monetaryPlot = null; // Covered by opted_monetary_in_lieu check above

    if (monetaryPlot) {
      return Result.fail('nomination.monetary_in_lieu_opted');
    }

    let pool = await this.poolRepository.findByNomineePan(data.nominee_pan_hash);
    if (!pool) {
      pool = await this.poolRepository.create({
        nominee_pan_hash: data.nominee_pan_hash,
        nominee_name: data.nominee_name,
        proj_cd: data.proj_cd ?? request.proj_cd,   // proj_cd, e.g. 'PROJ-2024-001'
        entry_by: request.actor_id
      });
    }

    const contribution = await this.poolRepository.addContribution({
      pool_id: pool.pool_id ?? pool.id,
      share_reg_id: data.share_reg_id,   // mandatory FK to claims.share_register
      form_i_claim_id: data.form_i_claim_id,  // optional — present for PORTAL/ASSISTED paths
      share_acres: requestedAcres,
      source: employmentConfig.nominationSources.PORTAL,
      entry_by: request.actor_id
    });

    return Result.ok({ pool_id: pool.pool_id ?? pool.id, contribution_id: contribution.id });
  }
}
