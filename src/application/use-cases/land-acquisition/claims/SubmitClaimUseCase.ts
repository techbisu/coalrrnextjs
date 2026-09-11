import { IUseCase } from '@/core/interfaces/UseCase.interface'
import { Result, Ok, Fail } from '@/core/result/Result'
import { IClaimRepository } from '@/modules/land-acquisition/interfaces/IClaimRepository'
import { IPlotRepository } from '@/domain/entities/plot/IPlotRepository'
import { randomUUID } from 'crypto'
import { db } from '@/lib/db'
import { submitClaimSchema } from '@/shared/schemas/claim.schema'
import { IdentityCryptoService } from '@/core/security/IdentityCryptoService'
import { toGenderCode } from '@/shared/utils/gender.utils'

export interface SubmitClaimDTO {
  // Auth & Identity
  authType?: 'pan' | 'aadhaar' | 'epic'
  panNumber?: string
  aadhaarNumber?: string
  epicNo?: string
  entry_by?: string
  user_id?: string
  user_email?: string
  user_name?: string

  // Q1-Q7 Personal Details
  claimant_name?: string
  father_husband_name?: string
  present_address?: string
  permanent_address?: string
  occupation?: string
  gender?: string
  date_of_birth?: string
  nationality?: string
  religion?: string
  caste_category?: string
  primary_mobile_no?: string
  photo_doc_id?: string
  pincode?: string
  state_lgd?: string
  district_lgd?: string
  block_lgd?: string
  mouza_lgd?: string
  village_lgd?: string

  // Q8 Plot Schedule
  plot_id?: string
  khatian_no?: string
  own_share_acres?: string
  total_claim_share_acres?: string
  plot_entries?: any[]
  link_deed_no?: string
  ownership_date?: string
  transferor_name?: string

  // Q9-Q15 Statutory Declarations & Bank
  prior_compensation_received?: boolean
  prior_compensation_details?: string
  bank_name?: string
  bank_branch?: string
  bank_account_number?: string
  bank_ifsc?: string
  passbook_doc_id?: string
  prior_employment_linked?: boolean
  prior_employment_details?: string
  is_free_from_disputes?: boolean
  dispute_details?: string
  is_free_from_encumbrances?: boolean
  encumbrance_details?: string
  can_handover_possession?: boolean
  possession_reason?: string
  opted_monetary_in_lieu_of_employment?: boolean
  monetary_opt_reason?: string

  magistrate_affidavit_doc_id?: string
  title_deed_doc_id?: string
  signed_form_i_doc_id?: string
  dispute_doc_id?: string
  dispute_doc_type?: string
}

export class SubmitClaimUseCase implements IUseCase<SubmitClaimDTO, any> {
  constructor(
    private claimRepository: IClaimRepository,
    private plotRepository: IPlotRepository
  ) {}

