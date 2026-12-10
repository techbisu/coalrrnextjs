import { z } from 'zod'
import { CLAIM_OWNERSHIP_SOURCES } from '@/core/config/claims.config'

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
  // Mirrors CLAIM_OWNERSHIP_SOURCES (src/core/config/claims.config.ts).
  ownership_source: z
    .enum([
      CLAIM_OWNERSHIP_SOURCES.RECORDED_OWNER,
      CLAIM_OWNERSHIP_SOURCES.INHERITED,
      CLAIM_OWNERSHIP_SOURCES.POST_NOTIFICATION_TRANSFEREE,
      CLAIM_OWNERSHIP_SOURCES.UNREGISTERED_CLAIMANT,
    ])
    .optional()
    .default(CLAIM_OWNERSHIP_SOURCES.RECORDED_OWNER),
  /** Set when the citizen re-files after a rejected/withdrawn/cancelled Form-I. */
  supersedes_claim_id: z.string().min(1).optional(),
  /** Mandatory acknowledgement of false-claim liability on the unverified track. */
  false_claim_declaration_accepted: z.boolean().optional(),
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
).refine(
  (data) => {
    if (data.ownership_source !== CLAIM_OWNERSHIP_SOURCES.UNREGISTERED_CLAIMANT) return true
    // Unverified track: title proof + signed false-claim declaration are mandatory.
    return Boolean(
      data.false_claim_declaration_accepted === true &&
        data.title_deed_doc_id &&
        data.magistrate_affidavit_doc_id
    )
  },
  {
    message: 'claims.title_proof_required_for_unregistered_claim',
    path: ['false_claim_declaration_accepted'],
  }
)

export const rejectClaimSchema = z.object({
  reason_code: z.string().min(1, { message: 'validation.required' }),
  remarks: z.string().min(1, { message: 'validation.required' }),
})

export type RejectClaimInput = z.infer<typeof rejectClaimSchema>

export const adjudicateUnverifiedClaimSchema = z.object({
  /** Existing UNCLAIMED share_register slice to link. Omit to request amendment. */
  share_reg_id: z.string().optional(),
  remarks: z.string().optional(),
  /** Officer confirmation to override PAN/area mismatches (audit logged). */
  officer_override: z.boolean().optional(),
  /** Officer ID who authorized the override (for audit). */
  override_authorized_by: z.string().optional(),
})

export type AdjudicateUnverifiedClaimInput = z.infer<typeof adjudicateUnverifiedClaimSchema>

export type SubmitClaimInput = z.infer<typeof submitClaimSchema>
export type PlotEntryInput = z.infer<typeof plotEntrySchema>

export const approveClaimSchema = z.object({
  remarks: z.string().optional(),
  heir_verified: z.boolean().optional(),
  /** Optional: share-register slice to link for UNVERIFIED claims (adjudication). */
  share_reg_id: z.string().optional(),
})

export type ApproveClaimInput = z.infer<typeof approveClaimSchema>

const draftPlotItemSchema = z.object({
  id: z.string().optional(),
  plot_id: z.union([z.string(), z.number()]).optional(),
  plot_schedule_id: z.union([z.string(), z.number()]).optional(),
  plot_no: z.string().optional(),
  mouza_name: z.string().optional(),
  state_lgd: z.string().optional(),
  mouza_lgd: z.string().optional(),
  khatian_no: z.string().optional(),
  khatian_type: z.string().optional(),
  own_share_acres: z.union([z.string(), z.number()]).optional(),
  total_ror_area: z.union([z.string(), z.number()]).optional().nullable(),
  link_deed_no: z.string().optional().nullable(),
  deed_reg_no: z.string().optional().nullable(),
  deed_date: z.string().optional().nullable(),
  deed_seller_name: z.string().optional().nullable(),
  ownership_date: z.string().optional().nullable(),
  transferor_name: z.string().optional().nullable(),
  share_reg_id: z.string().optional().nullable(),
  owner_name: z.string().optional().nullable(),
  slices: z.array(z.unknown()).optional(),
  opted_monetary_in_lieu: z.union([z.boolean(), z.number(), z.string()]).optional(),
  opted_monetary_in_lieu_of_employment: z.union([z.boolean(), z.number(), z.string()]).optional(),
})

/**
 * Strict field allowlist for PATCH / PUT `/api/claims/[id]` (draft claim step updates
 * and signed Form-I upload).
 *
 * SECURITY: `.strict()` rejects any unknown or privileged fields such as `citizen_id`,
 * `citizen_id_hash`, `pan_hash`, `state`, `ecl_approval_status`, `entry_by`, `owner_id`,
 * `share_reg_id`, `proposal_id`, `claim_code`, `match_status`, `match_score`, `meta`.
 */
