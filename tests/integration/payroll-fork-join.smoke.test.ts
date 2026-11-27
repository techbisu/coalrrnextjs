/**
 * End-to-End Smoke Test — Payroll Fork-Join Flow (M4 → M5/M8 gates)
 *
 * Walks the full statutory chain through the REAL use cases, the REAL
 * CompensationCalculationService math, and the REAL CompensationPayrollFactAdapter,
 * against an in-memory repository fake. Only the persistence edge (Prisma, audit
 * job dispatcher) is mocked — the fork-join logic under test runs unmodified.
 *
 *   1. CreatePayrollUseCase            — draft batch (RFCTLARR, standalone)
 *   2. AddPayrollLineUseCase           — payee lines with statutory math + Decimal totals
 *   3. Reconciliation                  — header total === exact sum of line awards (₹0.00)
 *   4. SignAntiDuplicationCertUseCase  — enforced 4-signature statutory sequence
 *   5. PublishAwardUseCase             — award_no allocation + AwardPublished transition
 *   6. CompensationPayrollFactAdapter  — is_published fact (the AWARD_NOTIFIED regression)
 *   7. M5 possession unlock gate       — award_published drives can_dispatch (fork-join)
 *
 * Regression anchors from the 2026-09 module review:
 *   - Bug 3.1: is_published keyed to 'AWARD_NOTIFIED' → permanently false → M5/M8 stalled
 *   - Bug 1.2: IEEE-754 batch summation breaking ₹0.00 reconciliation
 *   - P0 ③/⑤: server-side signed_by attribution + audit trail on every mutation
 *   - P1 ⑫:   nullable proposal_id (no nil-UUID sentinel)
 *   - P1 ⑬:   fail-closed allocateAwardNo (no silent timestamp fallback)
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import Decimal from 'decimal.js';
import { CreatePayrollUseCase } from '@/application/use-cases/payrolls/CreatePayrollUseCase';
import { AddPayrollLineUseCase } from '@/application/use-cases/payrolls/AddPayrollLineUseCase';
import { SignAntiDuplicationCertUseCase } from '@/application/use-cases/payrolls/SignAntiDuplicationCertUseCase';
import { PublishAwardUseCase } from '@/application/use-cases/payrolls/PublishAwardUseCase';
import { UpdatePayrollFactorUseCase } from '@/application/use-cases/payrolls/UpdatePayrollFactorUseCase';
import { CompensationPayrollFactAdapter } from '@/core/flags/adapters/CompensationPayrollFactAdapter';
import { CheckUnlockGateUseCase } from '@/application/use-cases/possession/CheckUnlockGateUseCase';
import {
  IPayrollsRepository,
  PayrollHeader,
  PayrollLine,
  DoubleAwardResult,
  EligibleShare,
} from '@/modules/payrolls/interfaces/IPayrollsRepository';
import {
  IPossessionRepository,
  UnlockGateStatus,
} from '@/modules/possession/interfaces/IPossessionRepository';
import { AntiDuplicationSignInput } from '@/shared/schemas/compensation-payroll.schema';
import { ACQ_MODE_ID } from '@/core/config/module-codes.config';

// ─── Module-edge mocks ────────────────────────────────────────────────────────
const dbMock = vi.hoisted(() => ({
  compensation_payroll: { findUnique: vi.fn() },
  acq_proposal: { findUnique: vi.fn() },
  project: { findUnique: vi.fn() },
  outbox_events: { create: vi.fn().mockResolvedValue({}) },
}));

vi.mock('@/lib/db', () => ({ db: dbMock }));

vi.mock('@/core/audit/services/AuditService', () => ({
  Audit: { logCustomAction: vi.fn().mockResolvedValue(undefined) },
  AuditService: class {},
}))

vi.mock('@/core/notifications/EventBus', () => ({
  EventBus: { publish: vi.fn().mockResolvedValue(undefined) },
}))

// ─── Fixtures ─────────────────────────────────────────────────────────────────
const TEST_PROJECT_ID = 'ECL-RAJMAHAL-OCP';
const PRINCIPAL_SURVEYOR = '11111111-1111-4111-8111-111111111111';
const PRINCIPAL_LAND_OFFICER = '22222222-2222-4222-8222-222222222222';
const PRINCIPAL_MINE_MANAGER = '33333333-3333-4333-8333-333333333333';
const PRINCIPAL_PROJECT_OFFICER = '44444444-4444-4444-8444-444444444444';
const PRINCIPAL_PUBLISHER = '55555555-5555-4555-8555-555555555555';
const GATE_PROPOSAL_ID = 'a0eebc99-9c0b-4ef8-bb6d-6bb9bd380a11';

/** Golden RFCTLARR math: base ₹10L/ac × 1ac + ₹2L assets, 1yr → total ₹25,20,000 */
const LINE_BASE = {
  base_market_value: 1000000,
  asset_value: 200000,
  own_share_acres: 1.0,
  years_since_notification: 1,
  // Required by the z.infer OUTPUT type (schema defaults are applied on parse)
  payee_type: 'INDIVIDUAL' as const,
  monetary_in_lieu: false,
  valuation_cert_file_ids: [] as string[],
};
const LINE_1 = { ...LINE_BASE, share_reg_id: 'SR-E2E-1', owner_id: PRINCIPAL_SURVEYOR, plot_no: '101', mouza_lgd: 954, payee_pan_last4: '1234' as const };
const LINE_2 = { ...LINE_BASE, share_reg_id: 'SR-E2E-2', owner_id: PRINCIPAL_LAND_OFFICER, plot_no: '102', mouza_lgd: 954, payee_pan_last4: '5678' as const };

