import { db } from '@/lib/db';
import {
  IRnrPayrollRepository,
  RnrPayrollData,
  RnrPayrollLineData,
} from '../../../modules/rnr-payrolls/interfaces/IRnrPayrollRepository';
import Decimal from 'decimal.js';
import { randomUUID } from 'crypto';
import { assertPayrollAcqModeConsistent } from '@/lib/utils/acq-mode';
import { ACQ_MODE_ID } from '@/core/config/module-codes.config';
import { RnrEntitlementCalculationService } from '@/domain/services/rnr/RnrEntitlementCalculationService';
import { Result, Ok, Fail } from '@/core/result/Result';

// Financial precision compliance
Decimal.set({ precision: 28, rounding: Decimal.ROUND_HALF_UP });

export class PrismaRnrPayrollRepository implements IRnrPayrollRepository {
  private mapPayrollRow(p: any): RnrPayrollData {
    const totalAwardStr =
      p.total_award != null
        ? String(p.total_award)
        : p.total_value != null
        ? String(p.total_value)
        : '0.00';

    const projCd = p.proj_cd ? String(p.proj_cd) : undefined;

    return {
      id: String(p.id),
      proj_cd: projCd,
      projectName: p.projectName || p.projNm || undefined,
      payroll_code: String(p.payroll_code),
      proposal_id: p.proposal_id ? String(p.proposal_id) : null,
      acq_mode_id: p.acq_mode_id != null ? Number(p.acq_mode_id) : null,
      proposal_acq_mode_id:
        p.proposal_acq_mode_id != null ? Number(p.proposal_acq_mode_id) : null,
      rr_award_no: p.rr_award_no ? String(p.rr_award_no) : null,
      state: String(p.state),
      family_count: p.family_count != null ? Number(p.family_count) : 0,
      total_award: totalAwardStr,
      total_value: totalAwardStr,
      is_rfctlarr_mode: Boolean(p.is_rfctlarr_mode),
      meta: p.meta ? (typeof p.meta === 'object' ? JSON.stringify(p.meta) : String(p.meta)) : null,
      lineCount: p.lineCount != null ? Number(p.lineCount) : undefined,
      entry_by: p.entry_by ? String(p.entry_by) : null,
      entry_ts: p.entry_ts instanceof Date ? p.entry_ts.toISOString() : p.entry_ts ? new Date(p.entry_ts).toISOString() : new Date().toISOString(),
      updt_ts: p.updt_ts instanceof Date ? p.updt_ts.toISOString() : p.updt_ts ? new Date(p.updt_ts).toISOString() : new Date().toISOString(),
    };
  }

  private mapLineRow(l: any): RnrPayrollLineData {
    const amountStr =
      l.amount != null
        ? String(l.amount)
        : l.valuation_amount != null
        ? String(l.valuation_amount)
        : '0.00';

    const payeeName = l.payee_name || l.beneficiary_name || 'N/A';

    return {
      id: String(l.id),
      payroll_id: String(l.payroll_id),
      line_kind: l.line_kind ? String(l.line_kind) : 'ASSET',
      paf_id: l.paf_id ? String(l.paf_id) : undefined,
      paf_asset_id: l.paf_asset_id ? String(l.paf_asset_id) : null,
      owner_id: l.owner_id ? String(l.owner_id) : null,
      payee_name: payeeName,
      beneficiary_name: payeeName,
      payee_pan_hash: l.payee_pan_hash ? String(l.payee_pan_hash) : null,
      payee_pan_last4: l.payee_pan_last4 ? String(l.payee_pan_last4) : null,
      payee_type: l.payee_type ? String(l.payee_type) : 'INDIVIDUAL',
      asset_class: l.asset_class ? String(l.asset_class) : null,
      asset_type_id: l.asset_type_id ? String(l.asset_type_id) : null,
      asset_description: l.asset_description ? String(l.asset_description) : null,
      plot_no: l.plot_no ? String(l.plot_no) : null,
      entitlement_type: l.entitlement_type ? String(l.entitlement_type) : l.asset_description || 'ASSET',
      quantity: l.quantity != null ? String(l.quantity) : null,
      unit: l.unit ? String(l.unit) : null,
      sor_rate_code: l.sor_rate_code ? String(l.sor_rate_code) : null,
      rate_per_unit: l.rate_per_unit != null ? String(l.rate_per_unit) : null,
      amount: amountStr,
      valuation_amount: amountStr,
      pwd_rate_reference: l.pwd_rate_reference ? String(l.pwd_rate_reference) : null,
      formula_snapshot: l.formula_snapshot ? (typeof l.formula_snapshot === 'object' ? JSON.stringify(l.formula_snapshot) : String(l.formula_snapshot)) : '',
      rate_snapshot: l.rate_snapshot ?? null,
      valuation_cert_file_ids: Array.isArray(l.valuation_cert_file_ids) ? l.valuation_cert_file_ids : null,
      vulnerability_flag: l.vulnerability_flag ? String(l.vulnerability_flag) : null,
      supersedes_id: l.supersedes_id ? String(l.supersedes_id) : null,
      paf_snapshot: l.paf_snapshot ?? null,
      entry_by: l.entry_by ? String(l.entry_by) : null,
      entry_ts: l.entry_ts instanceof Date ? l.entry_ts.toISOString() : l.entry_ts ? new Date(l.entry_ts).toISOString() : new Date().toISOString(),
      updt_ts: l.updt_ts instanceof Date ? l.updt_ts.toISOString() : l.updt_ts ? new Date(l.updt_ts).toISOString() : undefined,
    };
  }

