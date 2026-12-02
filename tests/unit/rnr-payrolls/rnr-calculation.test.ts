import { describe, it, expect, vi, beforeEach } from 'vitest';
import Decimal from 'decimal.js';
import { CreateRnrPayrollUseCase } from '@/application/use-cases/rnr-payrolls/CreateRnrPayrollUseCase';
import { AddRnrPayrollLineUseCase } from '@/application/use-cases/rnr-payrolls/AddRnrPayrollLineUseCase';
import { GenerateVulnerabilityLinesUseCase } from '@/application/use-cases/rnr-payrolls/GenerateVulnerabilityLinesUseCase';
import { UpdateRnrPayrollStateUseCase } from '@/application/use-cases/rnr-payrolls/UpdateRnrPayrollStateUseCase';
import {
  IRnrPayrollRepository,
  RnrPayrollData,
  RnrPayrollLineData,
} from '@/modules/rnr-payrolls/interfaces/IRnrPayrollRepository';
import {
  RnrEntitlementCalculationService,
  PafFamilyCensusInput,
} from '@/domain/services/rnr/RnrEntitlementCalculationService';
import { Ok } from '@/core/result/Result';

vi.mock('@/core/audit/services/AuditService', () => ({
  Audit: {
    logCustomAction: vi.fn().mockResolvedValue(undefined),
  },
}));

vi.mock('@/lib/db', () => ({
  db: {
    paf_family: {
      findUnique: vi.fn().mockImplementation(async ({ where }: any) => ({
        paf_id: where.paf_id,
        census_state: 'LOCKED',
        pan_verified: true,
        head_name: 'Test Head',
      })),
    },
    paf_asset: {
      findUnique: vi.fn().mockImplementation(async ({ where }: any) => ({
        asset_id: where.asset_id,
        paf_id: 'PAF001',
      })),
    },
  },
}));

class MockRnrRepositoryForCalc implements IRnrPayrollRepository {
  payrolls: Map<string, RnrPayrollData> = new Map();
  lines: Map<string, RnrPayrollLineData> = new Map();
  rateCatalog: Map<string, string> = new Map([
    ['PWD_MASONRY', '2500.50'],
    ['HOMESTEAD_STD', '350000.00'],
  ]);

  // Family vulnerability lookup simulation
  familyVulnerabilityMap: Map<string, { is_female_headed: boolean; has_disabled_member: boolean; is_sc_st: boolean; is_bpl: boolean }> = new Map();

