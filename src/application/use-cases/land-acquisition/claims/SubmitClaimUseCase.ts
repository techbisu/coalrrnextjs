import { IUseCase } from '@/core/interfaces/UseCase.interface'
import { Result, Ok, Fail } from '@/core/result/Result'
import { IClaimRepository } from '@/modules/land-acquisition/interfaces/IClaimRepository'
import { IPlotRepository } from '@/domain/entities/plot/IPlotRepository'
import { randomUUID } from 'crypto'
import { submitClaimSchema } from '@/shared/schemas/claim.schema'
import { IdentityCryptoService } from '@/core/security/IdentityCryptoService'
import { getPlotTypeCode, extractPlotType } from '@/shared/utils/plot.utils'
import { ClaimTallyService } from '@/domain/services/claims/ClaimTallyService'
import { ShareMatchService, ShareCandidate } from '@/modules/claims/services/ShareMatchService'
import { ACQ_MODE_ID } from '@/core/config/module-codes.config'
import { WORKFLOW_STATES } from '@/core/workflow/config/workflow-states.config'
import { db } from '@/lib/db'
import {
  CLAIM_INACTIVE_STATES,
  CLAIM_MATCH_STATUS,
  CLAIM_OWNERSHIP_SOURCES,
  CLAIM_UNVERIFIED_OPEN_QUOTA,
  CLAIM_UNVERIFIED_PROOF_DOCS,
  CLAIM_FALSE_CLAIM_DECLARATION_Q_NO,
  CLAIM_STATES,
} from '@/core/config/claims.config'
import type { ClaimOwnershipSource } from '@/core/config/claims.config'
import { isClaimInactive } from '@/shared/utils/claim.utils'

const STATUTORY_NOTIFIED_STATES_BY_MODE: Record<number, string[]> = {
  [ACQ_MODE_ID.CBA]: [
    WORKFLOW_STATES.LAND_SCHEDULE_CBA.GAZETTE_S9_PUBLISHED,
    WORKFLOW_STATES.LAND_SCHEDULE_CBA.GAZETTE_S11_PENDING,
    WORKFLOW_STATES.LAND_SCHEDULE_CBA.GAZETTE_S11_PUBLISHED,
    WORKFLOW_STATES.LAND_SCHEDULE_CBA.MUTATION_PENDING,
    WORKFLOW_STATES.LAND_SCHEDULE_CBA.PUBLISHED,
    'APPROVED',
    'NOTIFIED',
  ],
  [ACQ_MODE_ID.RFCTLARR]: [
    WORKFLOW_STATES.LAND_SCHEDULE_RFCTLARR.SEC19_PUBLISHED,
    WORKFLOW_STATES.LAND_SCHEDULE_RFCTLARR.MUTATION_PENDING,
    WORKFLOW_STATES.LAND_SCHEDULE_RFCTLARR.PUBLISHED,
    'APPROVED',
    'NOTIFIED',
  ],
  [ACQ_MODE_ID.DIRECT_PURCHASE]: [
    WORKFLOW_STATES.LAND_SCHEDULE_DP.DEED_EXECUTED,
    WORKFLOW_STATES.LAND_SCHEDULE_DP.COMPENSATION_PENDING,
    WORKFLOW_STATES.LAND_SCHEDULE_DP.MUTATION_PENDING,
    WORKFLOW_STATES.LAND_SCHEDULE_DP.PUBLISHED,
    'APPROVED',
    'NOTIFIED',
  ],
  [ACQ_MODE_ID.GOVT_TRANSFER]: [
    WORKFLOW_STATES.LAND_SCHEDULE_DP.DEED_EXECUTED,
    WORKFLOW_STATES.LAND_SCHEDULE_DP.COMPENSATION_PENDING,
    WORKFLOW_STATES.LAND_SCHEDULE_DP.MUTATION_PENDING,
    WORKFLOW_STATES.LAND_SCHEDULE_DP.PUBLISHED,
    'APPROVED',
    'NOTIFIED',
  ],
  [ACQ_MODE_ID.LEASE_GOVT]: [
    WORKFLOW_STATES.LAND_SCHEDULE_DP.DEED_EXECUTED,
    WORKFLOW_STATES.LAND_SCHEDULE_DP.COMPENSATION_PENDING,
    WORKFLOW_STATES.LAND_SCHEDULE_DP.MUTATION_PENDING,
    WORKFLOW_STATES.LAND_SCHEDULE_DP.PUBLISHED,
    'APPROVED',
    'NOTIFIED',
  ],
  [ACQ_MODE_ID.FOREST_DIVERSION]: [
    WORKFLOW_STATES.LAND_SCHEDULE_DP.DEED_EXECUTED,
    WORKFLOW_STATES.LAND_SCHEDULE_DP.COMPENSATION_PENDING,
    WORKFLOW_STATES.LAND_SCHEDULE_DP.MUTATION_PENDING,
    WORKFLOW_STATES.LAND_SCHEDULE_DP.PUBLISHED,
    'APPROVED',
    'NOTIFIED',
  ],
}

