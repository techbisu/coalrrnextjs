import { Result, Ok, Fail } from '@/core/result/Result';
import { IPlotRepository } from '@/domain/entities/plot/IPlotRepository';
import { IProposalRepository } from '@/domain/entities/proposal/IProposalRepository';
import { EffectiveScope } from '@/core/authorization/services/UserScopeService';

export interface GetPlotsDTO {
  userId?: string;
  scope?: EffectiveScope | any;
  state_lgd?: string;
  district_lgd?: string;
  block_lgd?: string;
  mouza_lgd?: string;
  search?: string;
  limit?: number;
}

export interface CheckDuplicatePlotsParams {
  plotNos: string[];
  mouzaLgd: number;
  excludeProposalId?: string;
}

export class PlotQueryService {
  constructor(
    private readonly plotRepository: IPlotRepository,
    private readonly proposalRepository?: IProposalRepository
  ) {}

  async getPlots(dto?: GetPlotsDTO): Promise<Result<any[]>> {
    try {
      const plots = await this.plotRepository.findAllPlots(dto);
      return Ok(plots);
    } catch (error: any) {
      return Fail(error.message || String(error));
    }
  }

  async checkDuplicatePlots(params: CheckDuplicatePlotsParams): Promise<Result<boolean>> {
    if (!this.proposalRepository) {
      return Fail('Proposal repository not configured on PlotQueryService');
    }
    if (!params.plotNos || params.plotNos.length === 0) {
      return Fail('validation.required: plotNos is required');
    }
    if (!params.mouzaLgd || isNaN(params.mouzaLgd)) {
      return Fail('validation.required: valid mouzaLgd is required');
    }
    try {
      const exists = await this.proposalRepository.checkDuplicatePlots(
        params.plotNos,
        params.mouzaLgd,
        params.excludeProposalId
      );
      return Ok(exists);
    } catch (error: any) {
      return Fail(error.message || 'Failed to check duplicate plots');
    }
  }
}
