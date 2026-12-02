import { randomUUID } from 'crypto';
import { IUseCase } from '@/core/interfaces/UseCase.interface';
import { Result, Ok, Fail } from '@/core/result/Result';
import {
  IPossessionRepository,
  PossessionRecordEntity,
} from '@/modules/possession/interfaces/IPossessionRepository';
import { IEncroachmentRepository } from '@/modules/possession/interfaces/IEncroachmentRepository';
import { PrismaEncroachmentRepository } from '@/infrastructure/persistence/repositories/PrismaEncroachmentRepository';
import {
  ChecklistVerificationService,
  checklistVerificationService,
} from '@/core/checklist/services/ChecklistVerificationService';
import { assertRfctlarrPaymentPrerequisite } from './CheckUnlockGateUseCase';
import {
  DispatchPossessionSchema,
  DispatchPossessionInput,
} from '@/shared/schemas/possession.schema';
import {
  ACQ_MODE_ID,
  CHECKABLE_ENTITY_TYPES,
  POSSESSION_CBA_CHECKLIST_RULE_COUNT,
} from '@/core/config/module-codes.config';
import { WORKFLOW_STATES } from '@/core/workflow/config/workflow-states.config';
import { jobDispatcher } from '@/core/jobs/services/JobDispatcherService';
import { Audit } from '@/core/audit/services/AuditService';
import { nowEpoch } from '@/shared/utils/epoch';

