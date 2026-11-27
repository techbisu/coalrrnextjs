import { IUseCase } from '@/core/interfaces/UseCase.interface';
import { Result, Ok, Fail } from '@/core/result/Result';
import { IPossessionRepository } from '@/modules/possession/interfaces/IPossessionRepository';
import { CreateCbaPossessionProposalSchema, CreateCbaPossessionProposalInput } from '@/shared/schemas/possession.schema';
import { jobDispatcher } from '@/core/jobs/services/JobDispatcherService';
import { Audit } from '@/core/audit/services/AuditService';

export class CreateCbaPossessionProposalUseCase implements IUseCase<CreateCbaPossessionProposalInput, any> {
  constructor(private repo: IPossessionRepository) {}

  async execute(request: CreateCbaPossessionProposalInput): Promise<Result<any>> {
    try {
      const parsed = CreateCbaPossessionProposalSchema.safeParse(request);
      if (!parsed.success) {
        return Fail(`Validation failed: ${parsed.error.issues.map((i) => i.message).join(', ')}`);
      }

      const input = parsed.data;

      // 1. Verify plots exist
      const numericScheduleIds = input.schedule_ids.map((id: any) => BigInt(id));
      const plots = await this.repo.findPlotSchedulesByIds(numericScheduleIds);
      if (!plots || plots.length === 0) {
        return Fail('No valid plot schedules found for the specified IDs');
      }

      // Check if any plot is already TAKEN
      const alreadyTaken = plots.filter((p) => p.poss_status === 'TAKEN');
      if (alreadyTaken.length > 0) {
        return Fail(
          `Cannot create CBA possession proposal: ${alreadyTaken.length} plot(s) already marked as TAKEN (possessed).`
        );
      }

      // 2. Create the CBA Possession Proposal and initialize statutory checklist
      const proposal = await this.repo.createCbaPossessionProposal(input);

      // 3. Dispatch background notification
      await jobDispatcher
        .dispatch('dispatchNotification', {
          channel: 'IN_APP',
          recipient_contact: input.officer_name || 'CBA_LRE_OFFICER',
          recipient_id: input.officer_name || 'CBA_LRE_OFFICER',
          template_code: 'CBA_POSSESSION_PROPOSAL_CREATED',
          payload: {
            type: 'CBA_POSSESSION_PROPOSAL_CREATED',
            proposalId: proposal.proposal_id,
            proposalNo: proposal.proposal_no,
            plotCount: plots.length,
          },
        })
        .catch((err) => console.warn('[CreateCbaPossessionProposalUseCase] Notification dispatch error:', err));

      // 4. Audit Log
      await Audit.logCustomAction({
        activity: `CBA_POSSESSION_PROPOSAL_CREATED: Formal possession proposal ${input.proposal_no} created with ${plots.length} scheduled plot(s) for CBA land takeover`,
        userId: input.officer_name || 'SYSTEM',
      }).catch((err) => console.warn('[CreateCbaPossessionProposalUseCase] Audit error:', err));

      return Ok(proposal);
    } catch (e) {
      return Fail(e instanceof Error ? e.message : String(e));
    }
  }
}
