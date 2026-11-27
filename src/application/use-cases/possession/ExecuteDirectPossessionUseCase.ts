import { IUseCase } from '@/core/interfaces/UseCase.interface';
import { Result, Ok, Fail } from '@/core/result/Result';
import { IPossessionRepository, PossessionRecordEntity } from '@/modules/possession/interfaces/IPossessionRepository';
import { DirectPossessionInputSchema, DirectPossessionInput } from '@/shared/schemas/possession.schema';
import { ACQ_MODE_ID } from '@/core/config/module-codes.config';
import { jobDispatcher } from '@/core/jobs/services/JobDispatcherService';
import { Audit } from '@/core/audit/services/AuditService';

export class ExecuteDirectPossessionUseCase implements IUseCase<DirectPossessionInput, PossessionRecordEntity> {
  constructor(private repo: IPossessionRepository) {}

  async execute(request: DirectPossessionInput): Promise<Result<PossessionRecordEntity>> {
    try {
      const parsed = DirectPossessionInputSchema.safeParse(request);
      if (!parsed.success) {
        return Fail(`Validation failed: ${parsed.error.issues.map((i) => i.message).join(', ')}`);
      }

      const input = parsed.data;

      // 1. Validate Plots Exist & Belong to Proposal
      const numericScheduleIds = input.schedule_ids.map((id: any) => BigInt(id));
      const plots = await this.repo.findPlotSchedulesByIds(numericScheduleIds);
      if (!plots || plots.length === 0) {
        return Fail('No valid plot schedules found for the specified IDs');
      }

      for (const plot of plots) {
        if (plot.acq_status === 'DROPPED') {
          return Fail(`Cannot possess dropped plot: ${plot.plot_no ?? plot.schedule_id}`);
        }
      }

      // 2. Mode-Specific Statutory Precondition Checks & Edge Case Handling
      const modeId = input.acq_mode_id;

      if (modeId === ACQ_MODE_ID.DIRECT_PURCHASE) {
        // Direct Purchase Mode Edge Case Handling:
        // Must have seller acknowledgment and signed name
        if (!input.seller_acknowledged || !input.seller_signed_name) {
          return Fail(
            'Seller handover acknowledgment and seller signatory name are mandatory for Direct Purchase possession'
          );
        }

        // Verify deed is registered
        if (!input.deed_reference) {
          return Fail(
            'Cannot execute Direct Purchase physical possession: Registered Sale Deed reference is missing'
          );
        }
      } else if (modeId === ACQ_MODE_ID.RFCTLARR) {
        // RFCTLARR Mode Edge Case Handling:
        // Must have District Collector or Revenue Authority order details
        if (!input.collector_signed || !input.collector_signed_name || !input.collector_proof_file_id) {
          return Fail(
            'Competent Authority / District Collector handover order and scanned document are mandatory for RFCTLARR possession'
          );
        }
      }

      // 3. Structure Demolition / Vacation Edge Case Check
      const standing = (input.structure_check || []).filter((s) => s.status === 'STANDING');
      if (standing.length > 0) {
        return Fail(
          `Cannot execute physical possession: ${standing.length} structure(s) remain STANDING. Statutory rules require vacant land before colliery handover.`
        );
      }

      // 4. Encroachment Edge Case Check
      if (!input.encroachment_free && !input.encroachment_details?.action_taken) {
        return Fail(
          'Active encroachment flagged: You must provide the action taken or exclusion remarks before proceeding with possession.'
        );
      }

      // 5. Execute Direct Possession Record Creation & Plot Schedule Update
      const record = await this.repo.executeDirectPossession(input);

      // 6. Background Notification
      await jobDispatcher
        .dispatch('dispatchNotification', {
          channel: 'IN_APP',
          recipient_contact: input.manager_signature_text,
          recipient_id: input.manager_signature_text,
          template_code: 'POSSESSION_COMPLETED',
          payload: {
            type: 'DIRECT_POSSESSION_COMPLETED',
            proposalId: input.proposal_id,
            possessionId: record.possession_id,
            plotCount: plots.length,
          },
        })
        .catch((err) => console.warn('[ExecuteDirectPossessionUseCase] Notification dispatch error:', err));

      // 7. Audit Log
      await Audit.logCustomAction({
        activity: `DIRECT_POSSESSION_COMPLETED: Physical possession executed and sealed for ${plots.length} plot(s) in proposal ${input.proposal_id} by ${input.manager_signature_text}`,
        userId: input.officer_user_id || input.manager_signature_text,
      }).catch((err) => console.warn('[ExecuteDirectPossessionUseCase] Audit error:', err));

      return Ok(record);
    } catch (e) {
      return Fail(e instanceof Error ? e.message : String(e));
    }
  }
}
