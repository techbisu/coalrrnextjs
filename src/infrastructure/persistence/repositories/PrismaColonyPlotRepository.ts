import { db } from '@/lib/db'
import {
  IColonyPlotRepository,
  ColonyPlot,
  ColonyPlotAllotmentRecord,
  ColonyPlotStatus,
  ColonyRecord,
  ColonyAllotmentDocketSummary,
  AllotmentDocketDetail,
  PafAllotmentEligibilityFacts,
  PafAllotmentConflictFacts,
  ColonyPlotAvailabilityFacts,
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
  civic_amenities_certified: boolean
  civic_amenities_certified_at: string | null
  civic_amenities_certified_by: string | null
  entry_by: string | null
  entry_ts: string | null
  updt_by: string | null
  updt_ts: string | null
  counts: {
    total: number
    vacant: number
    allotted: number
    reserved: number
    handed_over: number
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
   * Finds a colony master record by colony code.
   */
  async findColonyByCode(colonyCode: string): Promise<ColonyRecord | null> {
    const code = colonyCode.trim().toUpperCase();
    const colony = await db.colony.findUnique({
      where: { colony_code: code },
      select: {
        colony_id: true,
        colony_code: true,
        colony_name: true,
        proj_cd: true,
        status: true,
      },
    });
    if (!colony) return null;

    if (typeof (db as any).$queryRaw === 'function') {
      try {
        const extraRows = await db.$queryRaw<
          Array<{
            civic_amenities_certified: boolean
            civic_amenities_certified_at: Date | string | null
            civic_amenities_certified_by: string | null
          }>
        >`
          SELECT
            COALESCE((to_jsonb(c)->>'civic_amenities_certified')::boolean, false) AS civic_amenities_certified,
            (to_jsonb(c)->>'civic_amenities_certified_at')::timestamptz AS civic_amenities_certified_at,
            to_jsonb(c)->>'civic_amenities_certified_by' AS civic_amenities_certified_by
          FROM rnr.colony c
          WHERE UPPER(c.colony_code) = UPPER(${code})
          LIMIT 1
        `;
        const extra = extraRows?.[0];
        if (extra) {
          return {
            ...colony,
            civic_amenities_certified: Boolean(extra.civic_amenities_certified),
            civic_amenities_certified_at:
              extra.civic_amenities_certified_at instanceof Date
                ? extra.civic_amenities_certified_at.toISOString()
                : extra.civic_amenities_certified_at ?? null,
            civic_amenities_certified_by: extra.civic_amenities_certified_by ?? null,
          };
        }
      } catch {
        // Safe fallback when $queryRaw is mocked for unrelated queries
      }
    }

    return colony;
  }

  /**
   * Finds a colony master record by colony_id (UUID) or colony_code (case-insensitive),
   * including M108 civic_amenities_certified metadata via parameterized SQL.
   */
  async findColonyByIdOrCode(
    colonyIdOrCode: string,
    tx?: unknown
  ): Promise<ColonyRecord | null> {
    const raw = colonyIdOrCode.trim();
    if (!raw) return null;

    const client = (tx as any) ?? db;
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(raw);

    if (typeof client.$queryRaw === 'function') {
      const rows = isUuid
        ? await client.$queryRaw<
            Array<{
              colony_id: string;
              colony_code: string;
              colony_name: string;
              proj_cd: string | null;
              mouza_lgd: string | number | bigint | null;
              total_plots: number | null;
              is_urban: boolean | null;
              status: string;
              civic_amenities_certified: boolean;
              civic_amenities_certified_at: Date | string | null;
              civic_amenities_certified_by: string | null;
            }>
          >`
            SELECT
              c.colony_id::text AS colony_id,
              c.colony_code,
              c.colony_name,
              c.proj_cd,
              c.mouza_lgd::text AS mouza_lgd,
              c.total_plots,
              c.is_urban,
              c.status,
              COALESCE((to_jsonb(c)->>'civic_amenities_certified')::boolean, false) AS civic_amenities_certified,
              (to_jsonb(c)->>'civic_amenities_certified_at')::timestamptz AS civic_amenities_certified_at,
              to_jsonb(c)->>'civic_amenities_certified_by' AS civic_amenities_certified_by
            FROM rnr.colony c
            WHERE c.colony_id::text = ${raw}
               OR UPPER(c.colony_code) = UPPER(${raw})
            LIMIT 1
          `
        : await client.$queryRaw<
            Array<{
              colony_id: string;
              colony_code: string;
              colony_name: string;
              proj_cd: string | null;
              mouza_lgd: string | number | bigint | null;
              total_plots: number | null;
              is_urban: boolean | null;
              status: string;
              civic_amenities_certified: boolean;
              civic_amenities_certified_at: Date | string | null;
              civic_amenities_certified_by: string | null;
            }>
          >`
            SELECT
              c.colony_id::text AS colony_id,
              c.colony_code,
              c.colony_name,
              c.proj_cd,
              c.mouza_lgd::text AS mouza_lgd,
              c.total_plots,
              c.is_urban,
              c.status,
              COALESCE((to_jsonb(c)->>'civic_amenities_certified')::boolean, false) AS civic_amenities_certified,
              (to_jsonb(c)->>'civic_amenities_certified_at')::timestamptz AS civic_amenities_certified_at,
              to_jsonb(c)->>'civic_amenities_certified_by' AS civic_amenities_certified_by
            FROM rnr.colony c
            WHERE UPPER(c.colony_code) = UPPER(${raw})
            LIMIT 1
          `;

      const row = rows?.[0];
      if (!row) return null;
      return {
        colony_id: row.colony_id,
        colony_code: row.colony_code,
        colony_name: row.colony_name,
        proj_cd: row.proj_cd,
        mouza_lgd: row.mouza_lgd != null ? String(row.mouza_lgd) : null,
        total_plots: row.total_plots != null ? Number(row.total_plots) : undefined,
        is_urban: row.is_urban ?? undefined,
        status: row.status,
        civic_amenities_certified: Boolean(row.civic_amenities_certified),
        civic_amenities_certified_at:
          row.civic_amenities_certified_at instanceof Date
            ? row.civic_amenities_certified_at.toISOString()
            : row.civic_amenities_certified_at ?? null,
        civic_amenities_certified_by: row.civic_amenities_certified_by ?? null,
      };
    }

    if (typeof client.colony?.findFirst === 'function') {
      const colony = await client.colony.findFirst({
        where: isUuid
          ? { OR: [{ colony_id: raw }, { colony_code: raw.toUpperCase() }] }
          : { colony_code: raw.toUpperCase() },
        select: {
          colony_id: true,
          colony_code: true,
          colony_name: true,
          proj_cd: true,
          status: true,
        },
      });
      return colony
        ? {
            ...colony,
            civic_amenities_certified: false,
            civic_amenities_certified_at: null,
            civic_amenities_certified_by: null,
          }
        : null;
    }

    return null;
  }

  /**
   * Synchronizes `rnr.colony.status`, `updt_by`, and `updt_ts` inside the workflow spine transaction.
   */
  async syncColonyStatus(params: {
    colonyIdOrCode: string;
    toState: string;
    actor: string;
    tx?: unknown;
  }): Promise<void> {
    const raw = params.colonyIdOrCode.trim();
    if (!raw) return;

    const client = (params.tx as any) ?? db;
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(raw);

    if (typeof client.$executeRaw === 'function') {
      if (isUuid) {
        await client.$executeRaw`
          UPDATE rnr.colony
          SET status = ${params.toState},
              updt_by = ${params.actor},
              updt_ts = NOW()
          WHERE colony_id::text = ${raw}
             OR UPPER(colony_code) = UPPER(${raw})
        `;
      } else {
        await client.$executeRaw`
          UPDATE rnr.colony
          SET status = ${params.toState},
              updt_by = ${params.actor},
              updt_ts = NOW()
          WHERE UPPER(colony_code) = UPPER(${raw})
        `;
      }
      return;
    }

    if (typeof client.colony?.updateMany === 'function') {
      await client.colony.updateMany({
        where: isUuid
          ? { OR: [{ colony_id: raw }, { colony_code: raw.toUpperCase() }] }
          : { colony_code: raw.toUpperCase() },
        data: {
          status: params.toState,
        },
      });
    }
  }

  /**
   * Marks an ACTIVE resettlement colony as having certified civic amenities (M108).
   */
  async certifyCivicAmenities(params: {
    colonyIdOrCode: string;
    actor: string;
    tx?: unknown;
  }): Promise<ColonyRecord> {
    const raw = params.colonyIdOrCode.trim();
    const client = (params.tx as any) ?? db;
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(raw);

    const existing = await this.findColonyByIdOrCode(raw, client);
    if (!existing) {
      throw new Error(`COLONY_NOT_FOUND: Resettlement colony '${raw}' not found`);
    }
    if (existing.status.toUpperCase() !== 'ACTIVE') {
      throw new Error(
        `COLONY_NOT_ACTIVE: Resettlement colony '${existing.colony_code}' must be ACTIVE before certifying civic amenities (current status: '${existing.status}')`
      );
    }

    if (typeof client.$queryRaw === 'function') {
      const rows = isUuid
        ? await client.$queryRaw<
            Array<{
              colony_id: string;
              colony_code: string;
              colony_name: string;
              proj_cd: string | null;
              status: string;
              civic_amenities_certified: boolean;
              civic_amenities_certified_at: Date | string | null;
              civic_amenities_certified_by: string | null;
            }>
          >`
            UPDATE rnr.colony
            SET civic_amenities_certified = TRUE,
                civic_amenities_certified_at = NOW(),
                civic_amenities_certified_by = ${params.actor},
                updt_by = ${params.actor},
                updt_ts = NOW()
            WHERE (colony_id::text = ${raw} OR UPPER(colony_code) = UPPER(${raw}))
              AND UPPER(status) = 'ACTIVE'
            RETURNING
              colony_id::text AS colony_id,
              colony_code,
              colony_name,
              proj_cd,
              status,
              civic_amenities_certified,
              civic_amenities_certified_at,
              civic_amenities_certified_by
          `
        : await client.$queryRaw<
            Array<{
              colony_id: string;
              colony_code: string;
              colony_name: string;
              proj_cd: string | null;
              status: string;
              civic_amenities_certified: boolean;
              civic_amenities_certified_at: Date | string | null;
              civic_amenities_certified_by: string | null;
            }>
          >`
            UPDATE rnr.colony
            SET civic_amenities_certified = TRUE,
                civic_amenities_certified_at = NOW(),
                civic_amenities_certified_by = ${params.actor},
                updt_by = ${params.actor},
                updt_ts = NOW()
            WHERE UPPER(colony_code) = UPPER(${raw})
              AND UPPER(status) = 'ACTIVE'
            RETURNING
              colony_id::text AS colony_id,
              colony_code,
              colony_name,
              proj_cd,
              status,
              civic_amenities_certified,
              civic_amenities_certified_at,
              civic_amenities_certified_by
          `;

      const row = rows?.[0];
      if (!row) {
        throw new Error(
          `COLONY_NOT_ACTIVE: Resettlement colony '${existing.colony_code}' could not be certified`
        );
      }
      return {
        colony_id: row.colony_id,
        colony_code: row.colony_code,
        colony_name: row.colony_name,
        proj_cd: row.proj_cd,
        status: row.status,
        civic_amenities_certified: Boolean(row.civic_amenities_certified),
        civic_amenities_certified_at:
          row.civic_amenities_certified_at instanceof Date
            ? row.civic_amenities_certified_at.toISOString()
            : row.civic_amenities_certified_at ?? null,
        civic_amenities_certified_by: row.civic_amenities_certified_by ?? params.actor,
      };
    }

    throw new Error('DATABASE_UNAVAILABLE: Parameterized SQL required to certify civic amenities');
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
   * Retrieves an active (non-cancelled) allotment record by PAF identifier.
   */
  async findAllotmentByPafId(pafId: string): Promise<ColonyPlotAllotmentRecord | null> {
    const record = await db.plot_allotment.findFirst({
      where: {
        paf_id: pafId,
        status: { notIn: ['CANCELLED', 'Cancelled'] },
      },
      orderBy: { entry_ts: 'desc' },
    });

    if (!record) return null;

    return {
      allotment_id: record.allotment_id,
      allotment_ref: record.allotment_ref,
      paf_id: record.paf_id,
      colony_code: record.colony_code,
      plot_no: record.plot_no,
      plot_area_sqm: Number(record.plot_area_sqm),
      allotted_at: record.allotted_at.toISOString(),
      allotted_by: record.allotted_by ?? undefined,
      status: record.status,
      possession_status: record.possession_status ?? undefined,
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
   * Creates a DRAFT allotment docket in `rnr.plot_allotment` without reserving or allotting
   * any `rnr.colony_plot` row (plot reservation happens on transition to `PLOT_SELECTED`).
   */
  async createDraftAllotment(
    record: ColonyPlotAllotmentRecord
  ): Promise<ColonyPlotAllotmentRecord> {
    const code = record.colony_code.trim().toUpperCase();
    const pNo = record.plot_no.trim();
    const actor = record.allotted_by || 'system';

    const created = await db.plot_allotment.create({
      data: {
        allotment_ref: record.allotment_ref,
        paf_id: record.paf_id,
        colony_code: code,
        plot_no: pNo,
        plot_area_sqm: record.plot_area_sqm,
        allotted_at: new Date(record.allotted_at),
        allotted_by: actor,
        status: 'DRAFT',
        possession_status: 'PENDING',
        entry_by: actor,
      },
    });

    return {
      allotment_id: created.allotment_id,
      allotment_ref: created.allotment_ref,
      paf_id: created.paf_id,
      colony_code: created.colony_code,
      plot_no: created.plot_no,
      plot_area_sqm: Number(created.plot_area_sqm),
      allotted_at: created.allotted_at.toISOString(),
      allotted_by: created.allotted_by ?? undefined,
      status: created.status,
      possession_status: created.possession_status ?? 'PENDING',
    };
  }

  /**
   * Persists an allotment record. Draft dockets do not mutate `rnr.colony_plot`.
   */
  async saveAllotment(record: ColonyPlotAllotmentRecord): Promise<void> {
    if (record.status === 'DRAFT') {
      await this.createDraftAllotment(record);
      return;
    }

    const code = record.colony_code.trim().toUpperCase();
    const pNo = record.plot_no.trim();

    await this.transactionManager.runInTransaction(async (tx: TxClient) => {
      const existing = await tx.plot_allotment.findFirst({
        where: {
          paf_id: record.paf_id,
          status: { notIn: ['CANCELLED', 'Cancelled'] },
        },
        select: { allotment_id: true },
      });

      if (existing) {
        await tx.plot_allotment.update({
          where: { allotment_id: existing.allotment_id },
          data: {
            allotment_ref: record.allotment_ref,
            colony_code: code,
            plot_no: pNo,
            plot_area_sqm: record.plot_area_sqm,
            allotted_at: new Date(record.allotted_at),
            allotted_by: record.allotted_by || 'system',
            status: record.status || 'ALLOTTED',
          },
        });
      } else {
        await tx.plot_allotment.create({
          data: {
            allotment_ref: record.allotment_ref,
            paf_id: record.paf_id,
            colony_code: code,
            plot_no: pNo,
            plot_area_sqm: record.plot_area_sqm,
            allotted_at: new Date(record.allotted_at),
            allotted_by: record.allotted_by || 'system',
            status: record.status || 'ALLOTTED',
            possession_status: record.possession_status || 'PENDING',
          },
        });
      }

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

  /**
   * Checks whether a PAF family has already taken cash-in-lieu of house plot.
   * Used for DEC-36 double-dip enforcement: a family that opted for cash
   * cannot be allotted a physical colony plot.
   */
  async findCashInLieuByPafId(pafId: string): Promise<{ hasCashInLieu: boolean } | null> {
    if (typeof (db as any).$queryRaw === 'function') {
      const rows = await db.$queryRaw<Array<{ id: string }>>`
        SELECT pl.id::text AS id
        FROM rnr.payroll_line pl
        LEFT JOIN rnr.payroll rp ON rp.id = pl.payroll_id
        WHERE pl.paf_id = ${pafId}
          AND UPPER(pl.line_kind) IN ('HOUSE_CASH_IN_LIEU', 'CASH_IN_LIEU', 'LUMP_SUM')
          AND (rp.state IS NULL OR UPPER(rp.state) <> 'REJECTED')
        LIMIT 1
      `;
      if (rows && rows.length > 0) {
        return { hasCashInLieu: true };
      }
      return null;
    }

    const cashLine = await db.payroll_line.findFirst({
      where: {
        paf_id: pafId,
        line_kind: { in: ['HOUSE_CASH_IN_LIEU', 'CASH_IN_LIEU', 'LUMP_SUM'] },
      },
      select: {
        id: true,
      },
    });
    return cashLine ? { hasCashInLieu: true } : null;
  }

  // --- Workflow Guard & Spine Hook Repository Methods (M108 / RNR_ALLOTMENT) ---

  async findAllotmentById(
    allotmentId: string,
    tx?: unknown
  ): Promise<ColonyPlotAllotmentRecord | null> {
    const client = (tx as any) ?? db;
    if (typeof client.$queryRaw === 'function') {
      const rows = await client.$queryRaw<
        Array<{
          allotment_id: string;
          allotment_ref: string;
          paf_id: string;
          colony_code: string;
          plot_no: string;
          plot_area_sqm: string | number;
          allotted_at: Date | string;
          allotted_by: string | null;
          status: string;
          possession_status: string | null;
          deed_reg_no: string | null;
          deed_reg_date: string | null;
        }>
      >`
        SELECT
          pa.allotment_id::text AS allotment_id,
          pa.allotment_ref,
          pa.paf_id,
          pa.colony_code,
          pa.plot_no,
          pa.plot_area_sqm,
          pa.allotted_at,
          pa.allotted_by,
          pa.status,
          pa.possession_status,
          to_jsonb(pa)->>'deed_reg_no' AS deed_reg_no,
          to_jsonb(pa)->>'deed_reg_date' AS deed_reg_date
        FROM rnr.plot_allotment pa
        WHERE pa.allotment_id::text = ${allotmentId}
        LIMIT 1
      `;
      if (!rows || rows.length === 0) return null;
      const r = rows[0];
      return {
        allotment_id: r.allotment_id,
        allotment_ref: r.allotment_ref,
        paf_id: r.paf_id,
        colony_code: r.colony_code,
        plot_no: r.plot_no,
        plot_area_sqm: Number(r.plot_area_sqm),
        allotted_at:
          r.allotted_at instanceof Date ? r.allotted_at.toISOString() : String(r.allotted_at),
        allotted_by: r.allotted_by ?? undefined,
        status: r.status,
        possession_status: r.possession_status ?? undefined,
        deed_reg_no: r.deed_reg_no,
        deed_reg_date: r.deed_reg_date,
      };
    }

    if (typeof client.plot_allotment?.findFirst === 'function') {
      const rec = await client.plot_allotment.findFirst({
        where: { allotment_id: allotmentId },
      });
      if (!rec) return null;
      return {
        allotment_id: rec.allotment_id,
        allotment_ref: rec.allotment_ref,
        paf_id: rec.paf_id,
        colony_code: rec.colony_code,
        plot_no: rec.plot_no,
        plot_area_sqm: Number(rec.plot_area_sqm),
        allotted_at:
          rec.allotted_at instanceof Date ? rec.allotted_at.toISOString() : String(rec.allotted_at),
        allotted_by: rec.allotted_by ?? undefined,
        status: rec.status,
        possession_status: rec.possession_status ?? undefined,
        deed_reg_no: rec.deed_reg_no ?? null,
        deed_reg_date: rec.deed_reg_date ?? null,
      };
    }

    return null;
  }

  async getPafAllotmentEligibilityFacts(
    pafId: string,
    tx?: unknown
  ): Promise<PafAllotmentEligibilityFacts> {
    const client = (tx as any) ?? db;

    const [familyRows, assetRows, candidateRows, cashLineRows] = await Promise.all([
      client.$queryRaw<
        Array<{
          paf_id: string;
          category: string;
          socioeconomic: unknown;
          resettlement_option: string | null;
          housing_option: string | null;
        }>
      >`
        SELECT
          pf.paf_id,
          pf.category,
          pf.socioeconomic,
          to_jsonb(pf)->>'resettlement_option' AS resettlement_option,
          to_jsonb(pf)->>'housing_option' AS housing_option
        FROM paf.paf_family pf
        WHERE pf.paf_id = ${pafId}
          AND pf.superseded_by IS NULL
        LIMIT 1
      `,
      client.$queryRaw<
        Array<{
          asset_id: string;
          asset_class: string;
          asset_type: string;
          description: string | null;
          asset_state: string | null;
        }>
      >`
        SELECT
          pa.asset_id,
          pa.asset_class,
          pa.asset_type,
          pa.description,
          pa.asset_state
        FROM paf.paf_asset pa
        WHERE pa.paf_id = ${pafId}
          AND (pa.asset_state IS NULL OR pa.asset_state = 'ACTIVE')
      `,
      client.$queryRaw<Array<{ candidate_id: string; status: string }>>`
        SELECT candidate_id::text AS candidate_id, status
        FROM rnr.resettlement_candidate
        WHERE paf_id = ${pafId}
          AND status IN ('ELIGIBLE', 'DOCKET_DRAFTED')
        LIMIT 1
      `,
      client.$queryRaw<Array<{ id: string }>>`
        SELECT pl.id::text AS id
        FROM rnr.payroll_line pl
        LEFT JOIN rnr.payroll rp ON rp.id = pl.payroll_id
        WHERE pl.paf_id = ${pafId}
          AND UPPER(pl.line_kind) IN ('HOUSE_CASH_IN_LIEU', 'CASH_IN_LIEU', 'LUMP_SUM')
          AND (rp.state IS NULL OR UPPER(rp.state) <> 'REJECTED')
        LIMIT 1
      `,
    ]);

    return {
      family: familyRows?.[0] ?? null,
      assets: assetRows ?? [],
      hasEligibleCandidate: Boolean(candidateRows && candidateRows.length > 0),
      candidateStatus: candidateRows?.[0]?.status ?? null,
      hasCashInLieuLine: Boolean(cashLineRows && cashLineRows.length > 0),
    };
  }

  async findPafActiveAllotmentConflicts(
    pafId: string,
    excludeAllotmentId: string,
    tx?: unknown
  ): Promise<PafAllotmentConflictFacts> {
    const client = (tx as any) ?? db;

    const [otherAllotments, occupiedPlots] = await Promise.all([
      client.$queryRaw<Array<{ allotment_id: string; allotment_ref: string; status: string }>>`
        SELECT allotment_id::text AS allotment_id, allotment_ref, status
        FROM rnr.plot_allotment
        WHERE paf_id = ${pafId}
          AND allotment_id::text <> ${excludeAllotmentId}
          AND UPPER(status) <> 'CANCELLED'
      `,
      client.$queryRaw<
        Array<{
          colony_code: string;
          plot_no: string;
          status: string;
          allotment_ref: string | null;
        }>
      >`
        SELECT colony_code, plot_no, status, allotment_ref
        FROM rnr.colony_plot
        WHERE allotted_paf_id = ${pafId}
          AND UPPER(status) IN ('RESERVED', 'ALLOTTED', 'HANDED_OVER')
      `,
    ]);

    return {
      otherAllotments: otherAllotments ?? [],
      occupiedPlots: occupiedPlots ?? [],
    };
  }

  async getColonyPlotAndAmenitiesStatus(
    colonyCode: string,
    plotNo?: string | null,
    tx?: unknown
  ): Promise<ColonyPlotAvailabilityFacts> {
    const client = (tx as any) ?? db;
    const code = colonyCode.trim().toUpperCase();

    const colonyRows = await client.$queryRaw<
      Array<{
        colony_id: string;
        colony_code: string;
        status: string;
        civic_amenities_certified: boolean;
      }>
    >`
      SELECT
        c.colony_id::text AS colony_id,
        c.colony_code,
        c.status,
        COALESCE((to_jsonb(c)->>'civic_amenities_certified')::boolean, false) AS civic_amenities_certified
      FROM rnr.colony c
      WHERE UPPER(c.colony_code) = UPPER(${code})
      LIMIT 1
    `;

    let plotRow: ColonyPlotAvailabilityFacts['plot'] = null;
    if (plotNo && plotNo.trim()) {
      const pNo = plotNo.trim();
      const plotRows = await client.$queryRaw<
        Array<{
          id: string;
          colony_code: string;
          plot_no: string;
          area_sqm: string | number;
          status: string;
          allotted_paf_id: string | null;
          allotment_ref: string | null;
        }>
      >`
        SELECT
          cp.id,
          cp.colony_code,
          cp.plot_no,
          cp.area_sqm,
          cp.status,
          cp.allotted_paf_id,
          cp.allotment_ref
        FROM rnr.colony_plot cp
        WHERE UPPER(cp.colony_code) = UPPER(${code})
          AND UPPER(cp.plot_no) = UPPER(${pNo})
        LIMIT 1
      `;
      if (plotRows && plotRows.length > 0) {
        plotRow = {
          ...plotRows[0],
          area_sqm: Number(plotRows[0].area_sqm),
        };
      }
    }

    return {
      colony: colonyRows?.[0] ?? null,
      plot: plotRow,
    };
  }

  async reservePlotForAllotment(params: {
    allotmentId: string;
    colonyCode?: string;
    plotNo?: string;
    actor: string;
    tx?: unknown;
  }): Promise<void> {
    const client = (params.tx as any) ?? db;
    const allotment = await this.findAllotmentById(params.allotmentId, client);
    if (!allotment) {
      throw new Error(`ALLOTMENT_NOT_FOUND: Allotment docket '${params.allotmentId}' not found`);
    }

    const targetColonyCode = (params.colonyCode || allotment.colony_code || '').trim().toUpperCase();
    const targetPlotNo = (params.plotNo || allotment.plot_no || '').trim();
    if (!targetColonyCode || !targetPlotNo) {
      throw new Error('PLOT_SELECTION_REQUIRED: colony_code and plot_no are required for PLOT_SELECTED');
    }

    const colonyRows = await client.$queryRaw<Array<{ status: string }>>`
      SELECT status
      FROM rnr.colony
      WHERE UPPER(colony_code) = UPPER(${targetColonyCode})
      LIMIT 1
    `;
    if (!colonyRows || colonyRows.length === 0 || colonyRows[0].status.toUpperCase() !== 'ACTIVE') {
      throw new Error(
        `COLONY_NOT_ACTIVE: Colony '${targetColonyCode}' is not ACTIVE (status=${colonyRows?.[0]?.status ?? 'MISSING'})`
      );
    }

    const lockedPlots = await client.$queryRaw<
      Array<{
        id: string;
        colony_code: string;
        plot_no: string;
        area_sqm: string | number;
        status: string;
        allotted_paf_id: string | null;
      }>
    >`
      SELECT id, colony_code, plot_no, area_sqm, status, allotted_paf_id
      FROM rnr.colony_plot
      WHERE UPPER(colony_code) = UPPER(${targetColonyCode})
        AND UPPER(plot_no) = UPPER(${targetPlotNo})
      FOR UPDATE
    `;

    if (!lockedPlots || lockedPlots.length === 0) {
      throw new Error(
        `PLOT_NOT_FOUND: Colony plot '${targetColonyCode}/${targetPlotNo}' does not exist`
      );
    }

    const lockedPlot = lockedPlots[0];
    if (lockedPlot.status.toUpperCase() !== 'VACANT') {
      throw new Error(
        `PLOT_NOT_VACANT: Colony plot '${lockedPlot.colony_code}/${lockedPlot.plot_no}' is '${lockedPlot.status}' (occupied by ${lockedPlot.allotted_paf_id ?? 'another docket'})`
      );
    }

    await client.$executeRaw`
      UPDATE rnr.colony_plot
      SET status = 'RESERVED',
          allotted_paf_id = ${allotment.paf_id},
          allotment_ref = ${allotment.allotment_ref},
          updt_ts = NOW()
      WHERE id = ${lockedPlot.id}
    `;

    await client.$executeRaw`
      UPDATE rnr.plot_allotment
      SET colony_code = ${lockedPlot.colony_code},
          plot_no = ${lockedPlot.plot_no},
          plot_area_sqm = ${Number(lockedPlot.area_sqm)},
          status = 'PLOT_SELECTED',
          updt_by = ${params.actor},
          updt_ts = NOW()
      WHERE allotment_id::text = ${params.allotmentId}
    `;

    await client.$executeRaw`
      UPDATE rnr.resettlement_candidate
      SET status = 'DOCKET_DRAFTED',
          updated_at = NOW()
      WHERE paf_id = ${allotment.paf_id}
        AND status <> 'CANCELLED'
    `;
  }

  async sanctionPlotAllotment(params: {
    allotmentId: string;
    actor: string;
    tx?: unknown;
  }): Promise<void> {
    const client = (params.tx as any) ?? db;
    const allotment = await this.findAllotmentById(params.allotmentId, client);
    if (!allotment) {
      throw new Error(`ALLOTMENT_NOT_FOUND: Allotment docket '${params.allotmentId}' not found`);
    }

    await client.$executeRaw`
      UPDATE rnr.colony_plot
      SET status = 'ALLOTTED',
          allotted_paf_id = ${allotment.paf_id},
          allotment_ref = ${allotment.allotment_ref},
          allotted_at = NOW(),
          allotted_by = ${params.actor},
          updt_ts = NOW()
      WHERE UPPER(colony_code) = UPPER(${allotment.colony_code})
        AND UPPER(plot_no) = UPPER(${allotment.plot_no})
    `;

    await client.$executeRaw`
      UPDATE rnr.plot_allotment
      SET status = 'SANCTIONED',
          allotted_at = NOW(),
          allotted_by = ${params.actor},
          updt_by = ${params.actor},
          updt_ts = NOW()
      WHERE allotment_id::text = ${params.allotmentId}
    `;

    await client.$executeRaw`
      UPDATE rnr.resettlement_candidate
      SET status = 'ALLOTTED',
          updated_at = NOW()
      WHERE paf_id = ${allotment.paf_id}
        AND status <> 'CANCELLED'
    `;
  }

  async handoverPlotPossession(params: {
    allotmentId: string;
    actor: string;
    tx?: unknown;
  }): Promise<void> {
    const client = (params.tx as any) ?? db;
    const allotment = await this.findAllotmentById(params.allotmentId, client);
    if (!allotment) {
      throw new Error(`ALLOTMENT_NOT_FOUND: Allotment docket '${params.allotmentId}' not found`);
    }

    await client.$executeRaw`
      UPDATE rnr.colony_plot
      SET possession_status = 'HANDED_OVER',
          status = 'HANDED_OVER',
          possession_date = NOW(),
          updt_ts = NOW()
      WHERE UPPER(colony_code) = UPPER(${allotment.colony_code})
        AND UPPER(plot_no) = UPPER(${allotment.plot_no})
    `;

    await client.$executeRaw`
      UPDATE rnr.plot_allotment
      SET possession_status = 'HANDED_OVER',
          status = 'POSSESSION_GIVEN',
          updt_by = ${params.actor},
          updt_ts = NOW()
      WHERE allotment_id::text = ${params.allotmentId}
    `;
  }

  async closePlotAllotmentWithDeed(params: {
    allotmentId: string;
    deedRegNo?: string | null;
    deedRegDate?: Date | string | null;
    actor: string;
    tx?: unknown;
  }): Promise<void> {
    const client = (params.tx as any) ?? db;
    const allotment = await this.findAllotmentById(params.allotmentId, client);
    if (!allotment) {
      throw new Error(`ALLOTMENT_NOT_FOUND: Allotment docket '${params.allotmentId}' not found`);
    }

    const deedRegNo = String(params.deedRegNo ?? allotment.deed_reg_no ?? '').trim();
    if (!deedRegNo) {
      throw new Error(
        'DEED_REG_NO_REQUIRED: Registered title deed number (deed_reg_no) is required before closing colony plot allotment'
      );
    }

    const rawDate = params.deedRegDate ?? allotment.deed_reg_date;
    const deedRegDate = rawDate ? new Date(rawDate) : new Date();

    await client.$executeRaw`
      UPDATE rnr.plot_allotment
      SET deed_reg_no = ${deedRegNo},
          deed_reg_date = ${deedRegDate},
          status = 'CLOSED',
          updt_by = ${params.actor},
          updt_ts = NOW()
      WHERE allotment_id::text = ${params.allotmentId}
    `;
  }

  async releasePlotAndSyncAllotment(params: {
    allotmentId: string;
    toState: string;
    actor: string;
    tx?: unknown;
  }): Promise<void> {
    const client = (params.tx as any) ?? db;
    const allotment = await this.findAllotmentById(params.allotmentId, client);
    if (!allotment) {
      throw new Error(`ALLOTMENT_NOT_FOUND: Allotment docket '${params.allotmentId}' not found`);
    }

    await client.$executeRaw`
      UPDATE rnr.colony_plot
      SET status = 'VACANT',
          allotted_paf_id = NULL,
          allotment_ref = NULL,
          allotted_at = NULL,
          allotted_by = NULL,
          possession_status = 'PENDING',
          possession_date = NULL,
          updt_ts = NOW()
      WHERE (
        UPPER(colony_code) = UPPER(${allotment.colony_code})
        AND UPPER(plot_no) = UPPER(${allotment.plot_no})
        AND allotted_paf_id = ${allotment.paf_id}
      )
      OR allotment_ref = ${allotment.allotment_ref}
    `;

    await client.$executeRaw`
      UPDATE rnr.plot_allotment
      SET status = ${params.toState},
          updt_by = ${params.actor},
          updt_ts = NOW()
      WHERE allotment_id::text = ${params.allotmentId}
    `;

    await client.$executeRaw`
      UPDATE rnr.resettlement_candidate
      SET status = 'ELIGIBLE',
          updated_at = NOW()
      WHERE paf_id = ${allotment.paf_id}
        AND status <> 'CANCELLED'
    `;
  }

  async revertSanctionToPlotSelected(params: {
    allotmentId: string;
    actor: string;
    tx?: unknown;
  }): Promise<void> {
    const client = (params.tx as any) ?? db;
    const allotment = await this.findAllotmentById(params.allotmentId, client);
    if (!allotment) {
      throw new Error(`ALLOTMENT_NOT_FOUND: Allotment docket '${params.allotmentId}' not found`);
    }

    await client.$executeRaw`
      UPDATE rnr.colony_plot
      SET status = 'RESERVED',
          updt_ts = NOW()
      WHERE UPPER(colony_code) = UPPER(${allotment.colony_code})
        AND UPPER(plot_no) = UPPER(${allotment.plot_no})
        AND allotted_paf_id = ${allotment.paf_id}
    `;

    await client.$executeRaw`
      UPDATE rnr.plot_allotment
      SET status = 'PLOT_SELECTED',
          updt_by = ${params.actor},
          updt_ts = NOW()
      WHERE allotment_id::text = ${params.allotmentId}
    `;

    await client.$executeRaw`
      UPDATE rnr.resettlement_candidate
      SET status = 'DOCKET_DRAFTED',
          updated_at = NOW()
      WHERE paf_id = ${allotment.paf_id}
        AND status <> 'CANCELLED'
    `;
  }

  async syncAllotmentStatus(params: {
    allotmentId: string;
    toState: string;
    colonyCode?: string;
    plotNo?: string;
    actor: string;
    tx?: unknown;
  }): Promise<void> {
    const client = (params.tx as any) ?? db;
    const code = params.colonyCode?.trim() ? params.colonyCode.trim().toUpperCase() : null;
    const pNo = params.plotNo?.trim() ? params.plotNo.trim() : null;

    await client.$executeRaw`
      UPDATE rnr.plot_allotment
      SET status = ${params.toState},
          colony_code = COALESCE(${code}, colony_code),
          plot_no = COALESCE(${pNo}, plot_no),
          updt_by = ${params.actor},
          updt_ts = NOW()
      WHERE allotment_id::text = ${params.allotmentId}
    `;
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

    const extrasById = new Map<
      string,
      {
        civic_amenities_certified: boolean
        civic_amenities_certified_at: string | null
        civic_amenities_certified_by: string | null
        updt_by: string | null
        updt_ts: string | null
      }
    >();

    if (colonies.length > 0 && typeof (db as any).$queryRaw === 'function') {
      try {
        const extraRows = await db.$queryRaw<
          Array<{
            colony_id: string
            civic_amenities_certified: boolean
            civic_amenities_certified_at: Date | string | null
            civic_amenities_certified_by: string | null
            updt_by: string | null
            updt_ts: Date | string | null
          }>
        >`
          SELECT
            c.colony_id::text AS colony_id,
            COALESCE((to_jsonb(c)->>'civic_amenities_certified')::boolean, false) AS civic_amenities_certified,
            (to_jsonb(c)->>'civic_amenities_certified_at')::timestamptz AS civic_amenities_certified_at,
            to_jsonb(c)->>'civic_amenities_certified_by' AS civic_amenities_certified_by,
            to_jsonb(c)->>'updt_by' AS updt_by,
            (to_jsonb(c)->>'updt_ts')::timestamptz AS updt_ts
          FROM rnr.colony c
        `;
        for (const row of extraRows) {
          extrasById.set(row.colony_id, {
            civic_amenities_certified: Boolean(row.civic_amenities_certified),
            civic_amenities_certified_at:
              row.civic_amenities_certified_at instanceof Date
                ? row.civic_amenities_certified_at.toISOString()
                : row.civic_amenities_certified_at ?? null,
            civic_amenities_certified_by: row.civic_amenities_certified_by ?? null,
            updt_by: row.updt_by ?? null,
            updt_ts:
              row.updt_ts instanceof Date
                ? row.updt_ts.toISOString()
                : row.updt_ts ?? null,
          });
        }
      } catch {
        // Safe fallback when $queryRaw is unavailable in mocked test environments
      }
    }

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

    const countMap: Record<
      string,
      { total: number; vacant: number; allotted: number; reserved: number; handed_over: number }
    > = {};
    for (const c of colonies) {
      countMap[c.colony_code] = {
        total: 0,
        vacant: 0,
        allotted: 0,
        reserved: 0,
        handed_over: 0,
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
        else if (st === 'HANDED_OVER') entry.handed_over += count;
      }
    }

    return colonies.map((c) => {
      const counts = countMap[c.colony_code] || {
        total: c.total_plots,
        vacant: c.total_plots,
        allotted: 0,
        reserved: 0,
        handed_over: 0,
      };

      // Fallback if no plots have been created yet
      if (counts.total === 0 && c.total_plots > 0) {
        counts.total = c.total_plots;
        counts.vacant = c.total_plots;
      }

      const extras = extrasById.get(c.colony_id);

      return {
        colony_id: c.colony_id,
        colony_code: c.colony_code,
        colony_name: c.colony_name,
        proj_cd: c.proj_cd,
        mouza_lgd: c.mouza_lgd ? c.mouza_lgd.toString() : null,
        total_plots: c.total_plots,
        is_urban: c.is_urban,
        status: c.status,
        civic_amenities_certified: extras?.civic_amenities_certified ?? false,
        civic_amenities_certified_at: extras?.civic_amenities_certified_at ?? null,
        civic_amenities_certified_by: extras?.civic_amenities_certified_by ?? null,
        entry_by: c.entry_by,
        entry_ts: c.entry_ts ? c.entry_ts.toISOString() : null,
        updt_by: extras?.updt_by ?? null,
        updt_ts: extras?.updt_ts ?? null,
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
      possession_status: p.possession_status ?? null,
      paf_family: p.paf_family,
    }));
  }

  /**
   * Lists all allotment dockets for a colony (including PAF head name & M108 deed fields).
   */
  async findAllotmentsByColony(colonyCode: string): Promise<ColonyAllotmentDocketSummary[]> {
    const code = colonyCode.trim().toUpperCase();

    if (typeof (db as any).$queryRaw === 'function') {
      const rows = await db.$queryRaw<
        Array<{
          allotment_id: string;
          allotment_ref: string;
          paf_id: string;
          paf_head_name: string | null;
          colony_code: string;
          plot_no: string;
          plot_area_sqm: string | number;
          status: string;
          possession_status: string | null;
          deed_reg_no: string | null;
          deed_reg_date: string | null;
          created_at: Date | string;
        }>
      >`
        SELECT
          pa.allotment_id::text AS allotment_id,
          pa.allotment_ref,
          pa.paf_id,
          pf.family_head_name AS paf_head_name,
          pa.colony_code,
          pa.plot_no,
          pa.plot_area_sqm,
          pa.status,
          pa.possession_status,
          to_jsonb(pa)->>'deed_reg_no' AS deed_reg_no,
          to_jsonb(pa)->>'deed_reg_date' AS deed_reg_date,
          COALESCE(pa.entry_ts, pa.allotted_at) AS created_at
        FROM rnr.plot_allotment pa
        LEFT JOIN paf.paf_family pf ON pf.paf_id = pa.paf_id
        WHERE UPPER(pa.colony_code) = UPPER(${code})
        ORDER BY COALESCE(pa.entry_ts, pa.allotted_at) DESC
      `;

      return (rows ?? []).map((r) => ({
        allotment_id: r.allotment_id,
        allotment_ref: r.allotment_ref,
        paf_id: r.paf_id,
        paf_head_name: r.paf_head_name ?? null,
        colony_code: r.colony_code,
        plot_no: r.plot_no,
        plot_area_sqm: Number(r.plot_area_sqm),
        status: r.status,
        possession_status: r.possession_status ?? null,
        deed_reg_no: r.deed_reg_no ?? null,
        deed_reg_date: r.deed_reg_date ?? null,
        created_at:
          r.created_at instanceof Date ? r.created_at.toISOString() : String(r.created_at),
      }));
    }

    if (typeof (db as any).plot_allotment?.findMany === 'function') {
      const list = await db.plot_allotment.findMany({
        where: { colony_code: { equals: code, mode: 'insensitive' } },
        include: { paf_family: { select: { family_head_name: true } } },
        orderBy: { entry_ts: 'desc' },
      });
      return list.map((r: any) => ({
        allotment_id: r.allotment_id,
        allotment_ref: r.allotment_ref,
        paf_id: r.paf_id,
        paf_head_name: r.paf_family?.family_head_name ?? null,
        colony_code: r.colony_code,
        plot_no: r.plot_no,
        plot_area_sqm: Number(r.plot_area_sqm),
        status: r.status,
        possession_status: r.possession_status ?? null,
        deed_reg_no: r.deed_reg_no ?? null,
        deed_reg_date: r.deed_reg_date ? new Date(r.deed_reg_date).toISOString() : null,
        created_at: r.entry_ts
          ? new Date(r.entry_ts).toISOString()
          : new Date(r.allotted_at).toISOString(),
      }));
    }

    return [];
  }

  /**
   * Returns rich allotment docket detail with PAF, colony, current plot, and vacant plots.
   */
  async findAllotmentDetailById(allotmentId: string): Promise<AllotmentDocketDetail | null> {
    const rawId = allotmentId.trim();
    if (!rawId) return null;

    const base = await this.findAllotmentById(rawId);
    if (!base) return null;

    let pafFamily: AllotmentDocketDetail['paf_family'] = null;
    let createdAt = base.allotted_at;
    let remarks: string | null = null;

    if (typeof (db as any).$queryRaw === 'function') {
      const [metaRows, famRows] = await Promise.all([
        db.$queryRaw<
          Array<{
            created_at: Date | string;
            remarks: string | null;
          }>
        >`
          SELECT
            COALESCE(pa.entry_ts, pa.allotted_at) AS created_at,
            to_jsonb(pa)->>'remarks' AS remarks
          FROM rnr.plot_allotment pa
          WHERE pa.allotment_id::text = ${rawId}
          LIMIT 1
        `,
        db.$queryRaw<
          Array<{
            paf_id: string;
            family_head_name: string;
            category: string;
            sc_st_obc: string | null;
            is_bpl: boolean | null;
            resettlement_option: string | null;
            housing_option: string | null;
            proj_cd: string | null;
          }>
        >`
          SELECT
            pf.paf_id,
            pf.family_head_name,
            pf.category,
            pf.sc_st_obc,
            pf.is_bpl,
            to_jsonb(pf)->>'resettlement_option' AS resettlement_option,
            to_jsonb(pf)->>'housing_option' AS housing_option,
            pf.proj_cd
          FROM paf.paf_family pf
          WHERE pf.paf_id = ${base.paf_id}
            AND pf.superseded_by IS NULL
          LIMIT 1
        `,
      ]);

      if (metaRows?.[0]) {
        const c = metaRows[0].created_at;
        createdAt = c instanceof Date ? c.toISOString() : String(c);
        remarks = metaRows[0].remarks ?? null;
      }
      if (famRows?.[0]) {
        pafFamily = famRows[0];
      }
    } else if (typeof (db as any).paf_family?.findUnique === 'function') {
      const fam = await db.paf_family.findUnique({
        where: { paf_id: base.paf_id },
      });
      if (fam) {
        pafFamily = {
          paf_id: fam.paf_id,
          family_head_name: fam.family_head_name,
          category: fam.category,
          sc_st_obc: fam.sc_st_obc ?? null,
          is_bpl: fam.is_bpl ?? null,
          resettlement_option: (fam as any).resettlement_option ?? null,
          housing_option: (fam as any).housing_option ?? null,
          proj_cd: fam.proj_cd ?? null,
        };
      }
    }

    const [colony, allColonyPlots] = await Promise.all([
      this.findColonyByIdOrCode(base.colony_code),
      this.findPlotsByColony(base.colony_code).catch(() => [] as ColonyPlotDetail[]),
    ]);

    const currentPlot =
      base.plot_no && base.plot_no !== 'PENDING'
        ? allColonyPlots.find(
            (p) => p.plot_no.toUpperCase() === base.plot_no.trim().toUpperCase()
          ) ?? (await this.findPlot(base.colony_code, base.plot_no))
        : null;

    const availablePlots = allColonyPlots.filter((p) => p.status === 'VACANT');

    return {
      ...base,
      allotment_id: base.allotment_id || rawId,
      created_at: createdAt,
      deed_reg_no: base.deed_reg_no ?? null,
      deed_reg_date: base.deed_reg_date ?? null,
      remarks,
      paf_family: pafFamily,
      colony,
      plot: currentPlot,
      available_plots: availablePlots,
    };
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
          status: 'PENDING_APPROVAL',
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