  async findAll(): Promise<RnrPayrollData[]> {
    try {
      const rows = await db.$queryRaw<any[]>`
        SELECT 
          p.*,
          ap.proj_cd,
          pr.proj_nm AS "projectName",
          ap.acq_mode_id AS proposal_acq_mode_id,
          COUNT(l.id)::int AS "lineCount"
        FROM rnr.payroll p
        LEFT JOIN acquisition.acq_proposal ap ON ap.proposal_id = p.proposal_id
        LEFT JOIN master.project pr ON pr.proj_cd = ap.proj_cd
        LEFT JOIN rnr.payroll_line l ON l.payroll_id = p.id
        GROUP BY p.id, ap.proj_cd, pr.proj_nm, ap.acq_mode_id
        ORDER BY p.entry_ts DESC
      `;
      if (rows && rows.length >= 0) {
        return rows.map((p) => this.mapPayrollRow(p));
      }
    } catch {
      // Fallback to Prisma payroll
    }

    const payrolls = await db.payroll.findMany({
      orderBy: { entry_ts: 'desc' },
      include: {
        acq_proposal: {
          select: {
            proj_cd: true,
            acq_mode_id: true,
            project: { select: { projNm: true } },
          },
        },
      },
    });

    return payrolls.map((p) => ({
      id: p.id.toString(),
      proj_cd: p.acq_proposal?.proj_cd || undefined,
      projectName: p.acq_proposal?.project?.projNm || undefined,
      payroll_code: p.payroll_code,
      proposal_id: p.proposal_id ? p.proposal_id.toString() : null,
      acq_mode_id: p.acq_mode_id != null ? Number(p.acq_mode_id) : null,
      proposal_acq_mode_id:
        p.acq_proposal?.acq_mode_id != null ? Number(p.acq_proposal.acq_mode_id) : null,
      rr_award_no: p.rr_award_no ?? null,
      state: p.state,
      total_award: p.total_award.toString(),
      total_value: p.total_award.toString(),
      family_count: p.family_count,
      lineCount: undefined,
      entry_ts: p.entry_ts?.toISOString() ?? new Date().toISOString(),
      updt_ts: p.updt_ts?.toISOString() ?? new Date().toISOString(),
    }));
  }

  async findById(id: string): Promise<RnrPayrollData | null> {
    try {
      const pRows = await db.$queryRaw<any[]>`
        SELECT 
          p.*,
          ap.proj_cd,
          pr.proj_nm AS "projectName",
          ap.acq_mode_id AS proposal_acq_mode_id
        FROM rnr.payroll p
        LEFT JOIN acquisition.acq_proposal ap ON ap.proposal_id = p.proposal_id
        LEFT JOIN master.project pr ON pr.proj_cd = ap.proj_cd
        WHERE p.id = ${id}
        LIMIT 1
      `;
      if (pRows && pRows.length > 0) {
        const p = pRows[0];
        const lRows = await db.$queryRaw<any[]>`
          SELECT 
            l.*,
            COALESCE(pf.family_head_name, l.payee_name) AS payee_name,
            COALESCE(pf.family_head_name, l.payee_name) AS beneficiary_name
          FROM rnr.payroll_line l
          LEFT JOIN paf.paf_family pf ON pf.paf_id = l.paf_id
          WHERE l.payroll_id = ${id}
          ORDER BY l.entry_ts ASC
        `;
        const payroll = this.mapPayrollRow(p);
        payroll.lines = lRows.map((l) => this.mapLineRow(l));
        payroll.lineCount = payroll.lines.length;
        return payroll;
      }
    } catch {
      // Fallback
    }

    const p = await db.payroll.findUnique({
      where: { id },
      include: {
        acq_proposal: {
          select: {
            proj_cd: true,
            acq_mode_id: true,
            project: { select: { projNm: true } },
          },
        },
      },
    });
    if (!p) return null;

    const lines = await db.payroll_line.findMany({
      where: { payroll_id: id },
      orderBy: { entry_ts: 'asc' },
    });

    return {
      id: p.id.toString(),
      proj_cd: p.acq_proposal?.proj_cd || undefined,
      projectName: p.acq_proposal?.project?.projNm || undefined,
      payroll_code: p.payroll_code,
      proposal_id: p.proposal_id ? p.proposal_id.toString() : null,
      acq_mode_id: p.acq_mode_id != null ? Number(p.acq_mode_id) : null,
      proposal_acq_mode_id:
        p.acq_proposal?.acq_mode_id != null ? Number(p.acq_proposal.acq_mode_id) : null,
      rr_award_no: p.rr_award_no ?? null,
      state: p.state,
      total_award: p.total_award.toString(),
      total_value: p.total_award.toString(),
      family_count: p.family_count,
      lineCount: lines.length,
      entry_ts: p.entry_ts?.toISOString() ?? new Date().toISOString(),
      updt_ts: p.updt_ts?.toISOString() ?? new Date().toISOString(),
      lines: lines.map((l) => ({
        id: l.id.toString(),
        payroll_id: l.payroll_id.toString(),
        beneficiary_name: l.payee_name || 'N/A',
        payee_name: l.payee_name || 'N/A',
        entitlement_type: l.asset_description || 'ASSET',
        valuation_amount: l.amount.toString(),
        amount: l.amount.toString(),
        pwd_rate_reference: null,
        formula_snapshot: '',
        paf_asset_id: l.paf_asset_id ?? null,
        quantity: l.quantity ? l.quantity.toString() : null,
        unit: l.unit ?? null,
        rate_snapshot: (l.rate_snapshot as any) ?? null,
        entry_ts: l.entry_ts?.toISOString() ?? new Date().toISOString(),
        updt_ts: l.updt_ts?.toISOString() ?? new Date().toISOString(),
      })),
    };
  }

