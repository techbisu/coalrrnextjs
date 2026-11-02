import { describe, it, expect, vi } from 'vitest';
import { OrgQueryService } from '@/application/services/OrgQueryService';
import { IMineRepository } from '@/infrastructure/persistence/repositories/PrismaMineRepository';
import { IUserOrgScopeRepository } from '@/domain/interfaces/IUserOrgScopeRepository';

describe('OrgQueryService', () => {
  const mockMineRepo: IMineRepository = {
    getAdjacentMines: vi.fn().mockResolvedValue([
      { mine_cd: 'MINE-002', name: 'Mine Two' } as any,
    ]),
    updateAdjacency: vi.fn(),
    getAllMines: vi.fn(),
  };

  const mockUserScopeRepo: IUserOrgScopeRepository = {
    createScope: vi.fn(),
    closeScope: vi.fn(),
    getActiveScopeByUserId: vi.fn(),
    getActiveScopesByUserId: vi.fn(),
    getScopeHistory: vi.fn().mockResolvedValue([
      { id: 'scope-1', user_id: 'usr-1', scope_level: 'AREA', area_cd: 'AREA-1', is_active: true } as any,
    ]),
  };

  it('retrieves adjacent mines via getAdjacentMines()', async () => {
    const service = new OrgQueryService(mockMineRepo, mockUserScopeRepo);
    const result = await service.getAdjacentMines('MINE-001');

    expect(result.isSuccess).toBe(true);
    expect(result.value!).toHaveLength(1);
    expect(result.value![0].mine_cd).toBe('MINE-002');
    expect(mockMineRepo.getAdjacentMines).toHaveBeenCalledWith('MINE-001');
  });

  it('fails getAdjacentMines when mineCd is empty', async () => {
    const service = new OrgQueryService(mockMineRepo, mockUserScopeRepo);
    const result = await service.getAdjacentMines('');

    expect(result.isFailure).toBe(true);
    expect(result.error).toContain('mineCd is required');
  });

  it('retrieves user scope history via getUserScopeHistory()', async () => {
    const service = new OrgQueryService(mockMineRepo, mockUserScopeRepo);
    const result = await service.getUserScopeHistory('usr-1');

    expect(result.isSuccess).toBe(true);
    expect(result.value!).toHaveLength(1);
    expect(result.value![0].user_id).toBe('usr-1');
    expect(mockUserScopeRepo.getScopeHistory).toHaveBeenCalledWith('usr-1');
  });

  it('fails getUserScopeHistory when userId is empty', async () => {
    const service = new OrgQueryService(mockMineRepo, mockUserScopeRepo);
    const result = await service.getUserScopeHistory('');

    expect(result.isFailure).toBe(true);
    expect(result.error).toContain('userId is required');
  });
});