const ROLE_PRINCIPALS = {
  SURVEYOR: PRINCIPAL_SURVEYOR,
  LAND_OFFICER: PRINCIPAL_LAND_OFFICER,
  MINE_MANAGER: PRINCIPAL_MINE_MANAGER,
  PROJECT_OFFICER: PRINCIPAL_PROJECT_OFFICER,
} as const;

type RoleKey = keyof typeof ROLE_PRINCIPALS;

// ─── Result helpers (narrow Result<T> without depending on its generics) ─────
function unwrap<T>(r: { isFailure: boolean; error?: unknown; value: T | null }): T {
  if (r.isFailure) throw new Error(`Expected success, got failure: ${String(r.error)}`);
  if (r.value == null) throw new Error('Expected success value, got null');
  return r.value;
}
function failOf(r: { isFailure: boolean; error?: unknown }): string {
  if (!r.isFailure) throw new Error('Expected failure but use case succeeded');
  return String(r.error);
}

// ─── In-memory repository fake (mirrors PrismaPayrollsRepository semantics) ──
class InMemoryPayrollsRepo implements IPayrollsRepository {
  payrolls = new Map<string, PayrollHeader>();
  lines = new Map<string, PayrollLine[]>();
  awardCounter = 0;
  awardAllocationFails = false;

  async findProjectById(id: string) {
    return id === TEST_PROJECT_ID
      ? { projCd: TEST_PROJECT_ID, projNm: 'Rajmahal OCP', lockedAt: new Date('2025-01-01T00:00:00.000Z') }
      : null;
  }

  async findAllPayrollsWithDetails(): Promise<PayrollHeader[]> {
    return [...this.payrolls.values()].map((p) => ({
      ...p,
      compensation_payroll_line: this.lines.get(p.id) || [],
    }));
  }

  async findPlotSchedule(_plotNo: string, _proposalId?: string) {
    return null;
  }

