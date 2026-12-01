import { describe, it, expect, vi, beforeEach } from 'vitest';
import { CLAIM_STATES, CLAIM_MATCH_STATUS } from '@/core/config/claims.config';

// In-memory mock states
let mockNotices: any[] = [];
let mockGrievances: any[] = [];
let mockFreezes: any[] = [];
let mockClaims: Record<string, any> = {};
let mockShareRegisters: any[] = [];
let mockAuditLogs: any[] = [];
let mockPublishedEvents: any[] = [];
let mockPafReactions: any[] = [];

const mockTx = {
  notification_publication: {
    update: vi.fn(async ({ where, data }: any) => {
      const idx = mockNotices.findIndex((n) => n.publication_id === where.publication_id);
      if (idx !== -1) {
        mockNotices[idx] = { ...mockNotices[idx], ...data };
        return mockNotices[idx];
      }
      return null;
    }),
  },
  workflow_freeze: {
    updateMany: vi.fn(async ({ where, data }: any) => {
      let count = 0;
      mockFreezes.forEach((f) => {
        if (f.entity_id === where.entity_id) {
          Object.assign(f, data);
          count++;
        }
      });
      return { count };
    }),
  },
  form_i_claim: {
    update: vi.fn(async ({ where, data }: any) => {
      const claim = mockClaims[where.id];
      if (claim) {
        Object.assign(claim, data);
        return claim;
      }
      return { id: where.id, ...data };
    }),
  },
  share_register: {
    updateMany: vi.fn(async ({ where, data }: any) => {
      let count = 0;
      mockShareRegisters.forEach((s) => {
        if (s.claim_id === where.claim_id || (where.OR && where.OR.some((cond: any) => cond.claim_id === s.claim_id))) {
          Object.assign(s, data);
          count++;
        }
      });
      return { count };
    }),
  },
  $executeRaw: vi.fn(async () => 1),
};

vi.mock('@/lib/db', () => ({
  db: {
    notification_publication: {
      findMany: vi.fn(async () => mockNotices),
      update: vi.fn(async (args: any) => mockTx.notification_publication.update(args)),
    },
    grievance: {
      count: vi.fn(async ({ where }: any) => {
        const claimId = where?.claim_id || where?.OR?.[0]?.claim_id;
        const validStatuses = where?.status?.in || where?.capa_status?.in || ['OPEN', 'UNDER_INVESTIGATION', 'SUBMITTED', 'IN_REVIEW'];
        return mockGrievances.filter((g) => {
          if (claimId && g.claim_id !== claimId) return false;
          if (g.resolved_at != null) return false;
          const status = g.status || g.capa_status || 'OPEN';
          return validStatuses.includes(status);
        }).length;
      }),
      findMany: vi.fn(async ({ where }: any) => {
        const claimId = where?.claim_id || where?.OR?.[0]?.claim_id;
        return mockGrievances.filter((g) => !claimId || g.claim_id === claimId);
      }),
    },
    workflow_freeze: {
      findMany: vi.fn(async ({ where }: any) => {
        return mockFreezes.filter((f) => !where?.entity_id || f.entity_id === where.entity_id);
      }),
      updateMany: vi.fn(async (args: any) => mockTx.workflow_freeze.updateMany(args)),
    },
    form_i_claim: {
      findFirst: vi.fn(async ({ where }: any) => {
        return mockClaims[where?.id] || null;
      }),
      update: vi.fn(async (args: any) => mockTx.form_i_claim.update(args)),
    },
    share_register: {
      updateMany: vi.fn(async (args: any) => mockTx.share_register.updateMany(args)),
    },
    $transaction: vi.fn(async (cb: any) => cb(mockTx)),
    $queryRaw: vi.fn(async () => mockNotices),
    $executeRaw: vi.fn(async () => 1),
  },
}));

vi.mock('@/core/notifications/EventBus', () => ({
  EventBus: {
    publish: vi.fn(async (event: any) => {
      mockPublishedEvents.push(event);
    }),
  },
}));

vi.mock('@/core/audit/services/AuditService', () => ({
  Audit: {
    logCustomAction: vi.fn(async (entry: any) => {
      mockAuditLogs.push(entry);
    }),
  },
}));

