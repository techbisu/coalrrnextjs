import { IUseCase } from '@/core/interfaces/UseCase.interface'
import { Result, Ok, Fail } from '@/core/result/Result'
import { IClaimRepository } from '@/modules/land-acquisition/interfaces/IClaimRepository'
import { IPlotRepository } from '@/domain/entities/plot/IPlotRepository'
import { createHash, randomUUID } from 'crypto'
import { db } from '@/lib/db'
import { submitClaimSchema } from '@/shared/schemas/claim.schema'
import { IdentityCryptoService } from '@/core/security/IdentityCryptoService'
import { getPlotTypeCode, extractPlotType } from '@/shared/utils/plot.utils'
import { ClaimTallyService } from '@/domain/services/claims/ClaimTallyService'
import { ACQ_MODE_ID } from '@/core/config/module-codes.config'

export interface SubmitClaimDTO {
  // Auth & Identity
  share_reg_id?: string
  ownership_source?: 'RECORDED_OWNER' | 'INHERITED' | 'POST_NOTIFICATION_TRANSFEREE'
  authType?: 'pan' | 'aadhaar' | 'epic'
  panNumber?: string
  pan_number?: string
  identifier?: string
  citizen_id_hash?: string
  pan_hash?: string
  citizen_id?: string
  owner_id?: string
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

      const pan_no = (req.panNumber || req.pan_number || req.identifier || '')?.trim().toUpperCase()
      if (!pan_no && !req.citizen_id_hash && !req.pan_hash) {
        return Fail('PAN Number is mandatory for claim verification')
      }

