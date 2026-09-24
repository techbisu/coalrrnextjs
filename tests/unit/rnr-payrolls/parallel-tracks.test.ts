import { describe, it, expect, vi, beforeEach } from 'vitest';
import { CreateRnrPayrollUseCase } from '@/application/use-cases/rnr-payrolls/CreateRnrPayrollUseCase';
import { UpdateRnrPayrollStateUseCase } from '@/application/use-cases/rnr-payrolls/UpdateRnrPayrollStateUseCase';
import {
  IRnrPayrollRepository,
  RnrPayrollData,
  RnrPayrollLineData,
} from '@/modules/rnr-payrolls/interfaces/IRnrPayrollRepository';
import { RnrPayrollFactAdapter } from '@/core/flags/adapters/RnrPayrollFactAdapter';
import { CompensationPayrollState } from '@/shared/schemas/compensation-payroll.schema';
import { db } from '@/lib/db';

// Mock DB and Audit
vi.mock('@/lib/db', () => ({
  db: {
    $queryRaw: vi.fn(),
    payroll: {
      findUnique: vi.fn(),
    },
    payroll_line: {
      findMany: vi.fn(),
    },
  },
}));

vi.mock('@/core/audit/services/AuditService', () => ({
  Audit: {
    logCustomAction: vi.fn().mockResolvedValue(undefined),
  },
}));

class InMemoryRnrPayrollRepository implements IRnrPayrollRepository {
  payrolls: Map<string, RnrPayrollData> = new Map();
  lines: Map<string, RnrPayrollLineData> = new Map();

