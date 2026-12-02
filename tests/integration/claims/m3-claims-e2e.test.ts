import { describe, it, expect, vi, beforeEach } from 'vitest';
import { ACQ_MODE_ID, WORKFLOW_STATES, MODULE_CODES } from '@/core/config/module-codes.config';
import { CLAIM_STATES } from '@/core/config/claims.config';
import { EventBus } from '@/core/notifications/EventBus';
import { Audit } from '@/core/audit/services/AuditService';
import { TriggerM3ClaimsUseCase } from '@/application/use-cases/land-acquisition/TriggerM3ClaimsUseCase';
import { PopulateShareRegisterUseCase } from '@/application/use-cases/land-acquisition/claims/PopulateShareRegisterUseCase';
import { LockShareRegisterUseCase } from '@/application/use-cases/land-acquisition/claims/LockShareRegisterUseCase';
import { SubmitClaimUseCase } from '@/application/use-cases/land-acquisition/claims/SubmitClaimUseCase';
import { ApproveClaimUseCase } from '@/application/use-cases/land-acquisition/claims/ApproveClaimUseCase';
import { MaterializeClaimUseCase } from '@/application/use-cases/land-acquisition/claims/MaterializeClaimUseCase';
import { form3WindowExpirySweepJob } from '@/core/jobs/handlers/form3WindowExpirySweep.job';
import { AddPayrollLineUseCase } from '@/application/use-cases/payrolls/AddPayrollLineUseCase';
import { IPayrollsRepository, PayrollHeader, CompRateConfigMap } from '@/modules/payrolls/interfaces/IPayrollsRepository';
import { nowEpoch } from '@/shared/utils/epoch';
import { runWithRequestContext } from '@/core/context/RequestContext';

// ─── Global Mocks ─────────────────────────────────────────────────────────────
vi.mock('@/core/notifications/EventBus', () => ({
  EventBus: {
    publish: vi.fn().mockResolvedValue(undefined),
  },
}));

vi.mock('@/core/audit/services/AuditService', () => ({
  Audit: {
    logCustomAction: vi.fn().mockResolvedValue(undefined),
  },
}));

const mockPafPromotions: any[] = [];
vi.mock('@/core/jobs/handlers/onClaimPaymentEligible.reaction', () => ({
  onClaimPaymentEligibleReaction: vi.fn(async (payload: any) => {
    mockPafPromotions.push(payload);
    return { success: true };
  }),
}));

const { sharedDb } = vi.hoisted(() => {
  const sharedDb: any = {};
  return { sharedDb };
});

vi.mock('@/lib/db', () => ({
  db: sharedDb,
}));

