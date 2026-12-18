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

export interface FormBProjectProjection {
  proj_cd: string
  proj_nm: string
}

export interface FormBLandOwnerProjection {
  owner_id: string
  full_name: string
  owner_type: string
}

export interface FormBShareRegisterProjection {
  share_reg_id: string
  proposal_id: string
  schedule_id: string
  acq_mode_id: number
  plot_id: string
  khatian_id: string | null
  owner_id: string | null
  claim_id: string | null
}

export interface FormBContributionProjection {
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
  share_register: FormBShareRegisterProjection | null
}

export interface FormBApplicationProjection {
  application_id: string
  application_code: string
  proj_cd: string
  pool_id: string
  nominee_name: string
  state: string
  form_v_data: Record<string, any> | null
  publication_data: Record<string, any> | null
  publication_expires_ts: number | null
  entry_ts: number | null
  proposal_details: Record<string, any> | null
  project?: FormBProjectProjection | null
}

export interface FormBNomineePoolProjection {
  pool_id: string
  proj_cd: string
  nominee_name: string
  pooled_acreage: number
  threshold_met: boolean
  owner_id: string | null
  land_owner: FormBLandOwnerProjection | null
  project?: FormBProjectProjection | null
  contributions: FormBContributionProjection[]
}

export interface FormBClaimPlotProjection {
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
}

export interface FormBClaimProjection {
  id: string
  claim_code: string
  owner_id: string | null
  claimant_name: string | null
  ownership_source: string
  form_i_claim_plot: FormBClaimPlotProjection[]
}

export interface FormBAreaProjection {
  area_cd: string
  area_en: string
}

export interface FormBMineProjection {
  mine_cd: string
  mine_en: string
}

export interface FormBAcquModeProjection {
  acq_mode_id: number
  aquisition_method: string
}

export interface FormBProposalProjection {
  proposal_id: string
  proposal_no: string
  proposal_dt: Date | string | null
  mine_cd: string
  area_cd: string
  proj_cd: string
  acq_mode_id: number
  purpose_justification: string
  pr_scheme_ref_no: string | null
  cmd_admin_approval_ref: string | null
  tot_acq_area: number | null
  tot_aprv_area: number | null
  notification_dt: Date | string | null
  employment_proposed_count: number | null
  employment_system: string | null
  gazette_s4_ref: string | null
  gazette_s7_ref: string | null
  gazette_s9_ref: string | null
  gazette_s11_ref: string | null
  deed_reg_no: string | null
  deed_reg_dt: Date | string | null
  state_la_ref: string | null
  s19_notified_dt: Date | string | null
  mutation_order_no: string | null
  mutation_dt: Date | string | null
  overall_status: string
  project: FormBProjectProjection | null
  area: FormBAreaProjection | null
  mine: FormBMineProjection | null
  acqu_mode: FormBAcquModeProjection | null
}

export interface FormBPlotScheduleProjection {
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
  total_poss_area: number | null
  mouza: {
    mouza_lgd: string
    mouza_en: string
    jl_no: string | null
  } | null
  acq_proposal?: {
    proposal_id: string
    proposal_no: string
    acq_mode_id: number
    acqu_mode: FormBAcquModeProjection | null
  } | null
}

export interface FormBPossessionRecordProjection {
  possession_id: string
  proposal_id: string
  claim_id: string | null
  status: string
  client_ts: number | null
  taken_ts: number | null
  collector_signed_date: Date | string | null
  deed_reference: string | null
  collector_memo_no: string | null
}

export interface FormBGrievanceProjection {
  id: string
  grievance_code: string
  claim_id: string | null
  capa_status: string
  resolution_type: string | null
  resolution_note: string | null
}

export interface FormBBatchContext {
  application: FormBApplicationProjection | null
  pool: FormBNomineePoolProjection | null
  claimsById: Record<string, FormBClaimProjection>
  ownersById: Record<string, FormBLandOwnerProjection>
  proposal: FormBProposalProjection | null
  plotSchedulesByKey: Record<string, FormBPlotScheduleProjection>
  possessionRecord: FormBPossessionRecordProjection | null
  grievances: FormBGrievanceProjection[]
}