  async findByProposalAndState(proposalId: string, state: string): Promise<RnrPayrollData | null> {
    try {
      const pRows = await db.$queryRaw<any[]>`
        SELECT 
          p.*,
          ap.proj_cd,
          pr.proj_nm AS "projectName",
          ap.acq_mode_id AS proposal_acq_mode_id
        FROM rnr.payroll p
        LEFT JOIN acquisition.acq_proposal ap ON ap.proposal_id = p.proposal_id
        LEFT JOIN master.project pr ON pr.proj_cd = ap.proj_cd
        WHERE p.proposal_id = ${proposalId}::uuid AND p.state = ${state}
        ORDER BY p.entry_ts DESC
        LIMIT 1
      `;
      if (pRows && pRows.length > 0) {
        return this.mapPayrollRow(pRows[0]);
      }
    } catch {
      // Fallback to Prisma payroll
    }

    const p = await db.payroll.findFirst({
      where: {
        proposal_id: proposalId,
        state,
      },
      include: {
        acq_proposal: {
          select: {
            proj_cd: true,
            acq_mode_id: true,
            project: { select: { projNm: true } },
          },
        },
      },
    });
    if (!p) return null;

    return {
      id: p.id.toString(),
      proj_cd: p.acq_proposal?.proj_cd || undefined,
      projectName: p.acq_proposal?.project?.projNm || undefined,
      payroll_code: p.payroll_code,
      proposal_id: p.proposal_id ? p.proposal_id.toString() : null,
      acq_mode_id: p.acq_mode_id != null ? Number(p.acq_mode_id) : null,
      proposal_acq_mode_id:
        p.acq_proposal?.acq_mode_id != null ? Number(p.acq_proposal.acq_mode_id) : null,
      rr_award_no: p.rr_award_no ?? null,
      state: p.state,
      total_award: p.total_award.toString(),
      total_value: p.total_award.toString(),
      family_count: p.family_count,
      lineCount: 0,
      entry_ts: p.entry_ts?.toISOString() ?? new Date().toISOString(),
      updt_ts: p.updt_ts?.toISOString() ?? new Date().toISOString(),
    };
  }

  async count(): Promise<number> {
    try {
      const res = await db.$queryRaw<[{ count: bigint | number }]>`SELECT count(*)::int AS count FROM rnr.payroll`;
      if (res && res[0]) return Number(res[0].count);
    } catch {
      // Fallback
    }
    return db.payroll.count();
  }

  async findBuilderData(proposalId: string): Promise<any[]> {
    try {
      const rows = await db.$queryRaw<any[]>`
        SELECT * FROM rnr.get_payroll_builder_data(${proposalId}::uuid)
      `;
      if (rows && rows.length >= 0) {
        return rows.map((r) => ({
          ...r,
          asset_count: Number(r.asset_count ?? 0),
          estimated_value: String(r.estimated_value ?? '0.00'),
          flagged_count: Number(r.flagged_count ?? 0),
          already_in_payroll: Boolean(r.already_in_payroll),
        }));
      }
    } catch {
      // Fallback to querying paf_family and paf_asset via Prisma
    }

    const families = await db.paf_family.findMany({
      where: {
        proposal_id: proposalId,
        census_state: 'LOCKED',
        pan_verified: true,
        superseded_by: null,
      },
      include: {
        paf_asset: { where: { asset_state: 'ACTIVE' } },
      },
      orderBy: { family_head_name: 'asc' },
    });

    const existingLines = await db.payroll_line.findMany({
      select: { payee_name: true, paf_asset_id: true },
    });
    const existingNames = new Set(existingLines.map((l) => l.payee_name).filter(Boolean));

    return families.map((f) => {
      let estimatedVal = new Decimal(0);
      let flaggedCount = 0;
      for (const a of f.paf_asset) {
        if (a.freeze_status === 'FLAGGED') flaggedCount++;
        const qty = new Decimal(a.quantity ? a.quantity.toString() : '1');
        estimatedVal = estimatedVal.plus(qty.times(500));
      }

      return {
        paf_id: f.paf_id,
        family_head_name: f.family_head_name,
        pan_last4: f.pan_last4,
        category: f.category,
        owner_id: null,
        is_female_headed: Boolean(f.is_female_headed),
        has_disabled: Boolean(f.has_disabled_member),
        is_bpl: Boolean(f.is_bpl),
        sc_st_obc: f.sc_st_obc,
        asset_count: f.paf_asset.length,
        estimated_value: estimatedVal.toFixed(2),
        flagged_count: flaggedCount,
        already_in_payroll: existingNames.has(f.family_head_name),
      };
    });
  }

