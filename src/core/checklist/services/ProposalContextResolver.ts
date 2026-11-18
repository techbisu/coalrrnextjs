import { IChecklistContextResolver } from '@/core/checklist/interfaces/IChecklistContextResolver';
import { IProposalRepository } from '@/domain/entities/proposal/IProposalRepository';

export class ProposalContextResolver implements IChecklistContextResolver {
  constructor(private proposalRepo: IProposalRepository) {}

  async resolve(checkableId: string): Promise<Record<string, any>> {
    const proposal = await this.proposalRepo.findById(checkableId);
    if (!proposal) {
      throw new Error(`Proposal ${checkableId} not found`);
    }

    const pers = proposal.toPersistence() as any;

    // Return the context variables that show_if and inherit_from rules will evaluate against
    // Derive boolean land-type flags from rate fields when entity flags are unset
    const hasForestLand = (proposal.hasForestLand || Number(pers.rateForestLand || 0) > 0);
    const hasTenancyLand = (Number(pers.rateTenancyWithEmp || 0) > 0) || (Number(pers.rateTenancyNoEmp || 0) > 0);
    const hasGovtOrPattaLand = Number(pers.rateGovtLand || 0) > 0;

    const adjacentMines: string[] = Array.isArray(pers.adjacentCollieries)
      ? pers.adjacentCollieries
      : Array.isArray((proposal as any).adjacentCollieries)
      ? (proposal as any).adjacentCollieries
      : Array.isArray(pers.crossCollieries)
      ? pers.crossCollieries
      : Array.isArray(pers.cross_colliery_cds)
      ? pers.cross_colliery_cds
      : []

    const hasCrossColliery = adjacentMines.length > 0

    // Return the full context variables that show_if and inherit_from rules evaluate against
    return {
      parentId: proposal.projectId || pers.proj_cd || pers.projCd || pers.projectId,
      // Acq mode: exposed as both acq_mode_id (int) and acq_mode (alias) for show_if compatibility
      acq_mode_id: proposal.acq_mode_id,
      acq_mode: proposal.acq_mode_id,
      // Boolean land-type flags (from entity or derived from rate fields)
      has_forest_land: hasForestLand,
      has_tenancy_land: hasTenancyLand,
      has_government_or_patta_land: hasGovtOrPattaLand,
      has_debottar_land: proposal.hasDebottarLand,
      has_tribal_land: proposal.hasTribalLand,
      is_disputed_land: proposal.hasDisputedLand,
      has_formal_negotiation: proposal.hasFormalNegotiation,
      // Proposal metadata
      proposal_type: pers.proposalType || 'STANDARD_LAP',
      cross_colliery_cds: adjacentMines,
      adjacent_mine_cds: adjacentMines,
      adjacentCollieries: adjacentMines,
      is_cross_colliery: hasCrossColliery,
      has_cross_colliery: hasCrossColliery,
      employment_proposed_count: Number(pers.employmentProposedCount || 0),
    };
  }
}
