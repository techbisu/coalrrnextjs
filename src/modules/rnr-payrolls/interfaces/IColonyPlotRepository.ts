export type ColonyPlotStatus = 'VACANT' | 'ALLOTTED' | 'RESERVED';

export interface ColonyPlot {
  id: string;
  colony_code: string;
  plot_no: string;
  area_sqm: number;
  status: ColonyPlotStatus;
  allotted_paf_id?: string | null;
  allotment_ref?: string | null;
  allotted_at?: string | null;
}

export interface ColonyPlotAllotmentRecord {
  allotment_ref: string;
  paf_id: string;
  colony_code: string;
  plot_no: string;
  plot_area_sqm: number;
  allotted_at: string;
  allotted_by?: string;
  status: 'ALLOTTED';
}

export interface IColonyPlotRepository {
  findPlot(colonyCode: string, plotNo: string): Promise<ColonyPlot | null>;
  findAllotmentByPafId(pafId: string): Promise<ColonyPlotAllotmentRecord | null>;
  allocateSequence(colonyCode: string, year: number): Promise<number>;
  saveAllotment(record: ColonyPlotAllotmentRecord): Promise<void>;
  addPlot?(plot: ColonyPlot): Promise<void>;
  findPafFamilyById?(pafId: string): Promise<any | null>;
}