      const legacyHash = pan_no ? createHash('sha256').update(`PAN:${pan_no}`).digest('hex').slice(0, 16) : null
      const stdPanHash = pan_no ? IdentityCryptoService.hashPAN(pan_no) : (req.pan_hash || null)
      const citizen_id_hash = stdPanHash || legacyHash || req.citizen_id_hash
      if (!citizen_id_hash) {
        return Fail('Unable to resolve citizen identity hash')
      }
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

// R-2 Gate: Share Register Lock Verification for Register-First statutory modes (CBA / RFCTLARR)
      for (const pe of plotEntries) {
        const plotNo = pe.plot_no || pe.plot_id
        const plotSchedule = await db.plot_schedule.findFirst({
          where: {
            del_ts: null,
            OR: [
              { plot_no: String(plotNo) },
              ...(pe.plot_schedule_id ? [{ schedule_id: BigInt(pe.plot_schedule_id) }] : []),
            ],
          },
          include: { acq_proposal: { select: { proposal_id: true, acq_mode_id: true } } },
        })

        if (plotSchedule) {
          const modeId = Number(plotSchedule.acq_proposal.acq_mode_id)
          if (modeId === ACQ_MODE_ID.CBA || modeId === ACQ_MODE_ID.RFCTLARR) {
            const lockedShare = await db.share_register.findFirst({
              where: {
                proposal_id: plotSchedule.proposal_id,
                register_locked_ts: { not: null },
              },
            })

            if (!lockedShare) {
              return Fail('claims.share_register_not_locked')
            }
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

      // Upsert master.land_owner for returning title-holder detection
      const pan_last4 = pan_no ? pan_no.slice(-4).toUpperCase() : (citizen_id_hash.length >= 4 ? citizen_id_hash.slice(-4).toUpperCase() : '0000')
      try {
        await db.land_owner.upsert({
          where: { pan_hash: citizen_id_hash },
          update: {
            full_name: parseResult.data.claimant_name,
          },
          create: {
            pan_hash: citizen_id_hash,
            pan_last4,
            full_name: parseResult.data.claimant_name,
            owner_type: 'PERSON',
            entry_by: req.entry_by || req.user_id || 'system',
          },
        })
      } catch (err: any) {
        console.warn('[SubmitClaimUseCase] Warning on land_owner upsert:', err?.message)
      }

      const claim_code = `FORM1-${new Date().getFullYear()}-${String(Math.floor(1000 + Math.random() * 9000))}`
      const submitted_at = new Date()
      const transparency_window_ends_at = new Date(submitted_at.getTime() + 21 * 86400000)

      const statutoryDeclarations = [
        {
          q_no: 0,
          question: "Demographic Location & DOB Metadata",
          date_of_birth: req.date_of_birth || parseResult.data.date_of_birth || null,
          village_lgd: req.village_lgd || parseResult.data.village_lgd || null,
          state_lgd: req.state_lgd || parseResult.data.state_lgd || null,
          district_lgd: req.district_lgd || parseResult.data.district_lgd || null,
          block_lgd: req.block_lgd || parseResult.data.block_lgd || null,
          mouza_lgd: req.mouza_lgd || null,
          pincode: req.pincode || parseResult.data.pincode || null,
        },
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

      let resolvedCitizenId = req.citizen_id || null
      let resolvedOwnerId = req.owner_id || null
      if (!resolvedCitizenId && (stdPanHash || req.user_id)) {
        try {
          const acc = await db.account.findFirst({
            where: {
              OR: [
                ...(stdPanHash ? [{ pan_hash: stdPanHash }] : []),
                ...(req.user_id ? [{ id: req.user_id }] : []),
              ],
            },
          })
          if (acc) {
            resolvedCitizenId = acc.id
            if (acc.owner_id && !resolvedOwnerId) resolvedOwnerId = acc.owner_id
          }
        } catch {}
      }

      const ownershipSource = req.ownership_source || 'RECORDED_OWNER'
      const primaryEntry = plotEntries[0] || {}
      const targetShareRegId = req.share_reg_id || primaryEntry.share_reg_id || null

      let matchedShareReg: any = null
      let plotSchedule: any = null

      if (targetShareRegId) {
        matchedShareReg = await db.share_register.findUnique({
          where: { share_reg_id: targetShareRegId },
          include: {
            khatian_share: {
              include: {
                khatian: true,
                land_owner: true,
              },
            },
          },
        })
      }

      if (!matchedShareReg) {
        const plotNo = primaryEntry.plot_no || primaryEntry.plot_id
        plotSchedule = await db.plot_schedule.findFirst({
          where: {
            OR: [
              ...(plotNo ? [{ plot_no: String(plotNo) }] : []),
              ...(primaryEntry.plot_schedule_id ? [{ schedule_id: BigInt(primaryEntry.plot_schedule_id) }] : []),
            ],
          },
          include: { acq_proposal: { select: { proposal_id: true, acq_mode_id: true } } },
        })

        if (plotSchedule) {
          matchedShareReg = await db.share_register.findFirst({
            where: {
              schedule_id: plotSchedule.schedule_id,
              OR: [
                ...(resolvedOwnerId ? [{ owner_id: resolvedOwnerId }] : []),
                { share_status: 'UNCLAIMED' },
              ],
            },
            include: {
              khatian_share: {
                include: {
                  khatian: true,
                  land_owner: true,
                },
              },
            },
          })
        }
      }

      let matchStatus = 'PENDING_REVIEW'
      let matchScore = 0.5000
      let matchDetail: any = {
        tier: 2,
        notes: 'Unattached or direct purchase: pending officer review',
        ownership_source: ownershipSource,
      }

      if (matchedShareReg) {
        const khatianNo = String(primaryEntry.khatian_no || '').trim()
        const ownAcres = Number(primaryEntry.own_share_acres) || 0
        const claimantName = parseResult.data.claimant_name || req.claimant_name || ''
        const sliceKhatianNo = matchedShareReg.khatian_share?.khatian?.khatian_no || matchedShareReg.khatian_id || ''
        const sliceAcres = Number(matchedShareReg.khatian_share?.share_acres) || 0
        const ownerName = matchedShareReg.khatian_share?.land_owner?.full_name || null

        const tally = ClaimTallyService.evaluateMatch(
          {
            khatian_no: khatianNo,
            own_share_acres: ownAcres,
            claimant_name: claimantName,
            ownership_source: ownershipSource,
          },
          {
            khatian_no: sliceKhatianNo,
            share_acres: sliceAcres,
            owner_name: ownerName,
            share_status: matchedShareReg.share_status,
          }
        )

        matchStatus = tally.match_status
        matchScore = tally.match_score
        matchDetail = tally.match_detail
      }

      const claim = await this.claimRepository.create({
        id: randomUUID(),
        claim_code,
        proposal_id: matchedShareReg?.proposal_id || plotSchedule?.proposal_id || null,
        share_reg_id: matchedShareReg?.share_reg_id || null,
        citizen_id_hash,
        meta: JSON.stringify({
          pan_hash: stdPanHash,
          legacy_pan_hash: legacyHash,
          pan: pan_no,
        }),
        citizen_id: resolvedCitizenId,
        owner_id: resolvedOwnerId || matchedShareReg?.owner_id || null,
        claimant_name: parseResult.data.claimant_name || req.claimant_name || req.user_name || null,
        father_husband_name: parseResult.data.father_husband_name || req.father_husband_name || null,
        present_address: parseResult.data.present_address || req.present_address || null,
        permanent_address: parseResult.data.permanent_address || req.permanent_address || null,
        bank_name: parseResult.data.bank_name || req.bank_name || null,
        bank_branch: parseResult.data.bank_branch || req.bank_branch || null,
        bank_account_number: parseResult.data.bank_account_number || req.bank_account_number || null,
        bank_ifsc: parseResult.data.bank_ifsc || req.bank_ifsc || null,
        state_lgd: parseResult.data.state_lgd || req.state_lgd || null,
        district_lgd: parseResult.data.district_lgd || req.district_lgd || null,
        block_lgd: parseResult.data.block_lgd || req.block_lgd || null,
        village_lgd: parseResult.data.village_lgd || req.village_lgd || null,
        pincode: parseResult.data.pincode || req.pincode || null,
        occupation: parseResult.data.occupation || req.occupation || null,
        gender: parseResult.data.gender || req.gender || null,
        religion: parseResult.data.religion || req.religion || null,
        caste_category: parseResult.data.caste_category || req.caste_category || null,
        epic_no_enc,
        entry_by: String(req.entry_by || req.user_id || 'citizen'),
        photo_doc_id: parseResult.data.photo_doc_id,
        passbook_doc_id: parseResult.data.passbook_doc_id,

        form_v_eligible,
        magistrate_affidavit_doc_id: parseResult.data.magistrate_affidavit_doc_id,
        title_deed_doc_id: parseResult.data.title_deed_doc_id,
        signed_form_i_doc_id: req.signed_form_i_doc_id,
        dispute_doc_id: req.dispute_doc_id,
        dispute_doc_type: req.dispute_doc_type,

        statutory_declarations: statutoryDeclarations,
        plots: plotEntries.map((pe) => ({
          ...pe,
          share_reg_id: matchedShareReg?.share_reg_id || pe.share_reg_id || null,
          khatian_type: pe.khatian_type
            ? getPlotTypeCode(pe.khatian_type)
            : extractPlotType(pe).code,
        })),
        ownership_source: ownershipSource,
        match_status: matchStatus,
        match_score: matchScore,
        match_detail: matchDetail,
        state: req.signed_form_i_doc_id ? "UnitSubmitted" : "Drafting",
        submitted_at,
        transparency_window_ends_at,
      })

      // Link or create claims.share_register entry (M3 statutory bridge)
      if (matchedShareReg) {
        await db.share_register.update({
          where: { share_reg_id: matchedShareReg.share_reg_id },
          data: {
            share_status: 'CLAIMED',
            claim_id: claim.id,
            claim_source: 'CITIZEN',
            owner_id: resolvedOwnerId || matchedShareReg.owner_id,
            updt_by: req.entry_by || 'system',
          },
        })
      } else {
        for (const pe of plotEntries) {
          const plotNo = pe.plot_no || pe.plot_id
          const plotSchedule = await db.plot_schedule.findFirst({
            where: {
              del_ts: null,
              OR: [
                { plot_no: String(plotNo) },
                ...(pe.plot_schedule_id ? [{ schedule_id: BigInt(pe.plot_schedule_id) }] : []),
              ],
            },
            include: { acq_proposal: { select: { proposal_id: true, acq_mode_id: true } } },
          })

          if (plotSchedule) {
            const modeId = Number(plotSchedule.acq_proposal.acq_mode_id)

            // Check if there is an existing unclaimed share register entry for this plot
            const existingShare = await db.share_register.findFirst({
              where: {
                schedule_id: plotSchedule.schedule_id,
                OR: [
                  ...(resolvedOwnerId ? [{ owner_id: resolvedOwnerId }] : []),
                  { share_status: 'UNCLAIMED' },
                ],
              },
            })

            if (existingShare) {
              await db.share_register.update({
                where: { share_reg_id: existingShare.share_reg_id },
                data: {
                  share_status: 'CLAIMED',
                  claim_id: claim.id,
                  claim_source: 'CITIZEN',
                  owner_id: resolvedOwnerId || existingShare.owner_id,
                  updt_by: req.entry_by || 'system',
                },
              })
            } else {
              // Direct Purchase or new claim-first share: create register entry
              if (modeId === ACQ_MODE_ID.CBA || modeId === ACQ_MODE_ID.RFCTLARR) {
                return Fail("No unclaimed share register entry found for plot '" + plotNo + "' in proposal " + plotSchedule.proposal_id)
              }

              await db.share_register.create({
                data: {
                  share_reg_id: "SRG-" + randomUUID().slice(0, 8).toUpperCase(),
                  proposal_id: plotSchedule.proposal_id,
                  schedule_id: plotSchedule.schedule_id,
                  acq_mode_id: plotSchedule.acq_proposal.acq_mode_id,
                  plot_id: plotSchedule.plot_id || BigInt(plotSchedule.schedule_id),
                  owner_id: resolvedOwnerId,
                  owner_type: 'CITIZEN',
                  share_status: 'CLAIMED',
                  claim_id: claim.id,
                  claim_source: 'CITIZEN',
                  entry_by: req.entry_by || 'system',
                },
              })
            }
          }
        }
      }

      return Ok({
        id: claim.id,
        claim_code: claim.claim_code,
        state: claim.state,
        match_status: matchStatus,
        match_score: matchScore,
        match_detail: matchDetail,
        form_v_eligible: claim.form_v_eligible,
        submitted_at: claim.submitted_at!.toISOString(),
        transparency_window_ends_at: claim.transparency_window_ends_at!.toISOString(),
      })
    } catch (error: any) {
      return Fail(error.message || 'Failed to submit claim')
    }
  }
}
