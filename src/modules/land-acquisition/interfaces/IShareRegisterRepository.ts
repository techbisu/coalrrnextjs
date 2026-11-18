import { TxClient } from '@/core/database/ITransactionManager'

export interface ShareRegisterEntryDTO {
  share_reg_id: string
  proposal_id: string
  schedule_id: bigint
  acq_mode_id: bigint
  plot_id: bigint
  khatian_id?: string | null
  khatian_share_id?: string | null
  share_id?: string | null
  owner_id?: string | null
  owner_type?: string
  dept_code?: string | null
  dept_name?: string | null
  dept_account_enc?: Buffer | null
  share_status: string
  claim_id?: string | null
  claim_source?: string | null
  pan_hash?: string | null
  register_locked_ts?: bigint | null
  entry_by: string
  entry_ts?: bigint
  updt_by?: string | null
  updt_ts?: bigint | null
}

export interface IShareRegisterRepository {
  findById(shareRegId: string, tx?: TxClient): Promise<any | null>
  findByProposal(proposalId: string, tx?: TxClient): Promise<any[]>
  findBySlice(proposalId: string, khatianShareId: string, tx?: TxClient): Promise<any | null>
  create(data: {
    shareRegId: string
    proposalId: string
    scheduleId: bigint
    acqModeId: bigint
    plotId: bigint
    khatianId?: string | null
    khatianShareId?: string | null
    shareId?: string | null
    ownerId?: string | null
    ownerType?: string
    deptCode?: string | null
    deptName?: string | null
    shareStatus?: string
    claimId?: string | null
    claimSource?: string | null
    panHash?: string | null
    actor?: string
  }, tx?: TxClient): Promise<any>
  createMany(entries: Array<{
    share_reg_id: string
    proposal_id: string
    schedule_id: bigint
    acq_mode_id: bigint
    plot_id: bigint
    khatian_id?: string | null
    khatian_share_id?: string | null
  share_id?: string | null
    owner_id?: string | null
    owner_type?: string
    share_status?: string
    pan_hash?: string | null
    entry_by: string
  }>, tx?: TxClient): Promise<number>
  updateStatus(shareRegId: string, shareStatus: string, claimId?: string, actor?: string, tx?: TxClient): Promise<any>
  backfillPan(shareRegId: string, panHash: string, actor?: string, tx?: TxClient): Promise<any>
  lockRegister(proposalId: string, lockedTs: bigint, actor?: string, tx?: TxClient): Promise<number>
  getShareRegisterView(targetProposalId?: string, search?: string): Promise<any>
  addEntry(data: {
    proposal_id: string
    schedule_id?: string
    owner_name: string
    pan_no?: string
    owner_type?: string
    khatian_no?: string
    khatian_type?: string
    dept_code?: string
    share_acres?: number
    actor: string
  }): Promise<any>
  addBatchEntries(data: {
    proposal_id: string
    schedule_id: string
    actor: string
    entries: Array<{
      khatian_no?: string
      khatian_type?: string
      owner_name: string
      owner_type?: string
      pan_no?: string
      dept_code?: string
      share_acres?: number
    }>
  }): Promise<{ created: number; share_reg_ids: string[] }>
  getPlotAllocatedArea(scheduleId: string): Promise<{ total_area: number; allocated_area: number; remaining_area: number }>
  deleteEntry(shareRegId: string): Promise<{ success: boolean; error?: string }>
  findByOwnerId(ownerId: string, tx?: TxClient): Promise<any[]>
}
