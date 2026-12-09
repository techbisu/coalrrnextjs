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
import { CHECKABLE_ENTITY_TYPES, MODULE_CODES } from '@/core/config/module-codes.config';
import { WORKFLOW_STATES } from '@/core/workflow/config/workflow-states.config';
import { compensationPayrollConfig } from '@/core/config/compensation-payroll.config';
import { db } from '@/lib/db';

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

      let payroll: any = null;
      let awardNo: string = '';
      let claimWindowExpiresAt: string = '';
      let result: Result<PayrollHeader>;

      return await db.$transaction(async (tx: any) => {
        // Read payroll within transaction for consistent snapshot
        payroll = await tx.compensation_payroll.findUnique({
          where: { id: input.payroll_id },
        });
        if (!payroll) return Fail('Payroll not found');

        // Hard state gate: award publication is the CMD sanction act.
        if (payroll.state === WORKFLOW_STATES.COMPENSATION_PAYROLL.AWARD_PUBLISHED) {
          return Fail('Award is already published');
        }
        if (payroll.state !== WORKFLOW_STATES.COMPENSATION_PAYROLL.CMD_SANCTION) {
          return Fail(
            `Cannot publish award from state ${payroll.state}: CMD sanction required before publication`
          );
        }

        // Allocate permanent award number via DB sequence (inside transaction)
        const awardNoRows = await tx.$queryRaw<{ award_no: string }[]>`
          SELECT payroll.allocate_award_no(${payroll.proj_cd || payroll.project_id}) as award_no
        `;
        awardNo = awardNoRows[0]?.award_no;
        if (!awardNo) {
          throw new Error(`payroll.allocate_award_no returned no award number for project ${payroll.proj_cd || payroll.project_id}`);
        }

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
        claimWindowExpiresAt = new Date(Date.now() + 60 * 86400 * 1000).toISOString();

        metaObj.award_publication = {
          award_no: awardNo,
          published_at: publishedAt,
          published_by: input.published_by,
          claim_window_expires_at: claimWindowExpiresAt,
          website_url: input.website_url || compensationPayrollConfig.awardWebsiteUrl,
          newspaper_references: input.newspaper_references || [],
          village_pasting_confirmed: Boolean(input.village_pasting_confirmed),
        };

        const updated = await tx.compensation_payroll.update({
          where: { id: payroll.id },
          data: {
            state: WORKFLOW_STATES.COMPENSATION_PAYROLL.AWARD_PUBLISHED,
            meta: typeof metaObj === 'string' ? metaObj : JSON.stringify(metaObj),
            award_no: awardNo,
          },
        });

        // Statutory 60-day claim window tracker
        const claimWindowDueDate = new Date(Date.now() + 60 * 86400 * 1000);
        await tx.$executeRaw`
          INSERT INTO public.deadline_tracker (
            id, entity_type, entity_id, deadline_type, due_date,
            reminder_sent, entry_by, entry_ts, updt_ts, updt_by
          ) VALUES (
            gen_random_uuid(),
            ${CHECKABLE_ENTITY_TYPES.COMPENSATION_PAYROLL},
            ${payroll.id},
            'CLAIM_WINDOW_60_DAYS',
            ${claimWindowDueDate},
            false,
            ${input.published_by},
            ${new Date().toISOString()},
            ${new Date().toISOString()},
            ${input.published_by}
          )
        `;

        return Ok({
          ...updated,
          project_id: updated.proj_cd,
          multiplication_factor: updated.multiplication_factor.toString(),
          total_award: updated.total_award.toString(),
          is_s14_agreed: (updated as any).is_s14_agreed ?? false,
          award_no: (updated as any).award_no,
        });
      });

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
          claim_window_expires_at: claimWindowExpiresAt,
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
          claim_window_expires_at: claimWindowExpiresAt,
        },
      })

      return result;
    } catch (e) {
      return Fail(e instanceof Error ? e.message : String(e));
    }
  }
}
