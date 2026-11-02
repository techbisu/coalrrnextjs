import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { RealtimeConnectionPool } from '@/shared/utils/realtime-client';

describe('RealtimeConnectionPool Unit Tests', () => {
  let mockEventSources: any[] = [];

  beforeEach(() => {
    mockEventSources = [];
    vi.useFakeTimers();

    // Mock global EventSource
    (global as any).EventSource = vi.fn().mockImplementation((url: string) => {
      const listeners = new Map<string, Set<(e: any) => void>>();
      const instance = {
        url,
        close: vi.fn(),
        onerror: null as any,
        onopen: null as any,
        addEventListener: vi.fn((event: string, cb: (e: any) => void) => {
          if (!listeners.has(event)) listeners.set(event, new Set());
          listeners.get(event)!.add(cb);
        }),
        removeEventListener: vi.fn((event: string, cb: (e: any) => void) => {
          listeners.get(event)?.delete(cb);
        }),
        _emit: (event: string, data: any) => {
          listeners.get(event)?.forEach((cb) => cb(data));
        },
      };
      mockEventSources.push(instance);
      return instance;
    });

    // Mock window
    (global as any).window = {};
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('multiplexes multiple subscriptions across the same URL onto a single EventSource connection', () => {
    const pool = new RealtimeConnectionPool();
    const url = '/api/workflow/realtime/stream?entityType=acq_land_schedule&entityId=123';

    const fn1 = vi.fn();
    const fn2 = vi.fn();

    const unsub1 = pool.subscribe(url, 'WORKFLOW_UPDATED', fn1);
    const unsub2 = pool.subscribe(url, 'WORKFLOW_UPDATED', fn2);

    expect(mockEventSources.length).toBe(1);
    expect(pool.getActiveConnectionCount()).toBe(1);

    // Emit event
    mockEventSources[0]._emit('WORKFLOW_UPDATED', { type: 'WORKFLOW_UPDATED', data: 'test' });
    expect(fn1).toHaveBeenCalledTimes(1);
    expect(fn2).toHaveBeenCalledTimes(1);

    // Unsubscribe first listener
    unsub1();
    expect(pool.getActiveConnectionCount()).toBe(1);
    expect(mockEventSources[0].close).not.toHaveBeenCalled();

    // Unsubscribe second listener
    unsub2();
    vi.advanceTimersByTime(2500); // Wait for debounce close

    expect(mockEventSources[0].close).toHaveBeenCalledTimes(1);
    expect(pool.getActiveConnectionCount()).toBe(0);
  });

  it('supports different event types on the same multiplexed connection', () => {
    const pool = new RealtimeConnectionPool();
    const url = '/api/workflow/realtime/stream?entityType=acq_land_schedule&entityId=456';

    const handleWorkflow = vi.fn();
    const handleChecklist = vi.fn();

    pool.subscribe(url, 'WORKFLOW_UPDATED', handleWorkflow);
    pool.subscribe(url, 'CHECKLIST_UPDATED', handleChecklist);

    expect(mockEventSources.length).toBe(1);

    mockEventSources[0]._emit('WORKFLOW_UPDATED', { msg: 'wf' });
    expect(handleWorkflow).toHaveBeenCalledTimes(1);
    expect(handleChecklist).not.toHaveBeenCalled();

    mockEventSources[0]._emit('CHECKLIST_UPDATED', { msg: 'chk' });
    expect(handleChecklist).toHaveBeenCalledTimes(1);
  });
});
