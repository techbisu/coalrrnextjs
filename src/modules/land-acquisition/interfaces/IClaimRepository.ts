export interface CertifyPlotsResult {
  updatedCount: number
  allPlotsApproved: boolean
}

export interface ClaimsLookupContext {
  owners: any[];
  accounts: any[];
  plots: any[];
  proposals: any[];
}

export interface UpsertLandOwnerClaimData {
  pan_hash: string;
  pan_last4?: string;
  full_name: string;
  mobile?: string | null;
  address?: string | null;
  bank_account_no?: string | null;
  ifsc_code?: string | null;
  bank_name?: string | null;
  remarks?: string;
}

export interface IClaimRepository {
  findAll(): Promise<any[]>
  findById(id: string): Promise<any | null>
  findByCitizenAndPlot(citizen_id_hash: string, plot_id: string): Promise<any | null>
  /**
   * Dedupe guard: returns an existing claim for citizen+plot whose state is NOT in
   * exclude_states. Rejected/Withdrawn/CANCELLED claims are re-file-exempt.
   */
  findBlockingClaimForCitizenAndPlot?(
    citizen_id_hash: string,
    plot_id: string,
    exclude_states: readonly string[]
  ): Promise<any | null>
  /** Counts open (non-inactive) UNVERIFIED claims for the PAN within a proposal. */
  countOpenUnverifiedClaimsByPanAndProposal?(params: {
    pan_hash: string
    proposal_id?: string | null
    exclude_states: readonly string[]
  }): Promise<number>
  /** Reverts a CLAIMED share_register slice to UNCLAIMED after claim rejection. */
  releaseClaimedShareSlice?(claimId: string): Promise<boolean>
  /** Payroll lines already raised against a claim (blocks rejection once paid). */
  countPayrollLinesForClaim?(claimId: string): Promise<number>
  create(data: any): Promise<any>
  update(id: string, data: any): Promise<any>
  findByIdsOrCodes(ids: string[]): Promise<any[]>
  findByCitizen(criteria: {
    pan_hash?: string | null
    pan_hashes?: string[]
    citizen_id?: string | null
    owner_id?: string | null
  }): Promise<any[]>
  findCitizenAccountById?(citizenId: string): Promise<{
    id: string
    owner_id?: string | null
    pan_hash?: string | null
    pan_number_enc?: string | null
  } | null>
  certifyPlots(
    claimId: string,
    plotIds: string[],
    titleApprovalStatus: string,
    scrutinyRemarks?: string,
    legalSearchingDocId?: string
  ): Promise<CertifyPlotsResult>
  recordPublicationNotice?(params: {
    claimId: string
    proposalId: string
    windowDays: number
    now: Date
    expiresAt: Date
    userId?: string
  }): Promise<void>
  ensureClaimIntakePublication?(proposalId: string, gazetteRef?: string | null): Promise<void>
  findClaimById(id: string): Promise<any | null>
  findClaimByIdOrCode(identifier: string): Promise<any | null>
  findAccountByOwnerId(identifier: string): Promise<any | null>
  updateClaimApprovalStatus(claimId: string, data: any, tx?: any): Promise<any>
  clearDisbursementFreezesForClaim(claimId: string, remarks?: string, now?: Date): Promise<void>
  /**
   * When a claim is rejected (or otherwise finalised) while it still has an open
   * Form-III publication window and/or active disbursement freezes, close them so the
   * disbursement workflow can resume and no stale freeze lingers on an inactive claim.
   */
  closeFinalisedClaimNoticeAndFreezes?(
    claimId: string,
    now?: Date,
    remarks?: string
  ): Promise<{
    window_closed: boolean
    freezes_cleared: boolean
  }>
  updateClaimState(claimId: string, data: any): Promise<any>
  getClaimsLookupContext(): Promise<ClaimsLookupContext>
  findPlotScheduleByNoOrId(params: { plotNo?: string | null; scheduleId?: string | bigint | null; includeProposal?: boolean }): Promise<any | null>
  isProposalShareRegisterLocked(proposalId: string): Promise<boolean>
  upsertLandOwnerFromClaim(data: UpsertLandOwnerClaimData): Promise<void>
  findAccountByPanOrUserId(params: { panHash?: string | null; userId?: string | null }): Promise<{ id: string; owner_id?: string | null } | null>
  findShareRegisterWithKhatian(shareRegId: string): Promise<any | null>
  findCandidateSharesForSchedule(params: { scheduleId: bigint | string; claimantName?: string; ownerId?: string | null; panHash?: string | null }): Promise<any[]>
  linkShareToClaim(shareRegId: string | null, data: { claimId: string; ownerId?: string | null; updtBy?: string }): Promise<void>
  allocateClaimCode?(year?: number): Promise<string>
}
