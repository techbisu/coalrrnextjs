import { Result, Ok, Fail } from '@/core/result/Result';
import { IMineRepository } from '@/infrastructure/persistence/repositories/PrismaMineRepository';
import { IUserOrgScopeRepository } from '@/domain/interfaces/IUserOrgScopeRepository';
import { mine, user_org_scope } from '@/lib/generated/prisma/client';

export class OrgQueryService {
  constructor(
    private readonly mineRepository: IMineRepository,
    private readonly userOrgScopeRepository: IUserOrgScopeRepository
  ) {}

  async getAdjacentMines(mineCd: string): Promise<Result<mine[]>> {
    if (!mineCd || mineCd.trim() === '') {
      return Fail('validation.required: mineCd is required');
    }
    try {
      const adjacent = await this.mineRepository.getAdjacentMines(mineCd);
      return Ok(adjacent);
    } catch (error: any) {
      return Fail(error.message || 'Failed to fetch adjacent mines');
    }
  }

  async getUserScopeHistory(userId: string): Promise<Result<user_org_scope[]>> {
    if (!userId || userId.trim() === '') {
      return Fail('validation.required: userId is required');
    }
    try {
      const history = await this.userOrgScopeRepository.getScopeHistory(userId);
      return Ok(history);
    } catch (error: any) {
      return Fail(error.message || 'Failed to fetch user scope history');
    }
  }
}