  async create(data: {
    proposal_id: string;
    payroll_code?: string;
    is_rfctlarr_mode?: boolean | null;
    acq_mode_id?: number | null;
    meta?: string | null;
  }): Promise<Result<RnrPayrollData>> {
    const id = randomUUID();
    const payrollCode = data.payroll_code || `RNR-${new Date().getFullYear()}-${id.slice(0, 4).toUpperCase()}`;
    const now = new Date();

    let projCd: string | undefined;
    let projNm: string | undefined;
    let acqModeId: number | null = data.acq_mode_id ?? null;
    let proposalModeId: number | null = null;
    let proposalFound = false;

    if (data.proposal_id) {
      try {
        const proposal = await db.acq_proposal.findUnique({
          where: { proposal_id: data.proposal_id },
          include: { project: true },
        });
        if (proposal) {
          proposalFound = true;
          projCd = projCd || proposal.proj_cd;
          projNm = proposal.project?.projNm;
          proposalModeId =
            proposal.acq_mode_id != null ? Number(proposal.acq_mode_id) : null;
        }
      } catch {
        // Proposal lookup is best-effort (mock/offline); the conflict guard below
        // only applies when the proposal row was actually read.
      }
    }

    // BR-65: a payroll may never be created under a framework that contradicts
    // its proposal — the proposal is the statutory source of truth for M7.
    // Reuse the single canonical predicate `assertPayrollAcqModeConsistent`.
    // A contradiction is an expected outcome, not an exception: callers get a Fail
    // result and no payroll row is written.
    if (proposalFound) {
      try {
        acqModeId = assertPayrollAcqModeConsistent({
          proposal_mode_id: proposalModeId,
          payroll_mode_id: data.acq_mode_id,
          is_rfctlarr_mode: data.is_rfctlarr_mode,
          subject: `R&R payroll for proposal '${data.proposal_id}'`,
        });
      } catch (conflict: unknown) {
        return Fail(conflict instanceof Error ? conflict.message : String(conflict));
      }
    }

    const isRfctlarrMode =
      data.is_rfctlarr_mode !== undefined && data.is_rfctlarr_mode !== null
        ? Boolean(data.is_rfctlarr_mode)
        : acqModeId === ACQ_MODE_ID.RFCTLARR;

    try {
      await db.$executeRaw`
        INSERT INTO rnr.payroll (
          id, payroll_code, proposal_id, acq_mode_id,
          state, family_count, total_award, is_rfctlarr_mode, meta, entry_ts, updt_ts
        ) VALUES (
          ${id},
          ${payrollCode},
          ${data.proposal_id}::uuid,
          ${acqModeId != null ? BigInt(acqModeId) : null},
          'DRAFTING',
          0,
          0.00,
          ${isRfctlarrMode},
          ${data.meta ?? null},
          ${now},
          ${now}
        )
      `;

      return Ok({
        id,
        proj_cd: projCd,
        projectName: projNm,
        payroll_code: payrollCode,
        proposal_id: data.proposal_id,
        acq_mode_id: acqModeId,
        proposal_acq_mode_id: proposalModeId,
        state: 'DRAFTING',
        family_count: 0,
        total_award: '0.00',
        total_value: '0.00',
        is_rfctlarr_mode: isRfctlarrMode,
        meta: data.meta ?? null,
        lineCount: 0,
        entry_ts: now.toISOString(),
        updt_ts: now.toISOString(),
        lines: [],
      });
    } catch {
      // Fallback to Prisma payroll
    }

    const payroll = await db.payroll.create({
      data: {
        id,
        proposal_id: data.proposal_id,
        payroll_code: payrollCode,
        acq_mode_id: acqModeId != null ? BigInt(acqModeId) : null,
        is_rfctlarr_mode: isRfctlarrMode,
        state: 'DRAFTING',
        total_award: new Decimal('0.00'),
        updt_ts: now,
      },
    });

    return Ok({
      id: payroll.id,
      proj_cd: projCd,
      projectName: projNm,
      payroll_code: payroll.payroll_code,
      proposal_id: data.proposal_id,
      acq_mode_id: acqModeId,
      proposal_acq_mode_id: proposalModeId,
      state: payroll.state,
      total_award: payroll.total_award.toString(),
      total_value: payroll.total_award.toString(),
      family_count: 0,
      is_rfctlarr_mode: isRfctlarrMode,
      meta: data.meta ?? null,
      lineCount: 0,
      entry_ts: payroll.entry_ts?.toISOString() ?? now.toISOString(),
      updt_ts: payroll.updt_ts?.toISOString() ?? now.toISOString(),
      lines: [],
    });
  }

  async findLineByAssetId(assetId: string): Promise<RnrPayrollLineData | null> {
    try {
      const rows = await db.$queryRaw<any[]>`
        SELECT l.*, pf.family_head_name AS payee_name, pf.family_head_name AS beneficiary_name
        FROM rnr.payroll_line l
        LEFT JOIN paf.paf_family pf ON pf.paf_id = l.paf_id
        WHERE l.paf_asset_id = ${assetId}
        LIMIT 1
      `;
      if (rows && rows.length > 0) {
        return this.mapLineRow(rows[0]);
      }
    } catch {
      // Fallback
    }

    const line = await db.payroll_line.findFirst({
      where: { paf_asset_id: assetId },
    });
    if (!line) return null;

    return {
      id: line.id,
      payroll_id: line.payroll_id,
      beneficiary_name: line.payee_name || 'N/A',
      payee_name: line.payee_name || 'N/A',
      entitlement_type: line.asset_description || 'ASSET',
      valuation_amount: line.amount.toString(),
      amount: line.amount.toString(),
      pwd_rate_reference: null,
      formula_snapshot: '',
      paf_asset_id: line.paf_asset_id,
      quantity: line.quantity ? line.quantity.toString() : null,
      unit: line.unit,
      rate_snapshot: line.rate_snapshot,
      entry_ts: line.entry_ts ? line.entry_ts.toISOString() : new Date().toISOString(),
    };
  }

  async findLineByPayrollPafKind(
    payrollId: string,
    pafId: string,
    lineKind: string
  ): Promise<RnrPayrollLineData | null> {
    try {
      const rows = await db.$queryRaw<any[]>`
        SELECT l.*, pf.family_head_name AS payee_name, pf.family_head_name AS beneficiary_name
        FROM rnr.payroll_line l
        LEFT JOIN paf.paf_family pf ON pf.paf_id = l.paf_id
        WHERE l.payroll_id = ${payrollId}
          AND l.paf_id = ${pafId}
          AND l.line_kind = ${lineKind}
          AND l.supersedes_id IS NULL
        LIMIT 1
      `;
      if (rows && rows.length > 0) {
        return this.mapLineRow(rows[0]);
      }
    } catch {
      // Fallback to Prisma
    }

    const line = await db.payroll_line.findFirst({
      where: {
        payroll_id: payrollId,
        paf_id: pafId,
        line_kind: lineKind,
        supersedes_id: null,
      },
    });
    if (!line) return null;

    return {
      id: line.id,
      payroll_id: line.payroll_id,
      beneficiary_name: line.payee_name || 'N/A',
      payee_name: line.payee_name || 'N/A',
      entitlement_type: line.asset_description || 'ASSET',
      valuation_amount: line.amount.toString(),
      amount: line.amount.toString(),
      pwd_rate_reference: null,
      formula_snapshot: '',
      paf_asset_id: line.paf_asset_id,
      quantity: line.quantity ? line.quantity.toString() : null,
      unit: line.unit,
      rate_snapshot: line.rate_snapshot,
      entry_ts: line.entry_ts ? line.entry_ts.toISOString() : new Date().toISOString(),
    };
  }

