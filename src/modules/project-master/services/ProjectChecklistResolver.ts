import { IChecklistContextResolver } from '@/core/checklist/interfaces/IChecklistContextResolver'
import { IProjectRepository } from '@/domain/entities/project/ProjectRepository.interface'

export class ProjectChecklistResolver implements IChecklistContextResolver {
  constructor(private repo: IProjectRepository) {}

  async resolve(entityId: string): Promise<Record<string, any>> {
    const project = await this.repo.findById(entityId);
    if (!project) throw new Error('Project not found');

    // Derive boolean flags from approved area fields
    const hasForestLand = (project.approvedForestArea ?? 0) > 0;
    const hasTenancyLand = (project.approvedTenancyArea ?? 0) > 0;
    const hasGovtOrPattaLand = ((project.approvedGovtArea ?? 0) + (project.approvedPattaArea ?? 0)) > 0;
    const requiresRehabilitation = (project.approvedRehabArea ?? 0) > 0;

    return {
      projectId: project.id,
      isExpansion: project.projectDesc?.toLowerCase().includes('expansion') || false,
      // Boolean land-type flags for checklist show_if evaluation
      has_forest_land: hasForestLand,
      has_tenancy_land: hasTenancyLand,
      has_government_or_patta_land: hasGovtOrPattaLand,
      requires_rehabilitation: requiresRehabilitation,
      // Area breakdown for context
      approved_forest_area: project.approvedForestArea ?? 0,
      approved_tenancy_area: project.approvedTenancyArea ?? 0,
      approved_govt_area: project.approvedGovtArea ?? 0,
      approved_patta_area: project.approvedPattaArea ?? 0,
      approved_rehab_area: project.approvedRehabArea ?? 0,
      total_approved_area: project.totalApprovedArea ? Number(project.totalApprovedArea.toDecimal()) : 0,
      is_locked: !!project.locked_at,
    };
  }
}
