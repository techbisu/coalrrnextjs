import { describe, it, expect, vi } from 'vitest';
import { PlotQueryService } from '@/application/services/PlotQueryService';
import { IPlotRepository } from '@/domain/entities/plot/IPlotRepository';
import { IProposalRepository } from '@/domain/entities/proposal/IProposalRepository';

describe('PlotQueryService', () => {
  const mockPlotRepo: IPlotRepository = {
    findById: vi.fn(),
    findAllPlots: vi.fn().mockResolvedValue([
      { id: '1', plot_number: '101', area_acres: '1.5' },
    ]),
    countByProposalId: vi.fn(),
    tagPriorPurchase: vi.fn(),
    findPlotForProposal: vi.fn(),
    updatePlotScheduleStatus: vi.fn(),
  } as unknown as IPlotRepository;

  const mockProposalRepo: IProposalRepository = {
    checkDuplicatePlots: vi.fn().mockResolvedValue(true),
  } as unknown as IProposalRepository;

  it('retrieves plots via getPlots()', async () => {
    const service = new PlotQueryService(mockPlotRepo, mockProposalRepo);
    const result = await service.getPlots({ search: '101' });

    expect(result.isSuccess).toBe(true);
    expect(result.value!).toHaveLength(1);
    expect(mockPlotRepo.findAllPlots).toHaveBeenCalledWith({ search: '101' });
  });

  it('checks duplicate plots via checkDuplicatePlots()', async () => {
    const service = new PlotQueryService(mockPlotRepo, mockProposalRepo);
    const result = await service.checkDuplicatePlots({
      plotNos: ['101'],
      mouzaLgd: 12345,
      excludeProposalId: 'prop-1',
    });

    expect(result.isSuccess).toBe(true);
    expect(result.value!).toBe(true);
    expect(mockProposalRepo.checkDuplicatePlots).toHaveBeenCalledWith(['101'], 12345, 'prop-1');
  });

  it('fails checkDuplicatePlots if proposal repository is missing', async () => {
    const serviceWithoutProposal = new PlotQueryService(mockPlotRepo);
    const result = await serviceWithoutProposal.checkDuplicatePlots({
      plotNos: ['101'],
      mouzaLgd: 12345,
    });

    expect(result.isFailure).toBe(true);
    expect(result.error).toContain('Proposal repository not configured');
  });

  it('validates required params in checkDuplicatePlots', async () => {
    const service = new PlotQueryService(mockPlotRepo, mockProposalRepo);
    const resNoPlots = await service.checkDuplicatePlots({ plotNos: [], mouzaLgd: 12345 });
    expect(resNoPlots.isFailure).toBe(true);

    const resNoMouza = await service.checkDuplicatePlots({ plotNos: ['101'], mouzaLgd: NaN });
    expect(resNoMouza.isFailure).toBe(true);
  });
});