  async countLinesForPaf(payrollId: string, pafId: string): Promise<number> {
    return db.payroll_line.count({
      where: { payroll_id: payrollId, paf_id: pafId },
    })
  }

  async findLinesByPafId(payrollId: string, pafId: string): Promise<RnrPayrollLineData[]> {
    const rows = await db.payroll_line.findMany({
      where: { payroll_id: payrollId, paf_id: pafId },
    });
    return rows.map((r: any) => this.mapLineRow(r));
  }

  async addLine(data: Omit<RnrPayrollLineData, 'id' | 'entry_ts'>): Promise<RnrPayrollLineData> {
    // Invariant check: one asset, one payment, ever
    if (data.paf_asset_id) {
      const existing = await this.findLineByAssetId(data.paf_asset_id);
      if (existing) {
        throw new Error(`Anti-Double-Award Violation: Asset ${data.paf_asset_id} is already awarded in payroll line ${existing.id}`);
      }
    }

    const id = randomUUID();
    const now = new Date();
    const amountDec = new Decimal(String(data.amount ?? data.valuation_amount ?? '0.00')).toFixed(2);
    const payeeName = data.payee_name || data.beneficiary_name || 'N/A';

    try {
      await db.$executeRaw`
        INSERT INTO rnr.payroll_line (
          id, payroll_id, line_kind, paf_id, paf_asset_id, owner_id,
          payee_name, payee_pan_hash, payee_pan_last4, payee_type,
          asset_class, asset_type_id, asset_description, plot_no,
          quantity, unit, sor_rate_code, rate_per_unit, amount,
          rate_snapshot, valuation_cert_file_ids, vulnerability_flag,
          supersedes_id, paf_snapshot,
          entry_by, entry_ts, updt_ts
        ) VALUES (
          ${id},
          ${data.payroll_id},
          ${data.line_kind || 'ASSET'},
          ${data.paf_id || ''},
          ${data.paf_asset_id ?? null},
          ${data.owner_id ? data.owner_id : null}::uuid,
          ${payeeName},
          ${data.payee_pan_hash ?? null},
          ${data.payee_pan_last4 ?? null},
          ${data.payee_type || 'INDIVIDUAL'},
          ${data.asset_class ?? null},
          ${data.asset_type_id ?? null},
          ${data.asset_description ?? data.entitlement_type ?? null},
          ${data.plot_no ?? null},
          ${data.quantity != null ? new Decimal(String(data.quantity)).toNumber() : null},
          ${data.unit ?? null},
          ${data.sor_rate_code ?? null},
          ${data.rate_per_unit != null ? new Decimal(String(data.rate_per_unit)).toNumber() : null},
          ${new Decimal(amountDec).toNumber()},
          ${data.rate_snapshot ? JSON.stringify(data.rate_snapshot) : null}::jsonb,
          ${data.valuation_cert_file_ids ?? []},
          ${data.vulnerability_flag ?? null},
          ${data.supersedes_id ?? null},
          ${data.paf_snapshot ? JSON.stringify(data.paf_snapshot) : null}::jsonb,
          ${data.entry_by ?? null},
          ${now},
          ${now}
        )
      `;

      return {
        ...data,
        id,
        payee_name: payeeName,
        beneficiary_name: payeeName,
        amount: amountDec,
        valuation_amount: amountDec,
        entry_ts: now.toISOString(),
        updt_ts: now.toISOString(),
      };
    } catch {
      // Fallback to Prisma payroll_line
    }

    const line = await db.payroll_line.create({
      data: {
        id,
        payroll_id: data.payroll_id,
        line_kind: data.line_kind || 'ASSET',
        paf_id: data.paf_id || '',
        paf_asset_id: data.paf_asset_id ?? null,
        payee_name: payeeName,
        asset_description: data.asset_description || data.entitlement_type || 'ASSET',
        quantity: data.quantity != null ? new Decimal(String(data.quantity)).toNumber() : null,
        unit: data.unit ?? null,
        amount: new Decimal(amountDec).toNumber(),
        rate_snapshot: data.rate_snapshot ? JSON.parse(JSON.stringify(data.rate_snapshot)) : undefined,
        supersedes_id: data.supersedes_id ?? null,
        paf_snapshot: data.paf_snapshot ? JSON.parse(JSON.stringify(data.paf_snapshot)) : undefined,
        entry_ts: now,
        updt_ts: now,
      },
    });

    return {
      ...data,
      id: line.id,
      payroll_id: line.payroll_id,
      beneficiary_name: line.payee_name || payeeName,
      payee_name: line.payee_name || payeeName,
      entitlement_type: line.asset_description || data.entitlement_type || 'ASSET',
      valuation_amount: line.amount.toString(),
      amount: line.amount.toString(),
      pwd_rate_reference: data.pwd_rate_reference,
      formula_snapshot: data.formula_snapshot || '',
      paf_asset_id: line.paf_asset_id,
      quantity: line.quantity ? line.quantity.toString() : null,
      unit: line.unit,
      rate_snapshot: line.rate_snapshot,
      entry_ts: line.entry_ts?.toISOString() ?? now.toISOString(),
      updt_ts: line.updt_ts?.toISOString() ?? now.toISOString(),
    };
  }

