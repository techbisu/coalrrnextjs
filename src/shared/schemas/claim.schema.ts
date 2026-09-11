import { z } from 'zod'

export const plotEntrySchema = z.object({
  plot_id: z.string().min(1, { message: 'validation.required' }),
  plot_schedule_id: z.string().optional(),
  plot_no: z.string().optional(),
  mouza_name: z.string().optional(),
  state_lgd: z.string().optional(),
  mouza_lgd: z.string().optional(),
  khatian_no: z.string().min(1, { message: 'Khatian Number is required' }).refine((v) => v.trim().length > 0, { message: 'Khatian Number cannot be blank' }),
  own_share_acres: z.union([z.string(), z.number()]).transform((val) => String(val)).refine((v) => Number(v) > 0, { message: 'Valid positive own share acres required' }),
  total_ror_area: z.union([z.string(), z.number()]).optional().transform((val) => val ? String(val) : undefined),
  link_deed_no: z.string().optional(),
  ownership_date: z.string().optional(),
  transferor_name: z.string().optional(),
})

export const submitClaimSchema = z.object({
  authType: z.enum(['pan', 'aadhaar', 'epic']).optional(),
  panNumber: z.string().optional(),
  aadhaarNumber: z.string().optional(),
  epicNo: z.string().optional(),

  claimant_name: z.string()
    .min(1, { message: 'Land Loser Name is required' })
    .max(200, { message: 'Name cannot exceed 200 characters' })
    .refine((val) => !/\d/.test(val), { message: 'Numbers are not allowed in Land Loser Name' })
    .refine((val) => val.trim().length > 0, { message: 'Name cannot be blank spaces' }),
  father_husband_name: z.string()
    .min(1, { message: 'Father / Husband Name is required' })
    .max(200, { message: 'Father/Husband Name cannot exceed 200 characters' })
    .refine((val) => !/\d/.test(val), { message: 'Numbers are not allowed in Father/Husband Name' })
    .refine((val) => val.trim().length > 0, { message: 'Father/Husband Name cannot be blank spaces' }),
  pincode: z.string().min(1, { message: 'PIN Code is required' }).refine((val) => /^\d{6}$/.test(val), { message: 'PIN Code must be 6 digits' }),
  present_address: z.string().min(1, { message: 'Present address is required' }),
  permanent_address: z.string().min(1, { message: 'Permanent address is required' }),
  occupation: z.string().min(1, { message: 'Occupation is required' }).max(100, { message: 'Occupation cannot exceed 100 characters' }),
  gender: z.string().min(1, { message: 'Gender is required' }).max(20, { message: 'Invalid gender value' }),
  date_of_birth: z.string().optional(),
  nationality: z.string().min(1, { message: 'Nationality is required' }).max(50, { message: 'Nationality cannot exceed 50 characters' }).default('Indian'),
  religion: z.string().min(1, { message: 'Religion is required' }).max(50, { message: 'Religion cannot exceed 50 characters' }),
  caste_category: z.string().min(1, { message: 'Caste Category is required' }).max(50, { message: 'Caste Category cannot exceed 50 characters' }),
  primary_mobile_no: z.string().max(15, { message: 'Mobile number cannot exceed 15 characters' }).optional(),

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
  bank_name: z.string().max(100, { message: 'Bank name cannot exceed 100 characters' }).optional(),
  bank_branch: z.string().max(100, { message: 'Bank branch cannot exceed 100 characters' }).optional(),
  bank_account_number: z.string().max(50, { message: 'Bank account number cannot exceed 50 characters' }).optional(),
  bank_ifsc: z.string().max(20, { message: 'IFSC code cannot exceed 20 characters' }).optional(),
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
}).refine(
  (data) => {
    if (!Array.isArray(data.plot_entries) || data.plot_entries.length <= 1) return true
    const mouzaMap = new Map<string, string>()
    for (const plot of data.plot_entries) {
      const mouzaKey = (plot.mouza_lgd || plot.mouza_name || '').trim()
      const khatian = (plot.khatian_no || '').trim()
      if (mouzaKey && khatian) {
        if (mouzaMap.has(mouzaKey) && mouzaMap.get(mouzaKey) !== khatian) {
          return false
        }
        mouzaMap.set(mouzaKey, khatian)
      }
    }
    return true
  },
  {
    message: 'Plots belonging to the same Mouza must share the same Khatian Number.',
    path: ['plot_entries'],
  }
)

export type SubmitClaimInput = z.infer<typeof submitClaimSchema>
export type PlotEntryInput = z.infer<typeof plotEntrySchema>