export class DispatchPossessionUseCase
  implements IUseCase<DispatchPossessionInput, PossessionRecordEntity>
{
  constructor(
    private repo: IPossessionRepository,
    private checklistService?: ChecklistVerificationService,
    private encroachmentRepo?: IEncroachmentRepository
  ) {}

  private resolveChecklistService(): ChecklistVerificationService {
    return this.checklistService ?? checklistVerificationService;
  }

  private resolveEncroachmentRepo(): IEncroachmentRepository {
    return this.encroachmentRepo ?? new PrismaEncroachmentRepository();
  }

  async execute(
    request: DispatchPossessionInput
  ): Promise<Result<PossessionRecordEntity>> {
    try {
      const parsed = DispatchPossessionSchema.safeParse(request);
      if (!parsed.success) {
        return Fail(
          `Validation failed: ${parsed.error.issues.map((i) => i.message).join(', ')}`
        );
      }

      const input = parsed.data;

      // 1. Mode-aware Unlock Gate (CBA 7-point S11 gate / RFCTLARR §38 / DP / Govt / Forest)
      const gateStatus = await this.repo.checkUnlockGate(input.proposal_id);
      const acqMode = gateStatus.acq_mode_id ?? ACQ_MODE_ID.CBA;

      if (acqMode === ACQ_MODE_ID.RFCTLARR) {
        const rfctlarrCheck = assertRfctlarrPaymentPrerequisite(gateStatus);
        if (rfctlarrCheck.isFailure) {
          return Fail(rfctlarrCheck.error);
        }
      }

      if (!gateStatus.can_dispatch) {
        return Fail(
          `Cannot dispatch possession field team. Blockers: ${(gateStatus.blockers || []).join(', ')}`
        );
      }

      if (acqMode === ACQ_MODE_ID.CBA) {
        const cbaBlockers: string[] = [];
        if (gateStatus.s11_notified === false) {
          cbaBlockers.push('S11_GAZETTE_NOT_PUBLISHED');
        }
        if (gateStatus.award_published === false) {
          cbaBlockers.push('AWARD_NOT_PUBLISHED');
        }
        if (gateStatus.window_cleared === false) {
          cbaBlockers.push('PUBLIC_WINDOW_OPEN');
        }
        if ((gateStatus.active_grievance_count ?? 0) > 0) {
          cbaBlockers.push('ACTIVE_GRIEVANCE_PENDING');
        }
        if ((gateStatus.active_encroachment_count ?? 0) > 0) {
          cbaBlockers.push('ACTIVE_ENCROACHMENT_PRESENT');
        }
        if (gateStatus.freeze_baseline_captured === false) {
          cbaBlockers.push('FREEZE_BASELINE_MISSING');
        }
        if (cbaBlockers.length > 0) {
          return Fail(
            `Cannot dispatch possession field team. Blockers: ${cbaBlockers.join(', ')}`
          );
        }
      }

      // 2. Statutory Prerequisite Verification: M3 Form-II (13-Point Land Use Certificate)
      // Covers modes 1 (CBA), 2 (RFCTLARR), and modes 3/4 (Govt Transfer/Lease) if proposal has patta claims.
      const isCbaOrRfctlarr =
        acqMode === ACQ_MODE_ID.CBA || acqMode === ACQ_MODE_ID.RFCTLARR;
      const isGovtMode =
        acqMode === ACQ_MODE_ID.GOVT_TRANSFER ||
        acqMode === ACQ_MODE_ID.LEASE_GOVT;

      let requiresFormIi = isCbaOrRfctlarr;
      if (isGovtMode) {
        const hasPatta =
          typeof this.repo.hasPattaClaims === 'function'
            ? await this.repo.hasPattaClaims(input.proposal_id)
            : false;
        if (hasPatta) {
          requiresFormIi = true;
        }
      }

      let formIiDoc: { id: string; status: string } | null = null;
      if (requiresFormIi) {
        formIiDoc = await this.repo.findM3FormIiInstance(input.proposal_id);
        if (
          !formIiDoc ||
          !['SIGNED', 'COMPLETED', 'SIGNED_AND_LOCKED', 'APPROVED'].includes(
            formIiDoc.status
          )
        ) {
          return Fail(
            'Cannot dispatch possession field team: Form-II (Land Use Certificate) has not been issued and signed by M3 Title Scrutiny.'
          );
        }
      }

      // 3. Traceability Reference: M3 Form-III (21-Day Public Notice)
      const formIiiPub =
        typeof this.repo.findM3FormIiiPublication === 'function'
          ? await this.repo.findM3FormIiiPublication(input.proposal_id)
          : null;

      // 4. Validate plot schedules (existence, proposal ownership, active, PENDING)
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
          `One or more plot schedules were not found: ${missingIds.join(', ')}`
        );
      }

      for (const plot of plots) {
        if (
          plot.proposal_id != null &&
          String(plot.proposal_id) !== input.proposal_id
        ) {
          return Fail(
            `Cannot dispatch possession: plot ${plot.plot_no ?? plot.schedule_id} does not belong to proposal ${input.proposal_id}`
          );
        }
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

      // 5. Active encroachment check across selected plots
      const targetPlotKeys = Array.from(
        new Set(
          plots.flatMap((p: any) =>
            [p.plot_id, p.plot_no, p.schedule_id]
              .filter(
                (v) => v !== undefined && v !== null && String(v).trim() !== ''
              )
              .map((v) => String(v))
          )
        )
      );
      if (targetPlotKeys.length > 0) {
        const activeEncroachments = await this.resolveEncroachmentRepo().findActiveByPlotIds(
          targetPlotKeys
        );
        const selectedSchedSet = new Set(uniqueScheduleIds);
        const relevantEncroachments = (activeEncroachments || []).filter((e) => {
          if (e.proposal_id && e.proposal_id !== input.proposal_id) {
            return false;
          }
          if (
            e.schedule_id != null &&
            !selectedSchedSet.has(String(e.schedule_id))
          ) {
            return false;
          }
          return true;
        });

        if (relevantEncroachments.length > 0) {
          return Fail(
            `ACTIVE_ENCROACHMENT_PRESENT: Cannot dispatch possession while ${relevantEncroachments.length} active encroachment(s) exist on selected plot(s): ${relevantEncroachments
              .map((e) => e.plot_id)
              .join(', ')}`
          );
        }
      }

      // 6. Locate existing AWAITING_DISPATCH record (from CBA possession proposal creation)
      let existingAwaitRecord: PossessionRecordEntity | null = null;
      if (input.possession_id && typeof this.repo.findById === 'function') {
        const byId = await this.repo.findById(input.possession_id);
        if (!byId) {
          return Fail(`Possession record ${input.possession_id} not found`);
        }
        if (byId.proposal_id !== input.proposal_id) {
          return Fail(
            `Possession record ${input.possession_id} does not belong to proposal ${input.proposal_id}`
          );
        }
        if (byId.status !== WORKFLOW_STATES.POSSESSION.AWAITING_DISPATCH) {
          return Fail(
            `Possession record ${input.possession_id} is in status '${byId.status}', expected '${WORKFLOW_STATES.POSSESSION.AWAITING_DISPATCH}'`
          );
        }
        existingAwaitRecord = byId;
      } else if (typeof this.repo.findByProposalId === 'function') {
        const existingRecords =
          (await this.repo.findByProposalId(input.proposal_id)) || [];
        const awaitingRecords = existingRecords.filter(
          (r) => r.status === WORKFLOW_STATES.POSSESSION.AWAITING_DISPATCH
        );
        existingAwaitRecord =
          (input.poss_proposal_id
            ? awaitingRecords.find(
                (r) => r.poss_proposal_id === input.poss_proposal_id
              )
            : undefined) ??
          awaitingRecords.find((r) => {
            const recIds = new Set(
              (r.schedule_ids || []).map((id) => String(id))
            );
            return (
              recIds.size === uniqueScheduleIds.length &&
              uniqueScheduleIds.every((id) => recIds.has(id))
            );
          }) ??
          awaitingRecords[0] ??
          null;
      }

      // 7. CBA Mode 1 mandatory 8-item verification checklist gate (CHECKLIST_STAGE_SATISFIED)
      if (acqMode === ACQ_MODE_ID.CBA) {
        // Distinguish "rules not configured" (a deployment defect) from "items not completed".
        const configuredRuleCount = await this.repo.countCbaChecklistRules();
        if (configuredRuleCount < POSSESSION_CBA_CHECKLIST_RULE_COUNT) {
          return Fail(
            `POSSESSION_CHECKLIST_NOT_CONFIGURED: Only ${configuredRuleCount} of ${POSSESSION_CBA_CHECKLIST_RULE_COUNT} mandatory POSSESSION_CBA_CHK_* checklist rules are active. Apply the possession checklist rules (M101 §4.3) before dispatching CBA possession.`
          );
        }

        const targetRecordOrProposalId =
          existingAwaitRecord?.possession_id ||
          input.possession_id ||
          input.poss_proposal_id ||
          input.proposal_id;

        const verification = await this.resolveChecklistService().verifyMandatoryItems(
          CHECKABLE_ENTITY_TYPES.POSSESSION_RECORD,
          targetRecordOrProposalId,
          'OPERATIONAL',
          'DISPATCH'
        );

        if (!verification.isSatisfied) {
          return Fail(
            `CHECKLIST_STAGE_SATISFIED_REQUIRED: Cannot dispatch CBA possession field team until all 8 mandatory checklist items are completed (${verification.unsatisfiedCount} incomplete): ${verification.missingItems.join('; ')}`
          );
        }

        if (
          !formIiDoc?.id &&
          !existingAwaitRecord?.form_ii_instance_id
        ) {
          return Fail(
            'Cannot dispatch CBA possession field team: existing Form-II instance ID is required.'
          );
        }
      }

      // 8. Advance existing AWAITING_DISPATCH record -> DISPATCHED, or create new DISPATCHED record
      const epochTs = nowEpoch();
      let record: PossessionRecordEntity;

      if (
        existingAwaitRecord &&
        typeof this.repo.updateRecord === 'function'
      ) {
        record = await this.repo.updateRecord(
          existingAwaitRecord.possession_id,
          {
            status: WORKFLOW_STATES.POSSESSION.DISPATCHED,
            form_ii_instance_id:
              formIiDoc?.id || existingAwaitRecord.form_ii_instance_id || null,
            form_iii_publication_id:
              formIiiPub?.id ||
              existingAwaitRecord.form_iii_publication_id ||
              null,
            updt_by: input.dispatched_to,
          }
        );
      } else {
        const possessionId = `POSS-${input.proposal_id.slice(0, 8)}-${randomUUID().slice(0, 8)}`;
        record = await this.repo.createRecord({
          possession_id: possessionId,
          proposal_id: input.proposal_id,
          poss_proposal_id: input.poss_proposal_id ?? null,
          schedule_ids: numericScheduleIds,
          gps_trace: [],
          geofence_valid: false,
          photo_file_ids: [],
          structure_check: [],
          form_ii_instance_id: formIiDoc?.id || null,
          form_iii_publication_id: formIiiPub?.id || null,
          status: WORKFLOW_STATES.POSSESSION.DISPATCHED,
          taken_by: input.dispatched_to,
          taken_ts: epochTs,
          client_ts: epochTs,
          entry_by: input.dispatched_to || 'system',
        });
      }

      // 9. Dispatch background notification to surveyor via JobDispatcherService
      await jobDispatcher
        .dispatch('dispatchNotification', {
          channel: 'IN_APP',
          recipient_contact: input.dispatched_to,
          recipient_id: input.dispatched_to,
          template_code: 'SURVEYOR_DISPATCH',
          payload: {
            type: 'SURVEYOR_DISPATCH',
            proposalId: input.proposal_id,
            possessionId: record.possession_id,
            possProposalId: record.poss_proposal_id ?? input.poss_proposal_id ?? null,
            recipient: input.dispatched_to,
          },
        })
        .catch((err) =>
          console.warn(
            '[DispatchPossessionUseCase] Notification dispatch error:',
            err
          )
        );

      // 10. Audit log the dispatch action
      await Audit.logCustomAction({
        activity: `POSSESSION_DISPATCHED: Field team dispatched to ${plots.length} plot(s) for proposal ${input.proposal_id} by ${input.dispatched_to}`,
        userId: input.dispatched_to,
        metadata: {
          proposalId: input.proposal_id,
          possessionId: record.possession_id,
          acqModeId: acqMode,
          scheduleIds: uniqueScheduleIds,
          advancedFromAwaiting: Boolean(existingAwaitRecord),
        },
      }).catch((err) =>
        console.warn('[DispatchPossessionUseCase] Audit error:', err)
      );

      return Ok(record);
    } catch (e) {
      return Fail(e instanceof Error ? e.message : String(e));
    }
  }
}