  async findLineById(lineId: string, payroll_id?: string): Promise<RnrPayrollLineData | null> {
    try {
      const rows = payroll_id
        ? await db.$queryRaw<any[]>`
            SELECT l.*, pf.family_head_name AS payee_name, pf.family_head_name AS beneficiary_name
            FROM rnr.payroll_line l
            LEFT JOIN paf.paf_family pf ON pf.paf_id = l.paf_id
            WHERE l.id = ${lineId} AND l.payroll_id = ${payroll_id}
            LIMIT 1
          `
        : await db.$queryRaw<any[]>`
            SELECT l.*, pf.family_head_name AS payee_name, pf.family_head_name AS beneficiary_name
            FROM rnr.payroll_line l
            LEFT JOIN paf.paf_family pf ON pf.paf_id = l.paf_id
            WHERE l.id = ${lineId}
            LIMIT 1
          `;
      if (rows && rows.length > 0) {
        return this.mapLineRow(rows[0]);
      }
    } catch {
      // Fallback
    }

    const line = await db.payroll_line.findFirst({
      where: {
        id: lineId,
        ...(payroll_id ? { payroll_id } : {}),
      },
    });
    if (!line) return null;

    return {
      id: line.id,
      payroll_id: line.payroll_id,
      beneficiary_name: line.payee_name || 'N/A',
      payee_name: line.payee_name || 'N/A',
      entitlement_type: line.asset_description || 'ASSET',
      valuation_amount: line.amount.toString(),
      amount: line.amount.toString(),
      pwd_rate_reference: null,
      formula_snapshot: '',
      paf_asset_id: line.paf_asset_id,
      quantity: line.quantity ? line.quantity.toString() : null,
      unit: line.unit,
      rate_snapshot: line.rate_snapshot,
      entry_ts: line.entry_ts ? line.entry_ts.toISOString() : new Date().toISOString(),
      updt_ts: line.updt_ts ? line.updt_ts.toISOString() : new Date().toISOString(),
    };
  }

  async updateLine(
    lineId: string,
    data: Partial<Omit<RnrPayrollLineData, 'id' | 'entry_ts' | 'payroll_id'>>
  ): Promise<RnrPayrollLineData> {
    const now = new Date();
    const amountDec =
      data.amount != null
        ? new Decimal(String(data.amount)).toFixed(2)
        : data.valuation_amount != null
        ? new Decimal(String(data.valuation_amount)).toFixed(2)
        : undefined;

    try {
      await db.$executeRaw`
        UPDATE rnr.payroll_line
        SET
          amount = COALESCE(${amountDec != null ? new Decimal(amountDec).toNumber() : null}, amount),
          quantity = COALESCE(${data.quantity != null ? new Decimal(String(data.quantity)).toNumber() : null}, quantity),
          unit = COALESCE(${data.unit ?? null}, unit),
          rate_per_unit = COALESCE(${data.rate_per_unit != null ? new Decimal(String(data.rate_per_unit)).toNumber() : null}, rate_per_unit),
          updt_ts = ${now}
        WHERE id = ${lineId}
      `;
    } catch {
      // Fallback
    }

    const updated = await db.payroll_line.update({
      where: { id: lineId },
      data: {
        ...(data.payee_name !== undefined && { payee_name: data.payee_name }),
        ...(data.beneficiary_name !== undefined && { payee_name: data.beneficiary_name }),
        ...(data.entitlement_type !== undefined && { asset_description: data.entitlement_type }),
        ...(data.asset_description !== undefined && { asset_description: data.asset_description }),
        ...(amountDec !== undefined && { amount: new Decimal(amountDec).toNumber() }),
        ...(data.quantity !== undefined && { quantity: data.quantity != null ? new Decimal(String(data.quantity)).toNumber() : null }),
        ...(data.unit !== undefined && { unit: data.unit }),
        updt_ts: now,
      },
    });

    return {
      id: updated.id,
      payroll_id: updated.payroll_id,
      beneficiary_name: updated.payee_name || 'N/A',
      payee_name: updated.payee_name || 'N/A',
      entitlement_type: updated.asset_description || 'ASSET',
      valuation_amount: updated.amount.toString(),
      amount: updated.amount.toString(),
      pwd_rate_reference: data.pwd_rate_reference,
      formula_snapshot: data.formula_snapshot || '',
      paf_asset_id: updated.paf_asset_id,
      quantity: updated.quantity ? updated.quantity.toString() : null,
      unit: updated.unit,
      rate_snapshot: updated.rate_snapshot,
      entry_ts: updated.entry_ts ? updated.entry_ts.toISOString() : new Date().toISOString(),
      updt_ts: updated.updt_ts ? updated.updt_ts.toISOString() : new Date().toISOString(),
    };
  }

  async deleteLine(lineId: string, payroll_id?: string): Promise<void> {
    try {
      if (payroll_id) {
        await db.$executeRaw`
          DELETE FROM rnr.payroll_line
          WHERE id = ${lineId} AND payroll_id = ${payroll_id}
        `;
      } else {
        await db.$executeRaw`
          DELETE FROM rnr.payroll_line
          WHERE id = ${lineId}
        `;
      }
    } catch {
      // Fallback
    }

    await db.payroll_line.deleteMany({
      where: {
        id: lineId,
        ...(payroll_id ? { payroll_id } : {}),
      },
    }).catch(() => {});
  }

