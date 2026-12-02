import { IChecklistContextResolver } from '@/core/checklist/interfaces/IChecklistContextResolver';
import { IProposalRepository } from '@/domain/entities/proposal';
import { db } from '@/lib/db';
import { CHECKABLE_ENTITY_TYPES, ACQ_MODE_ID } from '@/core/config/module-codes.config';
import { ConditionContextBuilder } from '@/core/flags/services/ConditionContextBuilder';

export class ProposalChecklistResolver implements IChecklistContextResolver {
  constructor(
    private proposalRepo: IProposalRepository,
    private contextBuilder?: ConditionContextBuilder
  ) {}

  async resolve(entityId: string): Promise<Record<string, any>> {
    // 1. Resolve unified ConditionContext from FactResolver (if contextBuilder provided)
    let factContext: Record<string, any> = {};
    if (this.contextBuilder) {
      try {
        const conditionContext = await this.contextBuilder.buildContext(
          CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE,
          entityId
        );
        factContext = conditionContext.toDictionary();
      } catch (err: any) {
        console.warn(`[ProposalChecklistResolver] Failed to resolve ConditionContext for ${entityId}:`, err.message);
      }
    }

    // 2. Fetch proposal directly for base fallbacks
    const proposal = await this.proposalRepo.getProposalById(entityId);
    if (!proposal && Object.keys(factContext).length === 0) {
      throw new Error(`Proposal ${entityId} not found`);
    }

    // 3. Fetch pre-computed dynamic flags from checklist_entity_context table (snapshot context)
    const entityContext = await db.checklist_entity_context.findFirst({
      where: {
        checkable_type: { in: [CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE] },
        checkable_id: entityId
      }
    }).catch(() => null);

    let snapshotData: Record<string, any> = {};
    if (entityContext && entityContext.context_data) {
      snapshotData = typeof entityContext.context_data === 'string' 
        ? JSON.parse(entityContext.context_data) 
        : (entityContext.context_data as Record<string, any>);
    }

    const acqModeId = proposal ? Number(proposal.acq_mode_id) : Number(factContext.acq_mode_id || 0);

    // Derive boolean land-type flags from rate fields when not set by plot data
    const rateForestLand = proposal ? Number((proposal as any).rate_forest_land || 0) : 0;
    const rateTenancyWithEmp = proposal ? Number((proposal as any).rate_tenancy_land_with_emp || 0) : 0;
    const rateTenancyNoEmp = proposal ? Number((proposal as any).rate_tenancy_land_no_emp || 0) : 0;
    const rateGovtLand = proposal ? Number((proposal as any).rate_govt_land || 0) : 0;

    // Override has_forest_land / has_tenancy_land / has_government_or_patta_land from rates
    // (entity_flag may have been set to false before rate fields were populated)
    const derivedHasForestLand = rateForestLand > 0;
    const derivedHasTenancyLand = rateTenancyWithEmp > 0 || rateTenancyNoEmp > 0;
    const derivedHasGovtLand = rateGovtLand > 0;

    const isCrossColliery = Array.isArray(proposal?.cross_colliery_cds) ? (proposal as any).cross_colliery_cds.length > 0 : false;

    // 4. Base context fallback
    const baseContext = {
      acq_mode: acqModeId,
      acq_mode_id: acqModeId,
      acqModeId: acqModeId,
      is_board_approval_req: proposal?.requires_board_approval ?? false,
      requires_board_approval: proposal?.requires_board_approval ?? false,
      stage: proposal?.overall_status || 'DRAFTING',
      current_state: proposal?.overall_status || 'DRAFTING',
      workflowState: proposal?.overall_status || 'DRAFTING',
      
      has_tribal_land: proposal?.has_tribal_land ?? false,
      has_debottar_land: proposal?.has_debottar_land ?? false,
      has_disputed_land: (proposal as any)?.is_disputed_land ?? false,
      has_formal_negotiation: proposal?.has_formal_negotiation ?? (acqModeId === ACQ_MODE_ID.DIRECT_PURCHASE),
      has_adjacent_mines: true, // Used interchangeably for reconciliation
      reconciliation_required: true,
      is_cross_colliery: isCrossColliery,
      step: 'ACQUISITION_APPROVAL',
      target_step: 'ACQUISITION_APPROVAL',
    };

    // 5. Merge hierarchy: baseContext < snapshotData < factContext
    // Live ConditionContext facts take top priority (including Phase 1 entity_flag overrides)
    return {
      ...baseContext,
      ...snapshotData,
      ...factContext,
      // Override with rate-field derivations (rates are authoritative when entity_flags are stale)
      has_forest_land: derivedHasForestLand || Boolean(factContext.has_forest_land),
      has_tenancy_land: derivedHasTenancyLand || Boolean(factContext.has_tenancy_land),
      has_government_or_patta_land: derivedHasGovtLand || Boolean(factContext.has_government_or_patta_land),
    };
  }
}
