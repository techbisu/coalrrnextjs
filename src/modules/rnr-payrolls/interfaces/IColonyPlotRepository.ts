export type ColonyPlotStatus = 'VACANT' | 'RESERVED' | 'ALLOTTED' | 'HANDED_OVER';

export interface ColonyPlot {
  id: string;
  colony_code: string;
  plot_no: string;
  area_sqm: number;
  status: ColonyPlotStatus;
  allotted_paf_id?: string | null;
  allotment_ref?: string | null;
  allotted_at?: string | null;
  possession_status?: string | null;
}

export interface ColonyPlotAllotmentRecord {
  allotment_id?: string;
  allotment_ref: string;
  paf_id: string;
  colony_code: string;
  plot_no: string;
  plot_area_sqm: number;
  allotted_at: string;
  allotted_by?: string;
  status: string;
  possession_status?: string;
  deed_reg_no?: string | null;
  deed_reg_date?: string | null;
  process_id?: string;
}

export interface ColonyRecord {
  colony_id: string;
  colony_code: string;
  colony_name: string;
  proj_cd: string | null;
  status: string;
  mouza_lgd?: string | null;
  total_plots?: number;
  is_urban?: boolean;
  civic_amenities_certified?: boolean;
  civic_amenities_certified_at?: string | null;
  civic_amenities_certified_by?: string | null;
}

export interface ColonyAllotmentDocketSummary {
  allotment_id: string;
  allotment_ref: string;
  paf_id: string;
  paf_head_name: string | null;
  colony_code: string;
  plot_no: string;
  plot_area_sqm: number;
  status: string;
  possession_status: string | null;
  deed_reg_no: string | null;
  deed_reg_date: string | null;
  created_at: string;
}

export interface AllotmentDocketDetail extends ColonyPlotAllotmentRecord {
  allotment_id: string;
  created_at: string;
  deed_reg_no: string | null;
  deed_reg_date: string | null;
  remarks?: string | null;
  paf_family: {
    paf_id: string;
    family_head_name: string;
    category: string;
    sc_st_obc: string | null;
    is_bpl: boolean | null;
    resettlement_option: string | null;
    housing_option: string | null;
    proj_cd: string | null;
  } | null;
  colony: ColonyRecord | null;
  plot: ColonyPlot | null;
  available_plots: ColonyPlot[];
}

export interface PafAllotmentEligibilityFacts {
  family: {
    paf_id: string;
    category: string;
    socioeconomic: unknown;
    resettlement_option: string | null;
    housing_option: string | null;
  } | null;
  assets: Array<{
    asset_id: string;
    asset_class: string;
    asset_type: string;
    description: string | null;
    asset_state: string | null;
  }>;
  hasEligibleCandidate: boolean;
  candidateStatus: string | null;
  hasCashInLieuLine: boolean;
}

export interface PafAllotmentConflictFacts {
  otherAllotments: Array<{ allotment_id: string; allotment_ref: string; status: string }>;
  occupiedPlots: Array<{
    colony_code: string;
    plot_no: string;
    status: string;
    allotment_ref: string | null;
  }>;
}

export interface ColonyPlotAvailabilityFacts {
  colony: {
    colony_id: string;
    colony_code: string;
    status: string;
    civic_amenities_certified: boolean;
  } | null;
  plot: {
    id: string;
    colony_code: string;
    plot_no: string;
    area_sqm: number;
    status: string;
    allotted_paf_id: string | null;
    allotment_ref: string | null;
  } | null;
}

export interface IColonyPlotRepository {
  findPlot(colonyCode: string, plotNo: string): Promise<ColonyPlot | null>;
  findColonyByCode?(colonyCode: string): Promise<ColonyRecord | null>;
  findColonyByIdOrCode?(colonyIdOrCode: string, tx?: unknown): Promise<ColonyRecord | null>;
  syncColonyStatus?(params: {
    colonyIdOrCode: string;
    toState: string;
    actor: string;
    tx?: unknown;
  }): Promise<void>;
  certifyCivicAmenities?(params: {
    colonyIdOrCode: string;
    actor: string;
    tx?: unknown;
  }): Promise<ColonyRecord>;
  findAllotmentByPafId(pafId: string): Promise<ColonyPlotAllotmentRecord | null>;
  findCashInLieuByPafId(pafId: string): Promise<{ hasCashInLieu: boolean } | null>;
  allocateSequence(colonyCode: string, year: number): Promise<number>;
  saveAllotment(record: ColonyPlotAllotmentRecord): Promise<void>;
  createDraftAllotment?(record: ColonyPlotAllotmentRecord): Promise<ColonyPlotAllotmentRecord>;
  addPlot?(plot: ColonyPlot): Promise<void>;
  findPafFamilyById?(pafId: string): Promise<any | null>;
  findAllotmentById?(allotmentId: string, tx?: unknown): Promise<ColonyPlotAllotmentRecord | null>;
  getPafAllotmentEligibilityFacts?(
    pafId: string,
    tx?: unknown
  ): Promise<PafAllotmentEligibilityFacts>;
  findPafActiveAllotmentConflicts?(
    pafId: string,
    excludeAllotmentId: string,
    tx?: unknown
  ): Promise<PafAllotmentConflictFacts>;
  getColonyPlotAndAmenitiesStatus?(
    colonyCode: string,
    plotNo?: string | null,
    tx?: unknown
  ): Promise<ColonyPlotAvailabilityFacts>;
  reservePlotForAllotment?(params: {
    allotmentId: string;
    colonyCode?: string;
    plotNo?: string;
    actor: string;
    tx?: unknown;
  }): Promise<void>;
  sanctionPlotAllotment?(params: {
    allotmentId: string;
    actor: string;
    tx?: unknown;
  }): Promise<void>;
  handoverPlotPossession?(params: {
    allotmentId: string;
    actor: string;
    tx?: unknown;
  }): Promise<void>;
  closePlotAllotmentWithDeed?(params: {
    allotmentId: string;
    deedRegNo?: string | null;
    deedRegDate?: Date | string | null;
    actor: string;
    tx?: unknown;
  }): Promise<void>;
  releasePlotAndSyncAllotment?(params: {
    allotmentId: string;
    toState: string;
    actor: string;
    tx?: unknown;
  }): Promise<void>;
  revertSanctionToPlotSelected?(params: {
    allotmentId: string;
    actor: string;
    tx?: unknown;
  }): Promise<void>;
  findAllotmentsByColony?(colonyCode: string): Promise<ColonyAllotmentDocketSummary[]>;
  findAllotmentDetailById?(allotmentId: string): Promise<AllotmentDocketDetail | null>;
  findPlotsByColony?(colonyCode: string): Promise<ColonyPlot[]>;
  syncAllotmentStatus?(params: {
    allotmentId: string;
    toState: string;
    colonyCode?: string;
    plotNo?: string;
    actor: string;
    tx?: unknown;
  }): Promise<void>;
}