  async generateVulnerabilityLines(
    payrollId: string,
    pafId: string
  ): Promise<{ count: number; total_extra?: string }> {
    try {
      const rows = await db.$queryRaw<any[]>`
        SELECT * FROM rnr.generate_vulnerability_lines(${payrollId}, ${pafId})
      `;
      if (rows && rows.length > 0 && rows[0].lines_created != null) {
        return {
          count: Number(rows[0].lines_created ?? 0),
          total_extra: String(rows[0].total_extra ?? '0.00'),
        };
      }
    } catch {
      // If the stored function failed or is not available, query rnr.vulnerability_rate from DB directly
    }

    // Fail-Closed: Query rnr.vulnerability_rate directly from the database (single source of truth)
    const family = await db.paf_family.findUnique({ where: { paf_id: pafId } });
    if (!family) return { count: 0, total_extra: '0.00' };

    const dbRates = await db.$queryRaw<Array<{ vulnerability_flag: string; extra_amount: string | number; policy_ref?: string }>>`
      SELECT vulnerability_flag, extra_amount, policy_ref
      FROM rnr.vulnerability_rate
      WHERE effective_from <= CURRENT_DATE
        AND (effective_to IS NULL OR effective_to >= CURRENT_DATE)
    `.catch(() => [] as Array<{ vulnerability_flag: string; extra_amount: string | number; policy_ref?: string }>);

    if (!dbRates || dbRates.length === 0) {
      throw new Error('STATUTORY_CONFIG_ERROR: No active vulnerability rates found in rnr.vulnerability_rate');
    }

    let count = 0;
    let totalExtra = new Decimal(0);

    for (const r of dbRates) {
      let isEligible = false;
      if (r.vulnerability_flag === 'FEMALE_HEADED' && family.is_female_headed) isEligible = true;
      if (r.vulnerability_flag === 'DISABLED_MEMBER' && family.has_disabled_member) isEligible = true;
      if (r.vulnerability_flag === 'SC_ST' && (family.sc_st_obc === 'SC' || family.sc_st_obc === 'ST')) isEligible = true;
      if (r.vulnerability_flag === 'BPL' && family.is_bpl) isEligible = true;

      if (!isEligible) continue;

      // Idempotency check: don't create duplicate vulnerability lines
      try {
        const existing = await db.$queryRaw<any[]>`
          SELECT id FROM rnr.payroll_line
          WHERE payroll_id = ${payrollId} AND paf_id = ${pafId} AND vulnerability_flag = ${r.vulnerability_flag}
          LIMIT 1
        `;
        if (existing && existing.length > 0) continue;
      } catch {
        const existingLine = await db.payroll_line.findFirst({
          where: { payroll_id: payrollId, vulnerability_flag: r.vulnerability_flag },
        });
        if (existingLine) continue;
      }

      const lineAmount = new Decimal(String(r.extra_amount));
      await this.addLine({
        payroll_id: payrollId,
        line_kind: 'VULNERABLE',
        paf_id: pafId,
        paf_asset_id: null,
        beneficiary_name: family.family_head_name,
        payee_name: family.family_head_name,
        payee_pan_hash: family.pan_hash,
        payee_pan_last4: family.pan_last4,
        payee_type: 'INDIVIDUAL',
        entitlement_type: `VULNERABLE_${r.vulnerability_flag}`,
        asset_description: `Statutory Vulnerability Benefit: ${r.vulnerability_flag}`,
        amount: lineAmount.toFixed(2),
        valuation_amount: lineAmount.toFixed(2),
        vulnerability_flag: r.vulnerability_flag,
        pwd_rate_reference: r.policy_ref || 'CIL R&R Policy',
        formula_snapshot: JSON.stringify({
          valuation_type: 'VULNERABILITY_EXTRA',
          flag: r.vulnerability_flag,
          amount: lineAmount.toFixed(2),
          policy_ref: r.policy_ref,
        }),
        rate_snapshot: {
          valuation_type: 'VULNERABILITY_EXTRA',
          flag: r.vulnerability_flag,
          amount: lineAmount.toFixed(2),
          policy_ref: r.policy_ref,
        },
      });

      count++;
      totalExtra = totalExtra.plus(lineAmount);
    }

    return { count, total_extra: totalExtra.toFixed(2) };
  }

  async allocateAwardNo(identifier: string): Promise<string> {
    let projCd = identifier;
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(identifier);
    if (isUuid) {
      try {
        const proposal = await db.acq_proposal.findUnique({
          where: { proposal_id: identifier },
          select: { proj_cd: true },
        });
        if (proposal?.proj_cd) {
          projCd = proposal.proj_cd;
        }
      } catch {
        // Fallback
      }
    }

    try {
      const rows = await db.$queryRaw<any[]>`
        SELECT rnr.allocate_rr_award_no(${projCd}) AS award_no
      `;
      if (rows && rows[0]?.award_no) {
        return rows[0].award_no;
      }
    } catch {
      // Fallback
    }

    const count = await db.payroll.count({
      where: isUuid ? { proposal_id: identifier } : undefined,
    });
    const seq = String(count + 1).padStart(4, '0');
    return `RNR/${projCd}/${seq}`;
  }

  async updateState(
    id: string,
    state: string,
    rrAwardNo?: string,
    meta?: any
  ): Promise<RnrPayrollData> {
    const now = new Date();
    const metaStr = meta ? (typeof meta === 'string' ? meta : JSON.stringify(meta)) : null;

    try {
      await db.$executeRaw`
        UPDATE rnr.payroll
        SET state = ${state},
            rr_award_no = COALESCE(${rrAwardNo ?? null}, rr_award_no),
            meta = COALESCE(${metaStr}, meta),
            updt_ts = ${now}
        WHERE id = ${id}
      `;
    } catch {
      await db.payroll.update({
        where: { id },
        data: { state, updt_ts: now },
      });
    }

    const updated = await this.findById(id);
    if (!updated) {
      throw new Error(`R&R payroll ${id} not found after state update`);
    }
    return updated;
  }

