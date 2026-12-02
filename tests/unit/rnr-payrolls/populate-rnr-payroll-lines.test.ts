import { describe, it, expect, vi, beforeEach } from 'vitest'
import { PopulateRnrPayrollLinesUseCase } from '@/application/use-cases/rnr-payrolls/PopulateRnrPayrollLinesUseCase'
import {
  IRnrPayrollRepository,
  RnrPayrollData,
  RnrPayrollLineData,
} from '@/modules/rnr-payrolls/interfaces/IRnrPayrollRepository'
import { PafFamilyCensusInput } from '@/domain/services/rnr/RnrEntitlementCalculationService'
import Decimal from 'decimal.js'
import { ACQ_MODE_ID } from '@/core/config/module-codes.config'
import { Ok } from '@/core/result/Result'

const materializedMarkers = new Set()

vi.mock('@/lib/db', () => ({
  db: {
    $transaction: vi.fn().mockImplementation(async (fn: any) => {
      return await fn({
        $executeRaw: vi.fn().mockImplementation(async (_sql: any, ...params: any[]) => {
          const payrollId = params[0]
          const pafId = params[1]
          if (payrollId && pafId) {
            const key = `${payrollId}|${pafId}`
            if (materializedMarkers.has(key)) return 0
            materializedMarkers.add(key)
            return 1
          }
          return 1
        }),
      })
    }),
  },
}))

class MockRnrPayrollRepositoryForPopulate implements IRnrPayrollRepository {
  payrolls: Map<string, RnrPayrollData> = new Map();
  lines: Map<string, RnrPayrollLineData> = new Map();
  private lineSeq = 0;

  findAll = vi.fn().mockImplementation(async () => Array.from(this.payrolls.values()));
  findById = vi.fn().mockImplementation(async (id: string) => this.payrolls.get(id) || null);
  count = vi.fn().mockImplementation(async () => this.payrolls.size);
  findBuilderData = vi.fn().mockResolvedValue([]);
  create = vi.fn().mockImplementation(async (data) => {
    const p: RnrPayrollData = {
      id: `p-${Date.now()}`,
      proj_cd: 'PROJ_01',
      payroll_code: data.payroll_code || 'RNR-P-01',
      proposal_id: data.proposal_id,
      state: 'DRAFTING',
      family_count: 0,
      total_award: '0.00',
      total_value: '0.00',
      entry_ts: new Date().toISOString(),
      updt_ts: new Date().toISOString(),
      lines: [],
    };
    this.payrolls.set(p.id, p);
    return Ok(p);
  });
  addLine = vi.fn().mockImplementation(async (data) => {
    const id = `line-${++this.lineSeq}`;
    const line: RnrPayrollLineData = {
      ...data,
      id,
      entry_ts: new Date().toISOString(),
    };
    this.lines.set(id, line);
    const p = this.payrolls.get(data.payroll_id);
    if (p) {
      p.lines = p.lines || [];
      p.lines.push(line);
    }
    return line;
  });
  findLineById = vi.fn().mockImplementation(async (id: string) => this.lines.get(id) || null);
  findLineByAssetId = vi.fn().mockImplementation(async (assetId: string) => {
    for (const l of this.lines.values()) {
      if (l.paf_asset_id === assetId) return l;
    }
    return null;
  });
  updateLine = vi.fn().mockImplementation(async (id: string, data) => {
    const l = this.lines.get(id);
    if (!l) throw new Error('Not found');
    Object.assign(l, data);
    return l;
  });
  findLinesByPafId = vi.fn().mockImplementation(async (payrollId: string, pafId: string) => {
    return Array.from(this.lines.values()).filter(
      (l) => l.payroll_id === payrollId && l.paf_id === pafId
    );
  });
  countLinesForPaf = vi.fn().mockImplementation(async (payrollId: string, pafId: string) => {
    let cnt = 0;
    for (const l of this.lines.values()) {
      if (l.payroll_id === payrollId && l.paf_id === pafId) cnt++;
    }
    return cnt;
  });
  deleteLine = vi.fn().mockImplementation(async (id: string) => {
    this.lines.delete(id);
  });
  generateVulnerabilityLines = vi.fn().mockResolvedValue({ count: 0, total_extra: '0.00' });
  updateState = vi.fn().mockImplementation(async (id: string, state: string) => {
    const p = this.payrolls.get(id);
    if (!p) throw new Error('Not found');
    p.state = state;
    return p;
  });
  allocateAwardNo = vi.fn().mockResolvedValue('RNR/PROJ/0001');
  recomputeTotal = vi.fn().mockImplementation(async (payrollId: string) => {
    const p = this.payrolls.get(payrollId);
    if (!p) return { family_count: 0, total_award: '0.00' };

    const pafIds = new Set<string>();
    let total = new Decimal(0);
    for (const l of this.lines.values()) {
      if (l.payroll_id === payrollId) {
        if (l.paf_id) pafIds.add(l.paf_id);
        total = total.plus(new Decimal(l.amount || '0'));
      }
    }
    p.family_count = pafIds.size;
    p.total_award = total.toFixed(2);
    p.total_value = total.toFixed(2);
    return { family_count: p.family_count, total_award: p.total_award };
  });
  delete = vi.fn().mockResolvedValue(undefined);
}

