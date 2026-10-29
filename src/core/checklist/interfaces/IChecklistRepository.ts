import type { TxClient } from '@/core/database/ITransactionManager';

export interface IChecklistRepository {
  findRulesByModule(moduleCode: string): Promise<any[]>;
  findSubmissions(checkableType: string, checkableId: string, tx?: TxClient | any): Promise<any[]>;
  findSubmission(chkId: string, checkableType: string, checkableId: string, contextId?: string, tx?: TxClient | any): Promise<any>;
  upsertSubmission(data: any, tx?: TxClient | any): Promise<any>;
  findFileRecord?(fileId: string): Promise<any>;
}

