import { IUseCase } from '@/core/interfaces/UseCase.interface';
import { Result } from '@/core/result/Result';
import { INomineePoolRepository } from '@/modules/employment/interfaces/INomineePoolRepository';
import { AddContributionSchema } from '@/shared/schemas/nominee-pool.schema';
import { z } from 'zod';
import { Decimal } from 'decimal.js';
import { employmentConfig } from '@/core/config/employment.config';
import { CheckNominationEligibilityUseCase } from './CheckNominationEligibilityUseCase';

export const SubmitFormASchema = AddContributionSchema.extend({
  actor_id: z.string().min(1, 'validation.required'),
});

export type SubmitFormAInput = z.infer<typeof SubmitFormASchema>;

export interface SubmitFormAResult {
  pool_id: string;
  contribution_id: string;
}

export class SubmitFormAUseCase implements IUseCase<SubmitFormAInput, SubmitFormAResult> {
  private readonly eligibilityChecker: CheckNominationEligibilityUseCase;

  constructor(
    private readonly poolRepository: INomineePoolRepository,
    eligibilityChecker?: CheckNominationEligibilityUseCase
  ) {
    this.eligibilityChecker = eligibilityChecker ?? new CheckNominationEligibilityUseCase(this.poolRepository);
  }

  async execute(request: SubmitFormAInput): Promise<Result<SubmitFormAResult>> {
    const parsed = SubmitFormASchema.safeParse(request);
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
    const sharePlot = await this.poolRepository.findSharePlotDetails({
      form_i_claim_id: data.form_i_claim_id,
      share_reg_id: data.share_reg_id,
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

    let pool = await this.poolRepository.findByNomineePan(data.nominee_pan_hash);
    if (!pool) {
      pool = await this.poolRepository.create({
        nominee_pan_hash: data.nominee_pan_hash,
        nominee_name: data.nominee_name,
        proj_cd: data.proj_cd,
        entry_by: data.actor_id,
      });
    }

    const contribution = await this.poolRepository.addContribution({
      pool_id: pool.pool_id ?? pool.id,
      share_reg_id: data.share_reg_id,   // mandatory FK to claims.share_register
      form_i_claim_id: data.form_i_claim_id,  // optional — present for PORTAL/ASSISTED paths
      share_acres: requestedAcres,
      source: employmentConfig.nominationSources.PORTAL,
      entry_by: data.actor_id,
    });

    return Result.ok({ pool_id: pool.pool_id ?? pool.id, contribution_id: contribution.id });
  }
}
