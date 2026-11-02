import { user_org_scope } from '@/lib/generated/prisma/client';

export interface IUserOrgScopeRepository {
  createScope(data: Omit<user_org_scope, 'id' | 'created_at'>): Promise<user_org_scope>;
  closeScope(scopeId: string, effectiveTo: Date): Promise<user_org_scope>;
  getActiveScopeByUserId(userId: string): Promise<user_org_scope | null>;
  getActiveScopesByUserId(userId: string): Promise<user_org_scope[]>;
  getScopeHistory(userId: string): Promise<user_org_scope[]>;
}
