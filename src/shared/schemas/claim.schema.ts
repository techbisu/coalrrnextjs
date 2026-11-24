import { z } from 'zod'

export const plotEntrySchema = z.object({
  plot_id: z.string().min(1, { message: 'validation.required' }),
  plot_schedule_id: z.string().optional(),
  plot_no: z.string().min(1, { message: 'validation.required' }).optional(),
  mouza_name: z.string().optional(),
  state_lgd: z.string().optional(),
  mouza_lgd: z.string().optional(),
  khatian_no: z.string().min(1, { message: 'validation.required' }).refine((v) => v.trim().length > 0, { message: 'validation.required' }),
  khatian_type: z.string().optional(),
  own_share_acres: z.union([z.string(), z.number()])
    .transform((val) => String(val))
    .refine((v) => !isNaN(Number(v)) && Number(v) > 0, { message: 'validation.positive_number' }),
  total_ror_area: z.union([z.string(), z.number()]).optional().transform((val) => val ? String(val) : undefined),
  link_deed_no: z.string().optional(),
  deed_reg_no: z.string().optional(),
  deed_date: z.string().optional(),
  deed_seller_name: z.string().optional(),
  ownership_date: z.string().optional(),
  transferor_name: z.string().optional(),
  share_reg_id: z.string().optional(),
  opted_monetary_in_lieu: z.boolean().optional(),
  opted_monetary_in_lieu_of_employment: z.boolean().default(false),
}).refine(
  (data) => {
    if (data.total_ror_area && !isNaN(Number(data.total_ror_area)) && Number(data.total_ror_area) > 0) {
      return Number(data.own_share_acres) <= Number(data.total_ror_area) + 1e-6
    }
    return true
  },
  {
    message: 'validation.own_share_exceeds_total_ror',
    path: ['own_share_acres'],
  }
)

export const submitClaimSchema = z.object({
  share_reg_id: z.string().optional(),
  ownership_source: z.enum(['RECORDED_OWNER', 'INHERITED', 'POST_NOTIFICATION_TRANSFEREE']).optional().default('RECORDED_OWNER'),
  authType: z.enum(['pan', 'aadhaar', 'epic']).optional(),
  panNumber: z.string().optional(),
  pan_number: z.string().optional(),
  pan_hash: z.string().optional(),
  entry_by: z.string().optional(),
  user_id: z.string().optional(),
  user_name: z.string().optional(),
  user_email: z.string().optional(),
  user_mobile: z.string().optional(),
  citizen_id: z.string().optional(),
  owner_id: z.string().optional(),
  on_behalf_of: z.any().optional(),
  aadhaarNumber: z.string().optional(),
  epicNo: z.string().optional(),

  claimant_name: z.string()
    .min(1, { message: 'validation.required' })
    .refine((val) => !/\d/.test(val), { message: 'validation.name_no_numbers' })
    .refine((val) => val.trim().length > 0, { message: 'validation.required' }),
  father_husband_name: z.string()
    .min(1, { message: 'validation.required' })
    .refine((val) => !/\d/.test(val), { message: 'validation.name_no_numbers' })
    .refine((val) => val.trim().length > 0, { message: 'validation.required' }),
  pincode: z.string().min(1, { message: 'validation.required' }).refine((val) => /^\d{6}$/.test(val), { message: 'validation.invalid_pincode' }),
  present_address: z.string().min(1, { message: 'validation.required' }),
  permanent_address: z.string().min(1, { message: 'validation.required' }),
  occupation: z.string().min(1, { message: 'validation.required' }),
  gender: z.string().min(1, { message: 'validation.required' }),
  date_of_birth: z.string().optional(),
  nationality: z.string().min(1, { message: 'validation.required' }).default('Indian'),
  religion: z.string().min(1, { message: 'validation.required' }),
  caste_category: z.string().min(1, { message: 'validation.required' }),
  primary_mobile_no: z.string().optional(),

  // Required Address Hierarchy
  state_lgd: z.string().min(1, { message: 'validation.required' }).optional(),
  district_lgd: z.string().min(1, { message: 'validation.required' }).optional(),
  block_lgd: z.string().min(1, { message: 'validation.required' }).optional(),
  village_lgd: z.string().min(1, { message: 'validation.required' }).optional(),
  village_name: z.string().optional(),
  ps_lgd: z.string().optional(),
  ps_name: z.string().optional(),

  // Mandatory Documents
  photo_doc_id: z.string().min(1, { message: 'validation.required' }),
  magistrate_affidavit_doc_id: z.string().min(1, { message: 'validation.required' }),
  passbook_doc_id: z.string().min(1, { message: 'validation.required' }),
  title_deed_doc_id: z.string().min(1, { message: 'validation.required' }),
  caste_certificate_doc_id: z.string().optional(),

  plot_entries: z.array(plotEntrySchema).min(1, { message: 'validation.required' }),
  total_claim_share_acres: z.union([z.string(), z.number()]).optional().transform((val) => val ? String(val) : undefined),

  prior_compensation_received: z.boolean().optional(),
  prior_compensation_details: z.string().optional(),
  bank_name: z.string().optional(),
  bank_branch: z.string().optional(),
  bank_account_number: z.string().optional(),
  bank_ifsc: z.string().optional(),
  prior_employment_linked: z.boolean().optional(),
  prior_employment_details: z.string().optional(),
  is_free_from_disputes: z.boolean().optional(),
  dispute_details: z.string().optional(),
  is_free_from_encumbrances: z.boolean().optional(),
  encumbrance_details: z.string().optional(),
  can_handover_possession: z.boolean().optional(),
  possession_reason: z.string().optional(),
  opted_monetary_in_lieu_of_employment: z.boolean().optional().default(false),
  monetary_opt_reason: z.string().optional(),
  dispute_doc_id: z.string().optional(),
  dispute_doc_type: z.string().optional(),

  // Direct Purchase fields
  deed_reg_no: z.string().optional(),
  deed_date: z.string().optional(),
  deed_seller_name: z.string().optional(),
}).refine(
  (data) => {
    const c = data.caste_category?.trim().toUpperCase()
    const isNonGeneral = c && c !== 'GENERAL' && c !== 'GEN' && c !== 'UR' && c !== 'UNRESERVED'
    if (isNonGeneral) {
      return Boolean(data.caste_certificate_doc_id && data.caste_certificate_doc_id.trim().length > 0)
    }
    return true
  },
  {
    message: 'validation.caste_certificate_required',
    path: ['caste_certificate_doc_id'],
  }
)

export type SubmitClaimInput = z.infer<typeof submitClaimSchema>
export type PlotEntryInput = z.infer<typeof plotEntrySchema>

export const approveClaimSchema = z.object({
  remarks: z.string().optional(),
  heir_verified: z.boolean().optional(),
})

export type ApproveClaimInput = z.infer<typeof approveClaimSchema>