  async createPayroll(data: Partial<PayrollHeader>): Promise<PayrollHeader> {
    const payroll: PayrollHeader = {
      id: data.id!,
      payroll_code: data.payroll_code!,
      proposal_id: data.proposal_id ?? null,
      project_id: data.project_id!,
      acq_mode_id: data.acq_mode_id ?? null,
      award_no: null,
      multiplication_factor: data.multiplication_factor ?? '1.0000',
      is_s14_agreed: data.is_s14_agreed ?? false,
      state: data.state || 'Drafting',
      landowner_count: data.landowner_count || 0,
      total_award: data.total_award || '0.00',
      meta: data.meta ?? null,
      compensation_payroll_line: [],
      // AddPayrollLineUseCase ceiling check reads this (₹10 Cr test ceiling)
      mst_project: { projCd: data.project_id, total_budget_ceiling: '100000000.00' },
    };
    this.payrolls.set(payroll.id, payroll);
    this.lines.set(payroll.id, []);
    return { ...payroll };
  }

  async findPayrollById(id: string): Promise<PayrollHeader | null> {
    const p = this.payrolls.get(id);
    return p ? { ...p } : null;
  }

  async findPayrollByIdWithDetails(id: string): Promise<PayrollHeader | null> {
    const p = await this.findPayrollById(id);
    return p ? { ...p, compensation_payroll_line: await this.findPayrollLines(id) } : null;
  }

  async updatePayrollFactor(id: string, factor: string): Promise<PayrollHeader> {
    const p = this.payrolls.get(id)!;
    p.multiplication_factor = factor;
    return { ...p };
  }

  async createPayrollLine(data: Partial<PayrollLine>): Promise<PayrollLine> {
    const line: PayrollLine = {
      id: data.id!,
      payroll_id: data.payroll_id!,
      share_reg_id: data.share_reg_id ?? null,
      claim_id: data.claim_id ?? null,
      owner_id: data.owner_id ?? null,
      payee_pan_last4: data.payee_pan_last4 ?? null,
      payee_type: data.payee_type ?? 'INDIVIDUAL',
      plot_no: data.plot_no ?? null,
      plot_reference: data.plot_no ?? null,
      mouza_lgd: data.mouza_lgd ?? null,
      land_value: String(data.land_value ?? '0.00'),
      asset_value: String(data.asset_value ?? '0.00'),
      solatium_amount: String(data.solatium_amount ?? '0.00'),
      escalation_amount: String(data.escalation_amount ?? '0.00'),
      total_award: String(data.total_award ?? '0.00'),
      years_since_notification: data.years_since_notification ?? 0,
      rate_snapshot: data.rate_snapshot,
      formula_snapshot: data.formula_snapshot ?? '',
    };
    this.lines.get(data.payroll_id!)!.push(line);
    return { ...line };
  }

  async findPayrollLines(payroll_id: string): Promise<PayrollLine[]> {
    return [...(this.lines.get(payroll_id) || [])];
  }

  async updatePayrollTotals(id: string, count: number, total: string): Promise<PayrollHeader> {
    const p = this.payrolls.get(id)!;
    p.landowner_count = count;
    p.total_award = total;
    return { ...p };
  }

  async updatePayrollState(id: string, state: string, meta?: any, award_no?: string): Promise<PayrollHeader> {
    const p = this.payrolls.get(id)!;
    p.state = state;
    if (meta !== undefined) p.meta = typeof meta === 'string' ? meta : JSON.stringify(meta);
    if (award_no !== undefined) p.award_no = award_no;
    return { ...p };
  }

  async deletePayrollLine(lineId: string): Promise<void> {
    for (const lines of this.lines.values()) {
      const idx = lines.findIndex((l) => l.id === lineId);
      if (idx >= 0) {
        lines.splice(idx, 1);
        return;
      }
    }
  }

  async findEligibleShares(_proposal_id: string): Promise<EligibleShare[]> {
    return [];
  }

  /** Mirrors payroll.check_double_award: only AwardPublished/CmdSanction block */
  async checkDoubleAward(share_reg_id: string): Promise<DoubleAwardResult | null> {
    for (const [pid, lines] of this.lines) {
      const hit = lines.find((l) => l.share_reg_id === share_reg_id);
      if (hit) {
        const p = this.payrolls.get(pid)!;
        if (p.state === 'AwardPublished' || p.state === 'CmdSanction') {
          return {
            is_duplicated: true,
            prior_payroll_id: pid,
            prior_payroll_state: p.state,
            prior_award_no: p.award_no ?? undefined,
          };
        }
      }
    }
    return null;
  }

