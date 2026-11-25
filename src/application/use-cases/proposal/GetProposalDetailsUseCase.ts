/**
 * Get Proposal Details Use Case - Data retrieval for the UI.
 */
import { IUseCase, Result, Fail, Ok } from '@/core'
import { PrismaAcqProposalRepository } from '@/infrastructure/persistence/repositories/PrismaAcqProposalRepository'
import { NotFoundException } from '@/core/errors'
import { formatPlotHumanReadable } from '@/shared/utils/plot.utils'
import { resolveCurrentState } from '@/core/workflow/services/resolveCurrentState'
import { isDraftingState } from '@/core/config/module-codes.config'
import { proposalConfig } from '@/core/config/proposal.config'
import { PriorPurchaseResolutionService } from '@/application/services/PriorPurchaseResolutionService'
import { resolveProposalTitle, resolveProposalDescription } from '@/shared/utils/proposal.utils'

export interface GetProposalDetailsRequest {
  proposalId: string
}

// Complex DTO for the UI
export interface GetProposalDetailsResponse {
  id: string
  schedule_code: string
  project_id: string
  projectName: string
  projectBudgetCeiling: string
  projectLandLimit: string
  projectEmploymentQuota: string
  employment_proposed_count?: number
  project_state_lgd: string
  projectMouzas: string[]
  acq_mode_id: number
  state: string
  overall_status: string
  proposal_title: string
  description: string
  proposed_by: string
  proposed_by_role: string
  area_office: string
  mine_cd: string
  adjacent_colliery: string
  adjacent_collieries?: string[]
  adjacent_collieries_raw?: string[]
  total_area_acres: string
  notification_date: string | null
  mode_specific_checklist: string
  rate_tenancy_with_emp?: string
  rate_tenancy_no_emp?: string
  rate_govt_land?: string
  rate_forest_land?: string
  plots_locked: boolean
  items: Array<{
    id: string
    plot_id: string
    plot_number: string
    opt_plot_number?: string
    mouza: string
    jl_no?: string
    khata_no?: string
    khatian_no?: string
    total_ror_area: number
    to_be_acquired_area: number
    previously_purchased_area: number
    available_area: number
    annexure_state: string
    land_type: string
    land_types_breakdown?: Array<{
      primary_name: string
      primary_area: number
      use_purpose?: string
      sub_types: Array<{
        sub_name: string
        area_to_acquire: number
      }>
    }>
    area_acres: string
    annexure_tag: string
    is_active: boolean
  }>
  entry_ts: string
}

export class GetProposalDetailsUseCase implements IUseCase<GetProposalDetailsRequest, GetProposalDetailsResponse> {
  // Injecting the concrete Prisma repository because this use case is read-heavy 
  // and requires specific joins for UI aggregation, which is fine in CQRS.
  constructor(
    private readonly proposalRepository: PrismaAcqProposalRepository
  ) {}

