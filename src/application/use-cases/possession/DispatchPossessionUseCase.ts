import { IUseCase } from '@/core/interfaces/UseCase.interface';
import { Result, Ok, Fail } from '@/core/result/Result';
import { IPossessionRepository, PossessionRecordEntity } from '@/modules/possession/interfaces/IPossessionRepository';
import { DispatchPossessionSchema, DispatchPossessionInput } from '@/shared/schemas/possession.schema';
import { ACQ_MODE_ID } from '@/core/config/module-codes.config';
import { jobDispatcher } from '@/core/jobs/services/JobDispatcherService';
import { Audit } from '@/core/audit/services/AuditService';
import { nowEpoch } from '@/shared/utils/epoch';

export class DispatchPossessionUseCase implements IUseCase<DispatchPossessionInput, PossessionRecordEntity> {
  constructor(private repo: IPossessionRepository) {}

  async execute(request: DispatchPossessionInput): Promise<Result<PossessionRecordEntity>> {
    try {
      const parsed = DispatchPossessionSchema.safeParse(request);
      if (!parsed.success) {
        return Fail(`Validation failed: ${parsed.error.issues.map((i) => i.message).join(', ')}`);
      }

      const input = parsed.data;

      // 1. Evaluate Unlock Gate (enforces award published + window clear + 0 active grievances)
      const gateStatus = await this.repo.checkUnlockGate(input.proposal_id);
      if (!gateStatus.can_dispatch) {
        return Fail(
          `Cannot dispatch possession field team. Blockers: ${gateStatus.blockers.join(', ')}`
        );
      }

      // 2. Statutory Prerequisite Verification: M3 Form-II (13-Point Land Use Certificate)
      // Form-II is owned and issued by M3 upon Title Clearance.
      // Covers modes 1 (CBA), 2 (RFCTLARR), and modes 3/4 (Govt Transfer/Lease) if proposal has patta claims.
      const acqMode = gateStatus.acq_mode_id ?? ACQ_MODE_ID.CBA;
      const isCbaOrRfctlarr = acqMode === ACQ_MODE_ID.CBA || acqMode === ACQ_MODE_ID.RFCTLARR;
      const isGovtMode = acqMode === ACQ_MODE_ID.GOVT_TRANSFER || acqMode === ACQ_MODE_ID.LEASE_GOVT;

      let requiresFormIi = isCbaOrRfctlarr;
      if (isGovtMode) {
        const hasPatta = typeof this.repo.hasPattaClaims === 'function'
          ? await this.repo.hasPattaClaims(input.proposal_id)
          : false;
        if (hasPatta) {
          requiresFormIi = true;
        }
      }

      let formIiDoc: { id: string; status: string } | null = null;

      if (requiresFormIi) {
        formIiDoc = await this.repo.findM3FormIiInstance(input.proposal_id);
        if (!formIiDoc || !['SIGNED', 'COMPLETED'].includes(formIiDoc.status)) {
          return Fail(
            'Cannot dispatch possession field team: Form-II (Land Use Certificate) has not been issued and signed by M3 Title Scrutiny.'
          );
        }
      }

      // 3. Traceability Reference: M3 Form-III (21-Day Public Notice)
      const formIiiPub = await this.repo.findM3FormIiiPublication(input.proposal_id);

      // 4. Validate plot schedules
      const plots = await this.repo.findPlotSchedulesByIds(input.schedule_ids as bigint[]);
      if (!plots || plots.length === 0) {
        return Fail('No valid plot schedules found for the specified IDs');
      }

      for (const plot of plots) {
        if (plot.acq_status === 'DROPPED' || plot.annexure_state === 'B') {
          return Fail(
            `Cannot dispatch possession: plot ${plot.plot_no ?? plot.schedule_id} is DROPPED/Annexure B`
          );
        }
        if (plot.poss_status && plot.poss_status !== 'PENDING') {
          return Fail(
            `Cannot dispatch possession: plot ${plot.plot_no ?? plot.schedule_id} has possession status '${plot.poss_status}', expected 'PENDING'`
          );
        }
      }

      // 5. Create initial possession record advancing directly to DISPATCHED
      const possessionId = `POSS-${input.proposal_id.slice(0, 8)}-${Date.now().toString().slice(-6)}`;
      const epochTs = nowEpoch();

      const record = await this.repo.createRecord({
        possession_id: possessionId,
        proposal_id: input.proposal_id,
        schedule_ids: input.schedule_ids as bigint[],
        gps_trace: [],
        geofence_valid: false,
        photo_file_ids: [],
        structure_check: [],
        form_ii_instance_id: formIiDoc?.id || null,
        form_iii_publication_id: formIiiPub?.id || null,
        status: 'DISPATCHED',
        taken_by: input.dispatched_to,
        taken_ts: epochTs,
        client_ts: epochTs,
        entry_by: 'system',
      });

      // 6. Dispatch background notification to surveyor via JobDispatcherService
      await jobDispatcher.dispatch('dispatchNotification', {
        channel: 'IN_APP',
        recipient_contact: input.dispatched_to,
        recipient_id: input.dispatched_to,
        template_code: 'SURVEYOR_DISPATCH',
        payload: {
          type: 'SURVEYOR_DISPATCH',
          proposalId: input.proposal_id,
          possessionId: record.possession_id,
          recipient: input.dispatched_to,
        },
      }).catch((err) => console.warn('[DispatchPossessionUseCase] Notification dispatch error:', err));

      // 7. Audit log the dispatch action
      await Audit.logCustomAction({
        activity: `POSSESSION_DISPATCHED: Field team dispatched to ${plots.length} plot(s) for proposal ${input.proposal_id} by ${input.dispatched_to}`,
        userId: input.dispatched_to,
      }).catch((err) => console.warn('[DispatchPossessionUseCase] Audit error:', err));

      return Ok(record);
    } catch (e) {
      return Fail(e instanceof Error ? e.message : String(e));
    }
  }
}
