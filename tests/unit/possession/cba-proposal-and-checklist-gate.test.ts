import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('@/lib/db', () => ({
  db: {
    $queryRaw: vi.fn(),
    $transaction: vi.fn(),
    acq_proposal: {
      findUnique: vi.fn(),
      create: vi.fn(),
    },
    possession_proposal: {
      findUnique: vi.fn(),
      findMany: vi.fn(),
      create: vi.fn(),
    },
    record: {
      findFirst: vi.fn(),
      findUnique: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
    },
    plot_schedule: {
      count: vi.fn(),
      findMany: vi.fn(),
      updateMany: vi.fn(),
    },
    checklist_requirement_rule: {
      findMany: vi.fn(),
    },
    checklist_submission: {
      findMany: vi.fn(),
    },
    checklist_entity_context: {
      upsert: vi.fn(),
    },
    entity_flag: {
      findMany: vi.fn(),
    },
    compensation_payroll: {
      findFirst: vi.fn(),
    },
    form_i_claim: {
      findFirst: vi.fn(),
    },
    grievance: {
      count: vi.fn(),
    },
    encroachment: {
      count: vi.fn(),
    },
    satellite_freeze: {
      count: vi.fn(),
    },
    document_instance: {
      findFirst: vi.fn(),
    },
    order: {
      findFirst: vi.fn(),
    },
    form_d_ledger: {
      findFirst: vi.fn(),
    },
    payroll: {
      findMany: vi.fn(),
    },
    exchange: {
      findFirst: vi.fn(),
    },
  },
}));

vi.mock('@/core/audit/services/AuditService', () => ({
  Audit: {
    logCustomAction: vi.fn().mockResolvedValue(undefined),
  },
}));

vi.mock('@/core/jobs/services/JobDispatcherService', () => ({
  jobDispatcher: {
    dispatch: vi.fn().mockResolvedValue({ jobId: 'job-cba-1' }),
  },
}));

import { db } from '@/lib/db';
import {
  ACQ_MODE_ID,
  CHECKABLE_ENTITY_TYPES,
  MODULE_CODES,
} from '@/core/config/module-codes.config';
import { WORKFLOW_STATES } from '@/core/workflow/config/workflow-states.config';
import { PossessionFactAdapter } from '@/core/flags/adapters/PossessionFactAdapter';
import { PossessionChecklistContextResolver } from '@/core/checklist/services/PossessionChecklistContextResolver';
import { ChecklistVerificationService } from '@/core/checklist/services/ChecklistVerificationService';
import { ConditionContextBuilder } from '@/core/flags/services/ConditionContextBuilder';
import { FactResolver } from '@/core/flags/services/FactResolver';
import { CreateCbaPossessionProposalUseCase } from '@/application/use-cases/possession/CreateCbaPossessionProposalUseCase';
import { DispatchPossessionUseCase } from '@/application/use-cases/possession/DispatchPossessionUseCase';
import { ERR_RFCTLARR_PAYMENT_PREREQUISITE } from '@/application/use-cases/possession/CheckUnlockGateUseCase';
import {
  Container,
  factResolver as coreFactResolver,
} from '@/infrastructure/di/modules/core.di';
import type {
  IPossessionRepository,
  PossessionRecordEntity,
  UnlockGateStatus,
} from '@/modules/possession/interfaces/IPossessionRepository';
import type { IEncroachmentRepository } from '@/modules/possession/interfaces/IEncroachmentRepository';

const PROPOSAL_ID = '11111111-1111-4111-8111-111111111111';
const OTHER_PROPOSAL_ID = '99999999-9999-4999-8999-999999999999';
const POSS_PROPOSAL_ID = '22222222-2222-4222-8222-222222222222';
const POSSESSION_ID = 'POSS-11111111-0001';

