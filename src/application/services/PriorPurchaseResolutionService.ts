import { proposalConfig } from '@/core/config/proposal.config';
import type { IPlotRepository } from '@/domain/entities/plot/IPlotRepository';
import { PrismaPlotRepository } from '@/infrastructure/persistence/repositories/PrismaPlotRepository';

export interface AnnexurePlotItem {
  schedule_id: string;
  plot_no: string;
  mouza_lgd: number;
  total_ror_area: number;
  previously_purchased_area: number;
  available_area: number;
  to_be_acquired_area: number;
  annexure_state: 'A' | 'B' | 'C';
  annexure_area: number;
}

export interface AnnexureGroupSummary {
  plots: AnnexurePlotItem[];
  total_acres: number;
  plot_count: number;
}

export interface AnnexureSummaryDTO {
  a: AnnexureGroupSummary;
  b: AnnexureGroupSummary;
  c: AnnexureGroupSummary;
  gross_ror_area: number;
  invariant_ok: boolean;
  discrepancy_acres: number;
  invariant: {
    total_b: number;
    total_c: number;
    sum_b_c: number;
    gross_ror: number;
    discrepancy: number;
    is_valid: boolean;
  };
}

export interface DiscrepancyReportItem {
  schedule_id: string;
  plot_no: string;
  stored_p: number;
  resolved_p: number;
  difference: number;
}

export interface ReconciliationReport {
  total_checked: number;
  discrepant_count: number;
  discrepancies: DiscrepancyReportItem[];
}

export class PriorPurchaseResolutionService {
  constructor(
    private readonly plotRepository: IPlotRepository = new PrismaPlotRepository()
  ) {}

  /**
   * Pure derivation function mapping (P, T) to Annexure State.
   * Matches the DB GENERATED ALWAYS AS column in acquisition.plot_schedule.
   */
  static deriveAnnexureState(p: number, t: number): 'A' | 'B' | 'C' {
    const P = Number(p || 0);
    const T = Number(t || 0);

    if (P < -0.0001 || P > T + 0.0001) {
      throw new Error(`Invalid prior purchase area ${P} for plot with RoR area ${T}. P must be between 0 and T.`);
    }

    if (P <= 0.00001) {
      return 'A';
    }
    if (Math.abs(P - T) <= 0.0001) {
      return 'B';
    }
    return 'C';
  }

  /**
   * SSOT for P — ECL's current holding on a plot.
   * Implements Amendment A1: Precedence-based resolution (never a blind union).
   */
  async resolvePurchasedAcres(params: {
    plotId?: bigint | number | string | null;
    mouzaLgd?: bigint | number | string | null;
    plotNo?: string | null;
    plotType?: string | null;
    stateLgd?: bigint | number | string | null;
    excludeProposalId?: string | null;
  }): Promise<number> {
    const plotIdBigInt = params.plotId ? BigInt(params.plotId) : null;
    const mouzaLgdBigInt = params.mouzaLgd ? BigInt(params.mouzaLgd) : null;
    const stateLgdBigInt = params.stateLgd ? BigInt(params.stateLgd) : null;

    // ── Precedence 1: Land-records era (master.khatian_share + master.mutation) ──
    try {
      const landRecordsAcres = await this.plotRepository.getLandRecordsPurchasedAcres({
        plotId: plotIdBigInt,
        mouzaLgd: mouzaLgdBigInt,
        plotNo: params.plotNo,
        plotType: params.plotType,
        stateLgd: stateLgdBigInt,
      });
      if (landRecordsAcres > 0) {
        return landRecordsAcres;
      }
    } catch {
      // Land records tables might not be populated; fall through to legacy precedence
    }

    // ── Precedence 2: Attested / Legacy source (master.plot_purchase_status) ──
    try {
      if (plotIdBigInt) {
        const attested = await this.plotRepository.getAttestedPurchasedAcres(plotIdBigInt);
        if (attested > 0) {
          return attested;
        }
      }
    } catch {
      // Fall through
    }

    // ── Precedence 3: plot_schedule existing attested value (if any) ──
    if (params.plotNo && mouzaLgdBigInt) {
      try {
        const val = await this.plotRepository.getAttestedPriorPurchaseFromSchedule(
          params.plotNo,
          mouzaLgdBigInt,
          params.excludeProposalId ?? undefined,
          plotIdBigInt ?? undefined,
          stateLgdBigInt ?? undefined
        );
        if (val > 0) return val;
      } catch {
        // Ignore
      }
    }

    return 0;
  }