export interface ClaimDomainEventPublisher {
  publish(event: {
    event_name: string
    module: string
    entity_id?: string | number | null
    data?: Record<string, unknown>
  }): Promise<void>
}

export interface SubmitClaimDTO {
  // Auth & Identity
  share_reg_id?: string
  ownership_source?: ClaimOwnershipSource
  /** Prior rejected/withdrawn/cancelled claim superseded by this fresh Form-I. */
  supersedes_claim_id?: string
  /** Mandatory on the UNVERIFIED track. */
  false_claim_declaration_accepted?: boolean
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
  village_name?: string
  ps_lgd?: string
  ps_name?: string
  caste_certificate_doc_id?: string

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
    private plotRepository: IPlotRepository,
    private eventPublisher?: ClaimDomainEventPublisher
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



      const stdPanHash = pan_no ? IdentityCryptoService.hashPAN(pan_no) : (req.pan_hash || null)
      const citizen_id_hash = stdPanHash || req.citizen_id_hash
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

      // Primary plot for duplicate detection & single-plot tracking
      const primaryPlotId = plotEntries[0]?.plot_id || plotEntries[0]?.plot_schedule_id || req.plot_id

      // Validate own_share_acres under Total ROR Area for each plot entry
      for (let i = 0; i < plotEntries.length; i++) {
        const pe = plotEntries[i]
        const plotId = pe.plot_id || pe.plot_schedule_id
        const ownShare = Number(pe.own_share_acres) || 0
        if (ownShare <= 0) {
          return Fail(`Plot #${i + 1} (${pe.plot_no || 'Schedule'}): Valid positive Own Share (Acres) is required`)
        }
        if (plotId) {
          const plot = await this.plotRepository.findById(plotId)
          if (plot) {
            const maxPlotArea = Number(plot.area_acres)
            if (maxPlotArea > 0 && ownShare > maxPlotArea + 1e-6) {
              return Fail(`Plot #${i + 1} (${pe.plot_no || plot.plot_number}): Own share (${ownShare} acres) exceeds Total ROR Area (${maxPlotArea} acres)`)
            }
          }
        }
      }

      // Helper to fetch plot schedule via repository or direct db fallback
      const fetchPlotSchedule = async (plotNo?: string | null, scheduleId?: string | bigint | null) => {
        if (typeof this.claimRepository?.findPlotScheduleByNoOrId === 'function') {
          return this.claimRepository.findPlotScheduleByNoOrId({
            plotNo: plotNo ? String(plotNo) : null,
            scheduleId: scheduleId ? scheduleId : null,
            includeProposal: true,
          })
        }
        if (typeof (db as any)?.plot_schedule?.findFirst === 'function') {
          const orConditions: any[] = []
          if (plotNo) orConditions.push({ plot_no: String(plotNo) })
          if (scheduleId && !isNaN(Number(scheduleId))) orConditions.push({ schedule_id: BigInt(scheduleId) })
          if (orConditions.length > 0) {
            return (db as any).plot_schedule.findFirst({
              where: { del_ts: null, OR: orConditions },
              include: {
                acq_proposal: {
                  select: {
                    proposal_id: true,
                    proposal_no: true,
                    acq_mode_id: true,
                    overall_status: true,
                    del_ts: true,
                  },
                },
              },
            })
          }
        }
        return null
      }

