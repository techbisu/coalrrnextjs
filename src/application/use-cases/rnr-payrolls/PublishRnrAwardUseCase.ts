import { IUseCase } from '../../../core/interfaces/UseCase.interface';
import { Result, Ok, Fail } from '../../../core/result/Result';
import { IRnrPayrollRepository, RnrPayrollData } from '../../../modules/rnr-payrolls/interfaces/IRnrPayrollRepository';
import { PublishRnrAwardSchema, PublishRnrAwardInput } from '@/shared/schemas/rnr-payroll.schema';
import { rnrConfig } from '@/core/config/rnr.config';
import { Audit } from '@/core/audit/services/AuditService';
import { EventBus } from '@/core/notifications/EventBus';
import { MODULE_CODES } from '@/core/config/module-codes.config';
import { WORKFLOW_STATES } from '@/core/workflow/config/workflow-states.config';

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

    // M7-5 publish gate: the award may ONLY be published from CmdSanction and
    // lands in the terminal RnRAwardApproved state (rnrConfig SSoT). The legacy
    // 'AwardPublished' vocabulary never existed in this machine — dead check removed.
    if (payroll.state === rnrConfig.payrollStates.RNR_AWARD_APPROVED) {
      return Fail('Award is already sanctioned and published');
    }
    if (payroll.state !== rnrConfig.publishPreconditionState) {
      return Fail(
        `Award can be published only from ${rnrConfig.publishPreconditionState} state (current state: ${payroll.state})`
      );
    }

    // Concurrency-safe allocation of permanent R&R award number (RNR/<projCd>/<seq>)
    const awardNo =
      payroll.rr_award_no || (await this.rnrPayrollRepo.allocateAwardNo(payroll.proposal_id || ''));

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
    };

    // Transition state to RnRAwardApproved
    const updated = await this.rnrPayrollRepo.updateState(
      payroll.id,
      WORKFLOW_STATES.RNR_PAYROLL.RNR_AWARD_APPROVED,
      awardNo,
      metaObj
    );

    // Statutory audit logging
    await Audit.logCustomAction({
      activity: `RNR_AWARD_PUBLISHED: payroll ${payroll.payroll_code} published as ${awardNo}`,
      userId: input.published_by,
    });

    // Emit domain events to outbox (canonical + alias)
    await EventBus.publish({
      event_name: 'RNR_PAYROLL_APPROVED',
      module: MODULE_CODES.RNR_PAYROLL,
      entity_id: payroll.id,
      user_id: input.published_by,
      data: {
        payroll_id: payroll.id,
        payroll_code: payroll.payroll_code,
        proposal_id: payroll.proposal_id,
        proj_cd: payroll.proj_cd,
        award_no: awardNo,
        total_award: payroll.total_award?.toString() || '0',
      },
    })
    await EventBus.publish({
      event_name: 'RNR_AWARD_PUBLISHED',
      module: MODULE_CODES.RNR_PAYROLL,
      entity_id: payroll.id,
      user_id: input.published_by,
      data: {
        payroll_id: payroll.id,
        payroll_code: payroll.payroll_code,
        proposal_id: payroll.proposal_id,
        proj_cd: payroll.proj_cd,
        award_no: awardNo,
        total_award: payroll.total_award?.toString() || '0',
      },
    })

    return Ok(updated);
  }
}
