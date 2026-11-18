import { db } from '@/lib/db'
import {
  IColonyPlotRepository,
  ColonyPlot,
  ColonyPlotAllotmentRecord,
  ColonyPlotStatus,
} from '@/modules/rnr-payrolls/interfaces/IColonyPlotRepository'
import { randomUUID } from 'crypto'
import { ITransactionManager, TxClient } from '@/core/database/ITransactionManager'
import { PrismaTransactionManager } from '@/infrastructure/persistence/PrismaTransactionManager'

export interface ColonySummary {
  colony_id: string
  colony_code: string
  colony_name: string
  proj_cd: string | null
  mouza_lgd: string | null
  total_plots: number
  is_urban: boolean
  status: string
  entry_by: string | null
  entry_ts: string | null
  counts: {
    total: number
    vacant: number
    allotted: number
    reserved: number
  }
}

export interface ColonyPlotDetail extends ColonyPlot {
  paf_family?: {
    paf_id: string
    family_head_name: string
    category: string
    pan_last4?: string | null
    aadhaar_last4?: string | null
  } | null
}

export interface CreateColonyInput {
  colony_code: string
  colony_name: string
  proj_cd?: string | null
  mouza_lgd?: bigint | number | string | null
  total_plots: number
  is_urban?: boolean
  entry_by?: string
}

export class PrismaColonyPlotRepository implements IColonyPlotRepository {
  private transactionManager: ITransactionManager

  constructor(
    transactionManager?: ITransactionManager
  ) {
    this.transactionManager = transactionManager ?? new PrismaTransactionManager()
  }

  /**
   * Finds a plot by colony code and plot number.
   */
  async findPlot(colonyCode: string, plotNo: string): Promise<ColonyPlot | null> {
    const code = colonyCode.trim().toUpperCase();
    const pNo = plotNo.trim();

    const p = await db.colony_plot.findFirst({
      where: {
        colony_code: { equals: code, mode: 'insensitive' },
        plot_no: { equals: pNo, mode: 'insensitive' },
      },
    });

    if (!p) return null;

    return {
      id: p.id,
      colony_code: p.colony_code,
      plot_no: p.plot_no,
      area_sqm: Number(p.area_sqm),
      status: (p.status?.toUpperCase() as ColonyPlotStatus) || 'VACANT',
      allotted_paf_id: p.allotted_paf_id,
      allotment_ref: p.allotment_ref,
      allotted_at: p.allotted_at ? p.allotted_at.toISOString() : null,
    };
  }

  /**
   * Retrieves an allotment record by PAF identifier.
   */
  async findAllotmentByPafId(pafId: string): Promise<ColonyPlotAllotmentRecord | null> {
    const record = await db.plot_allotment.findUnique({
      where: { paf_id: pafId },
    });

    if (!record) return null;

    return {
      allotment_ref: record.allotment_ref,
      paf_id: record.paf_id,
      colony_code: record.colony_code,
      plot_no: record.plot_no,
      plot_area_sqm: Number(record.plot_area_sqm),
      allotted_at: record.allotted_at.toISOString(),
      allotted_by: record.allotted_by ?? undefined,
      status: 'ALLOTTED',
    };
  }

  /**
   * Allocates the next monotonic sequence number for a colony's annual allotment reference:
   * ALLOT/<COLONY_CODE>/<YEAR>/<SEQ:4>
   */
  async allocateSequence(colonyCode: string, year: number): Promise<number> {
    const code = colonyCode.trim().toUpperCase();
    const prefix = `ALLOT/${code}/${year}/`;

    const count = await db.plot_allotment.count({
      where: {
        colony_code: code,
        allotment_ref: { startsWith: prefix },
      },
    });

    return count + 1;
  }

  /**
   * Persists an allotment record and synchronizes plot status in an atomic transaction.
   */
  async saveAllotment(record: ColonyPlotAllotmentRecord): Promise<void> {
    const code = record.colony_code.trim().toUpperCase();
    const pNo = record.plot_no.trim();

    await this.transactionManager.runInTransaction(async (tx: TxClient) => {
      await tx.plot_allotment.upsert({
        where: { paf_id: record.paf_id },
        create: {
          allotment_ref: record.allotment_ref,
          paf_id: record.paf_id,
          colony_code: code,
          plot_no: pNo,
          plot_area_sqm: record.plot_area_sqm,
          allotted_at: new Date(record.allotted_at),
          allotted_by: record.allotted_by || 'system',
          status: 'ALLOTTED',
        },
        update: {
          allotment_ref: record.allotment_ref,
          colony_code: code,
          plot_no: pNo,
          plot_area_sqm: record.plot_area_sqm,
          allotted_at: new Date(record.allotted_at),
          allotted_by: record.allotted_by || 'system',
          status: 'ALLOTTED',
        },
      });

      await tx.colony_plot.updateMany({
        where: {
          colony_code: { equals: code, mode: 'insensitive' },
          plot_no: { equals: pNo, mode: 'insensitive' },
        },
        data: {
          status: 'ALLOTTED',
          allotted_paf_id: record.paf_id,
          allotment_ref: record.allotment_ref,
          allotted_at: new Date(record.allotted_at),
          allotted_by: record.allotted_by || 'system',
          updt_ts: new Date(),
        },
      });
    });
  }