  /**
   * Builds the Annexure A/B/C Summary Statement for a proposal according to §3 binding spec.
   * Formulas:
   * A = Σ T (where P = 0)
   * B = Σ T (where P = T) + Σ P (where 0 < P < T)
   * C = Σ T (where P = 0) + Σ (T - P) (where 0 < P < T)
   * Invariant: Total B + Total C === Gross RoR Area.
   */
  async buildAnnexureSummary(proposalId: string): Promise<AnnexureSummaryDTO> {
    const plots = await this.plotRepository.getPlotsForAnnexureSummary(
      proposalId,
      proposalConfig.inactivePlotStatuses
    );

    const plotsA: AnnexurePlotItem[] = [];
    const plotsB: AnnexurePlotItem[] = [];
    const plotsC: AnnexurePlotItem[] = [];

    let grossRoR = 0;
    let totalAcresA = 0;
    let totalAcresB = 0;
    let totalAcresC = 0;

    for (const p of plots) {
      const T = Number(p.total_ror_area || 0);
      const P = Number((p as any).previously_purchased_area || (p as any).annexure_b_exhausted_area || 0);
      const avail = Math.max(0, Number((p as any).available_area ?? (T - P)));
      const toAcq = Number(p.to_be_acquired_area || 0);
      const state = ((p as any).annexure_state as 'A' | 'B' | 'C') || PriorPurchaseResolutionService.deriveAnnexureState(P, T);

      grossRoR += T;

      const baseItem = {
        schedule_id: p.schedule_id.toString(),
        plot_no: p.plot_no,
        mouza_lgd: Number(p.mouza_lgd),
        total_ror_area: T,
        previously_purchased_area: P,
        available_area: avail,
        to_be_acquired_area: toAcq,
        annexure_state: state
      };

      if (state === 'A') {
        // Plot appears in A (full area T) AND in C (full area T)
        plotsA.push({ ...baseItem, annexure_area: T });
        totalAcresA += T;

        plotsC.push({ ...baseItem, annexure_area: T });
        totalAcresC += T;
      } else if (state === 'B') {
        // Plot appears in B only (full area T = P)
        plotsB.push({ ...baseItem, annexure_area: P });
        totalAcresB += P;
      } else if (state === 'C') {
        // Partial plot appears in BOTH B (purchased portion P) AND C (available balance T - P)
        plotsB.push({ ...baseItem, annexure_area: P });
        totalAcresB += P;

        plotsC.push({ ...baseItem, annexure_area: avail });
        totalAcresC += avail;
      }
    }

    const roundedB = Number(totalAcresB.toFixed(4));
    const roundedC = Number(totalAcresC.toFixed(4));
    const roundedGross = Number(grossRoR.toFixed(4));
    const discrepancy = Number(Math.abs((roundedB + roundedC) - roundedGross).toFixed(4));
    const invariantOk = discrepancy <= 0.0001;

    return {
      a: {
        plots: plotsA,
        total_acres: Number(totalAcresA.toFixed(4)),
        plot_count: plotsA.length
      },
      b: {
        plots: plotsB,
        total_acres: roundedB,
        plot_count: plotsB.length
      },
      c: {
        plots: plotsC,
        total_acres: roundedC,
        plot_count: plotsC.length
      },
      gross_ror_area: roundedGross,
      invariant_ok: invariantOk,
      discrepancy_acres: discrepancy,
      invariant: {
        total_b: roundedB,
        total_c: roundedC,
        sum_b_c: Number((roundedB + roundedC).toFixed(4)),
        gross_ror: roundedGross,
        discrepancy,
        is_valid: invariantOk
      }
    };
  }

  /**
   * Optional reconciliation sweep per Amendment A2.
   * Compares stored previously_purchased_area against live resolved values.
   */
  async reconciliationSweep(proposalId?: string): Promise<ReconciliationReport> {
    const plots = await this.plotRepository.getPlotsForReconciliation(proposalId);

    const discrepancies: DiscrepancyReportItem[] = [];

    for (const plot of plots) {
      const storedP = Number(plot.previously_purchased_area || 0);
      const resolvedP = await this.resolvePurchasedAcres({
        plotId: plot.plot_id,
        mouzaLgd: plot.mouza_lgd,
        plotNo: plot.plot_no,
        excludeProposalId: plot.proposal_id,
      });

      const diff = Math.abs(storedP - resolvedP);
      if (diff > 0.0001) {
        discrepancies.push({
          schedule_id: plot.schedule_id.toString(),
          plot_no: plot.plot_no,
          stored_p: storedP,
          resolved_p: resolvedP,
          difference: Number(diff.toFixed(4))
        });
      }
    }

    return {
      total_checked: plots.length,
      discrepant_count: discrepancies.length,
      discrepancies
    };
  }
}

export const priorPurchaseResolutionService = new PriorPurchaseResolutionService();
