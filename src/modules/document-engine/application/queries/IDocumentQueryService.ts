export interface FormALandOwnerProjection {
  owner_id: string
  pan_hash: string | null
  pan_last4: string | null
  full_name: string
  owner_type: string
  nationality: string | null
  religion: string | null
  caste_category: string | null
  occupation: string | null
  present_address: string | null
  permanent_address: string | null
}

export interface FormAApplicationProjection {
  application_id: string
  application_code: string
  nominee_name: string
  nominee_gender: string
  nominee_category: string | null
  nominee_dob: Date | string | null
  nominee_education: string | null
  nominee_address: string | null
  nominee_phone: string | null
  form_v_data: Record<string, any> | null
}

export interface FormAShareRegisterProjection {
  share_reg_id: string
  proposal_id: string
  schedule_id: string
  acq_mode_id: number
  plot_id: string
  khatian_id: string | null
  owner_id: string | null
  claim_id: string | null
}

export interface FormAContributionProjection {
  id: string
  pool_id: string
  share_acres: number
  status: string
  nomination_source: string
  share_reg_id: string
  owner_id: string | null
  plot_id: string | null
  form_i_claim_id: string | null
  form_i_claim_plot_id: string | null
  share_register: FormAShareRegisterProjection | null
}

export interface FormAClaimPlotProjection {
  id: string
  form_i_claim_id: string
  share_reg_id: string | null
  khatian_id: string | null
  plot_id: string | null
  plot_schedule_id: string | null
  plot_no: string | null
  khatian_no: string | null
  khatian_type: string | null
  own_share_acres: number
  total_ror_area: number | null
  link_deed_no: string | null
  ownership_date: Date | string | null
  transferor_name: string | null
}

export interface FormAClaimProjection {
  id: string
  claim_code: string
  owner_id: string | null
  claimant_name: string | null
  ownership_source: string
  photo_doc_id: string | null
  caste_category: string | null
  occupation: string | null
  epic_no_enc: string | null
  present_address: string | null
  permanent_address: string | null
  own_share_acres: number
  form_i_claim_plot: FormAClaimPlotProjection[]
}

export interface FormAPlotScheduleProjection {
  schedule_id: string
  proposal_id: string
  plot_no: string
  plot_number: string | null
  plot_ty: string | null
  bata_no: string | null
  state_lgd: string | null
  mouza_lgd: string
  jl_no: string | null
  plot_id: string | null
  total_ror_area: number
  to_be_acquired_area: number
  mouza: {
    mouza_lgd: string
    mouza_en: string
    mouza_loc_vern: string | null
    jl_no: string | null
  } | null
  acq_proposal: {
    proposal_id: string
    proposal_no: string
    acq_mode_id: number
    acqu_mode: {
      acq_mode_id: number
      aquisition_method: string
    } | null
  } | null
}

export interface FormANomineePoolProjection {
  pool_id: string
  proj_cd: string
  nominee_name: string
  nominee_pan_hash: string
  nominee_pan_last4: string | null
  pooled_acreage: number
  apply_button_unlocked: boolean
  relationship_with_landloser: string | null
  owner_id: string | null
  application: FormAApplicationProjection | FormAApplicationProjection[] | null
  land_owner: FormALandOwnerProjection | null
  contributions: FormAContributionProjection[]
}

export interface FormABatchContext {
  pool: FormANomineePoolProjection
  claimsById: Record<string, FormAClaimProjection>
  ownersById: Record<string, FormALandOwnerProjection>
  plotSchedulesByKey: Record<string, FormAPlotScheduleProjection>
}

export interface IDocumentQueryService {
  getProposal(proposalId: string, includeRelations?: boolean): Promise<any>
  getProposalByProjectOrNumber(proposalId: string, includeRelations?: boolean): Promise<any>
  getProject(projCd: string): Promise<any>
  getMineMaster(mineCd: string): Promise<any>
  getAreaMaster(areaCd: string): Promise<any>
  getPlots(id: string, isUuid: boolean, includeRelations?: boolean, mineCd?: string): Promise<any[]>
  getAllMines(): Promise<Array<{ mine_cd: string; mine_en: string }>>
  getAllAreas(): Promise<Array<{ area_cd: string; area_en: string }>>
  getFormAContext(lookupId: string): Promise<FormABatchContext | null>
  getFileStoragePath(fileIdOrName: string): Promise<string | null>
}
