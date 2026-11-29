import { describe, it, expect, vi, beforeEach } from 'vitest';
import { PrismaAcqProposalRepository } from '@/infrastructure/persistence/repositories/PrismaAcqProposalRepository';
import { db } from '@/lib/db';
import { priorPurchaseResolutionService } from '@/application/services/PriorPurchaseResolutionService';

vi.mock('@/lib/db', () => ({
  db: {
    plot_schedule: {
      findMany: vi.fn(),
      findFirst: vi.fn(),
      count: vi.fn(),
    },
    land_plot: {
      findFirst: vi.fn(),
    },
  },
}));

vi.mock('@/application/services/PriorPurchaseResolutionService', () => ({
  priorPurchaseResolutionService: {
    resolvePurchasedAcres: vi.fn().mockResolvedValue(0),
  },
  PriorPurchaseResolutionService: {
    deriveAnnexureState: vi.fn().mockReturnValue('A'),
  },
}));

describe('checkDuplicatePlots refinement (Vulnerability 3 - Anti-Double Acquisition & Partial Acquisition Capacity)', () => {
  let repo: PrismaAcqProposalRepository;

  beforeEach(() => {
    vi.clearAllMocks();
    repo = new PrismaAcqProposalRepository();
  });

  it('rejects intra-proposal duplicate plot entries within the incoming payload itself', async () => {
    const plots = [
      { plot_no: '101', mouza_lgd: 5001, to_be_acquired_area: 1.0, total_ror_area: 4.0, available_area: 4.0 },
      { plot_no: '101', mouza_lgd: 5001, to_be_acquired_area: 1.5, total_ror_area: 4.0, available_area: 4.0 },
    ];

    const result = await repo.checkDuplicatePlots(plots, 5001, 'prop-b');
    expect(result).toBe(true);
    // Should short-circuit without DB cross-proposal queries
    expect(db.plot_schedule.findMany).not.toHaveBeenCalled();
  });

  it('permits legitimate partial acquisition when remaining unacquired area is sufficient across active proposals', async () => {
    // Proposal A is acquiring 1.5000 ac of a 4.0000 ac plot.
    // Proposal B requests the remaining 2.5000 ac.
    vi.mocked(db.plot_schedule.findMany).mockResolvedValueOnce([
      {
        to_be_acquired_area: 1.5000 as any,
        total_ror_area: 4.0000 as any,
        previously_purchased_area: 0 as any,
        available_area: 4.0000 as any,
      } as any,
    ]);

    const result = await repo.checkDuplicatePlots(
      [
        {
          plot_no: '101',
          mouza_lgd: 5001,
          to_be_acquired_area: 2.5000,
          total_ror_area: 4.0000,
          available_area: 4.0000,
        },
      ],
      5001,
      'prop-b'
    );

    // 1.5000 (already acquiring) + 2.5000 (requested) = 4.0000 <= 4.0000 + 0.0001
    expect(result).toBe(false);
  });

  it('flags duplicate conflict when requested area exceeds available capacity across active proposals (over-allocation)', async () => {
    // Proposal A is acquiring 1.5000 ac of a 4.0000 ac plot.
    // Proposal B requests 2.6000 ac (1.5 + 2.6 = 4.1 > 4.0).
    vi.mocked(db.plot_schedule.findMany).mockResolvedValueOnce([
      {
        to_be_acquired_area: 1.5000 as any,
        total_ror_area: 4.0000 as any,
        previously_purchased_area: 0 as any,
        available_area: 4.0000 as any,
      } as any,
    ]);

    const result = await repo.checkDuplicatePlots(
      [
        {
          plot_no: '101',
          mouza_lgd: 5001,
          to_be_acquired_area: 2.6000,
          total_ror_area: 4.0000,
          available_area: 4.0000,
        },
      ],
      5001,
      'prop-b'
    );

    expect(result).toBe(true);
  });

  it('flags duplicate conflict when existing active proposals have already exhausted available area', async () => {
    // Proposal A is already acquiring 4.0000 ac of a 4.0000 ac plot.
    // Proposal B checks plot 101.
    vi.mocked(db.plot_schedule.findMany).mockResolvedValueOnce([
      {
        to_be_acquired_area: 4.0000 as any,
        total_ror_area: 4.0000 as any,
        previously_purchased_area: 0 as any,
        available_area: 4.0000 as any,
      } as any,
    ]);

    const result = await repo.checkDuplicatePlots(['101'], 5001, 'prop-b');
    // alreadyAcquiring (4.0) >= avail (4.0) - 0.0001
    expect(result).toBe(true);
  });

  it('does NOT flatly block string plot check if active proposal only holds a partial slice', async () => {
    // Proposal A holds 1.5000 ac of 4.0000 ac.
    // A caller checks string plot_no ['101'] without specified area.
    vi.mocked(db.plot_schedule.findMany).mockResolvedValueOnce([
      {
        to_be_acquired_area: 1.5000 as any,
        total_ror_area: 4.0000 as any,
        previously_purchased_area: 0 as any,
        available_area: 4.0000 as any,
      } as any,
    ]);

    const result = await repo.checkDuplicatePlots(['101'], 5001, 'prop-b');
    // alreadyAcquiring (1.5) < avail (4.0) - 0.0001 -> false (available area still remains)
    expect(result).toBe(false);
  });

  it('supports polymorphic signature checkDuplicatePlots(proposalId, plots)', async () => {
    vi.mocked(db.plot_schedule.findMany).mockResolvedValueOnce([
      {
        to_be_acquired_area: 1.0000 as any,
        total_ror_area: 5.0000 as any,
        previously_purchased_area: 0 as any,
        available_area: 5.0000 as any,
      } as any,
    ]);

    const result = await repo.checkDuplicatePlots('prop-new', [
      {
        plot_no: '202',
        mouza_lgd: 5001,
        to_be_acquired_area: 2.0000,
        total_ror_area: 5.0000,
      },
    ]);

    // 1.0 + 2.0 = 3.0 <= 5.0
    expect(result).toBe(false);
    expect(db.plot_schedule.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          proposal_id: { not: 'prop-new' },
        }),
      })
    );
  });
});