  async execute(request: GetProposalDetailsRequest): Promise<Result<GetProposalDetailsResponse>> {
    const data = await this.proposalRepository.getProposalDetailsWithPlots(request.proposalId)
    
    if (!data) {
      return Fail('Proposal')
    }

    const rawAdjacentCollieries: string[] = Array.isArray(data.cross_colliery_cds) 
      ? data.cross_colliery_cds 
      : [];
    let adjacentCollieryName = '';
    let resolvedAdjacentCollieries: string[] = [];

    if (rawAdjacentCollieries.length > 0) {
      resolvedAdjacentCollieries = await Promise.all(
        rawAdjacentCollieries.map(async cd => {
          const resolved = await this.proposalRepository.findMineAndAreaNameByCode(cd);
          return resolved || cd;
        })
      );
      adjacentCollieryName = resolvedAdjacentCollieries.join(', ');
    }

    let totalArea = 0;
    const items = (data.plot_schedule || []).map((it: any) => {
      const landTypes = it.plot_schedule_land_type || [];
      const primaryLt = landTypes[0]?.landtype?.land_type || 'Tenancy';
      const subLt = landTypes[0]?.sub_landtype?.land_type;
      const purpose = landTypes[0]?.use_purpose;
      
      let landType = primaryLt;
      if (subLt) landType += ` (${subLt})`;
      if (purpose) landType += ` · ${purpose}`;

      let tag = 'A';
      if (it.acq_status === 'PURCHASED') {
        tag = 'B';
      } else if (it.acq_status === 'PARTIALLY_PURCHASED') {
        tag = 'C';
      } else {
        tag = 'A'; // Default clear land
      }

      // Deduct Annexure B (Purchased / Dropped) plots from total acquired acreage calculation
      if (tag !== 'B' && !proposalConfig.inactivePlotStatuses.includes(it.acq_status as any)) {
        totalArea += Number(it.to_be_acquired_area) || 0;
      }

      const formattedPlot = formatPlotHumanReadable({
        plotTy: it.plot_ty,
        plotNumber: it.plot_number,
        bataNo: it.bata_no,
        fallbackPlotNo: it.plot_no,
        stateLgd: data.project?.state_lgd,
        mouzaLgd: it.mouza_lgd
      });

      const formattedOptPlot = (it.opt_plot || it.opt_plot_number) ? formatPlotHumanReadable({
        plotTy: it.opt_plot_ty,
        plotNumber: it.opt_plot || it.opt_plot_number,
        bataNo: it.opt_bata,
        fallbackPlotNo: it.opt_plot || it.opt_plot_number,
        stateLgd: data.project?.state_lgd,
        mouzaLgd: it.mouza_lgd
      }) : undefined;

      const breakdownMap = new Map<string, any>();
      landTypes.forEach((lt: any) => {
        const primaryName = lt.landtype?.land_type || 'Tenancy';
        const key = `${lt.landt_id}_${lt.area}_${lt.use_purpose || ''}`;
        
        if (!breakdownMap.has(key)) {
          breakdownMap.set(key, {
            primary_name: primaryName,
            primary_area: Number(lt.area || 0),
            use_purpose: lt.use_purpose || undefined,
            sub_types: []
          });
        }
        
        if (lt.sub_landtype) {
          breakdownMap.get(key).sub_types.push({
            sub_name: lt.sub_landtype.land_type,
            area_to_acquire: Number(lt.area_to_acquire || 0)
          });
        }
      });

      const totalRor = Number(it.total_ror_area || 0);
      const prevPurchased = Number(it.previously_purchased_area || 0);
      const avail = Number(it.available_area ?? Math.max(0, totalRor - prevPurchased));
      let annexureState: string = (it.annexure_state as string) || '';
      if (!annexureState) {
        try {
          annexureState = PriorPurchaseResolutionService.deriveAnnexureState(prevPurchased, totalRor);
        } catch {
          annexureState = prevPurchased === 0 ? 'A' : (prevPurchased >= totalRor ? 'B' : 'C');
        }
      }

      return {
        id: it.schedule_id.toString(),
        plot_id: it.schedule_id.toString(),
        plot_number: formattedPlot,
        opt_plot_number: formattedOptPlot,
        mouza: it.mouza?.mouza_en || 'Unknown',
        jl_no: it.jl_no || it.mouza?.jl_no || undefined,
        khata_no: (it as any).khata_no || (it as any).khatian_no || undefined,
        khatian_no: (it as any).khatian_no || (it as any).khata_no || undefined,
        total_ror_area: totalRor,
        previously_purchased_area: prevPurchased,
        available_area: avail,
        annexure_state: annexureState,
        to_be_acquired_area: Number(it.to_be_acquired_area || 0),
        land_type: landType,
        land_types_breakdown: Array.from(breakdownMap.values()),
        area_acres: Number(it.to_be_acquired_area || 0).toString(),
        annexure_tag: annexureState || tag,
        is_active: !proposalConfig.inactivePlotStatuses.includes(it.acq_status as any)
      };
    });

    // Live workflow state is resolved through canonical Single Spine (BR-30)
    const resolvedState = await resolveCurrentState(request.proposalId).catch(
      () => data.overall_status || 'Drafting'
    )

    const response: GetProposalDetailsResponse = {
      id: data.proposal_id.toString(),
      schedule_code: data.proposal_no,
      project_id: data.proj_cd,
      projectName: data.project ? `${data.project.projNm}${data.project.eclProjCd ? ` (${data.project.eclProjCd})` : ''}` : `Project ${data.proj_cd}`,
      projectBudgetCeiling: ((Number(data.project?.landBudget) || 0) + (Number(data.project?.rrBudget) || 0)).toString(),
      projectLandLimit: (Number(data.project?.totalApprovedArea) || 0).toString(),
      projectEmploymentQuota: (Number(data.project?.totalEmpSanctioned) || 0).toString(),
      employment_proposed_count: (data.employment_proposed_count && data.employment_proposed_count > 0)
        ? data.employment_proposed_count
        : Math.floor(totalArea / 2),
      project_state_lgd: (data.project as any)?.state_lgd?.toString() || data.area?.state_lgd?.toString() || '',
      projectMouzas: data.project?.approvals
        ? Array.from(new Set(
            data.project.approvals.flatMap((a: any) => 
              a.locations?.map((l: any) => l.mouzaLgd?.toString()) || []
            ).filter(Boolean)
          ))
        : [],
      acq_mode_id: Number(data.acq_mode_id),
      // Live workflow state is resolved through canonical Single Spine (BR-30)
      state: resolvedState,
      overall_status: data.overall_status || 'Drafting',
      proposal_title: resolveProposalTitle(data.purpose_justification, data.project?.projNm, data.proposal_no),
      description: resolveProposalDescription(data.purpose_justification, data.proposal_no),
      proposed_by: data.entry_by || '',
      proposed_by_role: 'Initiator',
      area_office: data.area?.area_en || data.area_cd,
      mine_cd: (() => {
        const rawMine = (data.mine?.mine_en || data.mine_cd || '').trim();
        const rawArea = (data.area?.area_en || data.area_cd || '').trim();
        if (!rawMine || rawMine.toUpperCase() === 'UNK') return '';
        if (rawMine.toLowerCase() === rawArea.toLowerCase()) return '';
        const cleanArea = rawArea.replace(/\b(area|area office|ao|office)\b/gi, '').trim().toLowerCase();
        const cleanMine = rawMine.replace(/\b(area|area office|ao|office)\b/gi, '').trim().toLowerCase();
        if (cleanMine && cleanMine === cleanArea && /\b(ao|area office|area)\b/i.test(rawMine)) {
          return '';
        }
        return rawMine;
      })(),
      adjacent_colliery: adjacentCollieryName,
      adjacent_collieries: resolvedAdjacentCollieries,
      adjacent_collieries_raw: rawAdjacentCollieries,
      total_area_acres: Number(totalArea.toFixed(4)).toString(),
      notification_date: null, // No notification_dt column exists yet, so it's always unpublished
      mode_specific_checklist: '{"items":[]}',
      rate_tenancy_with_emp: data.rate_tenancy_land_with_emp?.toString() || '0',
      rate_tenancy_no_emp: data.rate_tenancy_land_no_emp?.toString() || '0',
      rate_govt_land: data.rate_govt_land?.toString() || '0',
      rate_forest_land: data.rate_forest_land?.toString() || '0',
      plots_locked: !isDraftingState(resolvedState),
      items: items,
      entry_ts: new Date(data.proposal_dt).toISOString(),
    }

    return Ok(response)
  }
}