const CBA_CHECKLIST_RULES = [
  {
    chk_id: '00000000-0000-4000-8000-000000000001',
    chk_code: 'POSSESSION_CBA_CHK_01',
    module_code: MODULE_CODES.POSSESSION,
    title: 'Ownership & Notification Schedule Verified',
    is_mandatory: true,
    is_active: true,
    show_if: { op: 'eq', field: 'acq_mode_id', value: 1 },
    input_schema: { control_type: 'BOOLEAN_DECLARATION', stage_code: 'OPERATIONAL' },
  },
  {
    chk_id: '00000000-0000-4000-8000-000000000002',
    chk_code: 'POSSESSION_CBA_CHK_02',
    module_code: MODULE_CODES.POSSESSION,
    title: 'Section 11 Gazette Publication Verified',
    is_mandatory: true,
    is_active: true,
    show_if: { op: 'eq', field: 'acq_mode_id', value: 1 },
    input_schema: {
      control_type: 'BOOLEAN_DECLARATION',
      stage_code: 'OPERATIONAL',
      machine_verified: true,
      fact_key: 's11_notified',
    },
  },
  {
    chk_id: '00000000-0000-4000-8000-000000000003',
    chk_code: 'POSSESSION_CBA_CHK_03',
    module_code: MODULE_CODES.POSSESSION,
    title: 'Plot-wise Boundary & Area Reconciliation Verified',
    is_mandatory: true,
    is_active: true,
    show_if: { op: 'eq', field: 'acq_mode_id', value: 1 },
    input_schema: { control_type: 'BOOLEAN_DECLARATION', stage_code: 'OPERATIONAL' },
  },
  {
    chk_id: '00000000-0000-4000-8000-000000000004',
    chk_code: 'POSSESSION_CBA_CHK_04',
    module_code: MODULE_CODES.POSSESSION,
    title: 'Form-II Land Use Certificate Generated & Signed',
    is_mandatory: true,
    is_active: true,
    show_if: { op: 'eq', field: 'acq_mode_id', value: 1 },
    input_schema: {
      control_type: 'DOCUMENT_UPLOAD',
      stage_code: 'OPERATIONAL',
      machine_verified_optional_fact: 'is_form_ii_verified',
    },
  },
  {
    chk_id: '00000000-0000-4000-8000-000000000005',
    chk_code: 'POSSESSION_CBA_CHK_05',
    module_code: MODULE_CODES.POSSESSION,
    title: 'No Standing Encroachment / Eviction Clearance Verified',
    is_mandatory: true,
    is_active: true,
    show_if: { op: 'eq', field: 'acq_mode_id', value: 1 },
    input_schema: {
      control_type: 'BOOLEAN_DECLARATION',
      stage_code: 'OPERATIONAL',
      machine_verified: true,
      fact_key: 'no_active_encroachments',
    },
  },
  {
    chk_id: '00000000-0000-4000-8000-000000000006',
    chk_code: 'POSSESSION_CBA_CHK_06',
    module_code: MODULE_CODES.POSSESSION,
    title: 'Award Published & Form-III 21-Day Grievance Window Cleared',
    is_mandatory: true,
    is_active: true,
    show_if: { op: 'eq', field: 'acq_mode_id', value: 1 },
    input_schema: {
      control_type: 'BOOLEAN_DECLARATION',
      stage_code: 'OPERATIONAL',
      machine_verified: true,
      fact_key: 'is_form_iii_cleared',
    },
  },
  {
    chk_id: '00000000-0000-4000-8000-000000000007',
    chk_code: 'POSSESSION_CBA_CHK_07',
    module_code: MODULE_CODES.POSSESSION,
    title: 'PAF Compensation / R&R Disbursement Readiness Verified',
    is_mandatory: true,
    is_active: true,
    show_if: { op: 'eq', field: 'acq_mode_id', value: 1 },
    input_schema: { control_type: 'DOCUMENT_UPLOAD', stage_code: 'OPERATIONAL' },
  },
  {
    chk_id: '00000000-0000-4000-8000-000000000008',
    chk_code: 'POSSESSION_CBA_CHK_08',
    module_code: MODULE_CODES.POSSESSION,
    title: 'Site Handover Team, Survey Instruments & Notices Mobilized',
    is_mandatory: true,
    is_active: true,
    show_if: { op: 'eq', field: 'acq_mode_id', value: 1 },
    input_schema: { control_type: 'BOOLEAN_DECLARATION', stage_code: 'OPERATIONAL' },
  },
];

const MANUAL_CBA_RULE_IDS = [
  '00000000-0000-4000-8000-000000000001',
  '00000000-0000-4000-8000-000000000003',
  '00000000-0000-4000-8000-000000000004',
  '00000000-0000-4000-8000-000000000007',
  '00000000-0000-4000-8000-000000000008',
];