describe('Phase 9 End-to-End M2 -> M3 -> M4 Truth-Table Integration Matrix', () => {
  // In-memory data stores simulating PostgreSQL database
  let dbProposals: Record<string, any> = {};
  let dbPlots: any[] = [];
  let dbLandPlots: any[] = [];
  let dbKhatians: any[] = [];
  let dbKhatianPlots: any[] = [];
  let dbKhatianShares: any[] = [];
  let dbLandOwners: any[] = [];
  let dbShareRegisters: any[] = [];
  let dbClaims: Record<string, any> = {};
  let dbClaimPlots: any[] = [];
  let dbPublications: any[] = [];
  let dbFreezes: any[] = [];
  let dbGrievances: any[] = [];
  let dbPayrolls: Record<string, any> = {};
  let dbPayrollLines: any[] = [];

  const mockRates: CompRateConfigMap = {
    solatium: {
      rate_id: 'rate-sol-cba',
      rate_code: 'SOLATIUM_PCT',
      acq_mode_id: ACQ_MODE_ID.CBA,
      statute_ref: 'CBA Act s.13',
      rate_type: 'PERCENTAGE',
      rate_value: 30, // 30% for CBA
      applies_to: 'LAND_PLUS_ASSETS',
      effective_from: new Date('2000-01-01'),
    },
    escalation: {
      rate_id: 'rate-esc-cba',
      rate_code: 'ESCALATION_PCT',
      acq_mode_id: ACQ_MODE_ID.CBA,
      statute_ref: 'CBA Act s.13(2)',
      rate_type: 'PERCENTAGE',
      rate_value: 12, // 12% p.a.
      applies_to: 'LAND_BASE',
      effective_from: new Date('2000-01-01'),
    },
  };

  // Transaction proxy simulating prisma client inside use cases
  const mockTx: any = {
    acq_proposal: {
      findUnique: vi.fn(async ({ where }: any) => dbProposals[where.proposal_id] || null),
      update: vi.fn(async ({ where, data }: any) => {
        if (dbProposals[where.proposal_id]) {
          Object.assign(dbProposals[where.proposal_id], data);
          return dbProposals[where.proposal_id];
        }
        return null;
      }),
    },
    plot_schedule: {
      findMany: vi.fn(async ({ where }: any) => {
        return dbPlots.filter((p) => {
          if (where?.proposal_id && p.proposal_id !== where.proposal_id) return false;
          if (where?.del_ts === null && p.del_ts !== null) return false;
          return true;
        });
      }),
      findFirst: vi.fn(async ({ where }: any) => {
        return dbPlots.find((p) => {
          if (where?.proposal_id && p.proposal_id !== where.proposal_id) return false;
          if (where?.del_ts === null && p.del_ts !== null) return false;
          if (where?.plot_no && p.plot_no === where.plot_no) return true;
          if (where?.OR && where.OR.some((cond: any) => cond.plot_no === p.plot_no || cond.plot_number === p.plot_no)) {
            return true;
          }
          return false;
        }) || null;
      }),
      updateMany: vi.fn(async ({ where, data }: any) => {
        let count = 0;
        dbPlots.forEach((p) => {
          if (where?.schedule_id?.in?.includes(p.schedule_id) || where?.schedule_id === p.schedule_id) {
            Object.assign(p, data);
            count++;
          }
        });
        return { count };
      }),
    },
    land_plot: {
      findFirst: vi.fn(async ({ where }: any) => {
        return dbLandPlots.find((lp) => {
          if (where?.plot_id && lp.plot_id === where.plot_id) return true;
          if (where?.OR && where.OR.some((cond: any) => cond.plot_id === lp.plot_id || cond.plot_no === lp.plot_no)) {
            return true;
          }
          return false;
        }) || null;
      }),
      create: vi.fn(async ({ data }: any) => {
        dbLandPlots.push(data);
        return data;
      }),
    },
    khatian: {
      findFirst: vi.fn(async () => dbKhatians[0] || null),
    },
    khatian_plot: {
      findMany: vi.fn(async ({ where }: any) => {
        return dbKhatianPlots.filter((kp) => kp.plot_id === where?.plot_id);
      }),
    },
    khatian_share: {
      findFirst: vi.fn(async ({ where }: any) => {
        return dbKhatianShares.find((s) => {
          if (where?.khatian_plot_id && s.khatian_plot_id !== where.khatian_plot_id) return false;
          if (where?.owner_id && s.owner_id !== where.owner_id) return false;
          return true;
        }) || null;
      }),
      findUnique: vi.fn(async ({ where }: any) => {
        return dbKhatianShares.find((s) => s.share_id === where?.share_id) || null;
      }),
      create: vi.fn(async ({ data }: any) => {
        dbKhatianShares.push(data);
        return data;
      }),
    },
    land_owner: {
      findFirst: vi.fn(async ({ where }: any) => {
        return dbLandOwners.find((lo) => {
          if (where?.pan_hash && lo.pan_hash === where.pan_hash) return true;
          if (where?.owner_id && lo.owner_id === where.owner_id) return true;
          return false;
        }) || null;
      }),
      findUnique: vi.fn(async ({ where }: any) => {
        return dbLandOwners.find((lo) => lo.owner_id === where?.owner_id) || null;
      }),
      create: vi.fn(async ({ data }: any) => {
        dbLandOwners.push(data);
        return data;
      }),
      update: vi.fn(async ({ where, data }: any) => {
        const lo = dbLandOwners.find((o) => o.owner_id === where?.owner_id);
        if (lo) Object.assign(lo, data);
        return lo;
      }),
    },
    share_register: {
      findFirst: vi.fn(async ({ where }: any) => {
        return dbShareRegisters.find((sr) => {
          if (where?.proposal_id && sr.proposal_id !== where.proposal_id) return false;
          if (where?.share_id && sr.share_id !== where.share_id) return false;
          if (where?.share_reg_id && sr.share_reg_id !== where.share_reg_id) return false;
          return true;
        }) || null;
      }),
      findUnique: vi.fn(async ({ where }: any) => {
        return dbShareRegisters.find((sr) => sr.share_reg_id === where?.share_reg_id) || null;
      }),
      findMany: vi.fn(async ({ where }: any) => {
        return dbShareRegisters.filter((sr) => {
          if (where?.proposal_id && sr.proposal_id !== where.proposal_id) return false;
          if (where?.schedule_id && sr.schedule_id !== where.schedule_id) return false;
          if (where?.owner_type && sr.owner_type !== where.owner_type) return false;
          return true;
        });
      }),
      count: vi.fn(async ({ where }: any) => {
        return dbShareRegisters.filter((sr) => !where?.proposal_id || sr.proposal_id === where.proposal_id).length;
      }),
      create: vi.fn(async ({ data }: any) => {
        const item = {
          share_reg_id: data.shareRegId || data.share_reg_id,
          proposal_id: data.proposalId || data.proposal_id,
          schedule_id: data.scheduleId || data.schedule_id,
          acq_mode_id: data.acqModeId || data.acq_mode_id,
          plot_id: data.plotId || data.plot_id,
          khatian_id: data.khatianId !== undefined ? data.khatianId : data.khatian_id,
          owner_id: data.ownerId || data.owner_id || null,
          owner_type: data.ownerType || data.owner_type || 'CITIZEN',
          dept_code: data.deptCode || data.dept_code || null,
          dept_name: data.deptName || data.dept_name || null,
          share_status: data.shareStatus || data.share_status || 'UNCLAIMED',
          claim_id: data.claimId || data.claim_id || null,
          claim_source: data.claimSource || data.claim_source || null,
          pan_hash: data.panHash || data.pan_hash || null,
          share_acres: data.shareAcres || data.share_acres || null,
          ...data,
        };
        dbShareRegisters.push(item);
        return item;
      }),
      update: vi.fn(async ({ where, data }: any) => {
        const sr = dbShareRegisters.find((s) => s.share_reg_id === where.share_reg_id);
        if (sr) Object.assign(sr, data);
        return sr;
      }),
      updateMany: vi.fn(async ({ where, data }: any) => {
        let count = 0;
        dbShareRegisters.forEach((sr) => {
          let match = true;
          if (where?.proposal_id && sr.proposal_id !== where.proposal_id) match = false;
          if (where?.claim_id && sr.claim_id !== where.claim_id) match = false;
          if (where?.owner_type && sr.owner_type !== where.owner_type) match = false;
          if (where?.OR && !where.OR.some((cond: any) => (cond.claim_id && cond.claim_id === sr.claim_id) || (cond.share_reg_id && cond.share_reg_id === sr.share_reg_id))) match = false;
          if (match) {
            Object.assign(sr, data);
            count++;
          }
        });
        return { count };
      }),
    },
    form_i_claim: {
      findUnique: vi.fn(async ({ where }: any) => dbClaims[where.id] || null),
      findFirst: vi.fn(async ({ where }: any) => {
        if (where?.id && dbClaims[where.id]) return dbClaims[where.id];
        if (where?.claim_code) {
          return Object.values(dbClaims).find((c) => c.claim_code === where.claim_code) || null;
        }
        if (where?.OR) {
          return Object.values(dbClaims).find((c) => where.OR.some((cond: any) => cond.id === c.id || cond.claim_code === c.claim_code)) || null;
        }
        return null;
      }),
      create: vi.fn(async ({ data }: any) => {
        dbClaims[data.id] = { ...data };
        return dbClaims[data.id];
      }),
      update: vi.fn(async ({ where, data }: any) => {
        if (dbClaims[where.id]) {
          Object.assign(dbClaims[where.id], data);
          return dbClaims[where.id];
        }
        return null;
      }),
    },
    form_i_claim_plot: {
      findMany: vi.fn(async ({ where }: any) => {
        return dbClaimPlots.filter((cp) => !where?.form_i_claim_id || cp.form_i_claim_id === where.form_i_claim_id);
      }),
      create: vi.fn(async ({ data }: any) => {
        dbClaimPlots.push(data);
        return data;
      }),
      update: vi.fn(async ({ where, data }: any) => {
        const cp = dbClaimPlots.find((p) => p.id === where?.id);
        if (cp) Object.assign(cp, data);
        return cp;
      }),
    },
    notification_publication: {
      findFirst: vi.fn(async () => dbPublications[0] || null),
      findMany: vi.fn(async () => dbPublications),
      create: vi.fn(async ({ data }: any) => {
        dbPublications.push(data);
        return data;
      }),
      update: vi.fn(async ({ where, data }: any) => {
        const p = dbPublications.find((item) => item.publication_id === where?.publication_id);
        if (p) Object.assign(p, data);
        return p;
      }),
    },
    workflow_freeze: {
      findMany: vi.fn(async ({ where }: any) => {
        return dbFreezes.filter((f) => !where?.entity_id || f.entity_id === where.entity_id);
      }),
      create: vi.fn(async ({ data }: any) => {
        dbFreezes.push(data);
        return data;
      }),
      updateMany: vi.fn(async ({ where, data }: any) => {
        let count = 0;
        dbFreezes.forEach((f) => {
          if (!where?.entity_id || f.entity_id === where.entity_id) {
            Object.assign(f, data);
            count++;
          }
        });
        return { count };
      }),
    },
    satellite_freeze: {
      upsert: vi.fn(async () => ({})),
    },
    account: {
      update: vi.fn(async () => ({})),
      updateMany: vi.fn(async () => ({ count: 0 })),
    },
    bank_account: {
      findFirst: vi.fn(async () => null),
      create: vi.fn(async ({ data }: any) => data),
      update: vi.fn(async ({ data }: any) => data),
    },
    grievance: {
      count: vi.fn(async ({ where }: any) => {
        const claimId = where?.claim_id || where?.OR?.[0]?.claim_id;
        return dbGrievances.filter((g) => {
          if (claimId && g.claim_id !== claimId) return false;
          if (g.resolved_at != null) return false;
          return true;
        }).length;
      }),
    },
    compensation_payroll: {
      findUnique: vi.fn(async ({ where }: any) => dbPayrolls[where.id] || null),
      create: vi.fn(async ({ data }: any) => {
        dbPayrolls[data.id] = { ...data };
        return dbPayrolls[data.id];
      }),
      update: vi.fn(async ({ where, data }: any) => {
        if (dbPayrolls[where.id]) {
          Object.assign(dbPayrolls[where.id], data);
          return dbPayrolls[where.id];
        }
        return null;
      }),
    },
    compensation_payroll_line: {
      findMany: vi.fn(async ({ where }: any) => {
        return dbPayrollLines.filter((l) => l.payroll_id === where?.payroll_id);
      }),
      create: vi.fn(async ({ data }: any) => {
        dbPayrollLines.push(data);
        return data;
      }),
    },
    $executeRaw: vi.fn(async () => 1),
    $queryRaw: vi.fn(async () => []),
  };

  const mockTxManager: any = {
    runInTransaction: vi.fn(async (cb) => cb(mockTx)),
  };

  Object.assign(sharedDb, mockTx, {
    $transaction: vi.fn(async (cb: any) => cb(mockTx)),
  });

  // Dedicated mock repository for M4 payroll read integration
  const mockPayrollsRepo: IPayrollsRepository = {
    findAllPayrollsWithDetails: vi.fn(),
    findProjectById: vi.fn(async () => ({
      projCd: 'PROJ-E2E-TEST',
      total_budget_ceiling: 100000000, // 10 Cr
    })),
    createPayroll: vi.fn(async (data: Partial<PayrollHeader>) => {
      dbPayrolls[data.id!] = { ...data };
      return dbPayrolls[data.id!] as PayrollHeader;
    }),
    findPayrollByIdWithDetails: vi.fn(),
    findPayrollById: vi.fn(async (id: string) => (dbPayrolls[id] as PayrollHeader) || null),
    updatePayrollFactor: vi.fn(),
    createPayrollLine: vi.fn(async (data: any) => {
      dbPayrollLines.push(data);
      return data;
    }),
    findPayrollLines: vi.fn(async (payroll_id: string) => {
      return dbPayrollLines.filter((l) => l.payroll_id === payroll_id);
    }),
    updatePayrollTotals: vi.fn(async (id: string, count: number, total: string) => {
      if (dbPayrolls[id]) {
        dbPayrolls[id].landowner_count = count;
        dbPayrolls[id].total_award = total;
      }
      return dbPayrolls[id];
    }),
    updatePayrollState: vi.fn(),
    deletePayrollLine: vi.fn(),
    findEligibleShares: vi.fn(async (proposal_id: string) => {
      // Simulates payroll.get_eligible_shares SQL function:
      // Combines share_register, plot_schedule, land_owner, form_i_claim
      return dbShareRegisters
        .filter((sr) => sr.proposal_id === proposal_id)
        .map((sr) => {
          const plot = dbPlots.find((p) => p.schedule_id === sr.schedule_id);
          const owner = dbLandOwners.find((o) => o.owner_id === sr.owner_id);
          const claim = Object.values(dbClaims).find((c) => c.id === sr.claim_id || c.share_reg_id === sr.share_reg_id);
          const alreadyInPayroll = dbPayrollLines.some((l) => l.share_reg_id === sr.share_reg_id);

          return {
            share_reg_id: sr.share_reg_id,
            owner_id: sr.owner_id || 'OWNER_UNKNOWN',
            owner_name: owner?.full_name || claim?.claimant_name || 'Landowner',
            pan_last4: owner?.pan_last4 || '1234',
            owner_type: sr.owner_type,
            payee_type: sr.owner_type === 'GOVT_DEPARTMENT' ? 'GOVERNMENT' : 'INDIVIDUAL',
            plot_no: plot?.plot_no || '101',
            mouza_lgd: Number(plot?.mouza_lgd || 0),
            khatian_no: sr.khatian_id || 'KH-1',
            share_acres: Number(sr.share_acres || plot?.available_area || 0),
            share_status: sr.share_status,
            claim_id: claim?.id || sr.claim_id || undefined,
            monetary_in_lieu: Boolean(claim?.opted_monetary_in_lieu_of_employment),
            already_in_payroll: alreadyInPayroll,
            escalation_from: '2024-01-01',
          };
        });
    }),
    checkDoubleAward: vi.fn(async (share_reg_id: string) => {
      const awardedLine = dbPayrollLines.find((l) => l.share_reg_id === share_reg_id);
      if (awardedLine) {
        const payroll = dbPayrolls[awardedLine.payroll_id];
        if (payroll && ['AwardPublished', 'CmdSanction'].includes(payroll.state)) {
          return {
            is_duplicated: true,
            prior_payroll_id: payroll.id,
            prior_payroll_state: payroll.state,
            prior_award_no: payroll.award_no,
          };
        }
      }
      return { is_duplicated: false, prior_payroll_id: '', prior_payroll_state: '' };
    }),
    allocateAwardNo: vi.fn(async () => 'AWD/TEST/2026/001'),
    findRateConfig: vi.fn(async () => mockRates),
    createClaimWindowDeadline: vi.fn(),
    findPlotSchedule: vi.fn(async (plotNo: string, proposalId?: string) => {
      const plot = dbPlots.find((p) => {
        if (proposalId && p.proposal_id !== proposalId) return false;
        return p.plot_no === plotNo;
      });
      if (!plot) return null;
      return {
        annexure_state: plot.annexure_state,
        acq_status: plot.acq_status,
        previously_purchased_area: Number(plot.previously_purchased_area || 0),
        total_ror_area: Number(plot.total_ror_area || 0),
        available_area: Number(plot.available_area || 0),
      };
    }),
    findClaimStateForCompensation: vi.fn(async (params: { claimId?: string | null; shareRegId?: string | null }) => {
      let targetClaimId = params.claimId;
      if (!targetClaimId && params.shareRegId) {
        const share = dbShareRegisters.find((sr) => sr.share_reg_id === params.shareRegId);
        targetClaimId = share?.claim_id || null;
      }
      if (!targetClaimId) return null;
      const claim = dbClaims[targetClaimId] || Object.values(dbClaims).find((c) => c.claim_code === targetClaimId);
      if (!claim) return null;
      return {
        id: claim.id,
        claim_code: claim.claim_code,
        state: claim.state || CLAIM_STATES.DRAFTING,
        share_reg_id: claim.share_reg_id || null,
        opted_monetary_in_lieu_of_employment: Boolean(claim.opted_monetary_in_lieu_of_employment),
      };
    }),
  };

  beforeEach(() => {
    vi.clearAllMocks();
    dbProposals = {};
    dbPlots = [];
    dbLandPlots = [];
    dbKhatians = [];
    dbKhatianPlots = [];
    dbKhatianShares = [];
    dbLandOwners = [];
    dbShareRegisters = [];
    dbClaims = {};
    dbClaimPlots = [];
    dbPublications = [];
    dbFreezes = [];
    dbGrievances = [];
    dbPayrolls = {};
    dbPayrollLines = [];
    mockPafPromotions.length = 0;
  });

  // ═══════════════════════════════════════════════════════════════════════════
  // TRACK 1: CBA Act Mode 1 (Register-First Lifecycle)
  // ═══════════════════════════════════════════════════════════════════════════
  it('Track 1: CBA Mode 1 (Register-First: S9 -> Populate -> Lock -> Form-I -> Tally -> Form-II -> Form-III -> Sweep -> PaymentEligible -> M4 Read)', async () => {
    const proposalId = 'prop-cba-mode1';

    // 1. Initiate proposal & advance to GazetteS9Published
    dbProposals[proposalId] = {
      proposal_id: proposalId,
      project_id: 'PROJ-E2E-TEST',
      acq_mode_id: BigInt(ACQ_MODE_ID.CBA),
      overall_status: WORKFLOW_STATES.LAND_SCHEDULE_CBA.GAZETTE_S9_PUBLISHED,
      gazette_s9_dt: new Date('2024-01-01'),
    };

    // Plot Schedule: Plot 101 (Annexure A, 1.5000 ac) and Plot 102 (Annexure B, fully purchased 2.0000 ac)
    const schedId101 = BigInt(101);
    const schedId102 = BigInt(102);
    dbPlots.push(
      {
        schedule_id: schedId101,
        plot_id: BigInt(281905200101),
        proposal_id: proposalId,
        plot_no: '101',
        mouza_lgd: BigInt(2819052),
        total_ror_area: 1.5000,
        previously_purchased_area: 0.0000,
        available_area: 1.5000,
        annexure_state: 'A',
        acq_status: 'DRAFT',
        del_ts: null,
      },
      {
        schedule_id: schedId102,
        plot_id: BigInt(281905200102),
        proposal_id: proposalId,
        plot_no: '102',
        mouza_lgd: BigInt(2819052),
        total_ror_area: 2.0000,
        previously_purchased_area: 2.0000,
        available_area: 0.0000,
        annexure_state: 'B',
        acq_status: 'PUBLISHED',
        del_ts: null,
      }
    );

    // Khatian shares for Plot 101: 1.5000 acres owned by Ramesh Chandra
    const ownerId1 = 'owner-cba-001';
    dbLandOwners.push({
      owner_id: ownerId1,
      full_name: 'Ramesh Chandra Roy',
      pan_last4: null,
      pan_hash: null,
    });

    dbKhatianPlots.push({
      plot_id: BigInt(281905200101),
      khatian_id: 'KHAT-101',
      khatian_share: [
        {
          share_id: 'share-slice-001',
          owner_id: ownerId1,
          share_acres: 1.5000,
          land_owner: dbLandOwners[0],
          khatian: { khatian_no: 'KH-55' },
        },
      ],
    });

    dbLandPlots.push({
      plot_id: BigInt(281905200101),
      plot_no: '101',
      mouza_lgd: BigInt(2819052),
    });

    // 2. Trigger M3 Claims via TriggerM3ClaimsUseCase
    const triggerUseCase = new TriggerM3ClaimsUseCase({
      transactionManager: mockTxManager,
      dbClient: mockTx,
    });
    const triggerRes = await runWithRequestContext(
      { tenantId: 'tenant-test', userId: 'surveyor-1', accessMode: 'user' },
      () => triggerUseCase.execute({ proposal_id: proposalId, actor: 'surveyor-1' })
    );
    expect(triggerRes.isSuccess).toBe(true);
    expect(triggerRes.value!.eligible_plots_count).toBe(1);
    expect(triggerRes.value!.annexure_b_plots_count).toBe(1);
    expect(dbPlots.find((p) => p.schedule_id === schedId101)?.acq_status).toBe('PUBLISHED');

    // 3. Populate share register via PopulateShareRegisterUseCase -> born UNCLAIMED
    const mockShareRepo: any = {
      create: vi.fn(async (entry: any, tx: any) => tx.share_register.create({ data: entry })),
      lockRegister: vi.fn(async (propId: string, lockedTs: any) => {
        let count = 0;
        dbShareRegisters.forEach((s) => {
          if (s.proposal_id === propId) {
            s.register_locked_ts = lockedTs;
            count++;
          }
        });
        return count;
      }),
    };
    const mockKhatianPlotRepo: any = {};
    const populateUseCase = new PopulateShareRegisterUseCase(mockTxManager, mockShareRepo, mockKhatianPlotRepo);
    const popRes = await populateUseCase.execute({ proposal_id: proposalId, actor: 'surveyor-1' });
    expect(popRes.isSuccess).toBe(true);
    expect(popRes.value!.created_count).toBe(1);
    expect(dbShareRegisters).toHaveLength(1);
    const slice = dbShareRegisters[0];
    expect(slice.share_status).toBe('UNCLAIMED');
    expect(slice.schedule_id).toBe(schedId101);
    expect(slice.owner_id).toBe(ownerId1);

    // 4. Lock share register via LockShareRegisterUseCase -> register_locked_ts stamped
    const lockUseCase = new LockShareRegisterUseCase(mockTxManager, mockShareRepo);
    const lockRes = await lockUseCase.execute({ proposal_id: proposalId, actor: 'land-clerk-1' });
    expect(lockRes.isSuccess).toBe(true);
    expect(slice.register_locked_ts).toBeDefined();

    // 5. Citizen submits Form-I claim via SubmitClaimUseCase with Field 15 declaration
    const mockClaimRepo: any = {
      findPlotScheduleByNoOrId: vi.fn(async () => dbPlots[0]),
      findCandidateSharesForSchedule: vi.fn(async () => [
        {
          share_reg_id: slice.share_reg_id,
          schedule_id: schedId101,
          share_acres: 1.5000,
          owner_id: ownerId1,
          owner_name: 'Ramesh Chandra Roy',
          khatian_no: 'KH-55',
          share_status: 'UNCLAIMED',
          proposal_id: proposalId,
        },
      ]),
      create: vi.fn(async (claimData: any) => {
        const isOpted = Boolean(
          claimData.opted_monetary_in_lieu_of_employment ??
          claimData.plots?.some((p: any) => p.opted_monetary_in_lieu || p.opted_monetary_in_lieu_of_employment) ??
          claimData.statutory_declarations?.some((d: any) => d.q_no === 15 && d.answer_boolean)
        );
        dbClaims[claimData.id] = { ...claimData, opted_monetary_in_lieu_of_employment: isOpted };
        return dbClaims[claimData.id];
      }),
      linkShareToClaim: vi.fn(async (shareRegId: string, { claimId }: any) => {
        const sr = dbShareRegisters.find((s) => s.share_reg_id === shareRegId);
        if (sr) {
          sr.claim_id = claimId;
          sr.share_status = 'CLAIMED';
        }
      }),
      findByCitizenAndPlot: vi.fn(async () => null),
      findAccountByPanOrUserId: vi.fn(async () => null),
    };

    const mockPlotRepo: any = {
      findById: vi.fn(async (id: string) => dbPlots.find((p) => p.plot_no === id || p.schedule_id?.toString() === id) || null),
    };

    const submitClaimUseCase = new SubmitClaimUseCase(mockClaimRepo, mockPlotRepo);
    const submitRes = await submitClaimUseCase.execute({
      claimant_name: 'Ramesh Chandra Roy',
      father_husband_name: 'Late Bipin Roy',
      present_address: 'Village Raniganj, PO Raniganj, Burdwan, WB',
      permanent_address: 'Village Raniganj, PO Raniganj, Burdwan, WB',
      pincode: '713347',
      occupation: 'Farmer',
      gender: 'Male',
      religion: 'Hindu',
      caste_category: 'General',
      nationality: 'Indian',
      photo_doc_id: 'doc-photo-001',
      magistrate_affidavit_doc_id: 'doc-affidavit-001',
      passbook_doc_id: 'doc-passbook-001',
      title_deed_doc_id: 'doc-title-001',
      panNumber: 'ABCDE4567F',
      authType: 'pan',
      ownership_source: 'RECORDED_OWNER',
      opted_monetary_in_lieu_of_employment: true,
      signed_form_i_doc_id: 'doc-form1-signed-001',
      plot_entries: [
        {
          plot_id: '101',
          plot_schedule_id: '101',
          plot_no: '101',
          khatian_no: 'KH-55',
          khatian_type: 'LR',
          own_share_acres: 1.5000,
          opted_monetary_in_lieu: true, // Field 15 opt-in
        },
      ],
    });

    expect(submitRes.isSuccess).toBe(true);
    expect(submitRes.value.match_status).toBe('MATCH');
    expect(submitRes.value.matched_share_id).toBe(slice.share_reg_id);
    const claimId = submitRes.value.id;
    const claim = dbClaims[claimId];
    expect(claim).toBeDefined();
    expect(slice.claim_id).toBe(claimId);

    // 6. Legal Officer approves title scrutiny via ApproveClaimUseCase -> First-write-wins PAN, TitleCleared
    const approveClaimUseCase = new ApproveClaimUseCase(mockTxManager, undefined, {
      findClaimById: vi.fn(async (id: string) => {
        const c = dbClaims[id];
        if (c) {
          return {
            ...c,
            form_i_claim_plot: c.form_i_claim_plot || dbClaimPlots.filter((cp) => cp.form_i_claim_id === id),
          };
        }
        return null;
      }),
      updateClaimApprovalStatus: vi.fn(async (id: string, data: any) => {
        if (dbClaims[id]) {
          Object.assign(dbClaims[id], data);
          return dbClaims[id];
        }
        return null;
      }),
    } as any);
    const approveRes = await approveClaimUseCase.execute({ claim_id: claimId, approved_by: 'LEGAL_OFFICER_1' });
    expect(approveRes.isSuccess).toBe(true);
    expect(claim.state).toBe(CLAIM_STATES.TITLE_CLEARED);

    // 7. Unit Manager signs Form-II -> FORM_II_SIGNED
    claim.state = CLAIM_STATES.FORM_II_SIGNED;

    // 8. Area officer publishes Form-III notice -> 21-day window + dual workflow freezes
    const publicationId = 'pub-form3-notice-001';
    const expiresAt = new Date(Date.now() - 10000); // Window already expired in the past for sweep test
    dbPublications.push({
      publication_id: publicationId,
      claim_id: claimId,
      publication_type: 'FORM_III_PUBLIC_NOTICE',
      expires_at: expiresAt,
      window_expires_ts: BigInt(Math.floor(expiresAt.getTime() / 1000)),
      is_window_clear: false,
    });
    dbFreezes.push(
      { entity_id: claimId, freeze_type: 'PAYOUT_FROZEN', is_active: true, status: 'ACTIVE' },
      { entity_id: claimId, freeze_type: 'POSSESSION_FROZEN', is_active: true, status: 'ACTIVE' }
    );
    claim.state = CLAIM_STATES.PUBLISHED;

    // 9. Gate Verification: Attempting to add non-PaymentEligible claim to M4 payroll MUST FAIL
    const payrollUseCase = new AddPayrollLineUseCase(mockPayrollsRepo);
    const draftPayroll: PayrollHeader = {
      id: 'pay-batch-cba-01',
      payroll_code: 'PAY/CBA/2026/001',
      proposal_id: proposalId,
      project_id: 'PROJ-E2E-TEST',
      acq_mode_id: ACQ_MODE_ID.CBA,
      multiplication_factor: '1.00',
      is_s14_agreed: false,
      state: 'Drafting',
      landowner_count: 0,
      total_award: '0.00',
    };
    dbPayrolls[draftPayroll.id] = draftPayroll;

    const prematureAddRes = await payrollUseCase.execute({
      payroll_id: draftPayroll.id,
      claim_id: claimId,
      share_reg_id: slice.share_reg_id,
      owner_id: ownerId1,
      plot_no: '101',
      own_share_acres: 1.5000,
      base_market_value: 2000000,
      asset_value: 100000,
      years_since_notification: 1,
    });
    expect(prematureAddRes.isSuccess).toBe(false);
    expect(prematureAddRes.error).toContain('PAY-CLAIM-NOT-ELIGIBLE');

    // 10. Nightly sweep executes via form3WindowExpirySweepJob -> zero open grievances -> PAYMENT_ELIGIBLE + PAF Census
    const sweepResult = await form3WindowExpirySweepJob({ currentDate: new Date() });
    expect(sweepResult.cleared_count).toBe(1);
    expect(claim.state).toBe(CLAIM_STATES.PAYMENT_ELIGIBLE);
    expect(slice.share_status).toBe('CONFIRMED');
    expect(dbFreezes.every((f) => f.is_active === false)).toBe(true);
    expect(mockPafPromotions).toHaveLength(1);
    expect(mockPafPromotions[0].entity_id).toBe(claimId);
    expect(mockPafPromotions[0].data.claim_id).toBe(claimId);

    // 11. M4 payroll queries findEligibleShares -> verified claim returned with Field 15 preserved
    const eligibleShares = await mockPayrollsRepo.findEligibleShares(proposalId);
    expect(eligibleShares).toHaveLength(1);
    const eligibleItem = eligibleShares[0];
    expect(eligibleItem.share_reg_id).toBe(slice.share_reg_id);
    expect(eligibleItem.share_status).toBe('CONFIRMED');
    expect(eligibleItem.monetary_in_lieu).toBe(true);

    // 12. M4 Payroll intake via AddPayrollLineUseCase -> successfully added with preserved Field 15
    const addPayrollRes = await payrollUseCase.execute({
      payroll_id: draftPayroll.id,
      claim_id: claimId,
      share_reg_id: slice.share_reg_id,
      owner_id: ownerId1,
      landowner_name: 'Ramesh Chandra Roy',
      plot_no: '101',
      own_share_acres: 1.5000,
      base_market_value: 2000000,
      asset_value: 100000,
      years_since_notification: 1,
    });
    expect(addPayrollRes.isSuccess).toBe(true);
    const createdLine = addPayrollRes.value!;
    expect(createdLine.monetary_in_lieu).toBe(true); // Field 15 preserved!
    expect(createdLine.share_reg_id).toBe(slice.share_reg_id);

    // 13. Anti-double-award invariant (BR-3): Duplicate in draft batch rejected
    const duplicateAddRes = await payrollUseCase.execute({
      payroll_id: draftPayroll.id,
      claim_id: claimId,
      share_reg_id: slice.share_reg_id,
      owner_id: ownerId1,
      plot_no: '101',
      own_share_acres: 1.5000,
      base_market_value: 2000000,
      asset_value: 100000,
    });
    expect(duplicateAddRes.isSuccess).toBe(false);
    expect(duplicateAddRes.error).toContain('PAY-ALREADY-AWARDED');
  });

  // ═══════════════════════════════════════════════════════════════════════════
  // TRACK 2: Direct Purchase Mode 6 (Claim-First Lifecycle)
  // ═══════════════════════════════════════════════════════════════════════════
  it('Track 2: Direct Purchase Mode 6 (Claim-First: DeedExecuted -> Empty Register -> Form-I -> Materialize Case B -> Form-III -> PaymentEligible -> M4 Read)', async () => {
    const proposalId = 'prop-dp-mode6';

    // 1. Proposal advances to DeedExecuted
    dbProposals[proposalId] = {
      proposal_id: proposalId,
      project_id: 'PROJ-E2E-TEST',
      acq_mode_id: BigInt(ACQ_MODE_ID.DIRECT_PURCHASE),
      overall_status: WORKFLOW_STATES.LAND_SCHEDULE_DP.DEED_EXECUTED,
    };

    const schedId201 = BigInt(201);
    dbPlots.push({
      schedule_id: schedId201,
      plot_id: BigInt(281905200201),
      proposal_id: proposalId,
      plot_no: '201',
      mouza_lgd: BigInt(2819052),
      total_ror_area: 2.0000,
      previously_purchased_area: 0.0000,
      available_area: 2.0000,
      annexure_state: 'A',
      acq_status: 'DRAFT',
      del_ts: null,
    });

    dbLandPlots.push({
      plot_id: BigInt(281905200201),
      plot_no: '201',
      mouza_lgd: BigInt(2819052),
    });

    // 2. Trigger M3 Claims -> baseline frozen
    const triggerUseCase = new TriggerM3ClaimsUseCase({
      transactionManager: mockTxManager,
      dbClient: mockTx,
    });
    const triggerRes = await runWithRequestContext(
      { tenantId: 'tenant-test', userId: 'colliery-manager', accessMode: 'user' },
      () => triggerUseCase.execute({ proposal_id: proposalId, actor: 'colliery-manager' })
    );
    expect(triggerRes.isSuccess).toBe(true);

    // 3. PopulateShareRegisterUseCase -> Archetype 2: Register remains empty prior to deed claim
    const mockShareRepo: any = {
      create: vi.fn(async (entry: any, tx: any) => tx.share_register.create({ data: entry })),
    };
    const populateUseCase = new PopulateShareRegisterUseCase(mockTxManager, mockShareRepo, {} as any);
    const popRes = await populateUseCase.execute({ proposal_id: proposalId, actor: 'surveyor-1' });
    expect(popRes.isSuccess).toBe(true);
    expect(popRes.value!.created_count).toBe(0);
    expect(dbShareRegisters.filter((sr) => sr.proposal_id === proposalId)).toHaveLength(0);

    // 4. Citizen files Form-I claim referencing registered deed
    const claimId = 'claim-dp-deed-001';
    dbClaims[claimId] = {
      id: claimId,
      claim_code: 'CLM-DP-2026-001',
      proposal_id: proposalId,
      acq_mode_id: BigInt(ACQ_MODE_ID.DIRECT_PURCHASE),
      claimant_name: 'Subhas Bose',
      citizen_id_hash: 'HASH_SUBHAS_PAN_002',
      ownership_source: 'REGISTERED_DEED',
      state: 'UnderScrutiny',
      opted_monetary_in_lieu_of_employment: false,
    };
    dbClaimPlots.push({
      id: 'claim-plot-dp-01',
      form_i_claim_id: claimId,
      plot_no: '201',
      plot_schedule_id: '201',
      own_share_acres: 2.0000,
      deed_reg_no: 'DEED-WB-2026-987654',
      deed_reg_dt: '2026-02-15',
    });
    dbClaims[claimId].form_i_claim_plot = [dbClaimPlots[0]];

    // 5. Title scrutiny approved -> Case B MaterializeClaimUseCase creates share_register row with khatian_id = NULL
    const mockKhatianRepo: any = {
      getOrCreate: vi.fn(async () => ({ khatian_id: 'KHAT-DP-GEN' })),
    };
    const mockKhatianPlotRepo2: any = {
      getOrCreate: vi.fn(async () => ({ khatian_plot_id: 'KP-DP-GEN' })),
    };
    const mockKhatianShareRepo: any = {
      create: vi.fn(async () => ({ share_id: 'KS-DP-GEN' })),
    };
    const mockShareRegRepo2: any = {
      create: vi.fn(async (srData: any, tx: any) => tx.share_register.create({ data: srData })),
    };

    const materializeUseCase = new MaterializeClaimUseCase(
      mockTxManager,
      mockKhatianRepo,
      mockKhatianPlotRepo2,
      mockKhatianShareRepo,
      mockShareRegRepo2
    );

    const matRes = await materializeUseCase.execute({ claim_id: claimId, actor: 'legal-scrutineer' });
    expect(matRes.isSuccess).toBe(true);
    expect(dbShareRegisters).toHaveLength(1);
    const dpShare = dbShareRegisters[0];
    expect(dpShare.share_status).toBe('CLAIMED');
    expect(dpShare.khatian_id).toBeNull(); // Direct Purchase contract: khatian_id is NULL!
    expect(dpShare.claim_id).toBe(claimId);

    // 6. Form-III notice published & window cleared -> PAYMENT_ELIGIBLE
    dbClaims[claimId].state = CLAIM_STATES.PAYMENT_ELIGIBLE;
    dpShare.share_status = 'CONFIRMED';

    // 7. M4 Payroll queries findEligibleShares -> returns materialized DP claim
    const eligibleShares = await mockPayrollsRepo.findEligibleShares(proposalId);
    expect(eligibleShares).toHaveLength(1);
    expect(eligibleShares[0].claim_id).toBe(claimId);
    expect(eligibleShares[0].share_status).toBe('CONFIRMED');

    // 8. Add to M4 Payroll batch
    const dpPayroll: PayrollHeader = {
      id: 'pay-batch-dp-01',
      payroll_code: 'PAY/DP/2026/001',
      proposal_id: proposalId,
      project_id: 'PROJ-E2E-TEST',
      acq_mode_id: ACQ_MODE_ID.DIRECT_PURCHASE,
      multiplication_factor: '1.00',
      is_s14_agreed: true,
      state: 'Drafting',
      landowner_count: 0,
      total_award: '0.00',
    };
    dbPayrolls[dpPayroll.id] = dpPayroll;

    const payrollUseCase = new AddPayrollLineUseCase(mockPayrollsRepo);
    const addLineRes = await payrollUseCase.execute({
      payroll_id: dpPayroll.id,
      claim_id: claimId,
      share_reg_id: dpShare.shareRegId || dpShare.share_reg_id,
      owner_id: dpShare.ownerId || 'owner-dp-1',
      landowner_name: 'Subhas Bose',
      plot_no: '201',
      own_share_acres: 2.0000,
      base_market_value: 3000000,
      asset_value: 0,
      years_since_notification: 0, // Direct Purchase has 0 escalation years
    });
    expect(addLineRes.isSuccess).toBe(true);
    expect(addLineRes.value!.plot_no).toBe('201');
  });

  // ═══════════════════════════════════════════════════════════════════════════
  // TRACK 3: Government Holding Mode 3 (Auto-Claim Lifecycle)
  // ═══════════════════════════════════════════════════════════════════════════
  it('Track 3: Government Holding Mode 3 (Auto-Claim: Department Share -> Lock -> AUTO_CLAIMED & PaymentEligible -> M4 Read)', async () => {
    const proposalId = 'prop-govt-mode3';

    // 1. Government Transfer proposal
    dbProposals[proposalId] = {
      proposal_id: proposalId,
      project_id: 'PROJ-E2E-TEST',
      acq_mode_id: BigInt(ACQ_MODE_ID.GOVT_TRANSFER),
      overall_status: WORKFLOW_STATES.LAND_SCHEDULE_DP.DEED_EXECUTED,
    };

    const schedId301 = BigInt(301);
    dbPlots.push({
      schedule_id: schedId301,
      plot_id: BigInt(281905200301),
      proposal_id: proposalId,
      plot_no: '301',
      mouza_lgd: BigInt(2819052),
      total_ror_area: 5.0000,
      previously_purchased_area: 0.0000,
      available_area: 5.0000,
      annexure_state: 'A',
      acq_status: 'PUBLISHED',
      del_ts: null,
    });

    dbLandPlots.push({
      plot_id: BigInt(281905200301),
      plot_no: '301',
      mouza_lgd: BigInt(2819052),
    });

    // Department holding khatian share
    dbKhatianPlots.push({
      plot_id: BigInt(281905200301),
      khatian_id: 'KHAT-GOVT-IRRIGATION',
      khatian_share: [
        {
          share_id: 'share-slice-govt-01',
          owner_id: 'owner-govt-dept',
          share_acres: 5.0000,
          land_owner: {
            owner_id: 'owner-govt-dept',
            full_name: 'State Irrigation & Waterways Department',
            owner_type: 'GOVT_DEPARTMENT',
          },
        },
      ],
    });

    // 2. PopulateShareRegisterUseCase -> creates department slice in PENDING_LOCK
    const mockShareRepo: any = {
      create: vi.fn(async (entry: any, tx: any) => tx.share_register.create({ data: entry })),
      lockRegister: vi.fn(async (propId: string, lockedTs: any) => {
        let count = 0;
        dbShareRegisters.forEach((s) => {
          if (s.proposal_id === propId) {
            s.register_locked_ts = lockedTs;
            count++;
          }
        });
        return count;
      }),
    };
    const populateUseCase = new PopulateShareRegisterUseCase(mockTxManager, mockShareRepo, {} as any);
    const popRes = await populateUseCase.execute({ proposal_id: proposalId, actor: 'state-la-officer' });
    expect(popRes.isSuccess).toBe(true);
    expect(popRes.value!.created_count).toBe(1);

    const govtShare = dbShareRegisters[0];
    expect(govtShare.owner_type).toBe('GOVT_DEPARTMENT');
    expect(govtShare.share_status).toBe('PENDING_LOCK');

    // 3. LockShareRegisterUseCase -> immediately marks AUTO_CLAIMED, creates PaymentEligible claim (source = SYSTEM)
    const lockUseCase = new LockShareRegisterUseCase(mockTxManager, mockShareRepo);
    const lockRes = await lockUseCase.execute({ proposal_id: proposalId, actor: 'state-la-officer' });
    expect(lockRes.isSuccess).toBe(true);

    expect(govtShare.share_status).toBe('AUTO_CLAIMED');
    expect(govtShare.claim_source).toBe('SYSTEM');
    const systemClaimId = govtShare.claim_id;
    expect(systemClaimId).toBeDefined();

    const systemClaim = dbClaims[systemClaimId];
    expect(systemClaim).toBeDefined();
    expect(systemClaim.state).toBe(CLAIM_STATES.PAYMENT_ELIGIBLE);
    expect(systemClaim.entry_by).toBe('system');
    expect(systemClaim.payee_type).toBe('GOVT_DEPARTMENT');

    // 4. M4 Payroll queries findEligibleShares -> returns AUTO_CLAIMED department holding
    const eligibleShares = await mockPayrollsRepo.findEligibleShares(proposalId);
    expect(eligibleShares).toHaveLength(1);
    const govtEligible = eligibleShares[0];
    expect(govtEligible.owner_type).toBe('GOVT_DEPARTMENT');
    expect(govtEligible.payee_type).toBe('GOVERNMENT');
    expect(govtEligible.share_status).toBe('AUTO_CLAIMED');
    expect(govtEligible.share_acres).toBe(5.0000);

    // 5. Add to M4 Payroll batch
    const govtPayroll: PayrollHeader = {
      id: 'pay-batch-govt-01',
      payroll_code: 'PAY/GOVT/2026/001',
      proposal_id: proposalId,
      project_id: 'PROJ-E2E-TEST',
      acq_mode_id: ACQ_MODE_ID.GOVT_TRANSFER,
      multiplication_factor: '1.00',
      is_s14_agreed: true,
      state: 'Drafting',
      landowner_count: 0,
      total_award: '0.00',
    };
    dbPayrolls[govtPayroll.id] = govtPayroll;

    const payrollUseCase = new AddPayrollLineUseCase(mockPayrollsRepo);
    const addGovtLineRes = await payrollUseCase.execute({
      payroll_id: govtPayroll.id,
      claim_id: systemClaimId,
      share_reg_id: govtShare.share_reg_id,
      owner_id: govtShare.owner_id || 'owner-govt-dept',
      landowner_name: 'State Irrigation & Waterways Department',
      plot_no: '301',
      payee_type: 'GOVERNMENT',
      own_share_acres: 5.0000,
      base_market_value: 5000000,
      asset_value: 0,
      years_since_notification: 0,
    });
    expect(addGovtLineRes.isSuccess).toBe(true);
    expect(addGovtLineRes.value!.payee_type).toBe('GOVERNMENT');
    expect(addGovtLineRes.value!.own_share_acres).toBe(5.0000);
  });
});
