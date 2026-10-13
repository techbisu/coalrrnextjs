import { TxClient } from '@/core/database/ITransactionManager'

export interface KhatianDTO {
  khatian_id: string
  khatian_no: string
  mouza_lgd?: bigint | null
  khatian_type?: string | null
  total_area?: number | string
  mutation_no?: string | null
  entry_by?: string
  entry_ts?: bigint
  updt_by?: string | null
  updt_ts?: bigint | null
}

export interface IKhatianRepository {
  findById(khatianId: string, tx?: TxClient): Promise<any | null>
  findByMouzaAndNo(mouzaLgd: bigint, khatianNo: string, tx?: TxClient, khatianType?: string): Promise<any | null>
  getOrCreate(params: {
    mouzaLgd: bigint
    khatianNo: string
    khatianType?: string
    actor?: string
  }, tx?: TxClient): Promise<any>
}
