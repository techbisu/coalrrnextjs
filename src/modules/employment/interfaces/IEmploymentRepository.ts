export interface ApplicationDTO {
  application_id: string
  application_code: string
  pool_id: string
  proj_cd: string
  nominee_pool_id?: string
  project_id?: string
  nominee_pan_hash: string
  nominee_name: string
  state: string
  entry_by: string
  entry_ts?: number | bigint
  updt_ts?: number | bigint
  [key: string]: any
}

export interface AppointNomineeResult {
  success: boolean
  out_serial_code: string | null
  error_code: string | null
  error_message: string | null
}

export interface MedicalBoardApplicationDTO {
  application_id: string
  application_code?: string | null
  nominee_name?: string | null
  state: string
  screening_data: unknown
}

export interface IEmploymentRepository {
  findById(id: string): Promise<ApplicationDTO | null>
  findByPoolId(poolId: string): Promise<ApplicationDTO | null>
  createApplicationForPool(poolId: string, actorId: string): Promise<ApplicationDTO>
  findApplicationById(id: string): Promise<any | null>
  getProjectByCode(projCd: string): Promise<{ projCd: string; totalEmpSanctioned?: number | null } | null>
  getActiveFreezesForEntity(entityType: string, entityId: string): Promise<any[]>
  getExistingJobConsumption(panHash: string, excludeApplicationId?: string): Promise<any | null>
  countConsumedJobsForProject(projCd: string): Promise<number>
  getUnpossessedPlots(poolId: string): Promise<any[]>
  getMonetaryExhaustedSharesForPool?(
    poolId: string
  ): Promise<Array<{ share_reg_id: string; plot_no: string; owner_name?: string; reason?: string }>>
  appointNominee(params: {
    applicationId: string
    actor: string
    postTitle: string
    unitCd: string
    joiningDate: string
  }): Promise<AppointNomineeResult>
  findPoolById(poolId: string): Promise<any | null>
  findPoolsByPanHash?(panHash: string): Promise<any[]>
  findApplicationsByPanHash?(panHash: string): Promise<any[]>
  createApplication(data: {
    poolId: string
    projCd: string
    nomineePanHash: string
    nomineeName: string
    nomineeGender?: string
    nomineeDob?: Date | null
    nomineeCategory?: string
    nomineeEducation?: string | null
    nomineeAddress?: string | null
    nomineePhone?: string | null
    formVData?: Record<string, any> | null
    formVIData?: Record<string, any> | null
    state: string
    actorId: string
    nomineeOwnerId?: string | null
  }, tx?: unknown): Promise<ApplicationDTO>
  updateApplicationFields(id: string, data: Record<string, any>, tx?: unknown): Promise<ApplicationDTO | null>
  updateProposalDetails(id: string, details: Record<string, any>, actorId: string, tx?: unknown): Promise<void>
  getPrimaryMineCodeForProject(projCd: string, tx?: unknown): Promise<string | null>
  updatePoolStatus(poolId: string, status: string, actorId?: string, tx?: unknown): Promise<void>
  findMedicalBoardApplication(id: string): Promise<MedicalBoardApplicationDTO | null>
  updateMedicalBoardApplication(
    id: string,
    data: { screening_data: Record<string, unknown>; actorId: string }
  ): Promise<MedicalBoardApplicationDTO>
  findMilestoneByType(
    entityType: string,
    entityId: string,
    milestoneType: string
  ): Promise<Record<string, any> | null>
  createMilestone(data: Record<string, unknown>): Promise<Record<string, any>>
  updateMilestone(id: string, data: Record<string, unknown>): Promise<Record<string, any>>
  syncEmploymentMedicalVerification(
    applicationId: string,
    verified: boolean,
    actorId: string,
    medicalStatus?: string
  ): Promise<void>
  syncEmploymentPoliceClearance(applicationId: string, actorId: string): Promise<void>
}