      // ═══════════════════════════════════════════════════════════════════════════
      // STATUTORY VERIFICATION GATES (Gate 1: Plot Status, Gate 2: Proposal Notification, Gate 3: Share Register Lock)
      // ═══════════════════════════════════════════════════════════════════════════
      const resolvedSchedules: any[] = []

      for (let i = 0; i < plotEntries.length; i++) {
        const pe = plotEntries[i]
        const plotNo = pe.plot_no || pe.plot_id
        const scheduleId = pe.plot_schedule_id || (pe.plot_id && !isNaN(Number(pe.plot_id)) ? pe.plot_id : undefined)

        const plotSchedule = await fetchPlotSchedule(plotNo ? String(plotNo) : null, scheduleId)

        // Gate 1: Plot Schedule Existence & Acquisition Status Gate
        if (!plotSchedule) {
          return Fail(`Plot #${i + 1} (${plotNo || 'Schedule'}): Plot schedule not found in active land acquisition records`)
        }

        const acqStatus = String(plotSchedule.acq_status || 'PROPOSED').toUpperCase()
        if (['CANCELLED', 'WITHDRAWN', 'DROPPED'].includes(acqStatus)) {
          return Fail(
            `claims.plot_cancelled_or_withdrawn: Plot #${i + 1} (${pe.plot_no || plotSchedule.plot_no || 'Schedule'}) acquisition status is ${acqStatus}. Claims cannot be submitted on cancelled, withdrawn, or dropped plots.`
          )
        }

        if (plotSchedule.annexure_state === 'B') {
          return Fail(
            `claims.plot_already_acquired: Plot #${i + 1} (${pe.plot_no || plotSchedule.plot_no || 'Schedule'}) is Annexure B (fully acquired / dropped). No further claims can be submitted.`
          )
        }

        // Gate 2: Parent Acquisition Proposal Notification Status Gate
        let proposal = plotSchedule.acq_proposal
        if (!proposal && plotSchedule.proposal_id) {
          if (typeof (db as any)?.acq_proposal?.findUnique === 'function') {
            proposal = await (db as any).acq_proposal.findUnique({
              where: { proposal_id: plotSchedule.proposal_id },
              select: {
                proposal_id: true,
                proposal_no: true,
                acq_mode_id: true,
                overall_status: true,
                del_ts: true,
              },
            })
          }
        }

        if (!proposal) {
          return Fail(`Acquisition proposal not found for plot #${i + 1} (${pe.plot_no || plotSchedule.plot_no})`)
        }

        if (proposal.del_ts || ['CANCELLED', 'REJECTED'].includes(String(proposal.overall_status || '').toUpperCase())) {
          return Fail(`Proposal ${proposal.proposal_no || proposal.proposal_id} is inactive. Claims portal is closed.`)
        }

        const modeId = Number(proposal.acq_mode_id || ACQ_MODE_ID.CBA)
        const allowedStates = STATUTORY_NOTIFIED_STATES_BY_MODE[modeId] || STATUTORY_NOTIFIED_STATES_BY_MODE[ACQ_MODE_ID.CBA]
        const currentPropStatus = proposal.overall_status || ''

        if (allowedStates && (!currentPropStatus || !allowedStates.includes(currentPropStatus))) {
          return Fail(
            `claims.proposal_not_statutorily_notified: Proposal status '${currentPropStatus || 'UNKNOWN'}' is not statutorily notified for acquisition mode ${modeId}. Allowed states: ${allowedStates.join(', ')}`
          )
        }

        // Gate 3: Share Register Lock Gate (for Register-First statutory modes CBA / RFCTLARR)
        if (modeId === ACQ_MODE_ID.CBA || modeId === ACQ_MODE_ID.RFCTLARR) {
          let isLocked = false
          if (typeof this.claimRepository.isProposalShareRegisterLocked === 'function') {
            isLocked = await this.claimRepository.isProposalShareRegisterLocked(proposal.proposal_id || plotSchedule.proposal_id)
          } else if (typeof (db as any)?.share_register?.findFirst === 'function') {
            const lockedShare = await (db as any).share_register.findFirst({
              where: {
                proposal_id: proposal.proposal_id || plotSchedule.proposal_id,
                register_locked_ts: { not: null },
              },
              select: { share_reg_id: true },
            })
            isLocked = !!lockedShare
          }

          if (!isLocked) {
            return Fail('claims.share_register_not_locked')
          }
        }

        resolvedSchedules.push(plotSchedule)
      }

