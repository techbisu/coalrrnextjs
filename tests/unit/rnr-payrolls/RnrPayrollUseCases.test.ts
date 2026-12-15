import { describe, it, expect, vi, beforeEach } from 'vitest';
import { CreateRnrPayrollUseCase } from '@/application/use-cases/rnr-payrolls/CreateRnrPayrollUseCase';
import { AddRnrPayrollLineUseCase } from '@/application/use-cases/rnr-payrolls/AddRnrPayrollLineUseCase';
import { GenerateVulnerabilityLinesUseCase } from '@/application/use-cases/rnr-payrolls/GenerateVulnerabilityLinesUseCase';
import { PublishRnrAwardUseCase } from '@/application/use-cases/rnr-payrolls/PublishRnrAwardUseCase';
import { UpdateRnrPayrollStateUseCase } from '@/application/use-cases/rnr-payrolls/UpdateRnrPayrollStateUseCase';
import { RnrPayrollQueryService } from '@/application/services/RnrPayrollQueryService';
import { IRnrPayrollRepository, RnrPayrollData, RnrPayrollLineData } from '@/modules/rnr-payrolls/interfaces/IRnrPayrollRepository';
import { rnrConfig } from '@/core/config/rnr.config';
import { ACQ_MODE_ID } from '@/core/config/module-codes.config';
import { Ok, Fail } from '@/core/result/Result';

// Mock Audit service
vi.mock('@/core/audit/services/AuditService', () => ({
  Audit: {
    logCustomAction: vi.fn().mockResolvedValue(undefined),
  },
}));

// Mock document engine DI (generateDocumentUseCase called fire-and-forget in PublishRnrAwardUseCase)
vi.mock('@/infrastructure/di/modules/document-engine.di', () => ({
  generateDocumentUseCase: {
    execute: vi.fn().mockResolvedValue({ instanceId: 'doc-1', status: 'QUEUED' }),
  },
  documentInstanceRepository: {},
  documentTemplateRepository: {},
  resolverRegistry: {},
}))

// Mock EventBus (publish calls in PublishRnrAwardUseCase)
vi.mock('@/core/notifications/EventBus', () => ({
  EventBus: {
    publish: vi.fn().mockResolvedValue(undefined),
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
    payroll_line: {
      findMany: vi.fn().mockResolvedValue([]),
    },
    document_instance: {
      create: vi.fn().mockResolvedValue({ id: 'doc-instance-1' }),
    },
  },
}));

class MockRnrPayrollRepository implements IRnrPayrollRepository {
  payrolls: Map<string, RnrPayrollData> = new Map();
  lines: Map<string, RnrPayrollLineData> = new Map();

