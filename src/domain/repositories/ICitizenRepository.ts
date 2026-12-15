/**
 * Repository interface for Citizen domain and authentication operations (Clean Architecture).
 * Encapsulates citizen accounts, sessions, DPDP consents, and land owner linkage.
 */

export interface CitizenAccountRecord {
  id: string
  owner_id: string | null
  pan_hash: string
  full_name: string
  kyc_status: string
  status: string
  consent_file_id?: string | null
  entry_ts?: bigint
  updt_ts?: bigint | null
  updt_by?: string | null
  pan_number_enc?: string | null
  mobile_number_enc?: string | null
  mobile_hash?: string | null
  date_of_birth?: string | null
  father_husband_name?: string | null
  gender?: string | null
}

export interface CitizenSessionRecord {
  id: string
  citizen_id: string
  token: string
  expires_at: Date
  ip_address?: string | null
  entry_ts?: Date | null
}

export interface CreateCitizenSessionInput {
  id: string
  citizen_id: string
  token: string
  expires_at: Date
  ip_address?: string | null
}

export interface UpsertCitizenAccountInput {
  pan_hash: string
  pan_number_enc?: string | null
  mobile_number_enc?: string | null
  mobile_hash?: string | null
  full_name?: string
  father_husband_name?: string | null
  gender?: string | null
  date_of_birth?: string | null
  kyc_status: string
  status: string
  owner_id?: string | null
  updt_ts?: bigint
  updt_by?: string
}

export interface RecordCitizenConsentInput {
  citizen_id: string
  purpose: string
  consent_text: string
  ip_address?: string | null
  user_agent?: string | null
}

export interface CitizenConsentRecord {
  id: string
  citizen_id: string
  purpose: string
  consent_text: string
  ip_address?: string | null
  user_agent?: string | null
  granted_at: Date
}

export interface CitizenClaimBankSummary {
  bank_name: string | null
  bank_branch: string | null
  bank_account_number: string | null
  bank_ifsc: string | null
}

export interface CitizenActiveProceedingsResult {
  hasActiveClaims: boolean
  hasActiveEmployment: boolean
}

export interface ICitizenRepository {
  findSessionByToken(token: string): Promise<CitizenSessionRecord | null>
  createSession(data: CreateCitizenSessionInput): Promise<CitizenSessionRecord>
  deleteSessionByToken(token: string): Promise<void>
  findAccountById(id: string): Promise<CitizenAccountRecord | null>
  findAccountByPanHash(panHash: string): Promise<CitizenAccountRecord | null>
  findAccountByMobile(mobileDigits: string): Promise<CitizenAccountRecord | null>
  upsertAccount(data: UpsertCitizenAccountInput): Promise<CitizenAccountRecord>
  recordConsent(data: RecordCitizenConsentInput): Promise<void>
  findConsentsByCitizenId?(citizenId: string): Promise<CitizenConsentRecord[]>
  findLatestClaimBankDetails?(citizenId: string, panHash?: string | null): Promise<CitizenClaimBankSummary | null>
  hasActiveProceedings?(params: {
    citizenId: string
    panHash?: string | null
    ownerId?: string | null
  }): Promise<CitizenActiveProceedingsResult>
  withdrawConsents?(citizenId: string): Promise<number>
  isMobileHashRegisteredToOther?(mobileHash: string, excludeCitizenId: string): Promise<boolean>
  updateAccountMobile?(params: {
    citizenId: string
    mobileNumberEnc: string
    mobileHash: string
    updtBy?: string
  }): Promise<void>
  findLandOwnerByPanHash(panHash: string): Promise<{ owner_id: string } | null>
  countUnreadNotifications?(params: {
    citizenId: string
    panHash?: string | null
    mobile?: string | null
  }): Promise<number>
  findNomineePoolsForCitizen?(params: { panHash: string; ownerId?: string | null }): Promise<any[]>
  findEmploymentApplicationsByPanHash?(panHash: string): Promise<any[]>
  findSignedFormAAttachmentsByPoolIds?(poolIds: string[]): Promise<Array<{ entity_id: string; file_id: string }>>
  findSignedFormAAttachmentsByContributionIds?(contributionIds: string[]): Promise<Array<{ entity_id: string; file_id: string }>>
}