  async execute(req: SubmitClaimDTO): Promise<Result<any>> {
    try {
      const parseResult = submitClaimSchema.safeParse(req)
      if (!parseResult.success) {
        const issueMsg = parseResult.error.issues[0]?.message || 'Validation error'
        return Fail(issueMsg)
      }

      const pan_no = req.panNumber?.trim().toUpperCase()
      if (!pan_no) {
        return Fail('PAN Number is mandatory for claim verification')
      }

      // Canonical identity hash — full 64-char SHA-256 of 'PAN:' + PAN (source of truth:
      // IdentityCryptoService.hashPAN). Matches citizen.account.pan_hash and the
      // M33 get_capabilities() input space exactly.
      const citizen_id_hash = IdentityCryptoService.hashPAN(pan_no)!
      const epic_no = req.epicNo?.trim().toUpperCase() || null

      // Prepare plot_entries list: either passed directly as array in req.plot_entries, or constructed from top-level fields
      const plotEntries: any[] = Array.isArray(req.plot_entries) && req.plot_entries.length > 0
        ? req.plot_entries
        : req.plot_id
          ? [{
              plot_id: req.plot_id,
              plot_schedule_id: req.plot_id,
              plot_no: req.plot_id,
              khatian_no: req.khatian_no,
              own_share_acres: req.own_share_acres,
              link_deed_no: req.link_deed_no,
              ownership_date: req.ownership_date,
              transferor_name: req.transferor_name,
            }]
          : []

      if (plotEntries.length === 0) {
        return Fail('At least one plot entry is required for claim submission')
      }

      // Check that all plots in the same Mouza have identical Khatian Number
      const mouzaKhatianMap = new Map<string, string>()
      for (const entry of plotEntries) {
        const mouzaKey = (entry.mouza_lgd || entry.mouza_name || '').trim()
        const khatian = (entry.khatian_no || '').trim()
        if (mouzaKey && khatian) {
          if (mouzaKhatianMap.has(mouzaKey) && mouzaKhatianMap.get(mouzaKey) !== khatian) {
            return Fail(`Plots belonging to the same Mouza (${mouzaKey}) must share the same Khatian Number.`)
          }
          mouzaKhatianMap.set(mouzaKey, khatian)
        }
      }

      // Calculate total claim share acres across all plot entries
      const totalClaimShare = plotEntries.reduce((sum, p) => sum + (Number(p.own_share_acres) || 0), 0)
      const form_v_eligible = totalClaimShare >= 2.0

      // Check plot schedule for primary plot if provided
      const primaryPlotId = plotEntries[0]?.plot_id || plotEntries[0]?.plot_schedule_id || req.plot_id
      if (primaryPlotId) {
        const plot = await this.plotRepository.findById(primaryPlotId)
        if (plot) {
          const ownShare = Number(plotEntries[0]?.own_share_acres) || 0
          const maxPlotArea = Number(plot.area_acres)
          if (ownShare > 0 && maxPlotArea > 0 && ownShare > maxPlotArea) {
            return Fail(`Own share (${ownShare} acres) exceeds plot acquired area (${maxPlotArea} acres)`)
          }
        }
      }

      // Prevent duplicate claim by same land loser on same plot
      if (primaryPlotId) {
        const existing = await this.claimRepository.findByCitizenAndPlot(citizen_id_hash, primaryPlotId)
        if (existing) return Fail('A Form-I claim already exists for this citizen on this plot')
      }

      const pan_number_enc = pan_no ? IdentityCryptoService.encrypt(pan_no) : null
      const epic_no_enc = epic_no ? IdentityCryptoService.encrypt(epic_no) : null

      const claim_code = `FORM1-${new Date().getFullYear()}-${String(Math.floor(1000 + Math.random() * 9000))}`
      const submitted_at = new Date()
      const transparency_window_ends_at = new Date(submitted_at.getTime() + 21 * 86400000)

      const statutoryDeclarations = [
        {
          q_no: 9,
          question: "If any compensation has been received earlier for these plots of lands from ECL or any other Authority by him/her or his/her family? If so, give details:",
          answer_boolean: req.prior_compensation_received ?? false,
          details: req.prior_compensation_details || null,
        },
        {
          q_no: 11,
          question: "If any part of these plots was included in another employment in ECL? If so, give details:",
          answer_boolean: req.prior_employment_linked ?? false,
          details: req.prior_employment_details || null,
        },
        {
          q_no: 12,
          question: "Whether these plots/lands are presently free from any disputes or court case with the co-shares, bargadar or adjacent landowners? If not so, give detail:",
          answer_boolean: req.is_free_from_disputes ?? true,
          details: req.dispute_details || null,
          doc_id: req.dispute_doc_id || null,
          doc_type: req.dispute_doc_type || null,
        },
        {
          q_no: 13,
          question: "Whether these plots/lands are presently free from any encumbrances? If not, give details:",
          answer_boolean: req.is_free_from_encumbrances ?? true,
          details: req.encumbrance_details || null,
        },
        {
          q_no: 14,
          question: "Whether he/she has able to handover peaceful and encumbrance-free possession of above lands to the ECL? If not, give reasons:",
          answer_boolean: req.can_handover_possession ?? true,
          details: req.possession_reason || null,
        },
        {
          q_no: 15,
          question: "Has he/she agreed to accept 'One time Monetary compensation of CIL R&R Policy / One Time lumpsum / modified annuity scheme of ECL in lieu of employment' against above land? If not, give reason:",
          answer_boolean:
            req.opted_monetary_in_lieu_of_employment === true ||
            plotEntries.some((p: any) => Boolean(p.opted_monetary_in_lieu_of_employment)),
          details: req.monetary_opt_reason || null,
        },
      ]

      // Link Citizen Account if submitting user is a citizen and sync profile
      const citizenAccount = await db.citizen_account.findFirst({
        where: {
          OR: [
            { pan_hash: citizen_id_hash },
            ...(req.user_id ? [{ id: req.user_id }] : []),
          ],
        },
      })

      if (citizenAccount) {
        const updateData: any = {}
        if (parseResult.data.father_husband_name) {
          updateData.father_husband_name = parseResult.data.father_husband_name
        }
        if (parseResult.data.gender) {
          updateData.gender = toGenderCode(parseResult.data.gender)
        }
        if (Object.keys(updateData).length > 0) {
          await db.citizen_account.update({
            where: { id: citizenAccount.id },
            data: {
              ...updateData,
              updt_ts: BigInt(Math.floor(Date.now() / 1000)),
            },
          })
        }
      }

      const claim = await this.claimRepository.create({
        id: randomUUID(),
        claim_code,
        owner_id: citizenAccount?.owner_id || null,
        citizen_id: citizenAccount?.id || null,
        entry_by: req.entry_by || req.user_id || req.user_email || req.user_name || 'citizen',

        // Personal & Demographic Details (persisted on form_i_claim)
        date_of_birth: req.date_of_birth || parseResult.data.date_of_birth || null,
        nationality: parseResult.data.nationality || 'Indian',
        religion: parseResult.data.religion || null,
        caste_category: parseResult.data.caste_category || null,
        occupation: parseResult.data.occupation || null,
        epic_no_enc,
        present_address: parseResult.data.present_address || null,
        permanent_address: parseResult.data.permanent_address || null,

        // LGD / Address Details
        state_lgd: req.state_lgd || parseResult.data.state_lgd || null,
        district_lgd: req.district_lgd || parseResult.data.district_lgd || null,
        block_lgd: req.block_lgd || parseResult.data.block_lgd || null,
        village_lgd: req.village_lgd || parseResult.data.village_lgd || null,
        pincode: req.pincode || parseResult.data.pincode || null,

        // Bank Details
        bank_name: req.bank_name || null,
        bank_branch: req.bank_branch || null,
        bank_account_number: req.bank_account_number || null,
        bank_ifsc: req.bank_ifsc || null,

        // Document attachments & Declarations
        photo_doc_id: parseResult.data.photo_doc_id || null,
        passbook_doc_id: parseResult.data.passbook_doc_id || null,
        form_v_eligible,
        magistrate_affidavit_doc_id: parseResult.data.magistrate_affidavit_doc_id || null,
        title_deed_doc_id: parseResult.data.title_deed_doc_id || null,
        signed_form_i_doc_id: req.signed_form_i_doc_id || null,
        dispute_doc_id: req.dispute_doc_id || null,
        dispute_doc_type: req.dispute_doc_type || null,

        statutory_declarations: statutoryDeclarations,
        plots: plotEntries,
        status: req.signed_form_i_doc_id ? "UnitSubmitted" : "Drafting",
        submitted_at,
        transparency_window_ends_at,
      })

      // Update matching share_register entries to CLAIMED status (Phase 2 per M3 spec)
      try {
        await db.$executeRaw`
          UPDATE claims.share_register
          SET share_status = 'CLAIMED'
          WHERE pan_hash = ${citizen_id_hash}
            AND share_status IN ('UNCLAIMED', 'AVAILABLE')
        `.catch(() => {})
      } catch {}

      return Ok({
        id: claim.id,
        claim_code: claim.claim_code,
        status: claim.status || (claim as any).state || "Drafting",
        state: claim.status || (claim as any).state || "Drafting",
        form_v_eligible: claim.form_v_eligible,
        submitted_at: claim.submitted_at!.toISOString(),
        transparency_window_ends_at: claim.transparency_window_ends_at!.toISOString(),
      })
    } catch (error: any) {
      return Fail(error.message || 'Failed to submit claim')
    }
  }
}
