import { IUseCase } from '../../../core/interfaces/UseCase.interface';
import { Ok, Fail, Result } from '../../../core/result/Result';
import {
  IColonyPlotRepository,
  ColonyPlotAllotmentRecord,
} from '../../../modules/rnr-payrolls/interfaces/IColonyPlotRepository';
import { IResettlementCandidateRepository } from '@/domain/repositories/IResettlementCandidateRepository';
import {
  RnrEntitlementCalculationService,
  PafFamilyInput,
  PafFamilyCensusInput,
} from '../../../domain/services/rnr/RnrEntitlementCalculationService';
import {
  ColonyPlotAllotmentSchema,
  ColonyPlotAllotmentInput,
} from '@/shared/schemas/rnr-payroll.schema';
import { CHECKABLE_ENTITY_TYPES, WORKFLOW_CODES } from '@/core/config/module-codes.config';
import { RNR_ALLOTMENT_STATES } from '@/core/workflow/flows/rnr.flow';
import { WorkflowSpineEngine } from '@/core/workflow/spine/engine';
import { FLOWS, MODULE_PLUGINS } from '@/core/workflow/spine/registry';
import { GUARDS } from '@/core/workflow/spine/guards';

export interface AllotColonyPlotDto extends ColonyPlotAllotmentInput {
  pafFamily?: PafFamilyCensusInput | null;
}

export type ColonyPlotAllotmentResult = ColonyPlotAllotmentRecord;

export interface AllotColonyPlotUseCaseOptions {
  engine?: WorkflowSpineEngine;
  prisma?: any;
}

