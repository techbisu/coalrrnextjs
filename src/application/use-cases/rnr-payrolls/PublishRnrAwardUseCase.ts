import { IUseCase } from '../../../core/interfaces/UseCase.interface';
import { Result, Ok, Fail } from '../../../core/result/Result';
import { IRnrPayrollRepository, RnrPayrollData } from '../../../modules/rnr-payrolls/interfaces/IRnrPayrollRepository';
import { PublishRnrAwardSchema, PublishRnrAwardInput } from '@/shared/schemas/rnr-payroll.schema';
import { Audit } from '@/core/audit/services/AuditService';

export type PublishRnrAwardDto = PublishRnrAwardInput;

export class PublishRnrAwardUseCase implements IUseCase<PublishRnrAwardDto, RnrPayrollData> {
  constructor(private rnrPayrollRepo: IRnrPayrollRepository) {}

  async execute(request: PublishRnrAwardDto): Promise<Result<RnrPayrollData>> {
    const parsed = PublishRnrAwardSchema.safeParse(request);
    if (!parsed.success) {
      return Fail(`Validation failed: ${parsed.error.issues.map((i) => i.message).join(', ')}`);
    }
    const input = parsed.data;

    const payroll = await this.rnrPayrollRepo.findById(input.payroll_id);
    if (!payroll) {
      return Fail('R&R payroll not found');
    }

    if (payroll.state === 'RnRAwardApproved' || payroll.state === 'AwardPublished') {
      return Fail('Award is already published');
    }

    // Concurrency-safe allocation of permanent R&R award number (RNR/<projCd>/<seq>)
    const awardNo =
      payroll.rr_award_no || (await this.rnrPayrollRepo.allocateAwardNo(payroll.project_id));

    // Parse existing meta or initialize
    let metaObj: any = {};
    try {
      metaObj = payroll.meta ? JSON.parse(payroll.meta) : {};
    } catch {
      metaObj = {};
    }
    if (typeof metaObj !== 'object' || metaObj === null || Array.isArray(metaObj)) {
      metaObj = {};
    }

    const publishedAt = new Date().toISOString();

    metaObj.award_publication = {
      award_no: awardNo,
      published_at: publishedAt,
      published_by: input.published_by,
      website_url: input.website_url ?? null,
      village_pasting_confirmed: Boolean(input.village_pasting_confirmed),
    };

    // Transition state to RnRAwardApproved
    const updated = await this.rnrPayrollRepo.updateState(
      payroll.id,
      'RnRAwardApproved',
      awardNo,
      metaObj
    );

    // Statutory audit logging
    await Audit.logCustomAction({
      activity: `RNR_AWARD_PUBLISHED: payroll ${payroll.payroll_code} published as ${awardNo}`,
      userId: input.published_by,
    });

    return Ok(updated);
  }
}
