import { describe, it, expect, beforeEach } from 'vitest';
import { AllotColonyPlotUseCase } from '@/application/use-cases/rnr-payrolls/AllotColonyPlotUseCase';
import { InMemoryColonyPlotRepository } from '@/infrastructure/persistence/repositories/InMemoryColonyPlotRepository';
import { PafFamilyCensusInput } from '@/domain/services/rnr/RnrEntitlementCalculationService';

describe('Resettlement Colony Plot Allotment Domain & Use Case', () => {
  let colonyPlotRepo: InMemoryColonyPlotRepository;
  let useCase: AllotColonyPlotUseCase;

  beforeEach(() => {
    colonyPlotRepo = new InMemoryColonyPlotRepository();
    useCase = new AllotColonyPlotUseCase(colonyPlotRepo);

    // Seed test colony plots
    colonyPlotRepo.seedPlots([
      {
        id: 'plot-1',
        colony_code: 'COL01',
        plot_no: 'A-101',
        area_sqm: 100,
        status: 'VACANT',
      },
      {
        id: 'plot-2',
        colony_code: 'COL01',
        plot_no: 'A-102',
        area_sqm: 100,
        status: 'VACANT',
      },
      {
        id: 'plot-3',
        colony_code: 'COL01',
        plot_no: 'A-103',
        area_sqm: 100,
        status: 'ALLOTTED',
        allotted_paf_id: 'PAF_PREVIOUS_OCCUPANT',
      },
    ]);
  });

  const displacedFamily: PafFamilyCensusInput = {
    paf_id: 'PAF_DISPLACED_001',
    family_head_name: 'Birsa Munda',
    category: 'HOMESTEAD_LOSER',
    paf_assets: [
      {
        asset_id: 'AST_HOUSE_01',
        asset_class: 'STRUCTURE',
        asset_type: 'HOMESTEAD',
        description: 'Primary residential house',
      },
    ],
  };

  const nonDisplacedFamily: PafFamilyCensusInput = {
    paf_id: 'PAF_AFFECTED_002',
    family_head_name: 'Somra Oraon',
    category: 'LAND_LOSER',
    paf_assets: [
      {
        asset_id: 'AST_LAND_01',
        asset_class: 'LAND',
        asset_type: 'PADDY_FIELD',
      },
    ],
  };

  it('successfully allots resettlement colony plot to an eligible displaced PAF', async () => {
    const result = await useCase.execute({
      paf_id: displacedFamily.paf_id,
      colony_code: 'COL01',
      plot_no: 'A-101',
      allotted_by: 'OFFICER_01',
      year: 2026,
      pafFamily: displacedFamily,
    });

    expect(result.isSuccess).toBe(true);
    if (!result.isSuccess) return;

    expect(result.value.paf_id).toBe('PAF_DISPLACED_001');
    expect(result.value.colony_code).toBe('COL01');
    expect(result.value.plot_no).toBe('A-101');
    expect(result.value.plot_area_sqm).toBe(100);
    expect(result.value.allotment_ref).toBe('ALLOT/COL01/2026/0001');
    expect(result.value.status).toBe('ALLOTTED');

    // Verify repository state
    const plot = await colonyPlotRepo.findPlot('COL01', 'A-101');
    expect(plot?.status).toBe('ALLOTTED');
    expect(plot?.allotted_paf_id).toBe('PAF_DISPLACED_001');
    expect(plot?.allotment_ref).toBe('ALLOT/COL01/2026/0001');
  });

  it('rejects non-displaced PAF with PAF_NOT_DISPLACED', async () => {
    const result = await useCase.execute({
      paf_id: nonDisplacedFamily.paf_id,
      colony_code: 'COL01',
      plot_no: 'A-101',
      year: 2026,
      pafFamily: nonDisplacedFamily,
    });

    expect(result.isSuccess).toBe(false);
    expect(result.error).toContain('PAF_NOT_DISPLACED');
  });

  it('strictly bars farmland-only families even if metadata claims displaced (BR-46)', async () => {
    const farmlandOnlyClaimingDisplaced: PafFamilyCensusInput = {
      paf_id: 'PAF_CLAIM_DISPLACED_003',
      family_head_name: 'Farmland Only Head',
      category: 'DISPLACED',
      is_displaced: true,
      paf_assets: [
        {
          asset_id: 'AST_FARM_01',
          asset_class: 'LAND',
          asset_type: 'AGRICULTURAL_LAND',
          description: '5 acres fertile paddy land',
        },
        {
          asset_id: 'AST_TREES_01',
          asset_class: 'TREES',
          asset_type: 'MANGO_GROVE',
          description: '20 fruit trees',
        },
      ],
    };

    const result = await useCase.execute({
      paf_id: farmlandOnlyClaimingDisplaced.paf_id,
      colony_code: 'COL01',
      plot_no: 'A-101',
      year: 2026,
      pafFamily: farmlandOnlyClaimingDisplaced,
    });

    expect(result.isSuccess).toBe(false);
    expect(result.error).toContain('PAF_NOT_DISPLACED');
  });

  it('enforces 1-Plot-per-Displaced-PAF: rejects double allotment with ALREADY_ALLOTTED', async () => {
    // 1st allotment succeeds
    const firstAllotment = await useCase.execute({
      paf_id: displacedFamily.paf_id,
      colony_code: 'COL01',
      plot_no: 'A-101',
      year: 2026,
      pafFamily: displacedFamily,
    });
    expect(firstAllotment.isSuccess).toBe(true);

    // 2nd allotment attempt to the same PAF for another vacant plot
    const secondAllotment = await useCase.execute({
      paf_id: displacedFamily.paf_id,
      colony_code: 'COL01',
      plot_no: 'A-102',
      year: 2026,
      pafFamily: displacedFamily,
    });

    expect(secondAllotment.isSuccess).toBe(false);
    expect(secondAllotment.error).toContain('ALREADY_ALLOTTED');
  });

  it('rejects plot already occupied with PLOT_NOT_AVAILABLE', async () => {
    const result = await useCase.execute({
      paf_id: displacedFamily.paf_id,
      colony_code: 'COL01',
      plot_no: 'A-103', // Already occupied
      year: 2026,
      pafFamily: displacedFamily,
    });

    expect(result.isSuccess).toBe(false);
    expect(result.error).toContain('PLOT_NOT_AVAILABLE');
  });

  it('rejects nonexistent plot with PLOT_NOT_AVAILABLE', async () => {
    const result = await useCase.execute({
      paf_id: displacedFamily.paf_id,
      colony_code: 'COL01',
      plot_no: 'Z-999',
      year: 2026,
      pafFamily: displacedFamily,
    });

    expect(result.isSuccess).toBe(false);
    expect(result.error).toContain('PLOT_NOT_AVAILABLE');
  });
});