  /**
   * Adds or updates a plot definition.
   */
  async addPlot(plot: ColonyPlot): Promise<void> {
    const code = plot.colony_code.trim().toUpperCase();
    const pNo = plot.plot_no.trim();

    await db.colony_plot.upsert({
      where: {
        colony_code_plot_no: {
          colony_code: code,
          plot_no: pNo,
        },
      },
      create: {
        id: plot.id || randomUUID(),
        colony_code: code,
        plot_no: pNo,
        area_sqm: plot.area_sqm,
        status: plot.status,
        allotted_paf_id: plot.allotted_paf_id,
        allotment_ref: plot.allotment_ref,
        allotted_at: plot.allotted_at ? new Date(plot.allotted_at) : null,
      },
      update: {
        area_sqm: plot.area_sqm,
        status: plot.status,
        allotted_paf_id: plot.allotted_paf_id,
        allotment_ref: plot.allotment_ref,
        allotted_at: plot.allotted_at ? new Date(plot.allotted_at) : null,
        updt_ts: new Date(),
      },
    });
  }

  /**
   * Resolves PAF family record with assets for displaced validation.
   */
  async findPafFamilyById(pafId: string): Promise<any | null> {
    return db.paf_family.findUnique({
      where: { paf_id: pafId },
      include: {
        paf_asset: true,
        paf_family_member: true,
      },
    });
  }

  // --- Management Query Methods for UI ---

  /**
   * Lists all colonies with live plot counts.
   */
  async findAllColonies(projCd?: string): Promise<ColonySummary[]> {
    const where: any = {};
    if (projCd) {
      where.proj_cd = projCd;
    }

    const colonies = await db.colony.findMany({
      where,
      orderBy: { entry_ts: 'desc' },
    });

    const colonyCodes = colonies.map((c) => c.colony_code);

    const plotGroups = await db.colony_plot.groupBy({
      by: ['colony_code', 'status'],
      where: {
        colony_code: { in: colonyCodes },
      },
      _count: {
        _all: true,
      },
    });

    const countMap: Record<string, { total: number; vacant: number; allotted: number; reserved: number }> = {};
    for (const c of colonies) {
      countMap[c.colony_code] = {
        total: 0,
        vacant: 0,
        allotted: 0,
        reserved: 0,
      };
    }

    for (const group of plotGroups) {
      const entry = countMap[group.colony_code];
      if (entry) {
        const count = group._count._all;
        entry.total += count;
        const st = (group.status || '').toUpperCase();
        if (st === 'VACANT') entry.vacant += count;
        else if (st === 'ALLOTTED') entry.allotted += count;
        else if (st === 'RESERVED') entry.reserved += count;
      }
    }

    return colonies.map((c) => {
      const counts = countMap[c.colony_code] || {
        total: c.total_plots,
        vacant: c.total_plots,
        allotted: 0,
        reserved: 0,
      };

      // Fallback if no plots have been created yet
      if (counts.total === 0 && c.total_plots > 0) {
        counts.total = c.total_plots;
        counts.vacant = c.total_plots;
      }

      return {
        colony_id: c.colony_id,
        colony_code: c.colony_code,
        colony_name: c.colony_name,
        proj_cd: c.proj_cd,
        mouza_lgd: c.mouza_lgd ? c.mouza_lgd.toString() : null,
        total_plots: c.total_plots,
        is_urban: c.is_urban,
        status: c.status,
        entry_by: c.entry_by,
        entry_ts: c.entry_ts ? c.entry_ts.toISOString() : null,
        counts,
      };
    });
  }

  /**
   * Returns plots for a given colony with occupant details.
   */
  async findPlotsByColony(colonyCode: string): Promise<ColonyPlotDetail[]> {
    const code = colonyCode.trim().toUpperCase();

    const plots = await db.colony_plot.findMany({
      where: {
        colony_code: { equals: code, mode: 'insensitive' },
      },
      include: {
        paf_family: {
          select: {
            paf_id: true,
            family_head_name: true,
            category: true,
            pan_last4: true,
            aadhaar_last4: true,
          },
        },
      },
      orderBy: {
        plot_no: 'asc',
      },
    });

    return plots.map((p) => ({
      id: p.id,
      colony_code: p.colony_code,
      plot_no: p.plot_no,
      area_sqm: Number(p.area_sqm),
      status: (p.status?.toUpperCase() as ColonyPlotStatus) || 'VACANT',
      allotted_paf_id: p.allotted_paf_id,
      allotment_ref: p.allotment_ref,
      allotted_at: p.allotted_at ? p.allotted_at.toISOString() : null,
      paf_family: p.paf_family,
    }));
  }

  /**
   * Creates a new colony master record and batch-generates standard vacant plots.
   */
  async createColony(data: CreateColonyInput): Promise<any> {
    const colonyCode = data.colony_code.trim().toUpperCase();
    const totalPlots = Math.max(1, data.total_plots || 0);
    const isUrban = Boolean(data.is_urban);
    const plotArea = isUrban ? 100.0 : 150.0;

    const plotsToCreate = Array.from({ length: totalPlots }, (_, i) => {
      const plotNumber = `P-${String(i + 1).padStart(3, '0')}`;
      return {
        id: `${colonyCode}-${plotNumber}`,
        colony_code: colonyCode,
        plot_no: plotNumber,
        area_sqm: plotArea,
        status: 'VACANT',
        entry_by: data.entry_by || 'system',
      };
    });

    return await this.transactionManager.runInTransaction(async (tx: TxClient) => {
      const colony = await tx.colony.create({
        data: {
          colony_code: colonyCode,
          colony_name: data.colony_name.trim(),
          proj_cd: data.proj_cd || null,
          mouza_lgd: data.mouza_lgd ? BigInt(data.mouza_lgd) : null,
          total_plots: totalPlots,
          is_urban: isUrban,
          status: 'ACTIVE',
          entry_by: data.entry_by || 'system',
        },
      });

      await tx.colony_plot.createMany({
        data: plotsToCreate,
        skipDuplicates: true,
      });

      return colony;
    });
  }
}
