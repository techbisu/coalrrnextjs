export interface LandOwnerProfileData {
  full_name?: string
  pan_last4?: string | null
  nationality?: string | null
  religion?: string | null
  caste_category?: string | null
  occupation?: string | null
  present_address?: string | null
  permanent_address?: string | null
  state_lgd?: bigint | number | null
  district_lgd?: bigint | number | null
  block_lgd?: bigint | number | null
  village_lgd?: bigint | number | null
  pincode?: string | null
}

export interface SyncClaimantParams {
  claimId: string
  actor: string
}

export interface SyncClaimantResult {
  owner_id: string
  owner_code: string | null
  synced: boolean
}

export interface LandLoserLookupProfile {
  citizen_id_hash: string
  epic_no: string
  pan_number: string
  full_name: string
  father_husband_name: string
  present_address: string
  permanent_address: string
  occupation: string
  gender: string
  date_of_birth: string
  village_lgd: string
  state_lgd: string
  district_lgd: string
  block_lgd: string
  pincode: string
  nationality: string
  religion: string
  caste_category: string
  primary_mobile_no: string
  bank_name: string
  bank_branch: string
  bank_account_number: string
  bank_ifsc: string
  photo_doc_id: string
}

export interface LandLoserLookupResult {
  exists: boolean
  profile?: LandLoserLookupProfile
}

export interface ILandOwnerRepository {
  findById(ownerId: string): Promise<any | null>
  findByPanHash(panHash: string): Promise<any | null>
  create(data: any): Promise<any>
  update(ownerId: string, data: any): Promise<any>
  upsertVerifiedDemographics(panHash: string, data: LandOwnerProfileData, actor: string): Promise<any>
  syncVerifiedClaimant(params: SyncClaimantParams): Promise<SyncClaimantResult>
  lookupProfileByIdentifier(authType: 'pan' | 'aadhaar' | 'epic', identifier: string): Promise<LandLoserLookupResult>
}
