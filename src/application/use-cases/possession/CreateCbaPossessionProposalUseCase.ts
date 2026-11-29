import { IUseCase } from '@/core/interfaces/UseCase.interface';
import { Result, Ok, Fail } from '@/core/result/Result';
import {
  IPossessionRepository,
  ProposalSummaryForPossession,
  UnlockGateStatus,
} from '@/modules/possession/interfaces/IPossessionRepository';
import {
  CreateCbaPossessionProposalSchema,
  CreateCbaPossessionProposalInput,
} from '@/shared/schemas/possession.schema';
import { ACQ_MODE_ID } from '@/core/config/module-codes.config';
import { WORKFLOW_STATES } from '@/core/workflow/config/workflow-states.config';
import { jobDispatcher } from '@/core/jobs/services/JobDispatcherService';
import { Audit } from '@/core/audit/services/AuditService';

export class CreateCbaPossessionProposalUseCase
  implements IUseCase<CreateCbaPossessionProposalInput, any>
{
  constructor(private repo: IPossessionRepository) {}

  async execute(request: CreateCbaPossessionProposalInput): Promise<Result<any>> {
    try {
      const parsed = CreateCbaPossessionProposalSchema.safeParse(request);
      if (!parsed.success) {
        return Fail(
          `Validation failed: ${parsed.error.issues.map((i) => i.message).join(', ')}`
        );
      }

      const input = parsed.data;
      const sourceProposalId = input.parent_proposal_id;

      // 1. Confirm source proposal exists and strictly belongs to CBA (Mode 1)
      let sourceProposal: ProposalSummaryForPossession | null = null;
      if (typeof this.repo.findProposalById === 'function') {
        sourceProposal = await this.repo.findProposalById(sourceProposalId);
        if (!sourceProposal) {
          return Fail(`Source acquisition proposal ${sourceProposalId} not found`);
        }
      }

      const rawAcqMode =
        sourceProposal?.acq_mode_id ??
        (typeof this.repo.findProposalAcqMode === 'function'
          ? await this.repo.findProposalAcqMode(sourceProposalId)
          : null);

      if (rawAcqMode == null) {
        return Fail(
          `Source acquisition proposal ${sourceProposalId} not found or acquisition mode missing`
        );
      }

      if (Number(rawAcqMode) !== ACQ_MODE_ID.CBA) {
        return Fail(
          'Possession Proposals are strictly applicable to CBA Act 1957 (Mode 1); use Direct Simplified Possession for DP and RFCTLARR'
        );
      }

      // 2. Validate selected schedule_ids: exist, belong to source proposal, active & PENDING
      const uniqueScheduleIds = Array.from(
        new Set(input.schedule_ids.map((id: any) => String(id)))
      );
      const numericScheduleIds = uniqueScheduleIds.map((id) => BigInt(id));
      const plots = await this.repo.findPlotSchedulesByIds(numericScheduleIds);
      if (!plots || plots.length === 0) {
        return Fail('No valid plot schedules found for the specified IDs');
      }

      const foundIds = new Set(plots.map((p: any) => String(p.schedule_id)));
      const missingIds = uniqueScheduleIds.filter((id) => !foundIds.has(id));
      if (missingIds.length > 0) {
        return Fail(
          `One or more requested plot schedules were not found: ${missingIds.join(', ')}`
        );
      }

      const foreignPlots = plots.filter(
        (p: any) => !p.proposal_id || String(p.proposal_id) !== sourceProposalId
      );
      if (foreignPlots.length > 0) {
        return Fail(
          `Cannot create CBA possession proposal: ${foreignPlots.length} selected plot(s) do not belong to parent proposal ${sourceProposalId}.`
        );
      }

      const droppedOrAnnexB = plots.filter(
        (p: any) => p.acq_status === 'DROPPED' || p.annexure_state === 'B'
      );
      if (droppedOrAnnexB.length > 0) {
        return Fail(
          `Cannot create CBA possession proposal: plot(s) ${droppedOrAnnexB
            .map((p: any) => p.plot_no ?? p.schedule_id)
            .join(', ')} are DROPPED or Annexure B.`
        );
      }

      const alreadyTaken = plots.filter((p: any) => p.poss_status === 'TAKEN');
      if (alreadyTaken.length > 0) {
        return Fail(
          `Cannot create CBA possession proposal: ${alreadyTaken.length} plot(s) already marked as TAKEN (possessed).`
        );
      }

      const nonPending = plots.filter(
        (p: any) => String(p.poss_status ?? 'PENDING').toUpperCase() !== 'PENDING'
      );
      if (nonPending.length > 0) {
        return Fail(
          `Cannot create CBA possession proposal: plot(s) ${nonPending
            .map((p: any) => `${p.plot_no ?? p.schedule_id} (${p.poss_status})`)
            .join(', ')} are not in PENDING state.`
        );
      }

      // 3. Pre-flight Unlock Gate Snapshot (s11_notified, award_published, window_cleared, encroachments, freeze)
      // Drafting in AWAITING_DISPATCH is allowed for checklist preparation; unmet gate blockers are surfaced as warnings
      // and strictly enforced at DispatchPossessionUseCase.
      const unlockGate: UnlockGateStatus | null =
        typeof this.repo.checkUnlockGate === 'function'
          ? await this.repo.checkUnlockGate(sourceProposalId)
          : null;

      // 4. Create canonical PP/<projCd>/<seq> record in possession.possession_proposal + AWAITING_DISPATCH record
      const created = await this.repo.createCbaPossessionProposal({
        ...input,
        proj_cd: input.proj_cd || sourceProposal?.proj_cd || undefined,
        mine_cd: input.mine_cd || sourceProposal?.mine_cd || undefined,
        area_cd: input.area_cd || sourceProposal?.area_cd || undefined,
      });

      const possProposalRef = created.poss_proposal_ref || created.proposal_no;
      const status =
        created.status || WORKFLOW_STATES.POSSESSION.AWAITING_DISPATCH;

      // 5. Dispatch background notification
      await jobDispatcher
        .dispatch('dispatchNotification', {
          channel: 'IN_APP',
          recipient_contact: input.officer_name || 'CBA_LRE_OFFICER',
          recipient_id: input.officer_name || 'CBA_LRE_OFFICER',
          template_code: 'CBA_POSSESSION_PROPOSAL_CREATED',
          payload: {
            type: 'CBA_POSSESSION_PROPOSAL_CREATED',
            possProposalId: created.poss_proposal_id,
            possProposalRef,
            proposalId: created.proposal_id || sourceProposalId,
            proposalNo: possProposalRef,
            possessionId: created.possession_id,
            status,
            plotCount: plots.length,
          },
        })
        .catch((err) =>
          console.warn(
            '[CreateCbaPossessionProposalUseCase] Notification dispatch error:',
            err
          )
        );

      // 6. Audit Log
      await Audit.logCustomAction({
        activity: `CBA_POSSESSION_PROPOSAL_CREATED: Formal possession proposal ${possProposalRef} created with ${plots.length} scheduled plot(s) for CBA land takeover`,
        userId: input.officer_name || 'SYSTEM',
        metadata: {
          possProposalId: created.poss_proposal_id,
          possProposalRef,
          parentProposalId: sourceProposalId,
          possessionId: created.possession_id,
          status,
          plotCount: plots.length,
          unlockGateReady: unlockGate?.can_dispatch ?? null,
          unlockGateBlockers: unlockGate?.blockers ?? [],
        },
      }).catch((err) =>
        console.warn('[CreateCbaPossessionProposalUseCase] Audit error:', err)
      );

      return Ok({
        ...created,
        poss_proposal_id: created.poss_proposal_id,
        poss_proposal_ref: possProposalRef,
        proposal_id: created.proposal_id || sourceProposalId,
        proposal_no: possProposalRef,
        possession_id: created.possession_id,
        status,
        unlock_gate: unlockGate,
        unlock_gate_warnings: unlockGate?.blockers ?? [],
      });
    } catch (e) {
      return Fail(e instanceof Error ? e.message : String(e));
    }
  }
}