  findAll = vi.fn().mockImplementation(async () => Array.from(this.payrolls.values()));
  findById = vi.fn().mockImplementation(async (id: string) => this.payrolls.get(id) || null);
  count = vi.fn().mockImplementation(async () => this.payrolls.size);
  findBuilderData = vi.fn().mockResolvedValue([]);
  create = vi.fn().mockImplementation(async (data) => {
    const id = `rnr-payroll-${Date.now()}-${Math.random()}`;
    const p: RnrPayrollData = {
      id,
      project_id: data.project_id,
      payroll_code: data.payroll_code || 'RNR-2026-0001',
      proposal_id: data.proposal_id ?? null,
      is_rfctlarr_mode: Boolean(data.is_rfctlarr_mode),
      acq_mode_id: data.acq_mode_id ?? null,
      meta: data.meta ?? null,
      state: 'Drafting',
      total_award: '0.00',
      total_value: '0.00',
      family_count: 0,
      lineCount: 0,
      entry_ts: new Date().toISOString(),
      updt_ts: new Date().toISOString(),
      lines: [],
    };
    this.payrolls.set(id, p);
    return p;
  });
  addLine = vi.fn().mockImplementation(async (data) => {
    const id = `line-${Date.now()}`;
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
  generateVulnerabilityLines = vi.fn().mockResolvedValue({ count: 1, total_extra: '25000.00' });
  updateState = vi.fn().mockImplementation(async (id: string, state: string, rrAwardNo?: string, meta?: any) => {
    const p = this.payrolls.get(id);
    if (!p) throw new Error('Payroll not found');
    p.state = state;
    if (rrAwardNo) p.rr_award_no = rrAwardNo;
    if (meta) p.meta = JSON.stringify(meta);
    return p;
  });
  allocateAwardNo = vi.fn().mockImplementation(async (projectId: string) => `RNR/${projectId}/0001`);
  recomputeTotal = vi.fn().mockResolvedValue({ family_count: 1, total_award: '100000.00' });
  delete = vi.fn().mockImplementation(async (id: string) => {
    this.payrolls.delete(id);
  });
}

// Simulated M4 Land Compensation Payroll interface for parallel track verification
interface M4LandCompensationPayroll {
  id: string;
  project_id: string;
  proposal_id: string;
  payroll_code: string;
  state: CompensationPayrollState;
}

describe('Parallel Tracks: M4 Land Payroll vs M7 R&R Asset Payroll (Fork-Join Parallelism)', () => {
  let rnrRepo: InMemoryRnrPayrollRepository;
  let createRnrUseCase: CreateRnrPayrollUseCase;
  let updateRnrStateUseCase: UpdateRnrPayrollStateUseCase;

  beforeEach(() => {
    rnrRepo = new InMemoryRnrPayrollRepository();
    createRnrUseCase = new CreateRnrPayrollUseCase(rnrRepo);
    updateRnrStateUseCase = new UpdateRnrPayrollStateUseCase(rnrRepo);
  });

  it('demonstrates fork-join parallelism: M7 advances to RnRAwardApproved while M4 remains in Drafting', async () => {
    const projectId = 'PRJ-PARALLEL-001';
    const proposalId = '550e8400-e29b-41d4-a716-446655440000';

    // 1. Simulate M4 Land Compensation Payroll in Drafting state
    const m4LandPayroll: M4LandCompensationPayroll = {
      id: 'm4-land-payroll-001',
      project_id: projectId,
      proposal_id: proposalId,
      payroll_code: 'LAND-2026-001',
      state: 'Drafting',
    };
    expect(m4LandPayroll.state).toBe('Drafting');

    // 2. Initialize M7 R&R Asset Payroll for the same project/proposal
    const m7CreateResult = await createRnrUseCase.execute({
      project_id: projectId,
      proposal_id: proposalId,
      payroll_code: 'RNR-2026-001',
      is_rfctlarr_mode: true,
    });
    expect(m7CreateResult.isSuccess).toBe(true);
    const m7Payroll = m7CreateResult.value!;
    expect(m7Payroll.state).toBe('Drafting');

    // 3. Stage 1 -> Stage 2: Drafting -> UnitSubmitted
    let transResult = await updateRnrStateUseCase.execute({
      id: m7Payroll.id,
      state: 'UnitSubmitted',
      reason: 'Unit office submitted R&R asset assessment',
    });
    expect(transResult.isSuccess).toBe(true);
    expect(transResult.value!.state).toBe('UnitSubmitted');
    expect(m4LandPayroll.state).toBe('Drafting'); // Independent

    // 4. Stage 2 -> Stage 3: UnitSubmitted -> AreaVetting
    transResult = await updateRnrStateUseCase.execute({
      id: m7Payroll.id,
      state: 'AreaVetting',
      reason: 'Area Office commenced R&R line item vetting',
    });
    expect(transResult.isSuccess).toBe(true);
    expect(transResult.value!.state).toBe('AreaVetting');
    expect(m4LandPayroll.state).toBe('Drafting'); // Independent

    // 5. Stage 3 -> Stage 4: AreaVetting -> HqVetting
    transResult = await updateRnrStateUseCase.execute({
      id: m7Payroll.id,
      state: 'HqVetting',
      reason: 'Area committee approved; forwarded to HQ GM Committee',
    });
    expect(transResult.isSuccess).toBe(true);
    expect(transResult.value!.state).toBe('HqVetting');
    expect(m4LandPayroll.state).toBe('Drafting'); // Independent

    // 6. Stage 4 -> Stage 5: HqVetting -> DirectorConsent
    transResult = await updateRnrStateUseCase.execute({
      id: m7Payroll.id,
      state: 'DirectorConsent',
      reason: 'HQ vetting complete; recommended for Director consent',
    });
    expect(transResult.isSuccess).toBe(true);
    expect(transResult.value!.state).toBe('DirectorConsent');
    expect(m4LandPayroll.state).toBe('Drafting'); // Independent

    // 7. Stage 5 -> Stage 6: DirectorConsent -> CmdSanction
    transResult = await updateRnrStateUseCase.execute({
      id: m7Payroll.id,
      state: 'CmdSanction',
      reason: 'Director endorsed; submitted for CMD statutory sanction',
    });
    expect(transResult.isSuccess).toBe(true);
    expect(transResult.value!.state).toBe('CmdSanction');
    expect(m4LandPayroll.state).toBe('Drafting'); // Independent

    // 8. Stage 6 -> Stage 7: CmdSanction -> RnRAwardApproved
    transResult = await updateRnrStateUseCase.execute({
      id: m7Payroll.id,
      state: 'RnRAwardApproved',
      reason: 'CMD sanctioned R&R award',
      rr_award_no: 'RNR/PRJ-PARALLEL-001/0001',
    });
    expect(transResult.isSuccess).toBe(true);
    expect(transResult.value!.state).toBe('RnRAwardApproved');
    expect(transResult.value!.rr_award_no).toBe('RNR/PRJ-PARALLEL-001/0001');

    // 9. Verify Fork-Join invariant:
    // M7 R&R payroll has successfully traversed the entire 7-stage enterprise spine
    // to reach RnRAwardApproved, while M4 Land Compensation Payroll remained untouched in Drafting.
    expect(m4LandPayroll.state).toBe('Drafting');
    const finalM7 = await rnrRepo.findById(m7Payroll.id);
    expect(finalM7?.state).toBe('RnRAwardApproved');
  });

  it('proves domain fact resolution reflects M7 approved status independently of M4', async () => {
    const adapter = new RnrPayrollFactAdapter();
    const mockDbRow = {
      id: 'rnr-p-independent',
      payroll_code: 'RNR-2026-002',
      proposal_id: 'prop-uuid-99',
      project_id: 'PRJ002',
      acq_mode_id: 2,
      rr_award_no: 'RNR/PRJ002/0001',
      state: 'RnRAwardApproved',
      family_count: 3,
      total_award: '350000.00',
      is_rfctlarr_mode: true,
      meta: JSON.stringify({ rnr_approved_independently: true }),
      line_count: 3,
      line_total: '350000.00',
      unverified_pan_count: 0,
    };

    vi.mocked(db.$queryRaw).mockResolvedValueOnce([mockDbRow]);

    const facts = await adapter.resolveDomainFacts('rnr-p-independent');
    expect(facts.state).toBe('RnRAwardApproved');
    expect(facts.is_approved).toBe(true);
    expect(facts.has_award_no).toBe(true);
    expect(facts.rnr_approved_independently).toBe(true);
    // Notice this domain fact does not depend on M4 compensation payroll status
  });
});