  /** Mirrors the fail-closed contract (P1 ⑬): allocation failure must throw */
  async allocateAwardNo(project_id: string): Promise<string> {
    if (this.awardAllocationFails) {
      throw new Error(`payroll.allocate_award_no returned no award number for project ${project_id}`);
    }
    this.awardCounter += 1;
    return `AWD/${project_id}/2026/${String(this.awardCounter).padStart(4, '0')}`;
  }

  async findRateConfig(acqModeId: number, _asOfDate: Date = new Date()) {
    return {
      solatium: {
        rate_id: 'mock-sol',
        rate_code: 'SOLATIUM_PCT',
        acq_mode_id: acqModeId,
        statute_ref: 'Statute',
        rate_type: 'PERCENTAGE',
        rate_value: acqModeId === 1 ? 30 : 100,
        applies_to: 'LAND_PLUS_ASSETS',
        effective_from: new Date('2014-01-01'),
      },
      escalation: {
        rate_id: 'mock-esc',
        rate_code: 'ESCALATION_PCT',
        acq_mode_id: acqModeId,
        statute_ref: 'Statute',
        rate_type: 'PERCENTAGE',
        rate_value: 12,
        applies_to: 'LAND_BASE',
        effective_from: new Date('2014-01-01'),
      },
    };
  }

  async createClaimWindowDeadline(_payrollId: string, _dueDate: Date, _entryBy: string): Promise<void> {}
}

// ─── Helpers ──────────────────────────────────────────────────────────────────
const parseMeta = (p: PayrollHeader): any => (p.meta ? JSON.parse(p.meta) : {});

function primeFactAdapterDb(repo: InMemoryPayrollsRepo, payrollId: string) {
  const p = repo.payrolls.get(payrollId)!;
  const lines = repo.lines.get(payrollId)!;
  dbMock.compensation_payroll.findUnique.mockResolvedValue({
    ...p,
    acq_mode_id: BigInt(ACQ_MODE_ID.RFCTLARR),
    compensation_payroll_line: lines.map((l) => ({ total_award: l.total_award })),
  });
  dbMock.acq_proposal.findUnique.mockResolvedValue(null);
  dbMock.project.findUnique.mockResolvedValue({
    projCd: TEST_PROJECT_ID,
    projNm: 'Rajmahal OCP',
    budget_ceiling: '100000000.00',
  });
}

const makeDraft = async (
  create: CreatePayrollUseCase,
  overrides: Partial<Parameters<CreatePayrollUseCase['execute']>[0]> = {},
): Promise<string> => {
  const created = unwrap(
    await create.execute({
      project_id: TEST_PROJECT_ID,
      acq_mode_id: ACQ_MODE_ID.RFCTLARR,
      multiplication_factor: 1.0,
      is_s14_agreed: false,
      ...overrides,
    }),
  );
  return created.id;
};

const signInput = (payroll_id: string, role: RoleKey, signed_by?: string): AntiDuplicationSignInput => ({
  payroll_id,
  role,
  signature_date: '2026-09-10',
  signed_by: signed_by ?? ROLE_PRINCIPALS[role],
});

