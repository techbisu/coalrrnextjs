import { describe, it, expect, vi, beforeEach } from 'vitest';
import { PrismaNomineePoolRepository } from '@/infrastructure/persistence/repositories/PrismaNomineePoolRepository';
import { employmentConfig } from '@/core/config/employment.config';
import { db } from '@/lib/db';
import { Decimal } from 'decimal.js';

let pools: any[] = [];
let contributions: any[] = [];

vi.mock('@/lib/db', () => {
  return {
    db: {
      $transaction: vi.fn(async (cb) => cb(db)),
      employment_nominee_pool: {
        findUnique: vi.fn(async ({ where }) => pools.find(p => p.pool_id === where.pool_id) || null),
        update: vi.fn(async ({ where, data }) => {
          const pool = pools.find(p => p.pool_id === where.pool_id);
          if (pool) Object.assign(pool, data);
          return pool;
        }),
        create: vi.fn(async ({ data }) => {
          pools.push(data);
          return data;
        })
      },
      employment_nominee_pool_contribution: {
        findFirst: vi.fn(async ({ where }) => contributions.find(c => c.pool_id === where.pool_id && c.share_reg_id === where.share_reg_id) || null),
        findMany: vi.fn(async ({ where }) => {
          if (where?.pool_id) return contributions.filter(c => c.pool_id === where.pool_id);
          if (where?.id) return contributions.filter(c => c.id === where.id);
          return contributions;
        }),
        create: vi.fn(async ({ data }) => {
          contributions.push(data);
          return data;
        }),
        update: vi.fn(async ({ where, data }) => {
          const c = contributions.find(c => c.id === where.id);
          if (c) Object.assign(c, data);
          return c;
        }),
        findUnique: vi.fn(async ({ where }) => contributions.find(c => c.id === where.id) || null),
      }
    }
  };
});

describe('PrismaNomineePoolRepository - Threshold Logic', () => {
  let repo: PrismaNomineePoolRepository;

  beforeEach(() => {
    pools = [];
    contributions = [];
    repo = new PrismaNomineePoolRepository();
  });

  it('Adding contribution of 1.2 acres keeps pool status FORMING (apply_button_unlocked = false)', async () => {
    pools.push({ pool_id: 'pool-1', pooled_acreage: '0', apply_button_unlocked: false, status: employmentConfig.poolStatuses.FORMING });
    await repo.addContribution({ pool_id: 'pool-1', share_reg_id: 'sr-1', share_acres: new Decimal('1.2'), source: employmentConfig.nominationSources.PORTAL, entry_by: 'test' });
    const pool = pools[0];
    expect(pool.pooled_acreage).toBe('1.2');
    expect(pool.apply_button_unlocked).toBe(false);
    expect(pool.status).toBe(employmentConfig.poolStatuses.FORMING);
  });

  it('Adding another contribution of 0.8 acres reaches exactly 2.0 acres -> pool status transitions to THRESHOLD_MET', async () => {
    pools.push({ pool_id: 'pool-1', pooled_acreage: '1.2', apply_button_unlocked: false, status: employmentConfig.poolStatuses.FORMING });
    contributions.push({ id: 'contrib-1', pool_id: 'pool-1', share_reg_id: 'sr-1', share_acres: new Decimal('1.2'), status: employmentConfig.contributionStatuses.ACTIVE });

    await repo.addContribution({ pool_id: 'pool-1', share_reg_id: 'sr-2', share_acres: new Decimal('0.8'), source: employmentConfig.nominationSources.PORTAL, entry_by: 'test' });
    const pool = pools[0];
    expect(new Decimal(pool.pooled_acreage).toString()).toBe('2');
    expect(pool.apply_button_unlocked).toBe(true);
    expect(pool.status).toBe(employmentConfig.poolStatuses.THRESHOLD_MET);
  });

  it('Adding more contributions preserves THRESHOLD_MET without error', async () => {
    pools.push({ pool_id: 'pool-1', pooled_acreage: '2.0', apply_button_unlocked: true, status: employmentConfig.poolStatuses.THRESHOLD_MET });
    contributions.push({ id: 'contrib-1', pool_id: 'pool-1', share_reg_id: 'sr-1', share_acres: new Decimal('2.0'), status: employmentConfig.contributionStatuses.ACTIVE });

    await repo.addContribution({ pool_id: 'pool-1', share_reg_id: 'sr-2', share_acres: new Decimal('0.5'), source: employmentConfig.nominationSources.PORTAL, entry_by: 'test' });
    const pool = pools[0];
    expect(pool.apply_button_unlocked).toBe(true);
    expect(pool.status).toBe(employmentConfig.poolStatuses.THRESHOLD_MET);
  });

  it('Revoking a contribution dropping total below 2.0 reverts status to FORMING', async () => {
    pools.push({ pool_id: 'pool-1', pooled_acreage: '2.5', apply_button_unlocked: true, status: employmentConfig.poolStatuses.THRESHOLD_MET });
    contributions.push({ id: 'contrib-1', pool_id: 'pool-1', share_reg_id: 'sr-1', share_acres: new Decimal('2.0'), status: employmentConfig.contributionStatuses.ACTIVE });
    contributions.push({ id: 'contrib-2', pool_id: 'pool-1', share_reg_id: 'sr-2', share_acres: new Decimal('0.5'), status: employmentConfig.contributionStatuses.ACTIVE });

    await repo.revokeContribution('contrib-1', 'TEST_REASON');

    const pool = pools[0];
    expect(pool.pooled_acreage).toBe('0.5');
    expect(pool.apply_button_unlocked).toBe(false);
    expect(pool.status).toBe(employmentConfig.poolStatuses.FORMING);
  });

  it('If a pool is CONSUMED, revoking does not revert to FORMING', async () => {
    pools.push({
      pool_id: 'pool-1',
      pooled_acreage: '2.0',
      apply_button_unlocked: true,
      status: employmentConfig.poolStatuses.CONSUMED,
    });
    contributions.push({ id: 'contrib-1', pool_id: 'pool-1', share_reg_id: 'sr-1', share_acres: new Decimal('2.0'), status: employmentConfig.contributionStatuses.ACTIVE });

    await repo.revokeContribution('contrib-1', 'TEST_REASON');

    const pool = pools[0];
    // CONSUMED is permanent — pool status must NOT be changed
    expect(pool.status).toBe(employmentConfig.poolStatuses.CONSUMED);
  });
});