  findAll = vi.fn().mockImplementation(async () => Array.from(this.payrolls.values()));
  findById = vi.fn().mockImplementation(async (id: string) => this.payrolls.get(id) || null);
  count = vi.fn().mockImplementation(async () => this.payrolls.size);
  findBuilderData = vi.fn().mockResolvedValue([]);
  create = vi.fn().mockImplementation(async (data) => {
    const id = `payroll-${Date.now()}`;
    const p: RnrPayrollData = {
      id,
      payroll_code: data.payroll_code || 'RNR-2026-CALC',
      proposal_id: data.proposal_id,
      state: 'DRAFTING',
      total_award: '0.00',
      total_value: '0.00',
      family_count: 0,
      lineCount: 0,
      entry_ts: new Date().toISOString(),
      updt_ts: new Date().toISOString(),
      lines: [],
    };
    this.payrolls.set(id, p);
    return Ok(p);
  });
  addLine = vi.fn().mockImplementation(async (data) => {
    // Invariant check: one asset, one payment, ever
    if (data.paf_asset_id) {
      const existing = await this.findLineByAssetId(data.paf_asset_id);
      if (existing) {
        throw new Error(`Anti-Double-Award Violation: Asset ${data.paf_asset_id} is already awarded in payroll line ${existing.id}`);
      }
    }
    const id = `line-${Date.now()}-${Math.random()}`;
    const l: RnrPayrollLineData = { ...data, id, entry_ts: new Date().toISOString() };
    this.lines.set(id, l);
    const p = this.payrolls.get(data.payroll_id);
    if (p) {
      p.lines = p.lines || [];
      p.lines.push(l);
    }
    return l;
  });
  findLineById = vi.fn().mockImplementation(async (lineId: string) => this.lines.get(lineId) || null);
  findPafFamilyById = vi.fn().mockImplementation(async (pafId: string) => ({
    paf_id: pafId,
    census_state: 'LOCKED',
    pan_verified: true,
    head_name: 'Test Head',
    is_female_headed: this.familyVulnerabilityMap.get(pafId)?.is_female_headed ?? false,
    has_disabled_member: this.familyVulnerabilityMap.get(pafId)?.has_disabled_member ?? false,
    is_sc_st: this.familyVulnerabilityMap.get(pafId)?.is_sc_st ?? false,
    is_bpl: this.familyVulnerabilityMap.get(pafId)?.is_bpl ?? false,
  }));
  findPafIdByAssetId = vi.fn().mockImplementation(async (_assetId: string) => 'PAF001');
  findLineByAssetId = vi.fn().mockImplementation(async (assetId: string) => {
    for (const l of this.lines.values()) {
      if (l.paf_asset_id === assetId) return l;
    }
    return null;
  });
  updateLine = vi.fn().mockImplementation(async (lineId: string, data) => {
    const l = this.lines.get(lineId);
    if (!l) throw new Error('Line not found');
    Object.assign(l, data);
    return l;
  });
  deleteLine = vi.fn().mockImplementation(async (lineId: string) => {
    this.lines.delete(lineId);
  });
  generateVulnerabilityLines = vi.fn().mockImplementation(async (payrollId: string, pafId: string) => {
    const family = this.familyVulnerabilityMap.get(pafId);
    if (!family) return { count: 0, total_extra: '0.00' };

    const statutoryAmounts: Array<{ flag: string; amount: string; active: boolean }> = [
      { flag: 'FEMALE_HEADED', amount: '25000.00', active: family.is_female_headed },
      { flag: 'DISABLED_MEMBER', amount: '30000.00', active: family.has_disabled_member },
      { flag: 'SC_ST', amount: '20000.00', active: family.is_sc_st },
      { flag: 'BPL', amount: '15000.00', active: family.is_bpl },
    ];

    let createdCount = 0;
    let extraTotal = new Decimal(0);

    for (const item of statutoryAmounts) {
      if (item.active) {
        createdCount++;
        extraTotal = extraTotal.plus(new Decimal(item.amount));
        const lineId = `vuln-line-${Date.now()}-${item.flag}`;
        const line: RnrPayrollLineData = {
          id: lineId,
          payroll_id: payrollId,
          line_kind: 'VULNERABLE',
          paf_id: pafId,
          beneficiary_name: `Beneficiary of PAF ${pafId}`,
          entitlement_type: item.flag,
          amount: item.amount,
          valuation_amount: item.amount,
          formula_snapshot: JSON.stringify({ vulnerability_flag: item.flag, statutory_grant: item.amount }),
          vulnerability_flag: item.flag,
          entry_ts: new Date().toISOString(),
        };
        this.lines.set(lineId, line);
        const p = this.payrolls.get(payrollId);
        if (p) {
          p.lines = p.lines || [];
          p.lines.push(line);
        }
      }
    }

    return { count: createdCount, total_extra: extraTotal.toFixed(2) };
  });
  updateState = vi.fn().mockImplementation(async (id: string, state: string, rrAwardNo?: string, meta?: any) => {
    const p = this.payrolls.get(id);
    if (!p) throw new Error('Payroll not found');
    p.state = state;
    if (rrAwardNo) p.rr_award_no = rrAwardNo;
    if (meta) p.meta = JSON.stringify(meta);
    return p;
  });
  allocateAwardNo = vi.fn().mockImplementation(async (projectId: string) => `RNR/${projectId}/0001`);
  recomputeTotal = vi.fn().mockImplementation(async (payrollId: string) => {
    const p = this.payrolls.get(payrollId);
    const sum = (p?.lines || []).reduce((acc, l) => acc.plus(new Decimal(l.amount || '0')), new Decimal(0));
    return { family_count: 1, total_award: sum.toFixed(2) };
  });
  delete = vi.fn().mockImplementation(async (id: string) => {
    this.payrolls.delete(id);
  });
}