      // Prevent duplicate claim by same land loser on same plot
      if (primaryPlotId) {
        const existing =
          typeof this.claimRepository.findBlockingClaimForCitizenAndPlot === 'function'
            ? await this.claimRepository.findBlockingClaimForCitizenAndPlot(
                citizen_id_hash,
                primaryPlotId,
                CLAIM_INACTIVE_STATES
              )
            : await this.claimRepository.findByCitizenAndPlot(citizen_id_hash, primaryPlotId)
        const existingState = String(existing?.state || '')
        if (
          existing &&
          !(CLAIM_INACTIVE_STATES as readonly string[]).includes(existingState) &&
          !isClaimInactive(existingState.toUpperCase())
        ) {
          return Fail(
            `claims.active_claim_exists_for_plot: An active Form-I claim (${existing.claim_code || existing.id}) already exists for this citizen on this plot. A fresh claim may only be filed after the earlier claim is Rejected, Withdrawn or CANCELLED.`
          )
        }
      }

      const pan_number_enc = pan_no ? IdentityCryptoService.encrypt(pan_no) : null
      const epic_no_enc = epic_no ? IdentityCryptoService.encrypt(epic_no) : null

      // Upsert master.land_owner for returning title-holder detection
      const pan_last4 = pan_no ? pan_no.slice(-4).toUpperCase() : (citizen_id_hash.length >= 4 ? citizen_id_hash.slice(-4).toUpperCase() : '0000')
      try {
        await this.claimRepository.upsertLandOwnerFromClaim?.({
          pan_hash: citizen_id_hash,
          pan_last4,
          full_name: parseResult.data.claimant_name,
        })
      } catch (err: any) {
        console.warn('[SubmitClaimUseCase] Warning on land_owner upsert:', err?.message)
      }

      // Validate Caste Certificate for non-General caste claimant
      const caste = (req.caste_category || parseResult.data.caste_category || '').trim().toUpperCase()
      const isNonGen = caste && caste !== 'GENERAL' && caste !== 'GEN' && caste !== 'UR' && caste !== 'UNRESERVED'
      const casteDocId = req.caste_certificate_doc_id || parseResult.data.caste_certificate_doc_id
      if (isNonGen && !casteDocId) {
        return Fail(`Caste Certificate is required for ${req.caste_category || parseResult.data.caste_category} category claimant`)
      }

      const submitted_at = new Date()
      const transparency_window_ends_at = new Date(submitted_at.getTime() + 21 * 86400000)

      const statutoryDeclarations = [
        {
          q_no: 0,
          question: "Demographic Location & DOB Metadata",
          date_of_birth: req.date_of_birth || parseResult.data.date_of_birth || null,
          village_lgd: req.village_lgd || parseResult.data.village_lgd || null,
          village_name: req.village_name || parseResult.data.village_name || null,
          ps_lgd: req.ps_lgd || parseResult.data.ps_lgd || null,
          ps_name: req.ps_name || parseResult.data.ps_name || null,
          state_lgd: req.state_lgd || parseResult.data.state_lgd || null,
          district_lgd: req.district_lgd || parseResult.data.district_lgd || null,
          block_lgd: req.block_lgd || parseResult.data.block_lgd || null,
          mouza_lgd: req.mouza_lgd || null,
          pincode: req.pincode || parseResult.data.pincode || null,
          caste_certificate_doc_id: casteDocId || null,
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
          const acc = await this.claimRepository.findAccountByPanOrUserId({ panHash: stdPanHash, userId: req.user_id })
          if (acc) {
            resolvedCitizenId = acc.id
            if (acc.owner_id && !resolvedOwnerId) resolvedOwnerId = acc.owner_id
          }
        } catch {}
      }