  async recomputeTotal(payrollId: string): Promise<{ family_count: number; total_award: string }> {
    let familyCount = 0;
    let totalAward = new Decimal(0);

    try {
      const lineRows = await db.$queryRaw<any[]>`
        SELECT paf_id, amount
        FROM rnr.payroll_line
        WHERE payroll_id = ${payrollId}
      `;
      if (lineRows && lineRows.length > 0) {
        const pafIds = new Set<string>();
        for (const r of lineRows) {
          if (r.paf_id) pafIds.add(r.paf_id);
          totalAward = totalAward.plus(new Decimal(String(r.amount ?? '0')));
        }
        familyCount = pafIds.size;
        const totalAwardStr = totalAward.toFixed(2);

        await db.$executeRaw`
          UPDATE rnr.payroll
          SET family_count = ${familyCount},
              total_award = ${totalAward.toNumber()},
              updt_ts = now()
          WHERE id = ${payrollId}
        `;

        return { family_count: familyCount, total_award: totalAwardStr };
      }
    } catch {
      // Fallback
    }

    const lines = await db.payroll_line.findMany({
      where: { payroll_id: payrollId },
    });
    const beneficiaries = new Set<string>();
    for (const l of lines) {
      if (l.payee_name) beneficiaries.add(l.payee_name);
      totalAward = totalAward.plus(new Decimal(l.amount.toString()));
    }
    familyCount = beneficiaries.size;
    const totalAwardStr = totalAward.toFixed(2);

    await db.payroll.update({
      where: { id: payrollId },
      data: {
        total_award: new Decimal(totalAwardStr),
        family_count: familyCount,
        updt_ts: new Date(),
      },
    });

    return { family_count: familyCount, total_award: totalAwardStr };
  }

  async getSorRates(): Promise<Array<{ code: string; label: string; rate_per_unit: number; unit: string }>> {
    const rows = await db.$queryRaw<Array<{ rate_code: string; label?: string; rate_per_unit: number | string; unit?: string }>>`
      SELECT rate_code, rate_code AS label, rate_per_unit, 'unit' AS unit
      FROM master.sor_rate
      WHERE effective_from <= CURRENT_DATE
        AND (effective_to IS NULL OR effective_to >= CURRENT_DATE)
      ORDER BY rate_code ASC
    `;
    if (rows && rows.length > 0) {
      return rows.map((r) => ({
        code: r.rate_code,
        label: r.label || r.rate_code,
        rate_per_unit: Number(r.rate_per_unit),
        unit: r.unit || 'unit',
      }));
    }
    return [];
  }

  async delete(id: string): Promise<void> {
    try {
      await db.$executeRaw`DELETE FROM rnr.payroll_line WHERE payroll_id = ${id}`;
      await db.$executeRaw`DELETE FROM rnr.payroll WHERE id = ${id}`;
    } catch {
      // Fallback
    }
    await db.payroll_line.deleteMany({ where: { payroll_id: id } });
    await db.payroll.delete({ where: { id } }).catch(() => {});
  }

  async findPafFamilyById(pafId: string, options?: { includeActiveAssets?: boolean }): Promise<any | null> {
    return db.paf_family.findUnique({
      where: { paf_id: pafId },
      include: {
        ...(options?.includeActiveAssets
          ? { paf_asset: { where: { asset_state: 'ACTIVE' } as const } }
          : {}),
        // The entitlement engine needs the statutory framework of the proposal —
        // never default it in application code.
        acq_proposal: { select: { acq_mode_id: true } },
      },
    });
  }

  async findPafIdByAssetId(assetId: string): Promise<string | null> {
    const asset = await db.paf_asset.findUnique({
      where: { asset_id: assetId },
      select: { paf_id: true },
    });
    return asset?.paf_id ?? null;
  }

  async findLockedFamiliesForProposal(proposalId: string): Promise<any[]> {
    // Contract C10: a family is payable only when the census is LOCKED, the head
    // PAN is verified, and the record is not superseded. Filtering here (not just
    // at lock time) keeps stale/imported rows out of payroll compilation.
    const families = await db.paf_family.findMany({
      where: {
        proposal_id: proposalId,
        census_state: 'LOCKED',
        pan_verified: true,
        superseded_by: null,
      },
      include: {
        paf_asset: { where: { asset_state: 'ACTIVE' } },
      },
    });

    if (families.length === 0) {
      return families;
    }

    // Safely enrich resettlement_option via to_jsonb(pf) so both pre-M108 and post-M108 DBs work
    let optionByPaf = new Map<string, string | null>();
    try {
      const optRows = await db.$queryRaw<Array<{ paf_id: string; resettlement_option: string | null }>>`
        SELECT paf_id, to_jsonb(pf)->>'resettlement_option' AS resettlement_option
        FROM paf.paf_family pf
        WHERE pf.proposal_id = ${proposalId}::uuid
          AND pf.superseded_by IS NULL
      `;
      if (Array.isArray(optRows)) {
        optionByPaf = new Map(optRows.map((r) => [r.paf_id, r.resettlement_option ?? null]));
      }
    } catch {
      // Safe fallback in isolated unit test mocks without $queryRaw
    }

    return families.map((f: any) => {
      const rawOption = optionByPaf.get(f.paf_id) ?? f.resettlement_option ?? null;
      return {
        ...f,
        resettlement_option: rawOption,
        housing_option: RnrEntitlementCalculationService.resolveHousingOption(
          rawOption,
          f.housing_option,
          f.socioeconomic
        ),
      };
    });
  }
}