describe('R&R Calculation Engine & Invariants', () => {
  let repo: MockRnrRepositoryForCalc;
  let createUseCase: CreateRnrPayrollUseCase;
  let addLineUseCase: AddRnrPayrollLineUseCase;
  let vulnUseCase: GenerateVulnerabilityLinesUseCase;

  beforeEach(() => {
    repo = new MockRnrRepositoryForCalc();
    createUseCase = new CreateRnrPayrollUseCase(repo);
    addLineUseCase = new AddRnrPayrollLineUseCase(repo);
    vulnUseCase = new GenerateVulnerabilityLinesUseCase(repo);
  });

  describe('Quantity x Rate Math Precision (Decimal.js)', () => {
    it('calculates fractional quantities and rates without IEEE-754 binary floating-point errors', async () => {
      const pRes = await createUseCase.execute({ proposal_id: 'a0000000-0000-4000-8000-000000000001' });
      const payrollId = pRes.value!.id;

      // In binary IEEE-754: 0.1 * 0.2 === 0.020000000000000004
      // With Decimal.js precision, it is exactly 0.02
      const resBinaryFloatCheck = await addLineUseCase.execute({
        payroll_id: payrollId,
        line_kind: 'ASSET',
        paf_id: 'PAF001',
        paf_asset_id: 'ASSET-FLOAT-01',
        payee_name: 'Test Payee',
        quantity: 0.1,
        rate_per_unit: 0.2,
      });

      expect(resBinaryFloatCheck.isSuccess).toBe(true);
      expect(resBinaryFloatCheck.value!.amount).toBe('0.02');

      // Test multi-decimal fractional multiplication
      // 12.345 quantity * 678.90 rate = 8381.0205 -> rounded to 8381.02
      const resFractional = await addLineUseCase.execute({
        payroll_id: payrollId,
        line_kind: 'ASSET',
        paf_id: 'PAF001',
        paf_asset_id: 'ASSET-FRAC-02',
        payee_name: 'Test Payee 2',
        quantity: '12.345',
        unit: 'sqm',
        rate_per_unit: '678.90',
        sor_rate_code: 'PWD_MASONRY',
      });

      expect(resFractional.isSuccess).toBe(true);
      expect(resFractional.value!.amount).toBe('8381.02');
      expect(resFractional.value!.quantity).toBe('12.345');
      expect(resFractional.value!.rate_per_unit).toBe('678.90');
    });
  });

  describe('Immutable rate_snapshot Preservation', () => {
    it('preserves initial rate_snapshot immutably even if external rate catalog evolves', async () => {
      const pRes = await createUseCase.execute({ proposal_id: 'a0000000-0000-4000-8000-000000000001' });
      const payrollId = pRes.value!.id;

      const initialRate = repo.rateCatalog.get('PWD_MASONRY')!; // '2500.50'
      const addRes = await addLineUseCase.execute({
        payroll_id: payrollId,
        line_kind: 'ASSET',
        paf_id: 'PAF001',
        paf_asset_id: 'ASSET-SNAPSHOT-01',
        payee_name: 'Immutability Holder',
        sor_rate_code: 'PWD_MASONRY',
        rate_per_unit: initialRate,
        quantity: '10',
        unit: 'sqm',
      });

      expect(addRes.isSuccess).toBe(true);
      const snapshot = addRes.value!.rate_snapshot;
      expect(snapshot).toBeDefined();
      expect(snapshot.valuation_type).toBe('SOR_RATE_BOOK');
      expect(snapshot.rate_code).toBe('PWD_MASONRY');
      expect(snapshot.rate_per_unit).toBe('2500.50');
      expect(snapshot.quantity).toBe('10.00');
      expect(snapshot.resolved_at).toBeDefined();

      // Now simulate a future revision in the SOR rate catalog (e.g. rate increases to 3200.00)
      repo.rateCatalog.set('PWD_MASONRY', '3200.00');

      // Retrieve the saved line from repository and verify snapshot was NOT mutated
      const persistedLine = await repo.findLineById(addRes.value!.id);
      expect(persistedLine?.amount).toBe('25005.00'); // 10 * 2500.50
      expect(persistedLine?.rate_snapshot.rate_per_unit).toBe('2500.50');
      expect(persistedLine?.rate_snapshot.rate_code).toBe('PWD_MASONRY');
    });

    it('creates immutable snapshot for expert certificate valuation', async () => {
      const pRes = await createUseCase.execute({ proposal_id: 'a0000000-0000-4000-8000-000000000001' });
      const payrollId = pRes.value!.id;

      const addRes = await addLineUseCase.execute({
        payroll_id: payrollId,
        line_kind: 'ASSET',
        paf_id: 'PAF001',
        paf_asset_id: 'ASSET-EXPERT-01',
        payee_name: 'Certified Forest Holder',
        expert_amount: '125000.00',
        valuation_cert_file_ids: ['CERT-DEPT-FOREST-001'],
      });

      expect(addRes.isSuccess).toBe(true);
      expect(addRes.value!.amount).toBe('125000.00');
      expect(addRes.value!.rate_snapshot).toEqual({
        valuation_type: 'EXPERT_CERTIFICATE',
        cert_amount: '125000.00',
        note: 'Amount from expert certificate — not rate book',
      });
    });
  });

  describe('Vulnerability Benefits Auto-Generation Amounts', () => {
    it('verifies exact statutory grant amounts: Female-headed ₹25k, Disabled ₹30k, SC/ST ₹20k, BPL ₹15k', async () => {
      const pRes = await createUseCase.execute({ proposal_id: 'a0000000-0000-4000-8000-000000000001' });
      const payrollId = pRes.value!.id;

      // Configure a family that meets all 4 statutory vulnerability criteria
      repo.familyVulnerabilityMap.set('PAF-ALL-VULN', {
        is_female_headed: true,
        has_disabled_member: true,
        is_sc_st: true,
        is_bpl: true,
      });

      const resAll = await vulnUseCase.execute({
        payroll_id: payrollId,
        paf_id: 'PAF-ALL-VULN',
      });

      expect(resAll.isSuccess).toBe(true);
      expect(resAll.value!.count).toBe(4);
      // 25000 + 30000 + 20000 + 15000 = 90000.00
      expect(resAll.value!.total_extra).toBe('90000.00');

      // Verify individual line entries in repository
      const lines = Array.from(repo.lines.values()).filter((l) => l.paf_id === 'PAF-ALL-VULN');
      const femaleLine = lines.find((l) => l.vulnerability_flag === 'FEMALE_HEADED');
      const disabledLine = lines.find((l) => l.vulnerability_flag === 'DISABLED_MEMBER');
      const scStLine = lines.find((l) => l.vulnerability_flag === 'SC_ST');
      const bplLine = lines.find((l) => l.vulnerability_flag === 'BPL');

      expect(femaleLine?.amount).toBe('25000.00');
      expect(disabledLine?.amount).toBe('30000.00');
      expect(scStLine?.amount).toBe('20000.00');
      expect(bplLine?.amount).toBe('15000.00');
    });

    it('generates only applicable vulnerability grants for targeted criteria', async () => {
      const pRes = await createUseCase.execute({ proposal_id: 'a0000000-0000-4000-8000-000000000001' });
      const payrollId = pRes.value!.id;

      // Family with only Female-Headed + BPL
      repo.familyVulnerabilityMap.set('PAF-FEMALE-BPL', {
        is_female_headed: true,
        has_disabled_member: false,
        is_sc_st: false,
        is_bpl: true,
      });

      const res = await vulnUseCase.execute({
        payroll_id: payrollId,
        paf_id: 'PAF-FEMALE-BPL',
      });

      expect(res.isSuccess).toBe(true);
      expect(res.value!.count).toBe(2);
      // 25000 + 15000 = 40000.00
      expect(res.value!.total_extra).toBe('40000.00');
    });
  });

  describe('Anti-Double-Award Invariant (uq_rnr_line_asset)', () => {
    it('prevents adding a duplicate line for the same paf_asset_id', async () => {
      const pRes = await createUseCase.execute({ proposal_id: 'a0000000-0000-4000-8000-000000000001' });
      const payrollId = pRes.value!.id;

      // Add asset line initially
      const firstAdd = await addLineUseCase.execute({
        payroll_id: payrollId,
        line_kind: 'ASSET',
        paf_id: 'PAF-SINGLE-01',
        paf_asset_id: 'UNIQUE-ASSET-777',
        payee_name: 'Original Payee',
        rate_per_unit: '1000.00',
        quantity: 1,
      });
      expect(firstAdd.isSuccess).toBe(true);

      // Attempt to add duplicate asset line for the exact same paf_asset_id
      const secondAdd = await addLineUseCase.execute({
        payroll_id: payrollId,
        line_kind: 'ASSET',
        paf_id: 'PAF-DIFFERENT-02',
        paf_asset_id: 'UNIQUE-ASSET-777',
        payee_name: 'Another Payee Claiming Same Asset',
        rate_per_unit: '1000.00',
        quantity: 1,
      });

      expect(secondAdd.isFailure).toBe(true);
      expect(secondAdd.error).toContain('Anti-Double-Award Violation');
      expect(secondAdd.error).toContain('UNIQUE-ASSET-777');
    });

    it('rejects manual creation of VULNERABLE lines per Design Rule #2', async () => {
      const pRes = await createUseCase.execute({ proposal_id: 'a0000000-0000-4000-8000-000000000001' });
      const payrollId = pRes.value!.id;

      const vulnManualAttempt = await addLineUseCase.execute({
        payroll_id: payrollId,
        line_kind: 'VULNERABLE',
        paf_id: 'PAF-VULN-MANUAL',
        payee_name: 'Corrupt Attempt',
        rate_per_unit: '50000.00',
        quantity: 1,
      });

      expect(vulnManualAttempt.isFailure).toBe(true);
      expect(vulnManualAttempt.error).toContain('VULNERABLE lines are strictly system-generated');
    });

    it('rejects ASSET line creation when paf_asset_id is omitted or empty', async () => {
      const pRes = await createUseCase.execute({ proposal_id: 'a0000000-0000-4000-8000-000000000001' });
      const payrollId = pRes.value!.id;

      // Omitted paf_asset_id completely
      const missingAssetId = await addLineUseCase.execute({
        payroll_id: payrollId,
        line_kind: 'ASSET',
        paf_id: 'PAF-NO-ASSET',
        payee_name: 'Missing Asset Payee',
        rate_per_unit: '2000.00',
        quantity: 1,
      });

      expect(missingAssetId.isFailure).toBe(true);
      expect(missingAssetId.error).toContain('validation.asset_id_required');
    });
  });

  describe('Fork-Join Parallelism Guarantee (Design Rule #4)', () => {
    it('approves M7 R&R payroll completely independent of M4 land compensation status', async () => {
      const updateStateUseCase = new UpdateRnrPayrollStateUseCase(repo);
      const pRes = await createUseCase.execute({ proposal_id: 'a0000000-0000-4000-8000-000000000001' });
      const payrollId = pRes.value!.id;

      // Simulate M4 Land Compensation being in 'Drafting' or completely uninitialized.
      // Transition M7 through the spine: Drafting -> UnitSubmitted -> AreaVetting -> HqVetting -> DirectorConsent -> CmdSanction -> RnRAwardApproved
      const stages = [
        'UNIT_SUBMITTED',
        'AREA_VETTING',
        'HQ_VETTING',
        'DIRECTOR_CONSENT',
        'CMD_SANCTION',
        'RNR_AWARD_APPROVED',
      ];

      for (const stage of stages) {
        const transRes = await updateStateUseCase.execute({
          id: payrollId,
          state: stage,
          reason: `Transitioning to ${stage} independent of M4 state`,
        });
        expect(transRes.isSuccess).toBe(true);
        expect(transRes.value!.state).toBe(stage);
      }

      const finalPayroll = await repo.findById(payrollId);
      expect(finalPayroll?.state).toBe('RNR_AWARD_APPROVED');
    });
  });

  describe('BR-46 Displaced vs. Affected Entitlement Classification', () => {
    it('confirms family with verified residential structure loss as Displaced', () => {
      const familyWithDwelling: PafFamilyCensusInput = {
        paf_id: 'PAF_DISPLACED_RES',
        acq_mode_id: 'CBA',
        family_head_name: 'Birsa Oraon',
        category: 'HOMESTEAD_LOSER',
        paf_assets: [
          {
            asset_id: 'AST_HOUSE_01',
            asset_class: 'STRUCTURE',
            asset_type: 'HOMESTEAD_PUCCA',
            description: 'Pucca residential dwelling house',
            asset_state: 'ACTIVE',
          },
        ],
      };

      const isDisplaced = RnrEntitlementCalculationService.isDisplaced(familyWithDwelling);
      expect(isDisplaced).toBe(true);

      const pkg = RnrEntitlementCalculationService.calculateEntitlements(familyWithDwelling);
      expect(pkg.is_displaced).toBe(true);
      expect(pkg.items.some((i) => i.code === 'HOUSE_CASH_IN_LIEU')).toBe(true);
      expect(pkg.items.some((i) => i.code === 'SHIFTING')).toBe(true);
      expect(pkg.items.some((i) => i.code === 'SUBSISTENCE')).toBe(true);
    });

    it('strictly classifies farmland/tree/crop-only families as Affected (not Displaced) regardless of metadata', () => {
      const farmlandOnlyFamily: PafFamilyCensusInput = {
        paf_id: 'PAF_AFFECTED_LAND',
        acq_mode_id: 'CBA',
        family_head_name: 'Somra Soren',
        category: 'DISPLACED', // Metadata claims displaced
        is_displaced: true, // Metadata flag claims displaced
        paf_assets: [
          {
            asset_id: 'AST_PADDY_01',
            asset_class: 'LAND',
            asset_type: 'AGRICULTURAL_LAND',
            description: '3.5 acres irrigated agricultural land',
            asset_state: 'ACTIVE',
          },
          {
            asset_id: 'AST_TREE_01',
            asset_class: 'TREES',
            asset_type: 'TIMBER',
            description: '15 sal trees',
            asset_state: 'ACTIVE',
          },
        ],
      };

      const isDisplaced = RnrEntitlementCalculationService.isDisplaced(farmlandOnlyFamily);
      expect(isDisplaced).toBe(false);

      const pkg = RnrEntitlementCalculationService.calculateEntitlements(farmlandOnlyFamily);
      expect(pkg.is_displaced).toBe(false);
      expect(pkg.items.some((i) => i.code === 'HOUSE_CASH_IN_LIEU')).toBe(false);
      expect(pkg.items.some((i) => i.code === 'SHIFTING')).toBe(false);
      expect(pkg.items.some((i) => i.code === 'SUBSISTENCE')).toBe(false);
    });

  });
});
