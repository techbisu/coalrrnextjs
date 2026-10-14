import { describe, it, expect, vi, beforeEach } from 'vitest';
import { db } from '@/lib/db';
import { WorkflowStateService } from '@/core/workflow/services/WorkflowStateService';
import { ConfigCacheService } from '@/core/config/cache/ConfigCacheService';

describe('WorkflowStateService ConfigCacheService Multi-Tier Caching & TTL', () => {
  beforeEach(() => {
    WorkflowStateService.clearCache();
    vi.restoreAllMocks();
  });

  it('should cache states via ConfigCacheService and avoid redundant DB calls on repeated hits', async () => {
    const findManySpy = vi.spyOn(db.workflow_states, 'findMany').mockResolvedValue([
      {
        state_code: 'DRAFT',
        label: 'Drafting',
        step_order: 1 as any,
        is_terminal: false,
        allows_edit: true,
        is_initial: true,
        phase_category: 'INITIAL',
      } as any,
    ]);

    const service = new WorkflowStateService();

    // Call 1: DB query
    const res1 = await service.getStatesForMachine('TEST_WORKFLOW');
    expect(res1).toHaveLength(1);
    expect(findManySpy).toHaveBeenCalledTimes(1);

    // Call 2: Cache hit, no second DB query
    const res2 = await service.getStatesForMachine('TEST_WORKFLOW');
    expect(res2).toEqual(res1);
    expect(findManySpy).toHaveBeenCalledTimes(1);
  });

  it('allowsEdit should respect state allows_edit flag correctly', async () => {
    vi.spyOn(db.workflow_states, 'findMany').mockResolvedValue([
      {
        state_code: 'DRAFT',
        label: 'Drafting',
        step_order: 1 as any,
        is_terminal: false,
        allows_edit: true,
        is_initial: true,
        phase_category: 'INITIAL',
      } as any,
      {
        state_code: 'APPROVED',
        label: 'Approved',
        step_order: 2 as any,
        is_terminal: true,
        allows_edit: false,
        is_initial: false,
        phase_category: 'TERMINAL',
      } as any,
    ]);

    const service = new WorkflowStateService();
    expect(await service.allowsEdit('TEST_WORKFLOW', 'DRAFT')).toBe(true);
    expect(await service.allowsEdit('TEST_WORKFLOW', 'APPROVED')).toBe(false);
    expect(await service.allowsEdit('TEST_WORKFLOW', 'NON_EXISTENT')).toBe(false);
    expect(await service.allowsEdit('TEST_WORKFLOW', null)).toBe(false);
  });

  it('clearCache should immediately invalidate cached entries in ConfigCacheService', async () => {
    const findManySpy = vi.spyOn(db.workflow_states, 'findMany').mockResolvedValue([
      {
        state_code: 'DRAFT',
        label: 'Drafting',
        step_order: 1 as any,
        is_terminal: false,
        allows_edit: true,
        is_initial: true,
        phase_category: 'INITIAL',
      } as any,
    ]);

    const service = new WorkflowStateService();
    await service.getStatesForMachine('TEST_WORKFLOW');
    expect(findManySpy).toHaveBeenCalledTimes(1);

    // Invalidate explicitly via ConfigCacheService
    WorkflowStateService.clearCache();

    await service.getStatesForMachine('TEST_WORKFLOW');
    expect(findManySpy).toHaveBeenCalledTimes(2);
  });
});