export interface FormCProjectMineProjection {
  mine_cd: string
  mine_en: string
  is_primary?: boolean | null
  area_cd: string | null
  area_en: string | null
}

export interface FormCProjectProjection {
  proj_cd: string
  proj_nm: string
  mines: FormCProjectMineProjection[]
}

export interface FormCLandOwnerProjection {
  owner_id: string
  full_name: string
  owner_type: string
  nationality: string | null
  religion: string | null
  caste_category: string | null
  present_address: string | null
  permanent_address: string | null
  pan_last4: string | null
}

export interface FormCShareRegisterProjection {
  share_reg_id: string
  proposal_id: string
  schedule_id: string
  acq_mode_id: number
  plot_id: string
  khatian_id: string | null
  owner_id: string | null
  claim_id: string | null
}

export interface FormCContributionProjection {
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
  share_register: FormCShareRegisterProjection | null
}

export interface FormCApplicationProjection {
  application_id: string
  application_code: string
  proj_cd: string
  pool_id: string
  job_serial_no: number | null
  job_serial_code: string | null
  nominee_name: string
  nominee_gender: string
  nominee_category: string | null
  nominee_dob: Date | string | null
  nominee_education: string | null
  nominee_address: string | null
  nominee_phone: string | null
  nominee_pan_hash: string
  nominee_owner_id: string | null
  state: string
  form_v_data: Record<string, any> | null
  form_vi_data: Record<string, any> | null
  form_c_data: Record<string, any> | null
  screening_data: Record<string, any> | null
  proposal_details: Record<string, any> | null
  entry_ts: number | null
}

export interface FormCNomineePoolProjection {
  pool_id: string
  proj_cd: string
  owner_id: string | null
  nominee_name: string
  nominee_pan_hash: string
  nominee_pan_last4: string | null
  pooled_acreage: number
  relationship_with_landloser: string | null
  status: string
  land_owner: FormCLandOwnerProjection | null
  contributions: FormCContributionProjection[]
}

export interface FormCClaimPlotProjection {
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
}

export interface FormCClaimProjection {
  id: string
  claim_code: string
  owner_id: string | null
  claimant_name: string | null
  ownership_source: string
  nationality: string | null
  religion: string | null
  caste_category: string | null
  epic_no_enc: string | null
  present_address: string | null
  permanent_address: string | null
  form_i_claim_plot: FormCClaimPlotProjection[]
}

export interface FormCPlotScheduleProjection {
  schedule_id: string
  proposal_id: string
  plot_no: string
  plot_number: string | null
  plot_ty: string | null
  state_lgd: string | null
  mouza_lgd: string
  jl_no: string | null
  plot_id: string | null
  total_ror_area: number
  to_be_acquired_area: number
  mouza: {
    mouza_lgd: string
    mouza_en: string
    jl_no: string | null
  } | null
}

export interface FormCProposalProjection {
  proposal_id: string
  proposal_no: string
  mine_cd: string
  area_cd: string
  proj_cd: string
  area: {
    area_cd: string
    area_en: string
  } | null
  mine: {
    mine_cd: string
    mine_en: string
  } | null
}

export interface FormCPafFamilyMemberProjection {
  member_id: string
  member_name: string
  relation: string
  age: number | null
  gender: string | null
  aadhaar_last4: string | null
  pan_last4: string | null
  is_dependent: boolean | null
  owner_id: string | null
}

export interface FormCPafFamilyProjection {
  paf_id: string
  proposal_id: string
  proj_cd: string
  owner_id: string | null
  family_head_name: string
  pan_last4: string
  aadhaar_last4: string | null
  category: string
  sc_st_obc: string | null
  has_disabled_member: boolean | null
  socioeconomic: Record<string, any> | null
  paf_family_member: FormCPafFamilyMemberProjection[]
}