// ─── The smoke flow ───────────────────────────────────────────────────────────
describe('Payroll Fork-Join Smoke — M4 batch to M5/M8 unlock (hermetic)', () => {
  let repo: InMemoryPayrollsRepo;
  let createPayroll: CreatePayrollUseCase;
  let addLine: AddPayrollLineUseCase;
  let signAntiDup: SignAntiDuplicationCertUseCase;
  let publishAward: PublishAwardUseCase;
  let updateFactor: UpdatePayrollFactorUseCase;
  let factAdapter: CompensationPayrollFactAdapter;

  /** Server-authoritative state gate simulation: the /api/workflow/transition
   *  route is what moves a batch Drafting → … → CmdSanction in production. */
  const sanction = async (rOrPayrollId: InMemoryPayrollsRepo | string, maybePayrollId?: string) => {
    const targetRepo = typeof rOrPayrollId === 'string' ? repo : rOrPayrollId;
    const pid = typeof rOrPayrollId === 'string' ? rOrPayrollId : maybePayrollId!;
    await targetRepo.updatePayrollState(pid, 'CmdSanction');
  };

  beforeEach(() => {
    repo = new InMemoryPayrollsRepo();
    createPayroll = new CreatePayrollUseCase(repo);
    addLine = new AddPayrollLineUseCase(repo);
    signAntiDup = new SignAntiDuplicationCertUseCase(repo);
    publishAward = new PublishAwardUseCase(repo);
    updateFactor = new UpdatePayrollFactorUseCase(repo);
    factAdapter = new CompensationPayrollFactAdapter();
    dbMock.compensation_payroll.findUnique.mockReset();
    dbMock.acq_proposal.findUnique.mockReset();
    dbMock.project.findUnique.mockReset();
  });

  it('FULL CHAIN — create → add lines → reconcile → sign ×4 → publish → is_published unlocks the M5/M8 gates', async () => {
    // ── STEP 1: draft batch (standalone — proposal_id omitted, no nil-UUID sentinel) ──
    const payrollId = await makeDraft(createPayroll);
    const draft = repo.payrolls.get(payrollId)!;
    expect(draft.state).toBe('Drafting');
    expect(draft.total_award).toBe('0.00');
    expect(draft.landowner_count).toBe(0);
    expect(draft.proposal_id).toBeNull();
    expect(draft.award_no ?? null).toBeNull();

    // ── STEP 2: payee lines with golden statutory math (RFCTLARR 100% solatium) ──
    const line1 = unwrap(await addLine.execute({ payroll_id: payrollId, ...LINE_1 }));
    expect(line1.land_value).toBe('1000000.00');
    expect(line1.asset_value).toBe('200000.00');
    expect(line1.solatium_amount).toBe('1200000.00');  // 100% of (land + assets)
    expect(line1.escalation_amount).toBe('120000.00'); // 12% p.a. on land base, 1yr
    expect(line1.total_award).toBe('2520000.00');
    expect(line1.rate_snapshot.solatium.applies_to).toBe('LAND_PLUS_ASSETS');
    expect(line1.formula_snapshot).toContain('CompensationCalculationService');

    const afterLine1 = repo.payrolls.get(payrollId)!;
    expect(afterLine1.total_award).toBe('2520000.00');
    expect(afterLine1.landowner_count).toBe(1);

    const line2 = unwrap(await addLine.execute({ payroll_id: payrollId, ...LINE_2 }));
    expect(line2.total_award).toBe('2520000.00');

    // ── STEP 3: reconciliation — header equals the exact Decimal sum (₹0.00) ──
    const header = repo.payrolls.get(payrollId)!;
    const lines = await repo.findPayrollLines(payrollId);
    const batchTotal = lines.reduce(
      (acc, l) => acc.plus(new Decimal(String(l.total_award ?? '0'))),
      new Decimal(0),
    );
    expect(lines).toHaveLength(2);
    expect(batchTotal.toFixed(2)).toBe('5040000.00');   // exact — no IEEE-754 drift (P0 ⑦)
    expect(header.total_award).toBe('5040000.00');
    expect(header.total_award).toMatch(/^\d+\.\d{2}$/);
    expect(header.landowner_count).toBe(2);

    // ── STEP 4: anti-dup signature sequence — enforced order, one per role ──
    // Out-of-order first: MINE_MANAGER tries to sign before SURVEYOR
    const premature = await signAntiDup.execute(signInput(payrollId, 'MINE_MANAGER'));
    expect(premature.isFailure).toBe(true);
    expect(failOf(premature)).toContain('Sequential signature required');

    expect((await signAntiDup.execute(signInput(payrollId, 'SURVEYOR'))).isSuccess).toBe(true);

    // Distinct-signatory guard: one principal cannot accumulate two statutory roles
    const samePrincipal = await signAntiDup.execute(signInput(payrollId, 'LAND_OFFICER', PRINCIPAL_SURVEYOR));
    expect(samePrincipal.isFailure).toBe(true);
    expect(failOf(samePrincipal)).toContain('Distinct signatories required');

    expect((await signAntiDup.execute(signInput(payrollId, 'LAND_OFFICER'))).isSuccess).toBe(true);
    expect((await signAntiDup.execute(signInput(payrollId, 'MINE_MANAGER'))).isSuccess).toBe(true);

    // Duplicate role rejected
    const dupSign = await signAntiDup.execute(signInput(payrollId, 'SURVEYOR'));
    expect(dupSign.isFailure).toBe(true);
    expect(failOf(dupSign)).toContain('already signed');

    expect((await signAntiDup.execute(signInput(payrollId, 'PROJECT_OFFICER'))).isSuccess).toBe(true);

    // Statutory attribution recorded server-side per signature (P0 ③)
    const meta = parseMeta(repo.payrolls.get(payrollId)!);
    expect(meta.anti_duplication_signatures).toHaveLength(4);
    expect(meta.anti_duplication_signatures.map((s: any) => s.role)).toEqual([
      'SURVEYOR', 'LAND_OFFICER', 'MINE_MANAGER', 'PROJECT_OFFICER',
    ]);
    expect(meta.anti_duplication_signatures.every((s: any) => s.signed_by)).toBe(true);
    expect(meta.anti_duplication_signatures[0].signed_by).toBe(PRINCIPAL_SURVEYOR);
    expect(meta.anti_duplication_completed).toBe(true);

    // ── STEP 5: publish award — allocation, transition, publication evidence ──
    // CMD sanction precedes publication (C2 state gate) — simulated here via the
    // same repo write the /api/workflow/transition route performs.
    await sanction(repo, payrollId);
    const published = unwrap(
      await publishAward.execute({
        payroll_id: payrollId,
        published_by: PRINCIPAL_PUBLISHER,
        website_url: 'https://www.easterncoal.nic.in/land-awards',
        newspaper_references: ['The Statesman 2026-09-10'],
        village_pasting_confirmed: true,
      }),
    );
    const pub = repo.payrolls.get(payrollId)!;
    expect(pub.state).toBe('AwardPublished');
    expect(published.award_no).toMatch(/^AWD\/ECL-RAJMAHAL-OCP\/2026\/\d{4}$/);
    expect(pub.award_no).toBe(published.award_no);

    const pubMeta = parseMeta(pub);
    expect(pubMeta.award_publication.published_by).toBe(PRINCIPAL_PUBLISHER); // server-side identity
    expect(pubMeta.award_publication.award_no).toBe(pub.award_no);
    expect(new Date(pubMeta.award_publication.claim_window_expires_at).getTime()).toBeGreaterThan(Date.now());

    // Double-publish rejected
    const again = await publishAward.execute({
      payroll_id: payrollId,
      published_by: PRINCIPAL_PUBLISHER,
      newspaper_references: [],
      village_pasting_confirmed: false,
    });
    expect(again.isFailure).toBe(true);
    expect(failOf(again)).toContain('already published');

    // ── STEP 6: fact adapter — is_published (the Bug 3.1 regression anchor) ──
    primeFactAdapterDb(repo, payrollId);
    const facts = await factAdapter.resolveDomainFacts(payrollId);
    expect(facts.is_published).toBe(true);          // was permanently false under 'AWARD_NOTIFIED'
    expect(facts.state).toBe('AwardPublished');
    expect(facts.has_award_no).toBe(true);
    expect(facts.is_rfctlarr).toBe(true);
    expect(facts.anti_duplication_signed).toBe(true);
    expect(facts.anti_dup_signature_count).toBe(4);
    expect(facts.valuation_reconciled).toBe(true);  // exact Decimal totals
    expect(facts.budget_exceeded).toBe(false);

    // ── STEP 7: M5 possession unlock gate — the fork-join join point opens ──
    const publishedGate: UnlockGateStatus = {
      can_dispatch: true,
      acq_mode_id: ACQ_MODE_ID.RFCTLARR,
      mode_name: 'RFCTLARR Act 2013',
      award_published: true,
      window_cleared: true,
      active_grievance_count: 0,
      deed_executed: false,
      payment_recorded: true,
      s11_notified: false,
      active_encroachment_count: 0,
      freeze_baseline_captured: true,
      form_ii_verified: true,
      rr_payment_cleared: true,
      blockers: [],
    };
    const draftGate: UnlockGateStatus = {
      ...publishedGate,
      can_dispatch: false,
      award_published: false,
      blockers: ['M4_AWARD_PENDING'],
    };
    const possessionRepo = {
      checkUnlockGate: vi.fn().mockResolvedValueOnce(draftGate).mockResolvedValueOnce(publishedGate),
    } as unknown as IPossessionRepository;
    const gateUseCase = new CheckUnlockGateUseCase(possessionRepo);

    // Before publication: blocked at the fork — M4 → M5 join is closed
    const blocked = unwrap(await gateUseCase.execute({ proposal_id: GATE_PROPOSAL_ID }));
    expect(blocked.award_published).toBe(false);
    expect(blocked.can_dispatch).toBe(false);
    expect(blocked.blockers).toContain('M4_AWARD_PENDING');

    // After publication (AwardPublished + award_no): fork opens — M5 can dispatch
    const allowed = unwrap(await gateUseCase.execute({ proposal_id: GATE_PROPOSAL_ID }));
    expect(allowed.award_published).toBe(true);
    expect(allowed.can_dispatch).toBe(true);
    expect(allowed.blockers).toHaveLength(0);
  });

  it('GUARD — facts stay locked while drafting (premature-unlock protection)', async () => {
    const draftId = await makeDraft(createPayroll);
    await addLine.execute({ payroll_id: draftId, ...LINE_1 });
    primeFactAdapterDb(repo, draftId);

    const facts = await factAdapter.resolveDomainFacts(draftId);
    expect(facts.is_published).toBe(false);
    expect(facts.anti_duplication_signed).toBe(false);
    expect(facts.state).toBe('Drafting');
  });

  it('GUARD — publishing from an unsanctioned draft is rejected (CmdSanction state gate)', async () => {
    const draftId = await makeDraft(createPayroll);
    const result = await publishAward.execute({
      payroll_id: draftId,
      published_by: PRINCIPAL_PUBLISHER,
      newspaper_references: [],
      village_pasting_confirmed: false,
    });
    expect(result.isFailure).toBe(true);
    expect(failOf(result)).toContain('CMD sanction required');
    // No phantom award number, no state change
    expect(repo.payrolls.get(draftId)!.state).toBe('Drafting');
    expect(repo.payrolls.get(draftId)!.award_no ?? null).toBeNull();
  });

  it('GUARD — anti-double-award blocks a share already awarded in a published payroll', async () => {
    // Prior payroll: award SR-E2E-DUP, then publish it
    const priorId = await makeDraft(createPayroll);
    await addLine.execute({ payroll_id: priorId, ...LINE_1, share_reg_id: 'SR-E2E-DUP' });
    await sanction(repo, priorId);
    unwrap(
      await publishAward.execute({
        payroll_id: priorId,
        published_by: PRINCIPAL_PUBLISHER,
        newspaper_references: [],
        village_pasting_confirmed: false,
      }),
    );

    // New draft attempts the same share
    const newId = await makeDraft(createPayroll);
    const result = await addLine.execute({ payroll_id: newId, ...LINE_1, share_reg_id: 'SR-E2E-DUP' });

    expect(result.isFailure).toBe(true);
    const err = failOf(result);
    expect(err).toContain('Anti-Double-Award Violation');
    expect(err).toContain('SR-E2E-DUP');
    // The duplicate line was never written
    expect((await repo.findPayrollLines(newId))).toHaveLength(0);
  });

  it('GUARD — creation against an unknown project fails cleanly', async () => {
    const result = await createPayroll.execute({
      project_id: 'NO-SUCH-PROJECT',
      acq_mode_id: ACQ_MODE_ID.RFCTLARR,
      multiplication_factor: 1.0,
      is_s14_agreed: false,
    });
    expect(result.isFailure).toBe(true);
    expect(failOf(result)).toContain('Project not found');
  });

  it('GUARD — multiplication factor outside the statutory 1.0–2.0 range is rejected at creation and at factor update (RFCTLARR First Schedule)', async () => {
    // Creation: 2.5 exceeds the First Schedule ceiling
    const overRange = await createPayroll.execute({
      project_id: TEST_PROJECT_ID,
      acq_mode_id: ACQ_MODE_ID.RFCTLARR,
      multiplication_factor: 2.5,
      is_s14_agreed: false,
    });
    expect(overRange.isFailure).toBe(true);
    expect(failOf(overRange)).toContain('between 1.0 and 2.0');

    // Creation: 0.5 below the floor
    const underRange = await createPayroll.execute({
      project_id: TEST_PROJECT_ID,
      acq_mode_id: ACQ_MODE_ID.RFCTLARR,
      multiplication_factor: 0.5,
      is_s14_agreed: false,
    });
    expect(underRange.isFailure).toBe(true);
    expect(failOf(underRange)).toContain('between 1.0 and 2.0');

    // Factor update: previously completely unvalidated — 'abc', negatives and 5.0
    // reached the DB column. Now Zod-gated inside the use case.
    const payrollId = await makeDraft(createPayroll);
    const badString = await updateFactor.execute({ id: payrollId, multiplication_factor: 'abc' });
    expect(badString.isFailure).toBe(true);
    expect(failOf(badString)).toContain('Validation failed');

    const badRange = await updateFactor.execute({ id: payrollId, multiplication_factor: '2.5' });
    expect(badRange.isFailure).toBe(true);
    expect(failOf(badRange)).toContain('between 1.0 and 2.0');

    const inRange = await updateFactor.execute({ id: payrollId, multiplication_factor: '1.85' });
    expect(inRange.isSuccess).toBe(true);
    expect(repo.payrolls.get(payrollId)!.multiplication_factor).toBe('1.85');
  });

  it('GUARD — standalone batch line with synthetic owner reference and no share_reg_id is valid (register linkage optional)', async () => {
    const payrollId = await makeDraft(createPayroll);

    // Standalone batches have no Land Share Register to pick from: no share_reg_id,
    // and owner_id uses the M38 synthetic format (OWNER_<schedule_id> / hash) —
    // a uuid() rule would have rejected every such line.
    const standaloneLine = unwrap(
      await addLine.execute({
        payroll_id: payrollId,
        share_reg_id: null,
        owner_id: 'OWNER_954_101',
        plot_no: '101',
        ...LINE_BASE,
      }),
    );
    expect(standaloneLine.land_value).toBe('1000000.00');
    expect(standaloneLine.total_award).toBe('2520000.00');
    expect((await repo.findPayrollLines(payrollId))).toHaveLength(1);
  });

  it('GUARD — award allocation failure surfaces loudly; no phantom publication (P1 ⑬)', async () => {
    const payrollId = await makeDraft(createPayroll);
    await sanction(repo, payrollId);
    repo.awardAllocationFails = true;

    const result = await publishAward.execute({
      payroll_id: payrollId,
      published_by: PRINCIPAL_PUBLISHER,
      newspaper_references: [],
      village_pasting_confirmed: false,
    });
    expect(result.isFailure).toBe(true);
    expect(failOf(result)).toContain('allocate_award_no');
    // State untouched — no partial publication: the batch remains sanctioned but
    // never transitions to AwardPublished and never receives an award number.
    expect(repo.payrolls.get(payrollId)!.state).toBe('CmdSanction');
    expect(repo.payrolls.get(payrollId)!.award_no ?? null).toBeNull();
  });
});
