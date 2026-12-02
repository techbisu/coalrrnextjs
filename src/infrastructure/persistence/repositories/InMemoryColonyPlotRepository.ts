import { randomUUID } from 'crypto';
import {
  IColonyPlotRepository,
  ColonyPlot,
  ColonyPlotAllotmentRecord,
  ColonyRecord,
  ColonyAllotmentDocketSummary,
  AllotmentDocketDetail,
} from '@/modules/rnr-payrolls/interfaces/IColonyPlotRepository';

export class InMemoryColonyPlotRepository implements IColonyPlotRepository {
  private colonies: Map<string, ColonyRecord> = new Map();
  private plots: Map<string, ColonyPlot> = new Map();
  private allotments: Map<string, ColonyPlotAllotmentRecord> = new Map();
  private sequences: Map<string, number> = new Map();
  private cashInLieuPafIds: Set<string> = new Set();

  seedColony(colony: ColonyRecord): void {
    this.colonies.set(colony.colony_code.trim().toUpperCase(), { ...colony });
  }

  async findColonyByCode(colonyCode: string): Promise<ColonyRecord | null> {
    const key = colonyCode.trim().toUpperCase();
    const col = this.colonies.get(key);
    return col ? { ...col } : null;
  }

  async findColonyByIdOrCode(colonyIdOrCode: string): Promise<ColonyRecord | null> {
    const raw = colonyIdOrCode.trim();
    const upper = raw.toUpperCase();
    const byCode = this.colonies.get(upper);
    if (byCode) return { ...byCode };
    for (const col of this.colonies.values()) {
      if (col.colony_id === raw) {
        return { ...col };
      }
    }
    return null;
  }

  async syncColonyStatus(params: {
    colonyIdOrCode: string;
    toState: string;
    actor: string;
  }): Promise<void> {
    const raw = params.colonyIdOrCode.trim();
    const upper = raw.toUpperCase();
    for (const [key, col] of this.colonies.entries()) {
      if (col.colony_id === raw || key === upper) {
        col.status = params.toState;
        return;
      }
    }
  }

  async certifyCivicAmenities(params: {
    colonyIdOrCode: string;
    actor: string;
  }): Promise<ColonyRecord> {
    const raw = params.colonyIdOrCode.trim();
    const upper = raw.toUpperCase();
    for (const [key, col] of this.colonies.entries()) {
      if (col.colony_id === raw || key === upper) {
        if (col.status.toUpperCase() !== 'ACTIVE') {
          throw new Error(
            `COLONY_NOT_ACTIVE: Resettlement colony '${col.colony_code}' must be ACTIVE before certifying civic amenities (current status: '${col.status}')`
          );
        }
        col.civic_amenities_certified = true;
        col.civic_amenities_certified_at = new Date().toISOString();
        col.civic_amenities_certified_by = params.actor;
        return { ...col };
      }
    }
    throw new Error(`COLONY_NOT_FOUND: Resettlement colony '${params.colonyIdOrCode}' not found`);
  }

  private getPlotKey(colonyCode: string, plotNo: string): string {
    return `${colonyCode.trim().toUpperCase()}:${plotNo.trim().toUpperCase()}`;
  }

  async addPlot(plot: ColonyPlot): Promise<void> {
    const key = this.getPlotKey(plot.colony_code, plot.plot_no);
    this.plots.set(key, { ...plot });
  }

  async findPlot(colonyCode: string, plotNo: string): Promise<ColonyPlot | null> {
    const key = this.getPlotKey(colonyCode, plotNo);
    const plot = this.plots.get(key);
    return plot ? { ...plot } : null;
  }

  async findAllotmentByPafId(pafId: string): Promise<ColonyPlotAllotmentRecord | null> {
    const allotment = this.allotments.get(pafId);
    if (!allotment || allotment.status?.toUpperCase() === 'CANCELLED') {
      return null;
    }
    return { ...allotment };
  }

  async findAllotmentById(allotmentId: string): Promise<ColonyPlotAllotmentRecord | null> {
    for (const allotment of this.allotments.values()) {
      if (allotment.allotment_id === allotmentId) {
        return { ...allotment };
      }
    }
    return null;
  }

