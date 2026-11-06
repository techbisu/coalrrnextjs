import { IUseCase } from '../../../core/interfaces/UseCase.interface';
import { Ok, Fail, Result } from '../../../core/result/Result';
import {
  IColonyPlotRepository,
  ColonyPlotAllotmentRecord,
} from '../../../modules/rnr-payrolls/interfaces/IColonyPlotRepository';
import {
  RnrEntitlementCalculationService,
  PafFamilyCensusInput,
} from '../../../domain/services/rnr/RnrEntitlementCalculationService';
import {
  ColonyPlotAllotmentSchema,
  ColonyPlotAllotmentInput,
} from '@/shared/schemas/rnr-payroll.schema';
import { db } from '@/lib/db';

export interface AllotColonyPlotDto extends ColonyPlotAllotmentInput {
  pafFamily?: PafFamilyCensusInput | null;
}

export type ColonyPlotAllotmentResult = ColonyPlotAllotmentRecord;

export class AllotColonyPlotUseCase
  implements IUseCase<AllotColonyPlotDto, ColonyPlotAllotmentResult>
{
  constructor(private readonly colonyPlotRepo: IColonyPlotRepository) {}

  async execute(request: AllotColonyPlotDto): Promise<Result<ColonyPlotAllotmentResult>> {
    const parsed = ColonyPlotAllotmentSchema.safeParse(request);
    if (!parsed.success) {
      return Fail(
        `Validation failed: ${parsed.error.issues.map((i) => i.message).join(', ')}`
      );
    }
    const input = parsed.data;

    // 1. Resolve PAF Family Record
    let family: PafFamilyCensusInput | null = request.pafFamily ?? null;
    if (!family) {
      try {
        const dbFamily = await db.paf_family.findUnique({
          where: { paf_id: input.paf_id },
          include: {
            paf_asset: { where: { asset_state: 'ACTIVE' } },
          },
        });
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
            paf_assets: dbFamily.paf_asset.map((a) => ({
              asset_id: a.asset_id,
              asset_class: a.asset_class,
              asset_type: a.asset_type,
              description: a.description,
              quantity: a.quantity?.toString(),
            })),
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

    // 3. Enforce 1-Plot-per-Displaced-PAF Invariant (Anti-Double-Allotment)
    const existingAllotment = await this.colonyPlotRepo.findAllotmentByPafId(input.paf_id);
    if (existingAllotment) {
      return Fail(
        `ALREADY_ALLOTTED: PAF family '${input.paf_id}' already has allotment ${existingAllotment.allotment_ref}`
      );
    }

    // 4. Validate Plot Availability
    const colonyCode = input.colony_code.trim().toUpperCase();
    const plotNo = input.plot_no.trim();
    const plot = await this.colonyPlotRepo.findPlot(colonyCode, plotNo);

    if (!plot || plot.status !== 'VACANT') {
      return Fail(
        `PLOT_NOT_AVAILABLE: Plot '${plotNo}' in colony '${colonyCode}' is not available`
      );
    }

    // 5. Generate Allotment Order Reference: ALLOT/<COLONY_CD>/<YYYY>/<SEQ:4>
    const year = input.year || new Date().getFullYear();
    const seq = await this.colonyPlotRepo.allocateSequence(colonyCode, year);
    const seqStr = String(seq).padStart(4, '0');
    const allotmentRef = `ALLOT/${colonyCode}/${year}/${seqStr}`;

    const record: ColonyPlotAllotmentRecord = {
      allotment_ref: allotmentRef,
      paf_id: input.paf_id,
      colony_code: colonyCode,
      plot_no: plotNo,
      plot_area_sqm: plot.area_sqm,
      allotted_at: new Date().toISOString(),
      allotted_by: input.allotted_by || 'SYSTEM',
      status: 'ALLOTTED',
    };

    // 6. Record Allotment
    await this.colonyPlotRepo.saveAllotment(record);

    return Ok(record);
  }
}