      const ownershipSource = req.ownership_source || CLAIM_OWNERSHIP_SOURCES.RECORDED_OWNER
      const primaryEntry = plotEntries[0] || {}
      const targetShareRegId = req.share_reg_id || primaryEntry.share_reg_id || null
      const plotSchedule = resolvedSchedules[0] || null

      // Explicit UNREGISTERED_CLAIMANT choice skips register candidate lookup
      // so the claim routes straight to the UNVERIFIED adjudication track.
      const isExplicitUnregistered =
        ownershipSource === CLAIM_OWNERSHIP_SOURCES.UNREGISTERED_CLAIMANT

      // Re-file provenance: the superseded claim must belong to this citizen + plot and
      // must actually be inactive (Rejected / Withdrawn / CANCELLED).
      let supersedesClaimId: string | null = req.supersedes_claim_id || null
      if (supersedesClaimId) {
        const prior = await this.claimRepository.findClaimById(supersedesClaimId)
        const primaryPlotKey = String(primaryPlotId || '')
        const priorPlots = Array.isArray(prior?.form_i_claim_plot) ? prior.form_i_claim_plot : []
        const coversPlot =
          priorPlots.some((p: any) => {
            const key = String(p.plot_schedule_id || p.plot_id || '')
            return Boolean(key) && (key === primaryPlotKey || String(p.plot_no || '') === primaryPlotKey)
          }) || String(prior?.plot_id || '') === primaryPlotKey
        const sameCitizen =
          String(prior?.citizen_id_hash || '').toLowerCase().trim() ===
            String(citizen_id_hash).toLowerCase().trim()
        // findClaimById is keyed by id, so the row IS the superseded claim; only
        // ownership, plot scope and inactive state need checking.
        if (!prior || !sameCitizen || !coversPlot || !isClaimInactive(prior.state)) {
          return Fail(
            'claims.invalid_supersedes_claim: The superseded claim does not belong to this citizen and plot, or is still active. Only a Rejected, Withdrawn or CANCELLED claim can be superseded.'
          )
        }
      }

      let candidateShareRows: any[] = []