export const updateDraftClaimSchema = z
  .object({
    claimant_name: z.string().trim().min(1, { message: 'validation.required' }).optional(),
    father_husband_name: z.string().trim().min(1, { message: 'validation.required' }).optional(),
    present_address: z.string().optional(),
    permanent_address: z.string().optional(),
    same_as_present: z.boolean().optional(),
    occupation: z.string().optional(),
    gender: z.string().optional(),
    date_of_birth: z.string().optional().nullable(),
    nationality: z.string().optional(),
    religion: z.string().optional(),
    caste_category: z.string().optional(),
    primary_mobile_no: z.string().optional().nullable(),
    epic_no: z.string().optional().nullable(),
    epicNo: z.string().optional().nullable(),
    authType: z.enum(['pan', 'aadhaar', 'epic']).optional(),
    panNumber: z.string().optional().nullable(),
    aadhaarNumber: z.string().optional().nullable(),

    state_lgd: z.string().optional().nullable(),
    state_name: z.string().optional().nullable(),
    district_lgd: z.string().optional().nullable(),
    district_name: z.string().optional().nullable(),
    block_lgd: z.string().optional().nullable(),
    block_name: z.string().optional().nullable(),
    mouza_lgd: z.string().optional().nullable(),
    village_lgd: z.string().optional().nullable(),
    village_name: z.string().optional().nullable(),
    ps_lgd: z.string().optional().nullable(),
    ps_name: z.string().optional().nullable(),
    pincode: z.string().optional().nullable(),

    photo_doc_id: z.string().optional().nullable(),
    magistrate_affidavit_doc_id: z.string().optional().nullable(),
    passbook_doc_id: z.string().optional().nullable(),
    title_deed_doc_id: z.string().optional().nullable(),
    caste_certificate_doc_id: z.string().optional().nullable(),
    signed_form_i_doc_id: z.string().trim().min(1, { message: 'validation.required' }).optional(),
    dispute_doc_id: z.string().optional().nullable(),
    dispute_doc_type: z.string().optional().nullable(),

    plot_id: z.string().optional().nullable(),
    khatian_no: z.string().optional().nullable(),
    own_share_acres: z.union([z.string(), z.number()]).optional(),
    total_claim_share_acres: z.union([z.string(), z.number()]).optional(),
    plot_entries: z.array(draftPlotItemSchema).optional(),
    plots: z.array(draftPlotItemSchema).optional(),

    bank_name: z.string().optional().nullable(),
    bank_branch: z.string().optional().nullable(),
    bank_account_number: z.string().optional().nullable(),
    bank_ifsc: z.string().optional().nullable(),

    prior_compensation_received: z.boolean().optional(),
    prior_compensation_details: z.string().optional().nullable(),
    prior_employment_linked: z.boolean().optional(),
    prior_employment_details: z.string().optional().nullable(),
    is_free_from_disputes: z.boolean().optional(),
    dispute_details: z.string().optional().nullable(),
    is_free_from_encumbrances: z.boolean().optional(),
    encumbrance_details: z.string().optional().nullable(),
    can_handover_possession: z.boolean().optional(),
    possession_reason: z.string().optional().nullable(),
    possession_handover_reasons: z.string().optional().nullable(),
    opted_monetary_in_lieu_of_employment: z.boolean().optional(),
    monetary_opt_reason: z.string().optional().nullable(),

    link_deed_no: z.string().optional().nullable(),
    deed_reg_no: z.string().optional().nullable(),
    deed_date: z.string().optional().nullable(),
    deed_seller_name: z.string().optional().nullable(),
    ownership_date: z.string().optional().nullable(),
    transferor_name: z.string().optional().nullable(),
    ownership_source: z
      .enum([
        CLAIM_OWNERSHIP_SOURCES.RECORDED_OWNER,
        CLAIM_OWNERSHIP_SOURCES.INHERITED,
        CLAIM_OWNERSHIP_SOURCES.POST_NOTIFICATION_TRANSFEREE,
        CLAIM_OWNERSHIP_SOURCES.UNREGISTERED_CLAIMANT,
      ])
      .optional(),
    false_claim_declaration_accepted: z.boolean().optional(),
    certified_accurate: z.boolean().optional(),
  })
  .strict()
  .refine((data) => Object.keys(data).length > 0, {
    message: 'validation.required',
  })

export type UpdateDraftClaimInput = z.infer<typeof updateDraftClaimSchema>