describe('Phase 14 Plan 05: CBA Possession Proposals (PP/<projCd>/<seq>), Context Resolver & 8-Item Dispatch Gate', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    ;(db.$queryRaw as any).mockReset();
  });

  describe('Core DI Registration (PossessionChecklistContextResolver & PossessionFactAdapter)', () => {
    it('registers PossessionChecklistContextResolver for MODULE_CODES.POSSESSION and PossessionFactAdapter in core.di.ts', () => {
      expect(Container.checklistRegistry.hasResolver(MODULE_CODES.POSSESSION)).toBe(true);
      const resolver = Container.checklistRegistry.getResolver(MODULE_CODES.POSSESSION);
      expect(resolver).toBeInstanceOf(PossessionChecklistContextResolver);
      expect(coreFactResolver.normalizeEntityType(MODULE_CODES.POSSESSION)).toBe(
        CHECKABLE_ENTITY_TYPES.POSSESSION_RECORD
      );
      expect(coreFactResolver.normalizeEntityType(CHECKABLE_ENTITY_TYPES.POSSESSION_RECORD)).toBe(
        CHECKABLE_ENTITY_TYPES.POSSESSION_RECORD
      );
    });
  });

  describe('PossessionFactAdapter & PossessionChecklistContextResolver', () => {
    it('resolves authoritative facts by possession_id', async () => {
      ;(db.$queryRaw as any)
        .mockResolvedValueOnce([
          {
            possession_id: POSSESSION_ID,
            poss_proposal_id: POSS_PROPOSAL_ID,
            proposal_id: PROPOSAL_ID,
            schedule_ids: [BigInt(101), BigInt(102)],
            geofence_valid: false,
            status: WORKFLOW_STATES.POSSESSION.AWAITING_DISPATCH,
            manager_signed: false,
            collector_signed: false,
            form_ii_instance_id: 'DOC-FORM-II-01',
            form_iv_instance_id: null,
            structure_check: [],
            photo_count: 0,
            acq_mode_id: BigInt(ACQ_MODE_ID.CBA),
          },
        ])
        .mockResolvedValueOnce([
          {
            can_dispatch: true,
            acq_mode_id: BigInt(ACQ_MODE_ID.CBA),
            award_published: true,
            window_cleared: true,
            active_grievance_count: 0,
            active_encroachment_count: 0,
            s11_notified: true,
            freeze_baseline_captured: true,
            form_ii_verified: true,
            rr_payment_cleared: true,
            blockers: [],
          },
        ]);

      const adapter = new PossessionFactAdapter();
      const facts = await adapter.resolveDomainFacts(POSSESSION_ID);

      expect(facts.possession_id).toBe(POSSESSION_ID);
      expect(facts.proposal_id).toBe(PROPOSAL_ID);
      expect(facts.acq_mode_id).toBe(ACQ_MODE_ID.CBA);
      expect(facts.s11_notified).toBe(true);
      expect(facts.award_published).toBe(true);
      expect(facts.window_cleared).toBe(true);
      expect(facts.active_encroachment_count).toBe(0);
      expect(facts.no_active_encroachments).toBe(true);
      expect(facts.freeze_baseline_captured).toBe(true);
      expect(facts.form_ii_verified).toBe(true);
      expect(facts.is_form_ii_verified).toBe(true);
      expect(facts.is_form_iii_cleared).toBe(true);
      expect(facts.rr_payment_cleared).toBe(true);
      expect(facts.schedule_count).toBe(2);
    });

    it('falls back seamlessly to proposal_id UUID when no possession.record exists yet', async () => {
      ;(db.$queryRaw as any)
        // 1. by possession_id -> empty
        .mockResolvedValueOnce([])
        // 2. by poss_proposal_id / proposal_id -> empty
        .mockResolvedValueOnce([])
        // 3. possession.check_unlock_gate -> live row
        .mockResolvedValueOnce([
          {
            can_dispatch: false,
            acq_mode_id: BigInt(ACQ_MODE_ID.CBA),
            award_published: false,
            window_cleared: true,
            active_grievance_count: 0,
            active_encroachment_count: 2,
            s11_notified: false,
            freeze_baseline_captured: true,
            form_ii_verified: false,
            rr_payment_cleared: true,
            blockers: ['S11_GAZETTE_NOT_PUBLISHED', 'AWARD_NOT_PUBLISHED', 'ACTIVE_ENCROACHMENT_PRESENT'],
          },
        ]);

      ;(db.possession_proposal.findUnique as any).mockResolvedValue(null);
      ;(db.acq_proposal.findUnique as any).mockResolvedValue({
        proposal_id: PROPOSAL_ID,
        proposal_no: 'PROP/001',
        proj_cd: 'ECL_PRJ',
        acq_mode_id: BigInt(ACQ_MODE_ID.CBA),
        gazette_s11_dt: null,
        deed_reg_dt: null,
      });
      ;(db.plot_schedule.count as any).mockResolvedValue(3);

      const factResolver = new FactResolver({
        getAll: vi.fn().mockResolvedValue([]),
      } as any);
      factResolver.registerAdapter(new PossessionFactAdapter());
      const resolver = new PossessionChecklistContextResolver(
        new ConditionContextBuilder(factResolver)
      );

      const ctx = await resolver.resolve(PROPOSAL_ID);
      expect(ctx.proposal_id).toBe(PROPOSAL_ID);
      expect(ctx.acq_mode_id).toBe(ACQ_MODE_ID.CBA);
      expect(ctx.s11_notified).toBe(false);
      expect(ctx.active_encroachment_count).toBe(2);
      expect(ctx.no_active_encroachments).toBe(false);
      // Even though window_cleared=true, award_published=false => is_form_iii_cleared MUST be false
      expect(ctx.is_form_iii_cleared).toBe(false);
      expect(ctx.freeze_baseline_captured).toBe(true);
      expect(ctx.schedule_count).toBe(3);
    });
  });

  describe('ChecklistVerificationService — 8 CBA Rules & Machine-Verified Facts', () => {
    it('passes all 8 CBA rules when the 3 machine-verified facts are true and the 5 officer items are SUBMITTED', async () => {
      const mockAdapter = {
        entityType: CHECKABLE_ENTITY_TYPES.POSSESSION_RECORD,
        resolveDomainFacts: vi.fn().mockResolvedValue({
          possession_id: POSSESSION_ID,
          poss_proposal_id: POSS_PROPOSAL_ID,
          proposal_id: PROPOSAL_ID,
          acq_mode_id: ACQ_MODE_ID.CBA,
          s11_notified: true,
          no_active_encroachments: true,
          is_form_iii_cleared: true,
          is_form_ii_verified: true,
        }),
      };

      const mockPrisma = {
        checklist_requirement_rule: {
          findMany: vi.fn().mockResolvedValue(CBA_CHECKLIST_RULES),
        },
        checklist_submission: {
          // Zero submission rows for 02, 05, 06 — only the 5 officer-attested items
          findMany: vi.fn().mockResolvedValue(
            MANUAL_CBA_RULE_IDS.map((chk_id) => ({
              chk_id,
              status: 'SUBMITTED',
              checklist_requirement_rule: CBA_CHECKLIST_RULES.find((r) => r.chk_id === chk_id),
            }))
          ),
        },
      };

      const service = new ChecklistVerificationService(mockPrisma, mockAdapter);
      const res = await service.verifyMandatoryItems(
        MODULE_CODES.POSSESSION,
        POSSESSION_ID,
        'OPERATIONAL',
        'DISPATCH'
      );

      expect(res.isSatisfied).toBe(true);
      expect(res.unsatisfiedCount).toBe(0);
      expect(res.missingItems).toHaveLength(0);
    });

    it('rejects tampered submissions on machine-verified items (02, 05, 06) when live DB facts are false', async () => {
      const mockAdapter = {
        entityType: CHECKABLE_ENTITY_TYPES.POSSESSION_RECORD,
        resolveDomainFacts: vi.fn().mockResolvedValue({
          possession_id: POSSESSION_ID,
          proposal_id: PROPOSAL_ID,
          acq_mode_id: ACQ_MODE_ID.CBA,
          s11_notified: false, // live DB says false!
          no_active_encroachments: false, // live DB says false!
          is_form_iii_cleared: false, // live DB says false!
        }),
      };

      const mockPrisma = {
        checklist_requirement_rule: {
          findMany: vi.fn().mockResolvedValue(CBA_CHECKLIST_RULES),
        },
        checklist_submission: {
          // Tampered: ALL 8 rules marked APPROVED in checklist_submission
          findMany: vi.fn().mockResolvedValue(
            CBA_CHECKLIST_RULES.map((rule) => ({
              chk_id: rule.chk_id,
              status: 'APPROVED',
              checklist_requirement_rule: rule,
            }))
          ),
        },
      };

      const service = new ChecklistVerificationService(mockPrisma, mockAdapter);
      const res = await service.verifyMandatoryItems(
        CHECKABLE_ENTITY_TYPES.POSSESSION_RECORD,
        POSSESSION_ID,
        'OPERATIONAL',
        'DISPATCH'
      );

      expect(res.isSatisfied).toBe(false);
      expect(res.unsatisfiedCount).toBe(3);
      expect(res.missingItems).toEqual([
        'Section 11 Gazette Publication Verified',
        'No Standing Encroachment / Eviction Clearance Verified',
        'Award Published & Form-III 21-Day Grievance Window Cleared',
      ]);
    });

    it('reports incomplete officer-attested items even when machine-verified gates pass', async () => {
      const mockAdapter = {
        entityType: CHECKABLE_ENTITY_TYPES.POSSESSION_RECORD,
        resolveDomainFacts: vi.fn().mockResolvedValue({
          possession_id: POSSESSION_ID,
          proposal_id: PROPOSAL_ID,
          acq_mode_id: ACQ_MODE_ID.CBA,
          s11_notified: true,
          no_active_encroachments: true,
          is_form_iii_cleared: true,
        }),
      };

      const mockPrisma = {
        checklist_requirement_rule: {
          findMany: vi.fn().mockResolvedValue(CBA_CHECKLIST_RULES),
        },
        checklist_submission: {
          // Missing rule 07 and rule 08
          findMany: vi.fn().mockResolvedValue(
            MANUAL_CBA_RULE_IDS.slice(0, 3).map((chk_id) => ({
              chk_id,
              status: 'SUBMITTED',
              checklist_requirement_rule: CBA_CHECKLIST_RULES.find((r) => r.chk_id === chk_id),
            }))
          ),
        },
      };

      const service = new ChecklistVerificationService(mockPrisma, mockAdapter);
      const res = await service.verifyMandatoryItems(
        MODULE_CODES.POSSESSION,
        POSSESSION_ID,
        'OPERATIONAL',
        'DISPATCH'
      );

      expect(res.isSatisfied).toBe(false);
      expect(res.unsatisfiedCount).toBe(2);
      expect(res.missingItems).toContain('PAF Compensation / R&R Disbursement Readiness Verified');
      expect(res.missingItems).toContain('Site Handover Team, Survey Instruments & Notices Mobilized');
    });

    it('exempts RFCTLARR/Direct Purchase proposals via show_if (acq_mode_id !== 1)', async () => {
      const mockAdapter = {
        entityType: CHECKABLE_ENTITY_TYPES.POSSESSION_RECORD,
        resolveDomainFacts: vi.fn().mockResolvedValue({
          proposal_id: PROPOSAL_ID,
          acq_mode_id: ACQ_MODE_ID.RFCTLARR,
        }),
      };

      const mockPrisma = {
        checklist_requirement_rule: {
          findMany: vi.fn().mockResolvedValue(CBA_CHECKLIST_RULES),
        },
        checklist_submission: {
          findMany: vi.fn().mockResolvedValue([]),
        },
      };

      const service = new ChecklistVerificationService(mockPrisma, mockAdapter);
      const res = await service.verifyMandatoryItems(
        MODULE_CODES.POSSESSION,
        PROPOSAL_ID,
        'OPERATIONAL',
        'DISPATCH'
      );

      expect(res.isSatisfied).toBe(true);
      expect(res.unsatisfiedCount).toBe(0);
    });
  });

  describe('CreateCbaPossessionProposalUseCase — Canonical PP/<projCd>/<seq> & Strict Validations', () => {
    it('validates CBA Mode 1, PENDING plots belonging to proposal, and returns PP/<projCd>/<seq> + AWAITING_DISPATCH + gate snapshot without touching acq_proposal or checklist_entity_context', async () => {
      const mockRepo: Partial<IPossessionRepository> = {
        findProposalById: vi.fn().mockResolvedValue({
          proposal_id: PROPOSAL_ID,
          proposal_no: 'M2/CBA/001',
          proj_cd: 'SODEPUR',
          mine_cd: 'M-SD',
          area_cd: 'A-SD',
          acq_mode_id: ACQ_MODE_ID.CBA,
        }),
        findPlotSchedulesByIds: vi.fn().mockResolvedValue([
          {
            schedule_id: BigInt(101),
            proposal_id: PROPOSAL_ID,
            plot_no: '101',
            acq_status: 'AWARDED',
            poss_status: 'PENDING',
            annexure_state: 'A',
            to_be_acquired_area: 1.5,
          },
          {
            schedule_id: BigInt(102),
            proposal_id: PROPOSAL_ID,
            plot_no: '102',
            acq_status: 'AWARDED',
            poss_status: 'PENDING',
            annexure_state: 'C',
            to_be_acquired_area: 2.0,
          },
        ]),
        checkUnlockGate: vi.fn().mockResolvedValue({
          can_dispatch: false,
          acq_mode_id: ACQ_MODE_ID.CBA,
          mode_name: 'CBA (A&D) Act',
          award_published: true,
          window_cleared: true,
          active_grievance_count: 0,
          deed_executed: false,
          payment_recorded: false,
          s11_notified: false,
          active_encroachment_count: 0,
          freeze_baseline_captured: true,
          form_ii_verified: true,
          rr_payment_cleared: true,
          blockers: ['S11_GAZETTE_NOT_PUBLISHED'],
        }),
        createCbaPossessionProposal: vi.fn().mockResolvedValue({
          poss_proposal_id: POSS_PROPOSAL_ID,
          poss_proposal_ref: 'PP/SODEPUR/0003',
          proposal_id: PROPOSAL_ID,
          proposal_no: 'PP/SODEPUR/0003',
          possession_id: POSSESSION_ID,
          status: WORKFLOW_STATES.POSSESSION.AWAITING_DISPATCH,
          total_area: 3.5,
          schedule_ids: [BigInt(101), BigInt(102)],
          record: { possession_id: POSSESSION_ID, status: WORKFLOW_STATES.POSSESSION.AWAITING_DISPATCH } as PossessionRecordEntity,
        }),
      };

      const useCase = new CreateCbaPossessionProposalUseCase(mockRepo as IPossessionRepository);
      const res = await useCase.execute({
        parent_proposal_id: PROPOSAL_ID,
        purpose_justification: 'Phase-II quarry overburden expansion',
        schedule_ids: [101, 102],
        officer_name: 'Area Land Officer',
      });

      expect(res.isSuccess).toBe(true);
      if (res.isSuccess) {
        expect(res.value.poss_proposal_id).toBe(POSS_PROPOSAL_ID);
        expect(res.value.poss_proposal_ref).toBe('PP/SODEPUR/0003');
        expect(res.value.possession_id).toBe(POSSESSION_ID);
        expect(res.value.status).toBe('AWAITING_DISPATCH');
        expect(res.value.unlock_gate.s11_notified).toBe(false);
        expect(res.value.unlock_gate_warnings).toContain('S11_GAZETTE_NOT_PUBLISHED');
      }
      expect(db.acq_proposal.create).not.toHaveBeenCalled();
      expect(db.checklist_entity_context.upsert).not.toHaveBeenCalled();
    });

    it('rejects DROPPED / Annexure-B and non-PENDING plots', async () => {
      const mockRepo: Partial<IPossessionRepository> = {
        findProposalById: vi.fn().mockResolvedValue({
          proposal_id: PROPOSAL_ID,
          proj_cd: 'SODEPUR',
          acq_mode_id: ACQ_MODE_ID.CBA,
        }),
        findPlotSchedulesByIds: vi.fn().mockResolvedValue([
          {
            schedule_id: BigInt(101),
            proposal_id: PROPOSAL_ID,
            plot_no: '101',
            acq_status: 'DROPPED',
            poss_status: 'PENDING',
            annexure_state: 'B',
          },
        ]),
      };

      const useCase = new CreateCbaPossessionProposalUseCase(mockRepo as IPossessionRepository);
      const res = await useCase.execute({
        parent_proposal_id: PROPOSAL_ID,
        purpose_justification: 'Should reject dropped plot',
        schedule_ids: [101],
      });

      expect(res.isFailure).toBe(true);
      expect(res.error).toContain('DROPPED or Annexure B');

      ;(mockRepo.findPlotSchedulesByIds as any).mockResolvedValue([
        {
          schedule_id: BigInt(102),
          proposal_id: PROPOSAL_ID,
          plot_no: '102',
          acq_status: 'AWARDED',
          poss_status: 'N/A',
          annexure_state: 'A',
        },
      ]);

      const nonPendingRes = await useCase.execute({
        parent_proposal_id: PROPOSAL_ID,
        purpose_justification: 'Should reject non-PENDING plot',
        schedule_ids: [102],
      });

      expect(nonPendingRes.isFailure).toBe(true);
      expect(nonPendingRes.error).toContain('not in PENDING state');
    });
  });

  describe('DispatchPossessionUseCase — Full Unlock Gate, Encroachments & 8-Item CBA Checklist Gate', () => {
    const healthyGate: UnlockGateStatus = {
      can_dispatch: true,
      acq_mode_id: ACQ_MODE_ID.CBA,
      mode_name: 'CBA (A&D) Act',
      award_published: true,
      window_cleared: true,
      active_grievance_count: 0,
      deed_executed: false,
      payment_recorded: false,
      s11_notified: true,
      active_encroachment_count: 0,
      freeze_baseline_captured: true,
      form_ii_verified: true,
      rr_payment_cleared: true,
      blockers: [],
    };

    let mockRepo: Partial<IPossessionRepository>;
    let mockChecklistService: Partial<ChecklistVerificationService>;
    let mockEncroachmentRepo: Partial<IEncroachmentRepository>;

    beforeEach(() => {
      mockRepo = {
        checkUnlockGate: vi.fn().mockResolvedValue({ ...healthyGate }),
        findM3FormIiInstance: vi.fn().mockResolvedValue({
          id: 'DOC-FORM-II-SIGNED',
          status: 'SIGNED',
        }),
        findM3FormIiiPublication: vi.fn().mockResolvedValue({
          id: 'PUB-FORM-III-01',
          is_window_clear: true,
        }),
        findPlotSchedulesByIds: vi.fn().mockResolvedValue([
          {
            schedule_id: BigInt(101),
            proposal_id: PROPOSAL_ID,
            plot_id: '1928190521101',
            plot_no: '101',
            acq_status: 'AWARDED',
            poss_status: 'PENDING',
            annexure_state: 'A',
          },
        ]),
        findByProposalId: vi.fn().mockResolvedValue([
          {
            possession_id: POSSESSION_ID,
            proposal_id: PROPOSAL_ID,
            poss_proposal_id: POSS_PROPOSAL_ID,
            schedule_ids: [BigInt(101)],
            status: WORKFLOW_STATES.POSSESSION.AWAITING_DISPATCH,
            gps_trace: [],
            geofence_valid: false,
            photo_file_ids: [],
            structure_check: [],
            manager_signed: false,
            collector_signed: false,
            taken_by: 'officer',
            taken_ts: BigInt(1700000000),
            client_ts: BigInt(1700000000),
            entry_by: 'officer',
            entry_ts: BigInt(1700000000),
          },
        ]),
        updateRecord: vi.fn().mockImplementation(async (id, data) => ({
          possession_id: id,
          proposal_id: PROPOSAL_ID,
          poss_proposal_id: POSS_PROPOSAL_ID,
          schedule_ids: [BigInt(101)],
          ...data,
          status: data.status || WORKFLOW_STATES.POSSESSION.DISPATCHED,
        })),
        createRecord: vi.fn(),
        countCbaChecklistRules: vi.fn().mockResolvedValue(8),
      };

      mockChecklistService = {
        verifyMandatoryItems: vi.fn().mockResolvedValue({
          isSatisfied: true,
          unsatisfiedCount: 0,
          missingItems: [],
        }),
      };

      mockEncroachmentRepo = {
        findActiveByPlotIds: vi.fn().mockResolvedValue([]),
      };
    });

    it('blocks CBA Mode 1 dispatch when S11 Gazette or freeze baseline blockers are active', async () => {
      ;(mockRepo.checkUnlockGate as any).mockResolvedValue({
        ...healthyGate,
        can_dispatch: false,
        s11_notified: false,
        freeze_baseline_captured: false,
        blockers: ['S11_GAZETTE_NOT_PUBLISHED', 'FREEZE_BASELINE_MISSING'],
      });

      const useCase = new DispatchPossessionUseCase(
        mockRepo as IPossessionRepository,
        mockChecklistService as ChecklistVerificationService,
        mockEncroachmentRepo as IEncroachmentRepository
      );

      const res = await useCase.execute({
        proposal_id: PROPOSAL_ID,
        schedule_ids: [101],
        dispatched_to: 'Surveyor-1',
      });

      expect(res.isFailure).toBe(true);
      expect(res.error).toContain('S11_GAZETTE_NOT_PUBLISHED');
      expect(res.error).toContain('FREEZE_BASELINE_MISSING');
      expect(mockRepo.updateRecord).not.toHaveBeenCalled();
    });

    it('blocks RFCTLARR Mode 2 dispatch with ERR_RFCTLARR_PAYMENT_PREREQUISITE when §38 deposit is pending', async () => {
      ;(mockRepo.checkUnlockGate as any).mockResolvedValue({
        ...healthyGate,
        can_dispatch: false,
        acq_mode_id: ACQ_MODE_ID.RFCTLARR,
        payment_recorded: false,
        rr_payment_cleared: false,
        blockers: ['SECTION_38_DEPOSIT_PENDING'],
      });

      const useCase = new DispatchPossessionUseCase(
        mockRepo as IPossessionRepository,
        mockChecklistService as ChecklistVerificationService,
        mockEncroachmentRepo as IEncroachmentRepository
      );

      const res = await useCase.execute({
        proposal_id: PROPOSAL_ID,
        schedule_ids: [101],
        dispatched_to: 'Surveyor-2',
      });

      expect(res.isFailure).toBe(true);
      expect(res.error).toContain(ERR_RFCTLARR_PAYMENT_PREREQUISITE);
      expect(mockRepo.createRecord).not.toHaveBeenCalled();
    });

    it('blocks dispatch when active encroachments exist on selected plots via IEncroachmentRepository', async () => {
      ;(mockEncroachmentRepo.findActiveByPlotIds as any).mockResolvedValue([
        {
          encroachment_id: 'ENC-01',
          proposal_id: PROPOSAL_ID,
          plot_id: '1928190521101',
          schedule_id: '101',
          eviction_status: 'DETECTED',
        },
      ]);

      const useCase = new DispatchPossessionUseCase(
        mockRepo as IPossessionRepository,
        mockChecklistService as ChecklistVerificationService,
        mockEncroachmentRepo as IEncroachmentRepository
      );

      const res = await useCase.execute({
        proposal_id: PROPOSAL_ID,
        schedule_ids: [101],
        dispatched_to: 'Surveyor-1',
      });

      expect(res.isFailure).toBe(true);
      expect(res.error).toContain('ACTIVE_ENCROACHMENT_PRESENT');
      expect(mockRepo.updateRecord).not.toHaveBeenCalled();
    });

    it('blocks CBA dispatch when any of the 8 mandatory checklist items is incomplete and lists missing items', async () => {
      ;(mockChecklistService.verifyMandatoryItems as any).mockResolvedValue({
        isSatisfied: false,
        unsatisfiedCount: 2,
        missingItems: [
          'Ownership & Notification Schedule Verified',
          'Section 11 Gazette Publication Verified',
        ],
      });

      const useCase = new DispatchPossessionUseCase(
        mockRepo as IPossessionRepository,
        mockChecklistService as ChecklistVerificationService,
        mockEncroachmentRepo as IEncroachmentRepository
      );

      const res = await useCase.execute({
        proposal_id: PROPOSAL_ID,
        schedule_ids: [101],
        dispatched_to: 'Surveyor-1',
      });

      expect(res.isFailure).toBe(true);
      expect(res.error).toContain('CHECKLIST_STAGE_SATISFIED_REQUIRED');
      expect(res.error).toContain('Ownership & Notification Schedule Verified');
      expect(res.error).toContain('Section 11 Gazette Publication Verified');
      expect(mockChecklistService.verifyMandatoryItems).toHaveBeenCalledWith(
        CHECKABLE_ENTITY_TYPES.POSSESSION_RECORD,
        POSSESSION_ID,
        'OPERATIONAL',
        'DISPATCH'
      );
      expect(mockRepo.updateRecord).not.toHaveBeenCalled();
    });

    it('rejects plots belonging to a different proposal', async () => {
      ;(mockRepo.findPlotSchedulesByIds as any).mockResolvedValue([
        {
          schedule_id: BigInt(101),
          proposal_id: OTHER_PROPOSAL_ID,
          plot_no: '101',
          poss_status: 'PENDING',
        },
      ]);

      const useCase = new DispatchPossessionUseCase(
        mockRepo as IPossessionRepository,
        mockChecklistService as ChecklistVerificationService,
        mockEncroachmentRepo as IEncroachmentRepository
      );

      const res = await useCase.execute({
        proposal_id: PROPOSAL_ID,
        schedule_ids: [101],
        dispatched_to: 'Surveyor-1',
      });

      expect(res.isFailure).toBe(true);
      expect(res.error).toContain('does not belong to proposal');
    });

    it('advances existing AWAITING_DISPATCH record -> DISPATCHED when unlock gate, encroachments, Form-II & 8-item checklist pass', async () => {
      const useCase = new DispatchPossessionUseCase(
        mockRepo as IPossessionRepository,
        mockChecklistService as ChecklistVerificationService,
        mockEncroachmentRepo as IEncroachmentRepository
      );

      const res = await useCase.execute({
        proposal_id: PROPOSAL_ID,
        schedule_ids: [101],
        dispatched_to: 'Surveyor-Lead-1',
      });

      expect(res.isSuccess).toBe(true);
      if (res.isSuccess) {
        expect(res.value.possession_id).toBe(POSSESSION_ID);
        expect(res.value.status).toBe(WORKFLOW_STATES.POSSESSION.DISPATCHED);
        expect(res.value.form_ii_instance_id).toBe('DOC-FORM-II-SIGNED');
        expect(res.value.form_iii_publication_id).toBe('PUB-FORM-III-01');
      }
      expect(mockRepo.updateRecord).toHaveBeenCalledWith(
        POSSESSION_ID,
        expect.objectContaining({
          status: WORKFLOW_STATES.POSSESSION.DISPATCHED,
          form_ii_instance_id: 'DOC-FORM-II-SIGNED',
          updt_by: 'Surveyor-Lead-1',
        })
      );
      expect(mockRepo.createRecord).not.toHaveBeenCalled();
    });
  });
});