  async findCashInLieuByPafId(pafId: string): Promise<{ hasCashInLieu: boolean } | null> {
    return this.cashInLieuPafIds.has(pafId) ? { hasCashInLieu: true } : null;
  }

  /** Helper for test setup — marks a family as having taken cash-in-lieu. */
  seedCashInLieu(pafId: string): void {
    this.cashInLieuPafIds.add(pafId);
  }

  async allocateSequence(colonyCode: string, year: number): Promise<number> {
    const key = `${colonyCode.trim().toUpperCase()}:${year}`;
    const current = this.sequences.get(key) || 0;
    const next = current + 1;
    this.sequences.set(key, next);
    return next;
  }

  async createDraftAllotment(
    record: ColonyPlotAllotmentRecord
  ): Promise<ColonyPlotAllotmentRecord> {
    const created: ColonyPlotAllotmentRecord = {
      ...record,
      allotment_id: record.allotment_id || randomUUID(),
      status: 'DRAFT',
      possession_status: 'PENDING',
    };
    this.allotments.set(created.paf_id, created);
    return { ...created };
  }

  async saveAllotment(record: ColonyPlotAllotmentRecord): Promise<void> {
    if (record.status === 'DRAFT') {
      await this.createDraftAllotment(record);
      return;
    }
    const created: ColonyPlotAllotmentRecord = {
      ...record,
      allotment_id: record.allotment_id || randomUUID(),
    };
    this.allotments.set(record.paf_id, created);
    const plotKey = this.getPlotKey(record.colony_code, record.plot_no);
    const plot = this.plots.get(plotKey);
    if (plot) {
      plot.status = 'ALLOTTED';
      plot.allotted_paf_id = record.paf_id;
      plot.allotment_ref = record.allotment_ref;
      plot.allotted_at = record.allotted_at;
    }
  }

  // Helper for test setup
  seedPlots(plots: ColonyPlot[]): void {
    for (const plot of plots) {
      const key = this.getPlotKey(plot.colony_code, plot.plot_no);
      this.plots.set(key, { ...plot });
    }
  }
  async findPlotsByColony(colonyCode: string): Promise<ColonyPlot[]> {
    const code = colonyCode.trim().toUpperCase();
    return Array.from(this.plots.values())
      .filter((p) => p.colony_code.trim().toUpperCase() === code)
      .map((p) => ({ ...p }));
  }

  async findAllotmentsByColony(colonyCode: string): Promise<ColonyAllotmentDocketSummary[]> {
    const code = colonyCode.trim().toUpperCase();
    return Array.from(this.allotments.values())
      .filter((a) => a.colony_code.trim().toUpperCase() === code)
      .map((a) => ({
        allotment_id: a.allotment_id || a.allotment_ref,
        allotment_ref: a.allotment_ref,
        paf_id: a.paf_id,
        paf_head_name: null,
        colony_code: a.colony_code,
        plot_no: a.plot_no,
        plot_area_sqm: a.plot_area_sqm,
        status: a.status,
        possession_status: a.possession_status ?? null,
        deed_reg_no: a.deed_reg_no ?? null,
        deed_reg_date: a.deed_reg_date ?? null,
        created_at: a.allotted_at,
      }));
  }

  async findAllotmentDetailById(allotmentId: string): Promise<AllotmentDocketDetail | null> {
    const a = await this.findAllotmentById(allotmentId);
    if (!a) return null;
    const colony = await this.findColonyByIdOrCode(a.colony_code);
    const plots = await this.findPlotsByColony(a.colony_code);
    const plot =
      plots.find((p) => p.plot_no.toUpperCase() === a.plot_no.toUpperCase()) ?? null;
    return {
      ...a,
      allotment_id: a.allotment_id || allotmentId,
      created_at: a.allotted_at,
      deed_reg_no: a.deed_reg_no ?? null,
      deed_reg_date: a.deed_reg_date ?? null,
      paf_family: null,
      colony,
      plot,
      available_plots: plots.filter((p) => p.status === 'VACANT'),
    };
  }

  async findPafFamilyById(pafId: string): Promise<any | null> {
    return null;
  }
}