export interface FormCBatchContext {
  application: FormCApplicationProjection | null
  pool: FormCNomineePoolProjection | null
  project: FormCProjectProjection | null
  claimsById: Record<string, FormCClaimProjection>
  ownersById: Record<string, FormCLandOwnerProjection>
  plotSchedulesById: Record<string, FormCPlotScheduleProjection>
  proposalsById: Record<string, FormCProposalProjection>
  pafFamily: FormCPafFamilyProjection | null
}

export interface FormDLedgerProjection {
  id: string
  order_id: string | null
  proposal_id: string
  plot_id: string | null
  payee_type: string
  payee_pan_hash: string | null
  payee_dept_code: string | null
  payee_name: string | null
  amount_land: number
  amount_rnr: number
  rtgs_utr_reference: string | null
  row_hash: string | null
  idempotency_key: string | null
  paid_at: Date | string | null
  state: string
}

export interface FormDShareRegisterProjection {
  share_reg_id: string
  proposal_id: string
  schedule_id: string
  acq_mode_id: number
  plot_id: string
  khatian_id: string | null
  owner_id: string | null
  claim_id: string | null
  share_id: string | null
  pan_hash: string | null
  khatian_share: {
    share_id: string
    owner_id: string
    share_acres: number
  } | null
}

export interface FormDOrderLineProjection {
  line_id: string
  order_id: string
  source_module: string
  payroll_id: string
  payroll_line_id: string
  share_reg_id: string | null
  claim_id: string | null
  paf_id: string | null
  covers_land: boolean
  plots: unknown
  amount: number
  ledger_entry_id: string | null
  monetary_in_lieu: boolean
  status: string
  share_register: FormDShareRegisterProjection | null
}

export interface FormDOrderProjection {
  order_id: string
  order_no: string | null
  proposal_id: string
  order_type: string
  payee_type: string
  owner_id: string | null
  payee_pan_hash: string | null
  payee_pan_last4: string | null
  bank_details_enc: string | null
  total_amount: number
  amount_land: number
  amount_rnr: number
  status: string
  rtgs_urn: string | null
  executed_ts: number | null
  order_line: FormDOrderLineProjection[]
}

export interface FormDPayrollLineProjection {
  id: string
  payroll_id: string
  landowner_name: string
  plot_reference: string
  land_value: number
  asset_value: number
  solatium_amount: number
  escalation_amount: number
  total_award: number
  share_reg_id: string | null
  claim_id: string | null
  form_i_claim_plot_id: string | null
  owner_id: string | null
  payee_pan_hash: string | null
  payee_pan_last4: string | null
  payee_type: string | null
  monetary_in_lieu: boolean
  plot_no: string | null
  khatian_no: string | null
  mouza_lgd: string | null
  own_share_acres: number
  payment_status: string | null
}

export interface FormDPayrollProjection {
  id: string
  proj_cd: string
  payroll_code: string
  award_no: string | null
  proposal_id: string | null
  acq_mode_id: number | null
  total_award: number
  state: string
  entry_ts: Date | string | null
  compensation_payroll_line: FormDPayrollLineProjection[]
}

export interface FormDRnrPayrollLineProjection {
  id: string
  payroll_id: string
  line_kind: string
  paf_id: string
  payee_name: string | null
  asset_class: string | null
  asset_description: string | null
  amount: number
  owner_id: string | null
  payee_pan_hash: string | null
  payee_pan_last4: string | null
  plot_no: string | null
}

export interface FormDProposalProjection {
  proposal_id: string
  proposal_no: string
  proj_cd: string
  mine_cd: string
  area_cd: string
  tot_aprv_area: number | null
  tot_acq_area: number | null
  project: {
    proj_cd: string
    proj_nm: string
  } | null
  area: {
    area_cd: string
    area_en: string
  } | null
  mine: {
    mine_cd: string
    mine_en: string
  } | null
}

export interface FormDClaimPlotProjection {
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
}

