import { describe, it, expect, vi, beforeEach } from 'vitest';
import { db } from '@/lib/db';
import { PrismaOutboxRepository } from '@/infrastructure/persistence/repositories/PrismaOutboxRepository';

describe('PrismaOutboxRepository Atomic Claim & Stale-Lock Recovery', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('claimPendingBatch should execute stale recovery and claim atomically with RETURNING *', async () => {
    const executeRawSpy = vi.spyOn(db, '$executeRaw').mockResolvedValue(0 as any);
    const mockClaimedEvents = [
      {
        id: '11111111-1111-1111-1111-111111111111',
        event_name: 'TEST_EVENT',
        module: 'test',
        payload: { test: true },
        status: 'PROCESSING',
        attempts: 0,
        max_attempts: 5,
        locked_by: '22222222-2222-2222-2222-222222222222',
        created_at: new Date(),
        processed_at: null,
        error_msg: null,
      },
    ];
    const queryRawSpy = vi.spyOn(db, '$queryRaw').mockResolvedValue(mockClaimedEvents as any);

    const repo = new PrismaOutboxRepository();
    const result = await repo.claimPendingBatch(10, '22222222-2222-2222-2222-222222222222');

    // 1. Stale-lock recovery was invoked via $executeRaw
    expect(executeRawSpy).toHaveBeenCalledTimes(1);

    // 2. Atomic claim via $queryRaw with UPDATE ... RETURNING * was invoked exactly once
    expect(queryRawSpy).toHaveBeenCalledTimes(1);

    // 3. Returned claimed events directly
    expect(result).toEqual(mockClaimedEvents);
  });

  it('recoverStaleLocks should apply staleTimeoutMinutes to both predicates in SQL', async () => {
    const executeRawSpy = vi.spyOn(db, '$executeRaw').mockResolvedValue(3 as any);

    const repo = new PrismaOutboxRepository();
    const count = await repo.recoverStaleLocks(30);

    expect(count).toBe(3);
    expect(executeRawSpy).toHaveBeenCalledTimes(1);

    const firstCall = executeRawSpy.mock.calls[0];
    const values: any[] = Array.isArray((firstCall[0] as any)?.values)
      ? (firstCall[0] as any).values
      : firstCall.slice(1);

    // Both predicates (updt_ts cutoff and created_at cutoff) must receive the 30-minute timeout
    const timeoutCutoffs = values.filter((v) => v === 30);
    expect(timeoutCutoffs).toHaveLength(2);
  });
});
