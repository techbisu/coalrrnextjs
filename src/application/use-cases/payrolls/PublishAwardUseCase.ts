/**
 * Publish Award Use Case (M4 — Step 5 SOP)
 * Transitions the payroll from CmdSanction to AwardPublished.
 * Allocates permanent award_no and triggers the multi-channel publication evidence.
 */
import { IUseCase } from '@/core/interfaces/UseCase.interface';
import { Result, Ok, Fail } from '@/core/result/Result';
import { IPayrollsRepository, PayrollHeader } from '@/modules/payrolls/interfaces/IPayrollsRepository';
import { PublishAwardSchema, PublishAwardInput } from '@/shared/schemas/compensation-payroll.schema';
import { Audit } from '@/core/audit/services/AuditService';
import { EventBus } from '@/core/notifications/EventBus';
import { MODULE_CODES } from '@/core/config/module-codes.config';
import { WORKFLOW_STATES } from '@/core/workflow/config/workflow-states.config';

export class PublishAwardUseCase implements IUseCase<PublishAwardInput, PayrollHeader> {
  constructor(private repo: IPayrollsRepository) {}

  async execute(request: PublishAwardInput): Promise<Result<PayrollHeader>> {
    try {
      // Zod validation (validation.md: one schema per entity, shared client+server)
      const parsed = PublishAwardSchema.safeParse(request);
      if (!parsed.success) {
        return Fail(`Validation failed: ${parsed.error.issues.map((i) => i.message).join(', ')}`);
      }
      const input = parsed.data;

      const payroll = await this.repo.findPayrollById(input.payroll_id);
      if (!payroll) return Fail('Payroll not found');

      // Hard state gate: award publication is the CMD sanction act. A permanent
      // award number may only be allocated from CmdSanction — never from an
      // unsanctioned draft or an intermediate vetting state (M4 review fix C2).
      if (payroll.state === WORKFLOW_STATES.COMPENSATION_PAYROLL.AWARD_PUBLISHED) {
        return Fail('Award is already published');
      }
      if (payroll.state !== WORKFLOW_STATES.COMPENSATION_PAYROLL.CMD_SANCTION) {
        return Fail(
          `Cannot publish award from state ${payroll.state}: CMD sanction required before publication`
        );
      }

      // Allocate permanent award number
      const awardNo = await this.repo.allocateAwardNo(payroll.proj_cd || payroll.project_id || '');

      // Parse metadata and append publication evidence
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
      const claimWindowExpiresAt = new Date(Date.now() + 60 * 86400 * 1000).toISOString(); // 60 days statutory window

      metaObj.award_publication = {
        award_no: awardNo,
        published_at: publishedAt,
        published_by: input.published_by,
        claim_window_expires_at: claimWindowExpiresAt,
        website_url: input.website_url || 'https://www.easterncoal.nic.in/land-awards',
        newspaper_references: input.newspaper_references || [],
        village_pasting_confirmed: Boolean(input.village_pasting_confirmed),
      };

      const updated = await this.repo.updatePayrollState(payroll.id, WORKFLOW_STATES.COMPENSATION_PAYROLL.AWARD_PUBLISHED, metaObj, awardNo);
      updated.award_no = awardNo;

      // Statutory 60-day claim window tracker
      const claimWindowDueDate = new Date(Date.now() + 60 * 86400 * 1000);
      await this.repo.createClaimWindowDeadline(payroll.id, claimWindowDueDate, input.published_by);

      // Statutory audit trail: award publication is a legally significant act
      await Audit.logCustomAction({
        activity: `PAYROLL_AWARD_PUBLISHED: payroll ${payroll.payroll_code} published as ${awardNo}`,
        userId: input.published_by,
      });

      // Emit domain event to outbox
      await EventBus.publish({
        event_name: 'COMPENSATION_AWARD_PUBLISHED',
        module: MODULE_CODES.COMPENSATION_PAYROLL,
        entity_id: payroll.id,
        user_id: input.published_by,
        data: {
          payroll_id: payroll.id,
          payroll_code: payroll.payroll_code,
          award_no: awardNo,
          proj_cd: payroll.proj_cd || payroll.project_id,
          project_id: payroll.proj_cd || payroll.project_id,
          claim_window_expires_at: claimWindowDueDate.toISOString(),
        },
      })
      // Canonical alias for cross-module consumers expecting AWARD_PUBLISHED
      await EventBus.publish({
        event_name: 'AWARD_PUBLISHED',
        module: MODULE_CODES.COMPENSATION_PAYROLL,
        entity_id: payroll.id,
        user_id: input.published_by,
        data: {
          payroll_id: payroll.id,
          payroll_code: payroll.payroll_code,
          award_no: awardNo,
          proj_cd: payroll.proj_cd || payroll.project_id,
          project_id: payroll.proj_cd || payroll.project_id,
          claim_window_expires_at: claimWindowDueDate.toISOString(),
        },
      })

      return Ok(updated);
    } catch (e) {
      return Fail(e instanceof Error ? e.message : String(e));
    }
  }
}