  findAll = vi.fn().mockImplementation(async () => Array.from(this.payrolls.values()));
  findById = vi.fn().mockImplementation(async (id: string) => this.payrolls.get(id) || null);
  count = vi.fn().mockImplementation(async () => this.payrolls.size);
  findBuilderData = vi.fn().mockImplementation(async (_proposalId: string) => [
    {
      paf_id: 'PAF001',
      family_head_name: 'Test Head',
      pan_last4: '1234',
      category: 'LAND_LOSER',
      asset_count: 2,
      estimated_value: '50000.00',
      flagged_count: 0,
      already_in_payroll: false,
    },
  ]);
  create = vi.fn().mockImplementation(async (data) => {
    const id = `payroll-${Date.now()}`;
    const p: RnrPayrollData = {
      id,
      payroll_code: data.payroll_code || 'RNR-2026-0001',
      proposal_id: data.proposal_id ?? null,
      is_rfctlarr_mode: Boolean(data.is_rfctlarr_mode),
      acq_mode_id: data.acq_mode_id ?? null,
      meta: data.meta ?? null,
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
    const id = `line-${Date.now()}-${Math.random()}`;
    const l: RnrPayrollLineData = {
      ...data,
      id,
      entry_ts: new Date().toISOString(),
    };
    this.lines.set(id, l);
    const p = this.payrolls.get(data.payroll_id);
    if (p) {
      p.lines = p.lines || [];
      p.lines.push(l);
    }
    return l;
  });
  findLineById = vi.fn().mockImplementation(async (lineId: string) => this.lines.get(lineId) || null);
  findPafFamilyById = vi.fn().mockImplementation(async (pafId: string) => {
    if (pafId === 'PAF001' || pafId === 'PAF002') {
      return {
        paf_id: pafId,
        census_state: 'LOCKED',
        pan_verified: true,
        head_name: 'Test Head',
      };
    }
    return null;
  });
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
  generateVulnerabilityLines = vi.fn().mockImplementation(async (_payrollId: string, _pafId: string) => {
    return { count: 2, total_extra: '45000.00' };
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
  recomputeTotal = vi.fn().mockImplementation(async (_payrollId: string) => {
    return { family_count: 1, total_award: '10000.00' };
  });
  delete = vi.fn().mockImplementation(async (id: string) => {
    this.payrolls.delete(id);
  });
}

describe('R&R Payroll Use Cases', () => {
  let repo: MockRnrPayrollRepository;

  beforeEach(() => {
    repo = new MockRnrPayrollRepository();
  });

  describe('CreateRnrPayrollUseCase', () => {
    it('creates payroll with validated schema inputs', async () => {
      const useCase = new CreateRnrPayrollUseCase(repo);
      const res = await useCase.execute({
        proposal_id: 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11',
        is_rfctlarr_mode: true,
      });
      expect(res.isSuccess).toBe(true);
      expect(res.value!.proposal_id).toBe('a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11');
      expect(res.value!.is_rfctlarr_mode).toBe(true);
      expect(res.value!.state).toBe('DRAFTING');
    });

    it('creates payroll with validated Direct Purchase acq_mode_id', async () => {
      const useCase = new CreateRnrPayrollUseCase(repo);
      const res = await useCase.execute({
        proposal_id: 'd2202845-e43e-4df5-a874-76a03b61138f',
        acq_mode_id: ACQ_MODE_ID.DIRECT_PURCHASE,
        is_rfctlarr_mode: false,
      });
      expect(res.isSuccess).toBe(true);
      expect(res.value!.proposal_id).toBe('d2202845-e43e-4df5-a874-76a03b61138f');
      expect(res.value!.acq_mode_id).toBe(ACQ_MODE_ID.DIRECT_PURCHASE);
      expect(res.value!.is_rfctlarr_mode).toBe(false);
    });

    it('rejects if proposal_id is missing', async () => {
      const useCase = new CreateRnrPayrollUseCase(repo);
      const res = await useCase.execute({
        proposal_id: '',
      });
      expect(res.isFailure).toBe(true);
      expect(res.error).toContain('Validation failed');
    });

    it('propagates a repository mode conflict as a Fail, not an exception (BR-65)', async () => {
      const conflictRepo = new MockRnrPayrollRepository();
      conflictRepo.create = vi.fn().mockResolvedValue(
        Fail('ACQ_MODE_CONFLICT: payroll requested acq_mode_id=1 but proposal is acq_mode_id=2')
      );

      const createUseCase = new CreateRnrPayrollUseCase(conflictRepo);
      const res = await createUseCase.execute({
        proposal_id: 'a0000000-0000-4000-8000-000000000001',
      });

      expect(res.isFailure).toBe(true);
      if (res.isFailure) expect(res.error).toContain('ACQ_MODE_CONFLICT');
      expect(conflictRepo.payrolls.size).toBe(0);
    });
  });

  describe('AddRnrPayrollLineUseCase', () => {
    it('calculates amount via Decimal.js and attaches rate_snapshot', async () => {
      const createUseCase = new CreateRnrPayrollUseCase(repo);
      const pRes = await createUseCase.execute({ proposal_id: 'a0000000-0000-4000-8000-000000000001' });
      const payrollId = pRes.value!.id;

      const addLineUseCase = new AddRnrPayrollLineUseCase(repo);
      const res = await addLineUseCase.execute({
        payroll_id: payrollId,
        line_kind: 'ASSET',
        paf_id: 'PAF001',
        paf_asset_id: 'ASSET-101',
        payee_name: 'Shri Ram',
        quantity: '10.5',
        unit: 'sqm',
        sor_rate_code: 'PWD_MASONRY',
        rate_per_unit: '2500.50',
      });

      expect(res.isSuccess).toBe(true);
      // 10.5 * 2500.50 = 26255.25
      expect(res.value!.amount).toBe('26255.25');
      expect(res.value!.rate_snapshot).toBeDefined();
      expect(res.value!.rate_snapshot.valuation_type).toBe('SOR_RATE_BOOK');
      expect(repo.recomputeTotal).toHaveBeenCalledWith(payrollId);
    });

    it('enforces anti-double-award invariant (rejects duplicate asset)', async () => {
      const createUseCase = new CreateRnrPayrollUseCase(repo);
      const pRes = await createUseCase.execute({ proposal_id: 'a0000000-0000-4000-8000-000000000001' });
      const payrollId = pRes.value!.id;

      const addLineUseCase = new AddRnrPayrollLineUseCase(repo);
      await addLineUseCase.execute({
        payroll_id: payrollId,
        line_kind: 'ASSET',
        paf_id: 'PAF001',
        paf_asset_id: 'ASSET-DUPLICATE',
        payee_name: 'First Payee',
        rate_per_unit: '1000.00',
        quantity: 1,
      });

      // Second attempt with the same asset_id
      const res2 = await addLineUseCase.execute({
        payroll_id: payrollId,
        line_kind: 'ASSET',
        paf_id: 'PAF002',
        paf_asset_id: 'ASSET-DUPLICATE',
        payee_name: 'Second Payee',
        rate_per_unit: '1000.00',
        quantity: 1,
      });

      expect(res2.isFailure).toBe(true);
      expect(res2.error).toContain('Anti-Double-Award Violation');
    });

    it('handles expert certificate amount without SOR rate lookup', async () => {
      const createUseCase = new CreateRnrPayrollUseCase(repo);
      const pRes = await createUseCase.execute({ proposal_id: 'a0000000-0000-4000-8000-000000000001' });
      const payrollId = pRes.value!.id;

      const addLineUseCase = new AddRnrPayrollLineUseCase(repo);
      const res = await addLineUseCase.execute({
        payroll_id: payrollId,
        line_kind: 'ASSET',
        paf_id: 'PAF001',
        paf_asset_id: 'ASSET-EXPERT',
        payee_name: 'Forest Certified Holder',
        expert_amount: '75000.00',
        valuation_cert_file_ids: ['FILE-FOREST-01'],
      });

      expect(res.isSuccess).toBe(true);
      expect(res.value!.amount).toBe('75000.00');
      expect(res.value!.rate_snapshot.valuation_type).toBe('EXPERT_CERTIFICATE');
    });
  });

  describe('GenerateVulnerabilityLinesUseCase', () => {
    it('generates vulnerability lines and recomputes total', async () => {
      const createUseCase = new CreateRnrPayrollUseCase(repo);
      const pRes = await createUseCase.execute({ proposal_id: 'a0000000-0000-4000-8000-000000000001' });
      const payrollId = pRes.value!.id;

      const vulnUseCase = new GenerateVulnerabilityLinesUseCase(repo);
      const res = await vulnUseCase.execute({
        payroll_id: payrollId,
        paf_id: 'PAF001',
      });

      expect(res.isSuccess).toBe(true);
      expect(res.value!.count).toBe(2);
      expect(res.value!.total_extra).toBe('45000.00');
      expect(repo.recomputeTotal).toHaveBeenCalledWith(payrollId);
    });
  });

  describe('PublishRnrAwardUseCase', () => {
    it('rejects publish unless payroll is in CmdSanction state (M7-5 gate)', async () => {
      const createUseCase = new CreateRnrPayrollUseCase(repo);
      const pRes = await createUseCase.execute({ proposal_id: 'a0000000-0000-4000-8000-000000000001' });
      const payrollId = pRes.value!.id;

      const publishUseCase = new PublishRnrAwardUseCase(repo);
      const res = await publishUseCase.execute({
        payroll_id: payrollId,
        published_by: 'OFFICER_01',
      });

      expect(res.isFailure).toBe(true);
      expect(res.error).toContain('CMD_SANCTION');
    });

    it('allocates award number and advances state to RNR_AWARD_APPROVED', async () => {
      const createUseCase = new CreateRnrPayrollUseCase(repo);
      const pRes = await createUseCase.execute({ proposal_id: 'a0000000-0000-4000-8000-000000000001' });
      const payrollId = pRes.value!.id;

      // Walk the canonical machine up to the publish precondition stage (rnrConfig SSoT)
      const updateUseCase = new UpdateRnrPayrollStateUseCase(repo);
      const chain = [
        rnrConfig.payrollStates.UNIT_SUBMITTED,
        rnrConfig.payrollStates.AREA_VETTING,
        rnrConfig.payrollStates.HQ_VETTING,
        rnrConfig.payrollStates.DIRECTOR_CONSENT,
        rnrConfig.payrollStates.CMD_SANCTION,
      ];
      for (const stage of chain) {
        const step = await updateUseCase.execute({ id: payrollId, state: stage });
        expect(step.isSuccess).toBe(true);
      }

      const publishUseCase = new PublishRnrAwardUseCase(repo);
      const res = await publishUseCase.execute({
        payroll_id: payrollId,
        published_by: 'OFFICER_01',
        website_url: 'https://example.com/awards',
        village_pasting_confirmed: true,
      });

      expect(res.isSuccess).toBe(true);
      expect(res.value!.state).toBe('RNR_AWARD_APPROVED');
      expect(res.value!.rr_award_no).toBe('RNR/a0000000-0000-4000-8000-000000000001/0001');
      expect(res.value!.meta).toContain('award_publication');
    });
  });

  describe('UpdateRnrPayrollStateUseCase', () => {
    it('allows valid transition DRAFTING -> UNIT_SUBMITTED', async () => {
      const createUseCase = new CreateRnrPayrollUseCase(repo);
      const pRes = await createUseCase.execute({ proposal_id: 'a0000000-0000-4000-8000-000000000001' });
      const payrollId = pRes.value!.id;

      const updateUseCase = new UpdateRnrPayrollStateUseCase(repo);
      const res = await updateUseCase.execute({
        id: payrollId,
        state: 'UNIT_SUBMITTED',
      });

      expect(res.isSuccess).toBe(true);
      expect(res.value!.state).toBe('UNIT_SUBMITTED');
    });

    it('rejects invalid transition DRAFTING -> RNR_AWARD_APPROVED directly', async () => {
      const createUseCase = new CreateRnrPayrollUseCase(repo);
      const pRes = await createUseCase.execute({ proposal_id: 'a0000000-0000-4000-8000-000000000001' });
      const payrollId = pRes.value!.id;

      const updateUseCase = new UpdateRnrPayrollStateUseCase(repo);
      const res = await updateUseCase.execute({
        id: payrollId,
        state: 'RNR_AWARD_APPROVED',
      });

      expect(res.isFailure).toBe(true);
      expect(res.error).toContain('Cannot transition');
    });
  });

  describe('RnrPayrollQueryService', () => {
    it('returns eligible families for proposal', async () => {
      const queryService = new RnrPayrollQueryService(repo);
      const res = await queryService.getEligibleFamilies('c838e154-18ef-4171-be19-86f773ecb1e7');
      expect(res.isSuccess).toBe(true);
      expect(res.value!.length).toBe(1);
      expect(res.value![0].family_head_name).toBe('Test Head');
    });
  });
});
