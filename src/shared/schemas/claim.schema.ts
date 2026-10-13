import { z } from 'zod'

export const plotEntrySchema = z.object({
  plot_id: z.string().min(1, { message: 'validation.required' }),
  plot_schedule_id: z.string().optional(),
  plot_no: z.string().optional(),
  khatian_no: z.string().min(1, { message: 'Khatian Number is required' }).refine((v) => v.trim().length > 0, { message: 'Khatian Number cannot be blank' }),
  khatian_type: z.string().optional(),
  own_share_acres: z.union([z.string(), z.number()]).transform((val) => String(val)).refine((v) => Number(v) > 0, { message: 'Valid positive own share acres required' }),
  total_ror_area: z.union([z.string(), z.number()]).optional().transform((val) => val ? String(val) : undefined),
  link_deed_no: z.string().optional(),
  ownership_date: z.string().optional(),
  transferor_name: z.string().optional(),
  share_reg_id: z.string().optional(),
  opted_monetary_in_lieu: z.boolean().optional(),
  opted_monetary_in_lieu_of_employment: z.boolean().optional(),
})

export const submitClaimSchema = z.object({
  share_reg_id: z.string().optional(),
  ownership_source: z.enum(['RECORDED_OWNER', 'INHERITED', 'POST_NOTIFICATION_TRANSFEREE']).optional().default('RECORDED_OWNER'),
  authType: z.enum(['pan', 'aadhaar', 'epic']).optional(),
  panNumber: z.string().optional(),
  aadhaarNumber: z.string().optional(),
  epicNo: z.string().optional(),

  claimant_name: z.string()
    .min(1, { message: 'Land Loser Name is required' })
    .refine((val) => !/\d/.test(val), { message: 'Numbers are not allowed in Land Loser Name' })
    .refine((val) => val.trim().length > 0, { message: 'Name cannot be blank spaces' }),
  father_husband_name: z.string()
    .min(1, { message: 'Father / Husband Name is required' })
    .refine((val) => !/\d/.test(val), { message: 'Numbers are not allowed in Father/Husband Name' })
    .refine((val) => val.trim().length > 0, { message: 'Father/Husband Name cannot be blank spaces' }),
  pincode: z.string().min(1, { message: 'PIN Code is required' }).refine((val) => /^\d{6}$/.test(val), { message: 'PIN Code must be 6 digits' }),
  present_address: z.string().min(1, { message: 'Present address is required' }),
  permanent_address: z.string().min(1, { message: 'Permanent address is required' }),
  occupation: z.string().min(1, { message: 'Occupation is required' }),
  gender: z.string().min(1, { message: 'Gender is required' }),
  date_of_birth: z.string().optional(),
  nationality: z.string().min(1, { message: 'Nationality is required' }).default('Indian'),
  religion: z.string().min(1, { message: 'Religion is required' }),
  caste_category: z.string().min(1, { message: 'Caste Category is required' }),
  primary_mobile_no: z.string().optional(),

  // Required Address Hierarchy
  state_lgd: z.string().min(1, { message: 'State is required' }).optional(),
  district_lgd: z.string().min(1, { message: 'District is required' }).optional(),
  block_lgd: z.string().min(1, { message: 'Block is required' }).optional(),
  village_lgd: z.string().min(1, { message: 'Village is required' }).optional(),

  // Mandatory Documents
  photo_doc_id: z.string().min(1, { message: 'Mandatory document missing: Passport Size Photo' }),
  magistrate_affidavit_doc_id: z.string().min(1, { message: 'Mandatory document missing: First-Class Magistrate Affidavit' }),
  passbook_doc_id: z.string().min(1, { message: 'Mandatory document missing: Bank Passbook / Cheque' }),
  title_deed_doc_id: z.string().min(1, { message: 'Mandatory document missing: Parcha / Title Deed Proof' }),

  plot_entries: z.array(plotEntrySchema).min(1, { message: 'At least one plot schedule entry is required' }),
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
  opted_monetary_in_lieu_of_employment: z.boolean().optional(),
  monetary_opt_reason: z.string().optional(),
  dispute_doc_id: z.string().optional(),
  dispute_doc_type: z.string().optional(),
})

export type SubmitClaimInput = z.infer<typeof submitClaimSchema>
export type PlotEntryInput = z.infer<typeof plotEntrySchema>
