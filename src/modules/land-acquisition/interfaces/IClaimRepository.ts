export interface CertifyPlotsResult {
  updatedCount: number
  allPlotsApproved: boolean
}

export interface IClaimRepository {
  findAll(): Promise<any[]>
  findById(id: string): Promise<any | null>
  findByCitizenAndPlot(citizen_id_hash: string, plot_id: string): Promise<any | null>
  create(data: any): Promise<any>
  update(id: string, data: any): Promise<any>
  findByIdsOrCodes(ids: string[]): Promise<any[]>
  findByCitizen(criteria: { pan_hash?: string | null; citizen_id?: string | null }): Promise<any[]>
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
}