vi.mock('@/core/jobs/handlers/onClaimPaymentEligible.reaction', () => ({
  onClaimPaymentEligibleReaction: vi.fn(async (payload: any) => {
    mockPafReactions.push(payload);
  }),
}));

import { form3WindowExpirySweepJob } from '@/core/jobs/handlers/form3WindowExpirySweep.job';
import { EventBus } from '@/core/notifications/EventBus';
import { Audit } from '@/core/audit/services/AuditService';
import { onClaimPaymentEligibleReaction } from '@/core/jobs/handlers/onClaimPaymentEligible.reaction';
import { jobHandlers, jobDispatcher } from '@/core/jobs/services/JobDispatcherService';

describe('Form-III Window Expiry Nightly Sweep Job (Plan 9.07)', () => {
  const baseDate = new Date('2026-11-03T12:00:00.000Z');

  beforeEach(() => {
    vi.clearAllMocks();
    mockNotices = [];
    mockGrievances = [];
    mockFreezes = [];
    mockClaims = {};
    mockShareRegisters = [];
    mockAuditLogs = [];
    mockPublishedEvents = [];
    mockPafReactions = [];
  });

  it('1. Test Unexpired Window: Notice with expires_at > NOW() is skipped', async () => {
    // 7 days in future: 2026-11-10
    const futureDate = new Date('2026-11-10T12:00:00.000Z');
    mockNotices = [
      {
        publication_id: 'pub-unexpired-1',
        publication_type: 'FORM_III_PUBLIC_NOTICE',
        claim_id: 'claim-unexpired-1',
        proposal_id: 'prop-1',
        expires_at: futureDate,
        window_expires_ts: BigInt(Math.floor(futureDate.getTime() / 1000)),
        is_window_clear: false,
      },
    ];

    mockClaims['claim-unexpired-1'] = {
      id: 'claim-unexpired-1',
      state: CLAIM_STATES.PUBLISHED,
      proposal_id: 'prop-1',
    };

    mockFreezes = [
      {
        freeze_id: 'frz-1',
        entity_id: 'claim-unexpired-1',
        freeze_type: 'PAYOUT_FROZEN',
        status: 'ACTIVE',
        is_active: true,
      },
      {
        freeze_id: 'frz-2',
        entity_id: 'claim-unexpired-1',
        freeze_type: 'POSSESSION_FROZEN',
        status: 'ACTIVE',
        is_active: true,
      },
    ];

    const result = await form3WindowExpirySweepJob({ currentDate: baseDate });

    expect(result.swept_count).toBe(0);
    expect(result.cleared_count).toBe(0);
    expect(result.blocked_by_grievance_count).toBe(0);
    expect(result.cleared_claim_ids).toEqual([]);
    expect(result.blocked_claim_ids).toEqual([]);

    // Assert publication remains un-cleared
    expect(mockNotices[0].is_window_clear).toBe(false);
    expect(mockTx.notification_publication.update).not.toHaveBeenCalled();

    // Assert workflow freezes remain active
    expect(mockFreezes[0].status).toBe('ACTIVE');
    expect(mockFreezes[0].is_active).toBe(true);
    expect(mockFreezes[1].status).toBe('ACTIVE');
    expect(mockFreezes[1].is_active).toBe(true);
    expect(mockTx.workflow_freeze.updateMany).not.toHaveBeenCalled();

    // Assert claim state remains Published
    expect(mockClaims['claim-unexpired-1'].state).toBe(CLAIM_STATES.PUBLISHED);
    expect(mockTx.form_i_claim.update).not.toHaveBeenCalled();

    // Assert domain event and PAF promotion were not triggered
    expect(EventBus.publish).not.toHaveBeenCalled();
    expect(onClaimPaymentEligibleReaction).not.toHaveBeenCalled();
  });

  it('2. Test Grievance Block: Notice with expires_at <= NOW() but 1 active grievance strictly blocks clearance', async () => {
    // Expired 2 days ago: 2026-11-01
    const pastDate = new Date('2026-11-01T12:00:00.000Z');
    const claimId = 'claim-blocked-1';

    mockNotices = [
      {
        publication_id: 'pub-blocked-1',
        publication_type: 'FORM_III_PUBLIC_NOTICE',
        claim_id: claimId,
        proposal_id: 'prop-blocked-1',
        expires_at: pastDate,
        window_expires_ts: BigInt(Math.floor(pastDate.getTime() / 1000)),
        is_window_clear: false,
      },
    ];

    mockClaims[claimId] = {
      id: claimId,
      state: CLAIM_STATES.PUBLISHED,
      proposal_id: 'prop-blocked-1',
    };

    mockFreezes = [
      {
        freeze_id: 'frz-b1',
        entity_id: claimId,
        freeze_type: 'PAYOUT_FROZEN',
        status: 'ACTIVE',
        is_active: true,
      },
      {
        freeze_id: 'frz-b2',
        entity_id: claimId,
        freeze_type: 'POSSESSION_FROZEN',
        status: 'ACTIVE',
        is_active: true,
      },
    ];

    // 1 active open grievance
    mockGrievances = [
      {
        id: 'grv-1',
        claim_id: claimId,
        grievance_code: 'GRV-2026-001',
        status: 'OPEN',
        capa_status: 'OPEN',
        resolved_at: null,
      },
    ];

    const result = await form3WindowExpirySweepJob({ currentDate: baseDate });

    expect(result.swept_count).toBe(1);
    expect(result.cleared_count).toBe(0);
    expect(result.blocked_by_grievance_count).toBe(1);
    expect(result.blocked_by_adjudication_count).toBe(0);
    expect(result.skipped_finalised_count).toBe(0);
    expect(result.blocked_claim_ids).toEqual([claimId]);
    expect(result.cleared_claim_ids).toEqual([]);

    // Asserts is_window_clear remains false
    expect(mockNotices[0].is_window_clear).toBe(false);
    expect(mockTx.notification_publication.update).not.toHaveBeenCalled();

    // Asserts disbursement.workflow_freeze remains is_active = true and status = ACTIVE
    expect(mockFreezes[0].is_active).toBe(true);
    expect(mockFreezes[0].status).toBe('ACTIVE');
    expect(mockFreezes[1].is_active).toBe(true);
    expect(mockFreezes[1].status).toBe('ACTIVE');
    expect(mockTx.workflow_freeze.updateMany).not.toHaveBeenCalled();

    // Asserts claim state remains Published
    expect(mockClaims[claimId].state).toBe(CLAIM_STATES.PUBLISHED);
    expect(mockTx.form_i_claim.update).not.toHaveBeenCalled();

    // Asserts Audit logged the clearance block
    expect(Audit.logCustomAction).toHaveBeenCalledWith(
      expect.objectContaining({
        activity: expect.stringMatching(/Clearance BLOCKED/i),
        userId: 'SYSTEM',
      })
    );

    // Asserts EventBus and PAF reaction were NOT called
    expect(EventBus.publish).not.toHaveBeenCalled();
    expect(onClaimPaymentEligibleReaction).not.toHaveBeenCalled();
  });

  it('3. Test Unencumbered Clearance: Notice with expires_at <= NOW() and 0 open grievances clears freezes and transitions to PaymentEligible', async () => {
    // Expired 2 days ago: 2026-11-01
    const pastDate = new Date('2026-11-01T12:00:00.000Z');
    const claimId = 'claim-clean-1';
    const proposalId = 'prop-clean-99';

    mockNotices = [
      {
        publication_id: 'pub-clean-1',
        publication_type: 'FORM_III',
        claim_id: claimId,
        proposal_id: proposalId,
        expires_at: pastDate,
        window_expires_ts: BigInt(Math.floor(pastDate.getTime() / 1000)),
        is_window_clear: false,
      },
    ];

    mockClaims[claimId] = {
      id: claimId,
      state: CLAIM_STATES.PUBLISHED,
      proposal_id: proposalId,
      owner_id: 'owner-uuid-1',
      citizen_id: 'citizen-uuid-1',
      share_reg_id: 'share-reg-1',
    };

    mockFreezes = [
      {
        freeze_id: 'frz-c1',
        entity_id: claimId,
        freeze_type: 'PAYOUT_FROZEN',
        status: 'ACTIVE',
        is_active: true,
      },
      {
        freeze_id: 'frz-c2',
        entity_id: claimId,
        freeze_type: 'POSSESSION_FROZEN',
        status: 'ACTIVE',
        is_active: true,
      },
    ];

    mockShareRegisters = [
      {
        share_reg_id: 'share-reg-1',
        claim_id: claimId,
        share_status: 'PROVISIONAL',
      },
    ];

    // 0 active grievances
    mockGrievances = [];

    const result = await form3WindowExpirySweepJob({ currentDate: baseDate });

    expect(result.swept_count).toBe(1);
    expect(result.cleared_count).toBe(1);
    expect(result.blocked_by_grievance_count).toBe(0);
    expect(result.cleared_claim_ids).toEqual([claimId]);
    expect(result.blocked_claim_ids).toEqual([]);

    // Asserts is_window_clear set to true
    expect(mockNotices[0].is_window_clear).toBe(true);
    expect(mockTx.notification_publication.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { publication_id: 'pub-clean-1' },
        data: expect.objectContaining({ is_window_clear: true }),
      })
    );

    // Asserts freezes deactivated (is_active = false, status = CLEARED)
    expect(mockTx.workflow_freeze.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          entity_id: claimId,
          freeze_type: { in: ['PAYOUT_FROZEN', 'POSSESSION_FROZEN'] },
        }),
        data: expect.objectContaining({
          is_active: false,
          status: 'CLEARED',
        }),
      })
    );
    expect(mockFreezes[0].is_active).toBe(false);
    expect(mockFreezes[0].status).toBe('CLEARED');
    expect(mockFreezes[1].is_active).toBe(false);
    expect(mockFreezes[1].status).toBe('CLEARED');

    // Asserts claim state transitions to PaymentEligible
    expect(mockTx.form_i_claim.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: claimId },
        data: expect.objectContaining({ state: CLAIM_STATES.PAYMENT_ELIGIBLE }),
      })
    );
    expect(mockClaims[claimId].state).toBe(CLAIM_STATES.PAYMENT_ELIGIBLE);

    // Asserts share register updated to CONFIRMED
    expect(mockTx.share_register.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ share_status: 'CONFIRMED' }),
      })
    );
    expect(mockShareRegisters[0].share_status).toBe('CONFIRMED');

    // Asserts EventBus emits CLAIM_PAYMENT_ELIGIBLE
    expect(EventBus.publish).toHaveBeenCalledWith(
      expect.objectContaining({
        event_name: 'CLAIM_PAYMENT_ELIGIBLE',
        entity_id: claimId,
        data: expect.objectContaining({
          claim_id: claimId,
          proposal_id: proposalId,
          state: CLAIM_STATES.PAYMENT_ELIGIBLE,
        }),
      })
    );

    // Asserts onClaimPaymentEligibleReaction is called to promote claimant into PAF census (Contract C15)
    expect(onClaimPaymentEligibleReaction).toHaveBeenCalledWith(
      expect.objectContaining({
        entity_id: claimId,
        data: expect.objectContaining({
          claim_id: claimId,
          proposal_id: proposalId,
          owner_id: 'owner-uuid-1',
          citizen_id: 'citizen-uuid-1',
        }),
      })
    );

    // Asserts Audit logs successful clearance
    expect(Audit.logCustomAction).toHaveBeenCalledWith(
      expect.objectContaining({
        activity: expect.stringMatching(/Form-III window cleared for claim claim-clean-1/i),
      })
    );
  });

  it('4. Test Resolved Grievances: Notice clears when all grievances are marked RESOLVED', async () => {
    const pastDate = new Date('2026-11-01T12:00:00.000Z');
    const claimId = 'claim-resolved-1';

    mockNotices = [
      {
        publication_id: 'pub-res-1',
        publication_type: 'FORM_III_PUBLIC_NOTICE',
        claim_id: claimId,
        proposal_id: 'prop-res-1',
        expires_at: pastDate,
        window_expires_ts: BigInt(Math.floor(pastDate.getTime() / 1000)),
        is_window_clear: false,
      },
    ];

    mockClaims[claimId] = {
      id: claimId,
      state: CLAIM_STATES.PUBLISHED,
      proposal_id: 'prop-res-1',
    };

    mockFreezes = [
      {
        freeze_id: 'frz-r1',
        entity_id: claimId,
        freeze_type: 'PAYOUT_FROZEN',
        status: 'ACTIVE',
        is_active: true,
      },
    ];

    // Grievance has resolved_at and status RESOLVED
    mockGrievances = [
      {
        id: 'grv-res',
        claim_id: claimId,
        status: 'RESOLVED',
        capa_status: 'RESOLVED',
        resolved_at: new Date('2026-11-02T10:00:00.000Z'),
      },
    ];

    const result = await form3WindowExpirySweepJob({ currentDate: baseDate });

    expect(result.swept_count).toBe(1);
    expect(result.cleared_count).toBe(1);
    expect(result.blocked_by_grievance_count).toBe(0);
    expect(result.blocked_by_adjudication_count).toBe(0);
    expect(result.skipped_finalised_count).toBe(0);
    expect(mockClaims[claimId].state).toBe(CLAIM_STATES.PAYMENT_ELIGIBLE);
    expect(mockFreezes[0].status).toBe('CLEARED');
    expect(mockFreezes[0].is_active).toBe(false);
  });

  it('5. Test Mixed Batch: Correctly routes unexpired, blocked, and clean notices', async () => {
    const pastDate = new Date('2026-11-01T12:00:00.000Z');
    const futureDate = new Date('2026-11-10T12:00:00.000Z');

    mockNotices = [
      // 1. Unexpired notice
      {
        publication_id: 'pub-unexp',
        publication_type: 'FORM_III',
        claim_id: 'claim-unexp',
        expires_at: futureDate,
        window_expires_ts: BigInt(Math.floor(futureDate.getTime() / 1000)),
        is_window_clear: false,
      },
      // 2. Blocked by grievance
      {
        publication_id: 'pub-blocked',
        publication_type: 'FORM_III',
        claim_id: 'claim-blocked',
        expires_at: pastDate,
        window_expires_ts: BigInt(Math.floor(pastDate.getTime() / 1000)),
        is_window_clear: false,
      },
      // 3. Clean and unencumbered
      {
        publication_id: 'pub-clean',
        publication_type: 'FORM_III',
        claim_id: 'claim-clean',
        expires_at: pastDate,
        window_expires_ts: BigInt(Math.floor(pastDate.getTime() / 1000)),
        is_window_clear: false,
      },
    ];

    mockClaims['claim-unexp'] = { id: 'claim-unexp', state: CLAIM_STATES.PUBLISHED };
    mockClaims['claim-blocked'] = { id: 'claim-blocked', state: CLAIM_STATES.PUBLISHED };
    mockClaims['claim-clean'] = { id: 'claim-clean', state: CLAIM_STATES.PUBLISHED };

    mockGrievances = [
      {
        id: 'grv-b',
        claim_id: 'claim-blocked',
        status: 'UNDER_INVESTIGATION',
        resolved_at: null,
      },
    ];

    const result = await form3WindowExpirySweepJob({ currentDate: baseDate });

    expect(result.swept_count).toBe(2); // Only the 2 expired notices
    expect(result.cleared_count).toBe(1);
    expect(result.blocked_by_grievance_count).toBe(1);
    expect(result.blocked_by_adjudication_count).toBe(0);
    expect(result.skipped_finalised_count).toBe(0);
    expect(result.cleared_claim_ids).toEqual(['claim-clean']);
    expect(result.blocked_claim_ids).toEqual(['claim-blocked']);
  });

  it('6. Test Adjudication Block: an UNVERIFIED claim is never promoted to PaymentEligible', async () => {
    const pastDate = new Date('2026-11-01T12:00:00.000Z');
    const claimId = 'claim-unverified-1';

    mockNotices = [
      {
        publication_id: 'pub-unverified-1',
        publication_type: 'FORM_III',
        claim_id: claimId,
        proposal_id: 'prop-unverified-1',
        expires_at: pastDate,
        window_expires_ts: BigInt(Math.floor(pastDate.getTime() / 1000)),
        is_window_clear: false,
      },
    ];

    mockClaims[claimId] = {
      id: claimId,
      state: CLAIM_STATES.PUBLISHED,
      proposal_id: 'prop-unverified-1',
      match_status: CLAIM_MATCH_STATUS.UNVERIFIED,
    };

    mockFreezes = [
      {
        freeze_id: 'frz-u1',
        entity_id: claimId,
        freeze_type: 'PAYOUT_FROZEN',
        status: 'ACTIVE',
        is_active: true,
      },
    ];

    mockGrievances = [];

    const result = await form3WindowExpirySweepJob({ currentDate: baseDate });

    expect(result.swept_count).toBe(1);
    expect(result.cleared_count).toBe(0);
    expect(result.blocked_by_grievance_count).toBe(0);
    expect(result.blocked_by_adjudication_count).toBe(1);
    expect(result.skipped_finalised_count).toBe(0);
    expect(result.blocked_claim_ids).toEqual([claimId]);
    expect(result.cleared_claim_ids).toEqual([]);

    // Window, freezes and claim state stay untouched
    expect(mockNotices[0].is_window_clear).toBe(false);
    expect(mockTx.notification_publication.update).not.toHaveBeenCalled();
    expect(mockFreezes[0].status).toBe('ACTIVE');
    expect(mockFreezes[0].is_active).toBe(true);
    expect(mockClaims[claimId].state).toBe(CLAIM_STATES.PUBLISHED);
    expect(mockTx.form_i_claim.update).not.toHaveBeenCalled();

    // No payment-eligible event and no PAF promotion
    expect(EventBus.publish).not.toHaveBeenCalled();
    expect(onClaimPaymentEligibleReaction).not.toHaveBeenCalled();
    expect(Audit.logCustomAction).toHaveBeenCalledWith(
      expect.objectContaining({
        activity: expect.stringMatching(/UNVERIFIED \(adjudication pending\).*Clearance BLOCKED/i),
        userId: 'SYSTEM',
      })
    );
  });

  it('6b. Test Skipped Finalised: a REJECTED/Withdrawn/CANCELLED claim is skipped (no clearance, no promotion)', async () => {
    const pastDate = new Date('2026-11-01T12:00:00.000Z');
    const claimId = 'claim-rejected-skip';

    mockNotices = [
      {
        publication_id: 'pub-rejected',
        publication_type: 'FORM_III',
        claim_id: claimId,
        proposal_id: 'prop-rejected',
        expires_at: pastDate,
        window_expires_ts: BigInt(Math.floor(pastDate.getTime() / 1000)),
        is_window_clear: false,
      },
    ];

    mockClaims[claimId] = {
      id: claimId,
      state: CLAIM_STATES.REJECTED,
      proposal_id: 'prop-rejected',
    };

    mockFreezes = [];
    mockGrievances = [];

    const result = await form3WindowExpirySweepJob({ currentDate: baseDate });

    expect(result.swept_count).toBe(1);
    expect(result.cleared_count).toBe(0);
    expect(result.blocked_by_grievance_count).toBe(0);
    expect(result.blocked_by_adjudication_count).toBe(0);
    expect(result.skipped_finalised_count).toBe(1);
    expect(result.cleared_claim_ids).toEqual([]);
    expect(result.blocked_claim_ids).toEqual([claimId]);

    // Window, freezes and claim state stay untouched; no PAYMENT_ELIGIBLE event
    expect(mockNotices[0].is_window_clear).toBe(false);
    expect(mockTx.notification_publication.update).not.toHaveBeenCalled();
    expect(mockTx.form_i_claim.update).not.toHaveBeenCalled();
    expect(EventBus.publish).not.toHaveBeenCalled();
    expect(onClaimPaymentEligibleReaction).not.toHaveBeenCalled();
  });

  it('7. Test JobDispatcher Registration: form3WindowExpirySweep is registered in JobDispatcherService and callable via dispatch', async () => {
    const fs = await import('fs');
    const path = await import('path');
    const serviceContent = fs.readFileSync(path.resolve(process.cwd(), 'src/core/jobs/services/JobDispatcherService.ts'), 'utf-8');
    expect(serviceContent).toContain("import { form3WindowExpirySweepJob } from '../handlers/form3WindowExpirySweep.job'");
    expect(serviceContent).toMatch(/form3WindowExpirySweep:\s+form3WindowExpirySweepJob/);

    // Dispatch via jobDispatcher
    const dispatchSpy = vi.spyOn(jobDispatcher, 'dispatch');
    await jobDispatcher.dispatch('form3WindowExpirySweep', { currentDate: baseDate });

    expect(dispatchSpy).toHaveBeenCalledWith('form3WindowExpirySweep', { currentDate: baseDate });
  });
});