export class AllotColonyPlotUseCase
  implements IUseCase<AllotColonyPlotDto, ColonyPlotAllotmentResult>
{
  private readonly engine?: WorkflowSpineEngine;
  private readonly requireProcessCreation: boolean;

  constructor(
    private readonly colonyPlotRepo: IColonyPlotRepository,
    private readonly resettlementCandidateRepo?: IResettlementCandidateRepository,
    options?: AllotColonyPlotUseCaseOptions
  ) {
    if (options?.engine) {
      this.engine = options.engine;
      this.requireProcessCreation = true;
    } else if (options?.prisma) {
      this.engine = new WorkflowSpineEngine({
        prisma: options.prisma,
        flows: FLOWS as any,
        guards: GUARDS,
        plugins: [...MODULE_PLUGINS],
      });
      this.requireProcessCreation = true;
    } else {
      this.requireProcessCreation = false;
    }
  }

  async execute(request: AllotColonyPlotDto): Promise<Result<ColonyPlotAllotmentResult>> {
    const parsed = ColonyPlotAllotmentSchema.safeParse(request);
    if (!parsed.success) {
      return Fail(
        `Validation failed: ${parsed.error.issues.map((i) => i.message).join(', ')}`
      );
    }
    const input = parsed.data;
    const colonyCode = input.colony_code.trim().toUpperCase();
    const plotNo = input.plot_no?.trim() || '';

    // 0. Validate Colony exists and is ACTIVE (not PENDING_APPROVAL)
    if (this.colonyPlotRepo.findColonyByCode) {
      const colony = await this.colonyPlotRepo.findColonyByCode(colonyCode);
      if (!colony) {
        return Fail(`COLONY_NOT_FOUND: Resettlement colony '${colonyCode}' not found`);
      }
      if (colony.status?.toUpperCase() !== 'ACTIVE') {
        return Fail(
          `COLONY_NOT_ACTIVE: Resettlement colony '${colonyCode}' must be ACTIVE before creating an allotment docket (current status: '${colony.status}')`
        );
      }
    }

    // 1. Resolve PAF Family Record
    let family: (PafFamilyInput & { resettlement_option?: string | null }) | null =
      request.pafFamily ?? null;
    if (!family) {
      try {
        const dbFamily = this.colonyPlotRepo.findPafFamilyById
          ? await this.colonyPlotRepo.findPafFamilyById(input.paf_id)
          : null;
        if (dbFamily) {
          family = {
            paf_id: dbFamily.paf_id,
            proposal_id: dbFamily.proposal_id,
            category: dbFamily.category,
            is_bpl: dbFamily.is_bpl,
            is_sc: dbFamily.sc_st_obc === 'SC',
            is_st: dbFamily.sc_st_obc === 'ST',
            sc_st_obc: dbFamily.sc_st_obc,
            is_female_headed: dbFamily.is_female_headed,
            has_disabled_member: dbFamily.has_disabled_member,
            socioeconomic: dbFamily.socioeconomic,
            resettlement_option: dbFamily.resettlement_option ?? null,
            housing_option: dbFamily.housing_option ?? undefined,
            paf_assets: Array.isArray(dbFamily.paf_asset)
              ? dbFamily.paf_asset.map((a: any) => ({
                  asset_id: a.asset_id,
                  asset_class: a.asset_class,
                  asset_type: a.asset_type,
                  description: a.description,
                  quantity: a.quantity?.toString(),
                  asset_state: a.asset_state,
                }))
              : [],
          };
        }
      } catch {
        // In isolated/mock environments without DB, family must be supplied or fail
      }
    }

    if (!family) {
      return Fail(`PAF_NOT_FOUND: Project Affected Family '${input.paf_id}' not found`);
    }

    // 2. Validate Displaced Status
    const isDisplaced = RnrEntitlementCalculationService.isDisplaced(family);
    if (!isDisplaced) {
      return Fail(
        'PAF_NOT_DISPLACED: PAF family is not displaced and is not entitled to a colony plot allotment'
      );
    }

    // 3. Enforce 1-Plot-per-Displaced-PAF Invariant (Anti-Double-Allotment; ignores CANCELLED dockets)
    const existingAllotment = await this.colonyPlotRepo.findAllotmentByPafId(input.paf_id);
    if (existingAllotment) {
      return Fail(
        `ALREADY_ALLOTTED: PAF family '${input.paf_id}' already has allotment ${existingAllotment.allotment_ref}`
      );
    }

    // 4. DEC-36 Double-Dip & Resettlement Candidate Enforcement
    const cashInLieuStatus = await this.colonyPlotRepo.findCashInLieuByPafId?.(input.paf_id);
    if (cashInLieuStatus?.hasCashInLieu) {
      return Fail(
        `DEC-36_VIOLATION: PAF family '${input.paf_id}' has already opted for cash-in-lieu of house plot and cannot be allotted a physical colony plot`
      );
    }

    const option = RnrEntitlementCalculationService.normalizeResettlementOption(
      family.resettlement_option,
      family.housing_option,
      family.socioeconomic
    );
    if (option === 'CASH_IN_LIEU' || option === 'UNDECIDED') {
      return Fail(
        `DEC-36_VIOLATION: PAF family '${input.paf_id}' has selected '${option}' and is ineligible for physical colony plot allotment`
      );
    }

    if (this.resettlementCandidateRepo) {
      if (option !== 'PLOT') {
        return Fail(
          `RES_OPTION_NOT_PLOT: PAF family '${input.paf_id}' must explicitly opt for 'PLOT' resettlement`
        );
      }

      const candidate = await this.resettlementCandidateRepo.findCandidateByPafId(input.paf_id);
      if (!candidate || candidate.status === 'CANCELLED') {
        return Fail(
          `PAF_NOT_ELIGIBLE_CANDIDATE: PAF '${input.paf_id}' is not in the eligible resettlement candidate pipeline (published R&R award required)`
        );
      }
      if (candidate.status === 'ALLOTTED' || candidate.status === 'DOCKET_DRAFTED') {
        return Fail(
          `ALREADY_ALLOTTED: PAF '${input.paf_id}' candidate status is already '${candidate.status}'`
        );
      }
    }

    // 5. Validate Plot Availability if plot_no was provided (WITHOUT reserving/allotting yet)
    let plotAreaSqm = 100;
    if (plotNo) {
      const plot = await this.colonyPlotRepo.findPlot(colonyCode, plotNo);
      if (!plot || plot.status !== 'VACANT') {
        return Fail(
          `PLOT_NOT_AVAILABLE: Plot '${plotNo}' in colony '${colonyCode}' is not available`
        );
      }
      plotAreaSqm = plot.area_sqm;
    }

    // 6. Generate Allotment Docket Reference: ALLOT/<COLONY_CD>/<YYYY>/<SEQ:4>
    const year = input.year || new Date().getFullYear();
    const seq = await this.colonyPlotRepo.allocateSequence(colonyCode, year);
    const seqStr = String(seq).padStart(4, '0');
    const allotmentRef = `ALLOT/${colonyCode}/${year}/${seqStr}`;

    const draftRecord: ColonyPlotAllotmentRecord = {
      allotment_ref: allotmentRef,
      paf_id: input.paf_id,
      colony_code: colonyCode,
      plot_no: plotNo || 'PENDING',
      plot_area_sqm: plotAreaSqm,
      allotted_at: new Date().toISOString(),
      allotted_by: input.allotted_by || 'SYSTEM',
      status: RNR_ALLOTMENT_STATES.DRAFT,
      possession_status: 'PENDING',
    };

    // 7. Persist DRAFT docket (no colony_plot reservation/allotment until PLOT_SELECTED)
    let savedRecord: ColonyPlotAllotmentRecord;
    if (this.colonyPlotRepo.createDraftAllotment) {
      savedRecord = await this.colonyPlotRepo.createDraftAllotment(draftRecord);
    } else {
      await this.colonyPlotRepo.saveAllotment(draftRecord);
      savedRecord = draftRecord;
    }

    // 8. Initialize Workflow Process in WorkflowSpineEngine (RNR_ALLOTMENT -> DRAFT)
    if (this.engine) {
      const procResult = await this.engine.createProcess({
        entityType: CHECKABLE_ENTITY_TYPES.RNR_ALLOTMENT,
        entityId: savedRecord.allotment_id || savedRecord.allotment_ref,
        flowCode: WORKFLOW_CODES.RNR_ALLOTMENT,
        initialState: RNR_ALLOTMENT_STATES.DRAFT,
      });

      if (procResult.isFailure) {
        if (this.requireProcessCreation) {
          return Fail(procResult.error);
        }
      } else {
        savedRecord = {
          ...savedRecord,
          process_id: procResult.value.id,
        };
      }
    }

    return Ok(savedRecord);
  }
}
