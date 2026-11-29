import { IChecklistContextResolver } from '@/core/checklist/interfaces/IChecklistContextResolver';
import { CHECKABLE_ENTITY_TYPES } from '@/core/config/module-codes.config';
import { WORKFLOW_STATES } from '@/core/workflow/config/workflow-states.config';
import { ConditionContextBuilder } from '@/core/flags/services/ConditionContextBuilder';
import { PossessionFactAdapter } from '@/core/flags/adapters/PossessionFactAdapter';

/**
 * PossessionChecklistContextResolver
 *
 * Resolves normalized runtime context facts for Module 05 (Physical Possession)
 * checklist evaluation (`MODULE_CODES.POSSESSION` / `CHECKABLE_ENTITY_TYPES.POSSESSION_RECORD`).
 * Delegates to ConditionContextBuilder / PossessionFactAdapter so `show_if` rules
 * and machine-verified checklist items consume authoritative DB state.
 */
export class PossessionChecklistContextResolver implements IChecklistContextResolver {
  private readonly factAdapter: PossessionFactAdapter;

  constructor(
    private readonly contextBuilder?: ConditionContextBuilder,
    factAdapter?: PossessionFactAdapter
  ) {
    this.factAdapter = factAdapter ?? new PossessionFactAdapter();
  }

  async resolve(entityId: string): Promise<Record<string, any>> {
    let factContext: Record<string, any> = {};

    if (this.contextBuilder) {
      try {
        const conditionContext = await this.contextBuilder.buildContext(
          CHECKABLE_ENTITY_TYPES.POSSESSION_RECORD,
          entityId
        );
        factContext = conditionContext.toDictionary();
      } catch (err: any) {
        console.warn(
          `[PossessionChecklistContextResolver] Failed to resolve ConditionContext for ${entityId}:`,
          err?.message ?? err
        );
      }
    }

    if (Object.keys(factContext).length === 0) {
      try {
        factContext = await this.factAdapter.resolveDomainFacts(entityId);
      } catch (err: any) {
        console.warn(
          `[PossessionChecklistContextResolver] PossessionFactAdapter fallback failed for ${entityId}:`,
          err?.message ?? err
        );
        factContext = {};
      }
    }

    const acqModeId =
      factContext.acq_mode_id != null
        ? Number(factContext.acq_mode_id)
        : factContext.acqModeId != null
        ? Number(factContext.acqModeId)
        : undefined;

    const activeEncroachmentCount = Number(factContext.active_encroachment_count ?? 0);
    const noActiveEncroachments =
      factContext.no_active_encroachments !== undefined
        ? Boolean(factContext.no_active_encroachments)
        : activeEncroachmentCount === 0 && Object.keys(factContext).length > 0;

    const s11Notified = Boolean(factContext.s11_notified);
    const awardPublished = Boolean(factContext.award_published);
    const windowCleared = Boolean(factContext.window_cleared);
    const activeGrievanceCount = Number(factContext.active_grievance_count ?? 0);
    const isFormIiiCleared =
      factContext.is_form_iii_cleared !== undefined
        ? Boolean(factContext.is_form_iii_cleared)
        : Boolean(awardPublished && windowCleared && activeGrievanceCount === 0);
    const isFormIiVerified = Boolean(
      factContext.is_form_ii_verified ?? factContext.form_ii_verified
    );
    const freezeBaselineCaptured = Boolean(factContext.freeze_baseline_captured);
    const scheduleCount = Number(factContext.schedule_count ?? 0);
    const currentState =
      factContext.currentStateCode ||
      factContext.state ||
      factContext.status ||
      WORKFLOW_STATES.POSSESSION.AWAITING_DISPATCH;

    return {
      ...factContext,
      acq_mode_id: acqModeId,
      acq_mode: acqModeId,
      acqModeId: acqModeId,
      s11_notified: s11Notified,
      award_published: awardPublished,
      window_cleared: windowCleared,
      active_grievance_count: activeGrievanceCount,
      active_encroachment_count: activeEncroachmentCount,
      no_active_encroachments: noActiveEncroachments,
      is_form_iii_cleared: isFormIiiCleared,
      form_ii_verified: isFormIiVerified,
      is_form_ii_verified: isFormIiVerified,
      freeze_baseline_captured: freezeBaselineCaptured,
      rr_payment_cleared:
        factContext.rr_payment_cleared !== undefined
          ? Boolean(factContext.rr_payment_cleared)
          : true,
      schedule_count: scheduleCount,
      has_plots: scheduleCount > 0,
      state: currentState,
      status: currentState,
      current_state: currentState,
      stage: currentState,
      currentStateCode: currentState,
      workflowState: currentState,
    };
  }
}
