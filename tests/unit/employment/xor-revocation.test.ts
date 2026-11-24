import { describe, it, expect, vi, beforeEach } from 'vitest';
import { onDisbursementCompletedReaction } from '@/core/jobs/handlers/onDisbursementCompleted.reaction';
import { PrismaNomineePoolRepository } from '@/infrastructure/persistence/repositories/PrismaNomineePoolRepository';
import { employmentConfig } from '@/core/config/employment.config';
import { db } from '@/lib/db';
import { nomineePoolRepository } from '@/infrastructure/di/modules/core.di';

let pools: any[] = [];
let contributions: any[] = [];

vi.mock('@/lib/db', () => {
  return {
    db: {
      $transaction: vi.fn(async (cb) => cb(db)),
      employment_nominee_pool: {
        findUnique: vi.fn(async (args) => {
          const where = args?.where;
          if (!where) return null;
          return pools.find(p => p.pool_id === where.pool_id) || null;
        }),
        update: vi.fn(async (args) => {
          const where = args?.where;
          const data = args?.data;
          if (!where) return null;
          const pool = pools.find(p => p.pool_id === where.pool_id);
          if (pool) Object.assign(pool, data);
          return pool;
        }),
        findMany: vi.fn(async (args) => pools)
      },
      employment_nominee_pool_contribution: {
        findMany: vi.fn(async (args) => {
          // Respect the same filters the real repository sends
          // (share_reg_id / status.not / pool_id) so the fake behaves like Prisma.
          const where = args?.where ?? {};
          let out = contributions;
          if (where.pool_id) out = out.filter(c => c.pool_id === where.pool_id);
          if (where.share_reg_id) out = out.filter(c => c.share_reg_id === where.share_reg_id);
          if (where.status && typeof where.status === 'object' && 'not' in where.status) {
            out = out.filter(c => c.status !== where.status.not);
          } else if (typeof where.status === 'string') {
            out = out.filter(c => c.status === where.status);
          }
          return out;
        }),
        update: vi.fn(async (args) => {
          const where = args?.where;
          const data = args?.data;
          if (!where) return null;
          const c = contributions.find(c => c.id === where.id);
          if (c) Object.assign(c, data);
          return c;
        }),
        findUnique: vi.fn(async (args) => {
          const where = args?.where;
          if (!where) return null;
          return contributions.find(c => c.id === where.id) || null;
        }),
        updateMany: vi.fn(async (args) => {
          const where = args?.where ?? {};
          const data = args?.data ?? {};
          let count = 0;
          for (const c of contributions) {
            let match = true;
            if (where.share_reg_id && c.share_reg_id !== where.share_reg_id) match = false;
            if (where.status && typeof where.status === 'object' && 'not' in where.status) {
              if (c.status === where.status.not) match = false;
            } else if (typeof where.status === 'string') {
              if (c.status !== where.status) match = false;
            }
            if (match) {
              Object.assign(c, data);
              count++;
            }
          }
          return { count };
        }),
      }
    }
  };
});

// We spy on the actual instance used in the reaction
vi.spyOn(nomineePoolRepository, 'revokeAllForShare');

describe('XOR Revocation - Cash vs Job Pool', () => {
  beforeEach(() => {
    pools = [];
    contributions = [];
    vi.clearAllMocks();
  });

  it('Revokes job pool contribution when monetary payout occurs for the same share', async () => {
    // Set up a pool with 2 contributions (1.20 and 0.90 acres) -> total 2.10 acres (THRESHOLD_MET)
    pools.push({
      pool_id: 'pool-1',
      pooled_acreage: '2.10',
      apply_button_unlocked: true,
      status: employmentConfig.poolStatuses.THRESHOLD_MET,
    });

    contributions.push({
      id: 'contrib-1',
      pool_id: 'pool-1',
      share_reg_id: 'share-1',
      share_acres: '1.20',
      status: employmentConfig.contributionStatuses.ACTIVE
    });

    contributions.push({
      id: 'contrib-2',
      pool_id: 'pool-1',
      share_reg_id: 'share-2',
      share_acres: '0.90',
      status: employmentConfig.contributionStatuses.ACTIVE
    });

    // Execute reaction with payload containing a monetary payment line for share-1.
    // monetary_in_lieu must be true to trigger XOR revocation.
    const payload = {
      data: {
        order_id: 'ord-123',
        lines: [
          { share_reg_id: 'share-1', amount: 50000, monetary_in_lieu: true }
        ]
      }
    };

    await onDisbursementCompletedReaction(payload);

    // Verify revokeAllForShare was invoked with MONETARY_PAYOUT reason
    expect(nomineePoolRepository.revokeAllForShare).toHaveBeenCalledWith(
      'share-1',
      'MONETARY_PAYOUT'
    );

    // Verify the first contribution is revoked
    expect(contributions[0].status).toBe(employmentConfig.contributionStatuses.REVOKED);
    expect(contributions[0].revoked_reason).toBe('MONETARY_PAYOUT');

    // Verify the second contribution remains active
    expect(contributions[1].status).toBe(employmentConfig.contributionStatuses.ACTIVE);

    // Verify the pool total drops to 0.90 acres and status transitions back to FORMING
    const pool = pools[0];
    expect(pool.pooled_acreage).toBe('0.9');
    expect(pool.apply_button_unlocked).toBe(false);
    expect(pool.status).toBe(employmentConfig.poolStatuses.FORMING);
  });
});