export interface FormDClaimProjection {
  id: string
  claim_code: string
  proposal_id: string | null
  owner_id: string | null
  claimant_name: string | null
  bank_name: string | null
  bank_branch: string | null
  bank_account_number: string | null
  bank_ifsc: string | null
  own_share_acres: number
  form_i_claim_plot: FormDClaimPlotProjection[]
}

export interface FormDLandOwnerProjection {
  owner_id: string
  full_name: string
  owner_type: string
  pan_last4: string | null
}

export interface FormDMouzaProjection {
  mouza_lgd: string
  mouza_en: string
  jl_no: string | null
}

export interface FormDPlotScheduleProjection {
  schedule_id: string
  proposal_id: string
  plot_id: string | null
  plot_no: string
  plot_number: string | null
  plot_ty: string | null
  state_lgd: string | null
  mouza_lgd: string
  jl_no: string | null
  total_ror_area: number
  to_be_acquired_area: number
  total_poss_area: number | null
  mouza: FormDMouzaProjection | null
}

export interface FormDBatchContext {
  ledger: FormDLedgerProjection | null
  order: FormDOrderProjection | null
  payroll: FormDPayrollProjection | null
  rnrLines: FormDRnrPayrollLineProjection[]
  proposal: FormDProposalProjection | null
  claimsById: Record<string, FormDClaimProjection>
  ownersById: Record<string, FormDLandOwnerProjection>
  plotSchedulesByKey: Record<string, FormDPlotScheduleProjection>
  mouzasByLgd?: Record<string, FormDMouzaProjection>
  shareRegistersById?: Record<string, FormDShareRegisterProjection>
}

export interface FormXAreaProjection {
  area_cd: string
  area_en: string
}

export interface FormXMineProjection {
  mine_cd: string
  mine_en: string
  area: FormXAreaProjection | null
}

export interface FormXProjectMineProjection {
  proj_cd: string
  mine_cd: string
  is_primary: boolean | null
  mine: FormXMineProjection | null
}

export interface FormXProjectProjection {
  proj_cd: string
  proj_nm: string
  total_approved_area: number | null
  total_emp_sanctioned: number | null
  total_emp_completed: number | null
  project_mines: FormXProjectMineProjection[]
}

export interface FormXProjectApprovalProjection {
  aprv_cd: string
  proj_cd: string
  aprv_area: number | null
  emp_sanc: number | null
  aprv_ref_no: string | null
  aprv_dt: Date | string | null
}

export interface FormXApplicationProjection {
  application_id: string
  application_code: string
  proj_cd: string
  pool_id: string
  nominee_name: string
  job_serial_no: number | null
  job_serial_code: string | null
  quota_total_at_appointment: number | null
  entry_ts: number | null
  proposal_details: Record<string, any> | null
  form_v_data: Record<string, any> | null
}

export interface FormXNomineePoolProjection {
  pool_id: string
  proj_cd: string
  pooled_acreage: number
  status: string
}

export interface FormXProposalProjection {
  proposal_id: string
  proposal_no: string
  proj_cd: string
  tot_aprv_area: number | null
  tot_acq_area: number | null
  proposal_dt: Date | string | null
  cmd_admin_approval_ref: string | null
  pr_scheme_ref_no: string | null
  area: FormXAreaProjection | null
  mine: FormXMineProjection | null
}

export interface FormXBatchContext {
  application: FormXApplicationProjection | null
  nomineePool: FormXNomineePoolProjection | null
  project: FormXProjectProjection | null
  projectApproval: FormXProjectApprovalProjection | null
  proposal: FormXProposalProjection | null
  jobConsumedCount: number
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
  getFormBContext(lookupId: string): Promise<FormBBatchContext | null>
  getFormCContext(lookupId: string): Promise<FormCBatchContext | null>
  getFormDContext(lookupId: string): Promise<FormDBatchContext | null>
  getFormXContext(lookupId: string): Promise<FormXBatchContext | null>
  getFileStoragePath(fileIdOrName: string): Promise<string | null>
}