describe('PopulateRnrPayrollLinesUseCase', () => {
  let repo: MockRnrPayrollRepositoryForPopulate;
  let useCase: PopulateRnrPayrollLinesUseCase;

  const mockFamilies: PafFamilyCensusInput[] = [
    {
      paf_id: 'PAF_DISPLACED_01',
      acq_mode_id: 'CBA',
      family_head_name: 'Doman Mahto',
      pan_hash: 'd6b1d1234567890abcdef1234567890abcdef1234567890abcdef1234567890ab',
      pan_last4: '1234',
      is_urban: false,
      is_female_headed: true, // Vulnerable!
      housing_option: 'CASH_IN_LIEU',
      paf_assets: [
        {
          asset_id: 'AST_HOUSE_01',
          asset_class: 'STRUCTURE',
          asset_type: 'HOMESTEAD',
          description: 'Dwelling house',
        },
        {
          asset_id: 'AST_SHED_01',
          asset_class: 'STRUCTURE',
          asset_type: 'CATTLE_SHED',
          description: 'Cattle shed with 2 oxen',
        },
      ],
    },
    {
      paf_id: 'PAF_AFFECTED_02',
      acq_mode_id: 'CBA',
      family_head_name: 'Budhan Manjhi',
      pan_no: 'ABCDE1234F',
      pan_last4: '1234',
      is_urban: false,
      sc_st_obc: 'ST', // Vulnerable non-displaced
      category: 'LAND_LOSER',
      paf_assets: [
        {
          asset_id: 'AST_LAND_01',
          asset_class: 'LAND',
          asset_type: 'AGRICULTURAL',
        },
      ],
    },
  ];

  beforeEach(() => {
    materializedMarkers.clear()
    repo = new MockRnrPayrollRepositoryForPopulate();
    useCase = new PopulateRnrPayrollLinesUseCase(repo);

    repo.payrolls.set('PAYROLL_DRAFT_01', {
      id: 'PAYROLL_DRAFT_01',
      proj_cd: 'PROJ_01',
      payroll_code: 'RNR-2026-DRAFT',
      // The payroll read joins its proposal's mode (BR-65).
      proposal_acq_mode_id: ACQ_MODE_ID.CBA,
      state: 'DRAFTING',
      family_count: 0,
      total_award: '0.00',
      total_value: '0.00',
      entry_ts: new Date().toISOString(),
      updt_ts: new Date().toISOString(),
    });

    repo.payrolls.set('PAYROLL_SUBMITTED_02', {
      id: 'PAYROLL_SUBMITTED_02',
      proj_cd: 'PROJ_01',
      payroll_code: 'RNR-2026-SUBMITTED',
      state: 'UnitSubmitted',
      family_count: 0,
      total_award: '0.00',
      total_value: '0.00',
      entry_ts: new Date().toISOString(),
      updt_ts: new Date().toISOString(),
    });
  });

  it('fails closed when no acquisition mode can be resolved (BR-65)', async () => {
    const draft = repo.payrolls.get('PAYROLL_DRAFT_01')!;
    repo.payrolls.set('PAYROLL_DRAFT_01', { ...draft, proposal_acq_mode_id: null });

    const result = await useCase.execute({
      payroll_id: 'PAYROLL_DRAFT_01',
      families: mockFamilies,
    });

    expect(result.isSuccess).toBe(false);
    if (result.isSuccess) return;
    expect(result.error).toContain('ACQ_MODE_UNRESOLVED');
    expect(repo.lines.size).toBe(0);
  });

  it('rejects a payroll whose mode contradicts its proposal (BR-65)', async () => {
    const draft = repo.payrolls.get('PAYROLL_DRAFT_01')!;
    repo.payrolls.set('PAYROLL_DRAFT_01', {
      ...draft,
      acq_mode_id: ACQ_MODE_ID.DIRECT_PURCHASE,
    });

    const result = await useCase.execute({
      payroll_id: 'PAYROLL_DRAFT_01',
      families: mockFamilies,
    });

    expect(result.isSuccess).toBe(false);
    if (result.isSuccess) return;
    expect(result.error).toContain('ACQ_MODE_CONFLICT');
    expect(repo.lines.size).toBe(0);
  });

  it('rejects an is_rfctlarr_mode flag on a non-RFCTLARR proposal (BR-65)', async () => {
    const draft = repo.payrolls.get('PAYROLL_DRAFT_01')!;
    repo.payrolls.set('PAYROLL_DRAFT_01', { ...draft, is_rfctlarr_mode: true });

    const result = await useCase.execute({
      payroll_id: 'PAYROLL_DRAFT_01',
      families: mockFamilies,
    });

    expect(result.isSuccess).toBe(false);
    if (result.isSuccess) return;
    expect(result.error).toContain('ACQ_MODE_CONFLICT');
    expect(repo.lines.size).toBe(0);
  });

  it('rejects caller-supplied families carrying a different framework (BR-65)', async () => {
    const result = await useCase.execute({
      payroll_id: 'PAYROLL_DRAFT_01',
      families: mockFamilies.map((f) => ({ ...f, acq_mode_id: 'DP' as const })),
    });

    expect(result.isSuccess).toBe(false);
    if (result.isSuccess) return;
    expect(result.error).toContain('ACQ_MODE_CONFLICT');
    expect(repo.lines.size).toBe(0);
  });

  it('materializes all statutory entitlement lines for eligible PAF census families', async () => {
    const result = await useCase.execute({
      payroll_id: 'PAYROLL_DRAFT_01',
      families: mockFamilies,
    });

    expect(result.isSuccess).toBe(true);
    if (!result.isSuccess) return;

    expect(result.value.payroll_id).toBe('PAYROLL_DRAFT_01');
    expect(result.value.families_processed).toBe(2);

    // Family 1 (Displaced + Vulnerable + Cattle Shed):
    // 1. HOUSE_CASH_IN_LIEU (300,000)
    // 2. SHIFTING (50,000)
    // 3. SUBSISTENCE (36,000)
    // 4. CATTLE_SHED (25,000)
    // No flat VULNERABLE grant — vulnerability is handled via per-flag DB rates
    // Subtotal = 411,000
    //
    // Family 2 (Non-displaced + Vulnerable ST):
    // Not displaced -> no housing/shifting/subsistence lines.
    // No flat VULNERABLE grant.
    // Subtotal = 0
    //
    // Total lines = 4
    // Total amount = 411,000
    expect(result.value.lines_created).toBe(4);
    expect(result.value.total_materialized).toBe('411000.00');

    // Verify lines saved in repo
    expect(repo.lines.size).toBe(4);

    const f1Lines = Array.from(repo.lines.values()).filter((l) => l.paf_id === 'PAF_DISPLACED_01');
    expect(f1Lines.length).toBe(4);
    expect(f1Lines.map((l) => l.line_kind)).toEqual(
      expect.arrayContaining(['HOUSE_CASH_IN_LIEU', 'SHIFTING', 'SUBSISTENCE', 'CATTLE_SHED'])
    );
    expect(f1Lines.find((l) => l.line_kind === 'VULNERABLE')).toBeUndefined();

    const f2Lines = Array.from(repo.lines.values()).filter((l) => l.paf_id === 'PAF_AFFECTED_02');
    expect(f2Lines.length).toBe(0);

    // Verify payroll updated totals
    const updatedPayroll = repo.payrolls.get('PAYROLL_DRAFT_01');
    expect(updatedPayroll?.family_count).toBe(1);
    expect(updatedPayroll?.total_award).toBe('411000.00');
  });

  it('rejects line population if payroll is not in Drafting state', async () => {
    const result = await useCase.execute({
      payroll_id: 'PAYROLL_SUBMITTED_02',
      families: mockFamilies,
    });

    expect(result.isSuccess).toBe(false);
    expect(result.error).toContain('PAYROLL_NOT_IN_DRAFTING');
  });

  it('rejects if payroll is not found', async () => {
    const result = await useCase.execute({
      payroll_id: 'NON_EXISTENT_PAYROLL',
      families: mockFamilies,
    });

    expect(result.isSuccess).toBe(false);
    expect(result.error).toContain('not found');
  });

  it('stamps paf_snapshot on newly materialized lines', async () => {
    const result = await useCase.execute({
      payroll_id: 'PAYROLL_DRAFT_01',
      families: [mockFamilies[0]],
    });

    expect(result.isSuccess).toBe(true);
    const lines = Array.from(repo.lines.values()).filter((l) => l.paf_id === 'PAF_DISPLACED_01');
    expect(lines.length).toBeGreaterThan(0);

    for (const line of lines) {
      expect(line.paf_snapshot).toBeDefined();
      expect(line.paf_snapshot).toMatchObject({
        paf_id: 'PAF_DISPLACED_01',
        family_head_name: 'Doman Mahto',
        pan_last4: '1234',
        census_state: 'LOCKED',
        asset_count: 2,
      });
      expect(typeof (line.paf_snapshot as any).timestamp).toBe('string');
    }
  });

  it('handles supersession: retires predecessor lines on drafting payroll, links new lines with supersedes_id, and records predecessor snapshot', async () => {
    // 1. Pre-seed predecessor family lines on draft payroll
    const predecessorLine = await repo.addLine({
      payroll_id: 'PAYROLL_DRAFT_01',
      line_kind: 'VULNERABLE',
      paf_id: 'PAF_PREDECESSOR_01',
      payee_name: 'Original Predecessor Head',
      beneficiary_name: 'Original Predecessor Head',
      payee_pan_last4: '9999',
      amount: '50000.00',
      valuation_amount: '50000.00',
    });

    expect(repo.lines.has(predecessorLine.id)).toBe(true);

    // 2. Successor family with supersedes_id pointing to PAF_PREDECESSOR_01
    const successorFamily: PafFamilyCensusInput = {
      paf_id: 'PAF_SUCCESSOR_02',
      acq_mode_id: 'CBA',
      supersedes_id: 'PAF_PREDECESSOR_01',
      family_head_name: 'Successor Legal Head',
      pan_last4: '8888',
      sc_st_obc: 'SC',
      category: 'VULNERABLE',
      is_urban: false,
      housing_option: 'CASH_IN_LIEU',
      paf_assets: [
        {
          asset_id: 'AST_SUCC_HOUSE',
          asset_class: 'STRUCTURE',
          asset_type: 'HOMESTEAD',
          description: 'Residential dwelling house',
        },
      ],
    };

    const result = await useCase.execute({
      payroll_id: 'PAYROLL_DRAFT_01',
      families: [successorFamily],
    });

    expect(result.isSuccess).toBe(true);

    // 3. Verify predecessor line was retired/deleted
    expect(repo.lines.has(predecessorLine.id)).toBe(false);

    // 4. Verify successor line(s) were materialized (no flat VULNERABLE grant)
    const successorLines = Array.from(repo.lines.values()).filter((l) => l.paf_id === 'PAF_SUCCESSOR_02');
    expect(successorLines.length).toBe(3);
    expect(successorLines.find((l) => l.line_kind === 'VULNERABLE')).toBeUndefined();
    const line = successorLines[0];

    // 5. Verify supersedes_id links to old line ID
    expect(line.supersedes_id).toBe(predecessorLine.id);

    // 6. Verify paf_snapshot contains predecessor snapshot
    expect(line.paf_snapshot).toBeDefined();
    const snapshot = line.paf_snapshot as any;
    expect(snapshot.paf_id).toBe('PAF_SUCCESSOR_02');
    expect(snapshot.predecessor).toBeDefined();
    expect(snapshot.predecessor).toMatchObject({
      paf_id: 'PAF_PREDECESSOR_01',
      head_name: 'Original Predecessor Head',
      pan_last4: '9999',
      total_valuation: '50000.00',
      line_ids: [predecessorLine.id],
    });
    expect(typeof snapshot.predecessor.superseded_at).toBe('string');

    // 7. Verify recomputeTotal was called
    expect(repo.recomputeTotal).toHaveBeenCalledWith('PAYROLL_DRAFT_01');
  });

  it('regression: no flat VULNERABLE line — displaced vulnerable family gets exactly four statutory lines, not five', async () => {
    const family: PafFamilyCensusInput = {
      paf_id: 'PAF_REGRESS_01',
      acq_mode_id: 'CBA',
      family_head_name: 'Regress Head',
      is_urban: false,
      is_female_headed: true, // Vulnerable
      housing_option: 'CASH_IN_LIEU',
      paf_assets: [
        {
          asset_id: 'AST_HOUSE_R',
          asset_class: 'STRUCTURE',
          asset_type: 'HOMESTEAD',
          description: 'Dwelling house',
        },
        {
          asset_id: 'AST_SHED_R',
          asset_class: 'STRUCTURE',
          asset_type: 'CATTLE_SHED',
          description: 'Cattle shed',
        },
      ],
    };

    const result = await useCase.execute({
      payroll_id: 'PAYROLL_DRAFT_01',
      families: [family],
    });

    expect(result.isSuccess).toBe(true);
    if (!result.isSuccess) return;

    // Exactly 4 statutory lines: HOUSE_CASH_IN_LIEU + SHIFTING + SUBSISTENCE + CATTLE_SHED
    // Over-count scenario would produce a 5th flat VULNERABLE line at ₹50,000.
    expect(result.value.lines_created).toBe(4);
    expect(result.value.total_materialized).toBe('411000.00');
    expect(result.value.lines.find((l) => l.line_kind === 'VULNERABLE')).toBeUndefined();
    expect(result.value.lines.find((l) => l.vulnerability_flag === 'VULNERABLE_GRANT'))?.toBeUndefined();

    const lineKinds = result.value.lines.map((l) => l.line_kind);
    expect(lineKinds).toEqual(
      expect.arrayContaining(['HOUSE_CASH_IN_LIEU', 'SHIFTING', 'SUBSISTENCE', 'CATTLE_SHED'])
    );
  });

  it('regression: repeated CENSUS_LOCKED population creates no duplicate lines (idempotent)', async () => {
    const family: PafFamilyCensusInput = {
      paf_id: 'PAF_IDEM_01',
      acq_mode_id: 'CBA',
      family_head_name: 'Idempotent Head',
      is_urban: false,
      housing_option: 'CASH_IN_LIEU',
      paf_assets: [
        {
          asset_id: 'AST_HOUSE_I',
          asset_class: 'STRUCTURE',
          asset_type: 'HOMESTEAD',
          description: 'Dwelling house',
        },
      ],
    };

    const run1 = await useCase.execute({
      payroll_id: 'PAYROLL_DRAFT_01',
      families: [family],
    });
    expect(run1.isSuccess).toBe(true);
    if (!run1.isSuccess) return;

    const linesAfterFirst = Array.from(repo.lines.values()).filter(
      (l) => l.paf_id === 'PAF_IDEM_01'
    );
    expect(linesAfterFirst.length).toBeGreaterThan(0);

    // Second run for the same payroll + family — marker table should skip.
    const run2 = await useCase.execute({
      payroll_id: 'PAYROLL_DRAFT_01',
      families: [family],
    });
    expect(run2.isSuccess).toBe(true);
    if (!run2.isSuccess) return;

    expect(run2.value.families_skipped).toBe(1);
    expect(run2.value.lines_created).toBe(0);

    const linesAfterSecond = Array.from(repo.lines.values()).filter(
      (l) => l.paf_id === 'PAF_IDEM_01'
    );
    expect(linesAfterSecond.length).toBe(linesAfterFirst.length);
  });
});
