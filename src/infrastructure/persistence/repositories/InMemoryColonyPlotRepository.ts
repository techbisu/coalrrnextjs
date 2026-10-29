import {
  IColonyPlotRepository,
  ColonyPlot,
  ColonyPlotAllotmentRecord,
} from '@/modules/rnr-payrolls/interfaces/IColonyPlotRepository';

export class InMemoryColonyPlotRepository implements IColonyPlotRepository {
  private plots: Map<string, ColonyPlot> = new Map();
  private allotments: Map<string, ColonyPlotAllotmentRecord> = new Map();
  private sequences: Map<string, number> = new Map();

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
    return allotment ? { ...allotment } : null;
  }

  async allocateSequence(colonyCode: string, year: number): Promise<number> {
    const key = `${colonyCode.trim().toUpperCase()}:${year}`;
    const current = this.sequences.get(key) || 0;
    const next = current + 1;
    this.sequences.set(key, next);
    return next;
  }

  async saveAllotment(record: ColonyPlotAllotmentRecord): Promise<void> {
    this.allotments.set(record.paf_id, { ...record });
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
  async findPafFamilyById(pafId: string): Promise<any | null> {
    return null;
  }
}
