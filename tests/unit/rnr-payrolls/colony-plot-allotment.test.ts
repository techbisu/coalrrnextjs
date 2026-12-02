import { describe, it, expect, beforeEach, vi } from 'vitest';
import { AllotColonyPlotUseCase } from '@/application/use-cases/rnr-payrolls/AllotColonyPlotUseCase';
import { InMemoryColonyPlotRepository } from '@/infrastructure/persistence/repositories/InMemoryColonyPlotRepository';
import { PafFamilyCensusInput } from '@/domain/services/rnr/RnrEntitlementCalculationService';
import type {
  IResettlementCandidateRepository,
  ResettlementCandidateRecord,
  ResettlementCandidateStatus,
} from '@/domain/repositories/IResettlementCandidateRepository';
import { CHECKABLE_ENTITY_TYPES, WORKFLOW_CODES } from '@/core/config/module-codes.config';
import { RNR_ALLOTMENT_STATES } from '@/core/workflow/flows/rnr.flow';

describe('Resettlement Colony Plot Allotment Docket Creation (Wave 2)', () => {
  let colonyPlotRepo: InMemoryColonyPlotRepository;
  let candidateStore: Map<string, ResettlementCandidateRecord>;
  let mockCandidateRepo: IResettlementCandidateRepository;
  let mockEngine: { createProcess: ReturnType<typeof vi.fn> };
  let useCase: AllotColonyPlotUseCase;

  beforeEach(() => {
    colonyPlotRepo = new InMemoryColonyPlotRepository();
    candidateStore = new Map();

    mockCandidateRepo = {
      populateFromPublishedAward: vi.fn(),
      findEligibleByProjectOrColony: vi.fn().mockResolvedValue([]),
      markStatus: vi.fn(async (pafId: string, status: ResettlementCandidateStatus) => {
        const c = candidateStore.get(pafId);
        if (c) c.status = status;
      }),
      findCandidateByPafId: vi.fn(async (pafId: string) => {
        const c = candidateStore.get(pafId);
        return c && c.status !== 'CANCELLED' ? { ...c } : null;
      }),
    };

    mockEngine = {
      createProcess: vi.fn(async ({ entityId }: any) => ({
        isSuccess: true,
        isFailure: false,
        value: {
          id: `proc-${entityId}`,
          entityType: CHECKABLE_ENTITY_TYPES.RNR_ALLOTMENT,
          entityId,
          flowCode: WORKFLOW_CODES.RNR_ALLOTMENT,
          state: RNR_ALLOTMENT_STATES.DRAFT,
        },
      })),
    };

    useCase = new AllotColonyPlotUseCase(colonyPlotRepo, mockCandidateRepo, {
      engine: mockEngine as any,
    });

    colonyPlotRepo.seedColony({
      colony_id: 'col-uuid-1',
      colony_code: 'COL01',
      colony_name: 'Model Resettlement Colony 1',
      proj_cd: 'PROJ-01',
      status: 'ACTIVE',
    });

    colonyPlotRepo.seedColony({
      colony_id: 'col-uuid-pending',
      colony_code: 'COL_PENDING',
      colony_name: 'Unapproved Colony',
      proj_cd: 'PROJ-01',
      status: 'PENDING_APPROVAL',
    });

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
      {
        id: 'plot-pending-1',
        colony_code: 'COL_PENDING',
        plot_no: 'P-001',
        area_sqm: 100,
        status: 'VACANT',
      },
    ]);

    candidateStore.set('PAF_DISPLACED_001', {
      candidate_id: 'cand-1',
      paf_id: 'PAF_DISPLACED_001',
      payroll_id: 'pay-1',
      proposal_id: 'prop-1',
      proj_cd: 'PROJ-01',
      award_no: 'RNR/PROJ-01/0001',
      status: 'ELIGIBLE',
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
      created_by: '1',
    });
  });

  const displacedFamily: PafFamilyCensusInput = {
    paf_id: 'PAF_DISPLACED_001',
    acq_mode_id: 'CBA',
    family_head_name: 'Birsa Munda',
    category: 'HOMESTEAD_LOSER',
    housing_option: 'PLOT',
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
    acq_mode_id: 'CBA',
    family_head_name: 'Somra Oraon',
    category: 'LAND_LOSER',
    housing_option: 'PLOT',
    paf_assets: [
      {
        asset_id: 'AST_LAND_01',
        asset_class: 'LAND',
        asset_type: 'PADDY_FIELD',
      },
    ],
  };

  it('creates a DRAFT allotment docket and initializes RNR_ALLOTMENT workflow without prematurely occupying colony_plot', async () => {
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
    expect(result.value.status).toBe('DRAFT');
    expect(result.value.possession_status).toBe('PENDING');
    expect(result.value.process_id).toBeDefined();

    // Verify workflow spine process was created in DRAFT
    expect(mockEngine.createProcess).toHaveBeenCalledWith({
      entityType: CHECKABLE_ENTITY_TYPES.RNR_ALLOTMENT,
      entityId: result.value.allotment_id,
      flowCode: WORKFLOW_CODES.RNR_ALLOTMENT,
      initialState: RNR_ALLOTMENT_STATES.DRAFT,
    });

    // Plot MUST remain VACANT until transition to PLOT_SELECTED
    const plot = await colonyPlotRepo.findPlot('COL01', 'A-101');
    expect(plot?.status).toBe('VACANT');
    expect(plot?.allotted_paf_id).toBeUndefined();
  });

  it('rejects allotment docket creation in a PENDING_APPROVAL colony', async () => {
    const result = await useCase.execute({
      paf_id: displacedFamily.paf_id,
      colony_code: 'COL_PENDING',
      plot_no: 'P-001',
      year: 2026,
      pafFamily: displacedFamily,
    });

    expect(result.isSuccess).toBe(false);
    expect(result.error).toContain('COLONY_NOT_ACTIVE');
  });

  it('rejects displaced PAF not present in resettlement_candidate pipeline', async () => {
    candidateStore.delete('PAF_DISPLACED_001');

    const result = await useCase.execute({
      paf_id: displacedFamily.paf_id,
      colony_code: 'COL01',
      plot_no: 'A-101',
      year: 2026,
      pafFamily: displacedFamily,
    });

    expect(result.isSuccess).toBe(false);
    expect(result.error).toContain('PAF_NOT_ELIGIBLE_CANDIDATE');
  });

  it('rejects PAF opting for CASH_IN_LIEU / LUMP_SUM with DEC-36_VIOLATION', async () => {
    const result = await useCase.execute({
      paf_id: displacedFamily.paf_id,
      colony_code: 'COL01',
      plot_no: 'A-101',
      year: 2026,
      pafFamily: {
        ...displacedFamily,
        housing_option: 'CASH_IN_LIEU',
      },
    });

    expect(result.isSuccess).toBe(false);
    expect(result.error).toContain('DEC-36_VIOLATION');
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
      acq_mode_id: 'CBA',
      family_head_name: 'Farmland Only Head',
      category: 'DISPLACED',
      is_displaced: true,
      housing_option: 'PLOT',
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

  it('enforces 1-Plot-per-Displaced-PAF: rejects duplicate active docket with ALREADY_ALLOTTED', async () => {
    const firstAllotment = await useCase.execute({
      paf_id: displacedFamily.paf_id,
      colony_code: 'COL01',
      plot_no: 'A-101',
      year: 2026,
      pafFamily: displacedFamily,
    });
    expect(firstAllotment.isSuccess).toBe(true);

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
      plot_no: 'A-103',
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