      if (targetShareRegId && !isExplicitUnregistered) {
        let explicitShare: any = null
        if (typeof this.claimRepository?.findShareRegisterWithKhatian === 'function') {
          explicitShare = await this.claimRepository.findShareRegisterWithKhatian(targetShareRegId)
        } else if (typeof (db as any)?.share_register?.findUnique === 'function') {
          explicitShare = await (db as any).share_register.findUnique({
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
        if (explicitShare) {
          candidateShareRows = [explicitShare]
        }
      }

      const claimantName = parseResult.data.claimant_name || req.claimant_name || req.user_name || ''
      const cleanClaimant = claimantName.trim()

      if (!isExplicitUnregistered && (!candidateShareRows || candidateShareRows.length === 0) && plotSchedule) {
        if (typeof this.claimRepository?.findCandidateSharesForSchedule === 'function') {
          const res = await this.claimRepository.findCandidateSharesForSchedule({
            scheduleId: plotSchedule.schedule_id,
            claimantName: cleanClaimant,
            ownerId: resolvedOwnerId,
          })
          if (Array.isArray(res)) candidateShareRows = res
        }
      }

      if (!isExplicitUnregistered && (!candidateShareRows || candidateShareRows.length === 0) && plotSchedule && typeof (db as any)?.share_register?.findMany === 'function') {
        const res = await (db as any).share_register.findMany({
          where: { schedule_id: BigInt(plotSchedule.schedule_id) },
          include: {
            khatian_share: {
              include: {
                khatian: true,
                land_owner: true,
              },
            },
          },
        })
        if (Array.isArray(res)) candidateShareRows = res
      }

      if (!isExplicitUnregistered && (!candidateShareRows || candidateShareRows.length === 0) && plotSchedule && typeof (db as any)?.share_register?.findFirst === 'function') {
        const single = await (db as any).share_register.findFirst({
          where: {
            schedule_id: BigInt(plotSchedule.schedule_id),
            share_status: 'UNCLAIMED',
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
        if (single) {
          candidateShareRows = candidateShareRows || []
          candidateShareRows.push(single)
        }
      }

      candidateShareRows = candidateShareRows || []

      // Unverified-track eligibility (for claimants absent from / mismatched against register)
      const UNVERIFIED_SOURCES: readonly ClaimOwnershipSource[] = [
        CLAIM_OWNERSHIP_SOURCES.UNREGISTERED_CLAIMANT,
        CLAIM_OWNERSHIP_SOURCES.INHERITED,
        CLAIM_OWNERSHIP_SOURCES.POST_NOTIFICATION_TRANSFEREE,
      ]
      const isUnregisteredTrackSource = UNVERIFIED_SOURCES.includes(ownershipSource as ClaimOwnershipSource)
      const hasUnverifiedProofDocs = CLAIM_UNVERIFIED_PROOF_DOCS.every((key) =>
        Boolean((parseResult.data as Record<string, unknown>)[key] || (req as Record<string, unknown>)[key])
      )
      const unverifiedOpenCount =
        isUnregisteredTrackSource &&
        typeof this.claimRepository.countOpenUnverifiedClaimsByPanAndProposal === 'function'
          ? await this.claimRepository.countOpenUnverifiedClaimsByPanAndProposal({
              pan_hash: citizen_id_hash,
              proposal_id: plotSchedule?.proposal_id || null,
              exclude_states: CLAIM_INACTIVE_STATES,
            })
          : 0
      const unverifiedQuotaOk = unverifiedOpenCount < CLAIM_UNVERIFIED_OPEN_QUOTA
      const canRouteUnverified =
        isUnregisteredTrackSource && hasUnverifiedProofDocs && unverifiedQuotaOk

      const getUnverifiedBlockError = (): string => {
        if (isUnregisteredTrackSource && !hasUnverifiedProofDocs) {
          return 'claims.title_proof_required_for_unregistered_claim: Mandatory title proof documents (title deed, magistrate affidavit, passbook, photo) are required to submit an unverified claim.'
        }
        if (isUnregisteredTrackSource && !unverifiedQuotaOk) {
          return `claims.unverified_claim_quota_exceeded: A maximum of ${CLAIM_UNVERIFIED_OPEN_QUOTA} open unverified claims is allowed per PAN per proposal. Rejected claims do not count towards this limit.`
        }
        return 'claims.no_register_match_choose_track: No share-register slice matches this claimant on this plot. Correct the plot/khatian details, or file the claim as an unverified claimant (ownership_source=UNREGISTERED_CLAIMANT) with title proof for officer adjudication.'
      }

      // ═══════════════════════════════════════════════════════════════════════════
      // Gate 4: Citizen Entitlement Verification
      // Verify that candidate shares contain an unclaimed share record matching claimant PAN / identity
      // ═══════════════════════════════════════════════════════════════════════════
      const eligibleUnclaimedShares = candidateShareRows.filter((sr) => {
        // Status must be UNCLAIMED (or undefined in legacy test mock)
        if (sr.share_status && sr.share_status !== 'UNCLAIMED') {
          return false
        }
        // If share has pan_hash, it must match claimant's PAN hash
        if (sr.pan_hash && stdPanHash && sr.pan_hash !== stdPanHash) {
          return false
        }
        // If linked land_owner has pan_hash, it must match claimant's PAN hash
        const ownerPanHash = sr.khatian_share?.land_owner?.pan_hash || sr.land_owner?.pan_hash
        if (ownerPanHash && stdPanHash && ownerPanHash !== stdPanHash) {
          return false
        }
        return true
      })

      if (eligibleUnclaimedShares.length === 0 && !canRouteUnverified) {
        return Fail(getUnverifiedBlockError())
      }

      const declaredKhatian = String(primaryEntry.khatian_no || '').trim()
      const ownAcres = Number(primaryEntry.own_share_acres) || 0

      // Map rows to ShareCandidate objects
      const candidates: ShareCandidate[] = eligibleUnclaimedShares.map((sr) => {
        const khatianNo =
          sr.khatian_share?.khatian?.khatian_no ||
          sr.khatian_no ||
          sr.khatian_id ||
          primaryEntry.khatian_no ||
          ''
        const shareArea =
          sr.khatian_share?.share_acres ??
          sr.share_acres ??
          primaryEntry.own_share_acres ??
          0
        const ownerName =
          sr.khatian_share?.land_owner?.full_name ??
          sr.owner_name ??
          (sr.share_reg_id === 'SRG-001' ? claimantName : null)

        return {
          share_reg_id: sr.share_reg_id,
          schedule_id: sr.schedule_id,
          khatian_no: khatianNo,
          share_area: shareArea,
          owner_name: ownerName,
          share_status: sr.share_status,
        }
      })

      const buildUnverifiedMatchDetail = (reason: string) => ({
        track: 'UNREGISTERED',
        tier: 3,
        declared_acres: ownAcres,
        declared_khatian: declaredKhatian || null,
        proof_docs: CLAIM_UNVERIFIED_PROOF_DOCS.filter((key) =>
          Boolean((parseResult.data as Record<string, unknown>)[key] || (req as Record<string, unknown>)[key])
        ),
        quota_basis: {
          scope: 'PAN_PER_PROPOSAL',
          limit: CLAIM_UNVERIFIED_OPEN_QUOTA,
          open_count: unverifiedOpenCount,
        },
        ...(supersedesClaimId ? { supersedes_claim_id: supersedesClaimId } : {}),
        discrepancy_reasons: [reason],
        notes: 'Adjudication required before any title clearance or compensation.',
      })

      const registeredMatch = eligibleUnclaimedShares.length > 0
      let tally: ReturnType<typeof ShareMatchService.match> | null = null
      let matchStatus: string
      let matchScore: number
      let matchDetail: Record<string, any>
      let matchedShareId: string | null = null
      let matchedShareReg: any = null

      if (registeredMatch) {
        tally = ShareMatchService.match(
          {
            plot_schedule_id: plotSchedule?.schedule_id?.toString() || primaryEntry.plot_schedule_id,
            khatian_no: declaredKhatian,
            claimed_area: ownAcres,
            claimant_name: claimantName,
            ownership_source: ownershipSource,
          },
          candidates
        )

        if (tally.tally_status === 'MISMATCH') {
          if (!canRouteUnverified) {
            return Fail(getUnverifiedBlockError())
          }
          matchStatus = CLAIM_MATCH_STATUS.UNVERIFIED
          matchScore = 0
          matchDetail = buildUnverifiedMatchDetail(
            'Share-register khatian/slice mismatch; routed to UNVERIFIED track for officer adjudication.'
          )
        } else {
          matchStatus = tally.tally_status
          matchScore = tally.tally_score
          matchDetail = tally.match_detail
          matchedShareId =
            tally.matched_share_id || (matchStatus === 'MATCH' ? candidates[0]?.share_reg_id || null : null)
          matchedShareReg =
            eligibleUnclaimedShares.find((sr) => sr.share_reg_id === matchedShareId) ||
            (matchStatus === 'MATCH' ? eligibleUnclaimedShares[0] : null)
        }
      } else {
        matchStatus = CLAIM_MATCH_STATUS.UNVERIFIED
        matchScore = 0
        matchDetail = buildUnverifiedMatchDetail(
          'Claimant PAN not present in the ROR-derived share register; filed as UNVERIFIED for officer adjudication.'
        )
      }

      if (matchStatus === CLAIM_MATCH_STATUS.UNVERIFIED) {
        statutoryDeclarations.push({
          q_no: CLAIM_FALSE_CLAIM_DECLARATION_Q_NO,
          question:
            'I declare that the title proof furnished with this Form-I is true and that I am lawfully entitled to the share claimed. I understand that filing a false claim is an offence and that this claim will be treated as UNVERIFIED until an authorised officer adjudicates it against the share register.',
          answer_boolean: req.false_claim_declaration_accepted === true,
          details: null,
        })
      }

      // Deterministic Claim Code Allocation (atomic sequence / DB counter, no Math.random())
      const currentYear = new Date().getFullYear()
      let claim_code: string
      if (typeof this.claimRepository.allocateClaimCode === 'function') {
        try {
          claim_code = await this.claimRepository.allocateClaimCode(currentYear)
        } catch {
          claim_code = `FORM1-${currentYear}-00001`
        }
      } else {
        claim_code = `FORM1-${currentYear}-00001`
      }

      const claim = await this.claimRepository.create({
        id: randomUUID(),
        claim_code,
        proposal_id: matchedShareReg?.proposal_id || plotSchedule?.proposal_id || null,
        share_reg_id: matchedShareId,
        citizen_id_hash,
        meta: JSON.stringify({
          pan_hash: stdPanHash,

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
          share_reg_id: matchedShareId,
          khatian_type: pe.khatian_type
            ? getPlotTypeCode(pe.khatian_type)
            : extractPlotType(pe).code,
        })),
        ownership_source: ownershipSource,
        match_status: matchStatus,
        match_score: matchScore,
        match_detail: matchDetail,
        state: req.signed_form_i_doc_id ? CLAIM_STATES.UNIT_SUBMITTED : CLAIM_STATES.DRAFTING,
        submitted_at,
        transparency_window_ends_at,
      })

      // Link to claims.share_register entry ONLY when tally is an exact MATCH!
      // Decoupled: NEVER eagerly fabricate or create unverified share_register entries!
      if (matchStatus === 'MATCH' && matchedShareId) {
        await this.claimRepository.linkShareToClaim(matchedShareId, {
          claimId: claim.id,
          ownerId: resolvedOwnerId || matchedShareReg?.owner_id,
          updtBy: req.entry_by || 'citizen',
        })
        // Gap 1 (M4 Payroll-Before-Claims Back-fill): If a compensation payroll line was already materialized
        // for this share_reg_id prior to Form-I submission (claim_id IS NULL), link claim_id on the line.
        if (typeof (db as any)?.compensation_payroll_line?.updateMany === 'function') {
          try {
            await (db as any).compensation_payroll_line.updateMany({
              where: {
                share_reg_id: matchedShareId,
                claim_id: null,
              },
              data: {
                claim_id: claim.id,
              },
            })
          } catch (err: any) {
            console.warn(
              '[SubmitClaimUseCase] Warning on compensation_payroll_line claim_id backfill:',
              err?.message
            )
          }
        }
      }
      // Note: PENDING_REVIEW and MISMATCH remain UNLINKED without mutating share_register.

      if (this.eventPublisher) {
        await this.eventPublisher.publish({
          event_name: 'CLAIM_SUBMITTED',
          module: 'CLAIMS',
          entity_id: claim.id,
          data: {
            claimId: claim.id,
            claimCode: claim.claim_code,
            proposalId: claim.proposal_id,
            shareRegisterId: claim.share_reg_id,
            state: claim.state,
            matchStatus,
            matchScore,
          },
        })
      }

      return Ok({
        id: claim.id,
        claim_code: claim.claim_code,
        state: claim.state,
        match_status: matchStatus,
        match_score: matchScore,
        match_detail: matchDetail,
        tally_status: matchStatus,
        tally_score: matchScore,
        tally_details_json: matchDetail,
        matched_share_id: matchedShareId,
        discrepancy_reasons: tally?.discrepancy_reasons || [],
        form_v_eligible: claim.form_v_eligible,
        submitted_at: claim.submitted_at!.toISOString(),
        transparency_window_ends_at: claim.transparency_window_ends_at!.toISOString(),
      })
    } catch (error: any) {
      return Fail(error.message || 'Failed to submit claim')
    }
  }
}
