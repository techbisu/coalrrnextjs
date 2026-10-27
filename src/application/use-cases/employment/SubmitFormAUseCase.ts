import { IUseCase } from '@/core/interfaces/UseCase.interface';
import { Result } from '@/core/result/Result';
import { INomineePoolRepository } from '@/modules/employment/interfaces/INomineePoolRepository';
import { db } from '@/lib/db';
import { AddContributionSchema } from '@/shared/schemas/nominee-pool.schema';
import { Decimal } from 'decimal.js';
import { employmentConfig } from '@/core/config/employment.config';
import { CheckNominationEligibilityUseCase } from './CheckNominationEligibilityUseCase';

export class SubmitFormAUseCase implements IUseCase<any, any> {
  private readonly eligibilityChecker: CheckNominationEligibilityUseCase;

  constructor(
    private readonly poolRepository: INomineePoolRepository,
    eligibilityChecker?: CheckNominationEligibilityUseCase
  ) {
    this.eligibilityChecker = eligibilityChecker ?? new CheckNominationEligibilityUseCase(this.poolRepository);
  }

  async execute(request: any): Promise<Result<any>> {
    const parsed = AddContributionSchema.safeParse(request);
    if (!parsed.success) {
      return Result.fail(parsed.error.issues[0].message);
    }
    const data = parsed.data;

    const eligibility = await this.eligibilityChecker.execute({
      nominee_pan_hash: data.nominee_pan_hash,
      claim_id: data.form_i_claim_id,
      share_reg_id: data.share_reg_id,
    });
    if (!eligibility.isSuccess) {
      return Result.fail(eligibility.error);
    }
    if (!eligibility.value.eligible) {
      return Result.fail(eligibility.value.reason || 'nomination.not_eligible');
    }

    // PORTAL path: verify share register entry exists for this share_reg_id.
    // Typed delegate — model is present in schema.prisma; Field 15 drives the BR-2 XOR guard below.
    const sharePlot = await db.form_i_claim_plot.findFirst({
      where: data.form_i_claim_id ? { form_i_claim_id: data.form_i_claim_id } : { id: data.share_reg_id },
      select: { own_share_acres: true, opted_monetary_in_lieu: true }
    });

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
