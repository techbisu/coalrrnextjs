import type { CitizenAuthUser } from '@/lib/citizen-auth'
import type { ICitizenRepository } from '@/domain/repositories/ICitizenRepository'
import { isClaimPublicNoticePublished } from '@/shared/utils/claim.utils'
import { normalizePoolApplications } from '@/shared/utils/employment.utils'
import { employmentConfig } from '@/core/config/employment.config'
import { formatPlotHumanReadable } from '@/shared/utils/plot.utils'

export type CitizenPersona = 'DUAL' | 'PURE_NOMINEE' | 'PURE_LANDOWNER' | 'PAF_MEMBER' | 'UNLINKED'

export interface SafeCitizenProfileDTO {
  id: string
  name: string
  full_name: string
  pan_hash: string
  pan_last4: string
  pan_number_masked: string
  father_husband_name?: string | null
  gender?: string | null
  date_of_birth?: string | null
  kyc_status: string
  status: string
  owner_id: string | null
}

export interface CitizenCapabilitiesClaimPlotDTO {
  id: string
  plot_no: string | null
  khatian_no: string | null
  own_share_acres: number
  total_ror_area: number
  opted_monetary: boolean
  title_approval_status: string
}

export interface CitizenCapabilitiesClaimDTO {
  id: string
  claim_code: string
  claimant_name: string
  father_husband_name: string
  pan_number_masked: string
  photo_doc_id: string | null
  gender: string | null
  status: string
  state: string
  submitted_at: string | null
  transparency_window_ends_at: string | null
  daysRemaining: number | null
  signed_form_i_doc_id: string | null
  form_v_eligible: boolean | null
  ecl_approval_status: string | null
  bank_name: string | null
  bank_branch: string | null
  account_number_mask: string | null
  bank_account_number_mask: string | null
  bank_ifsc: string | null
  plots: CitizenCapabilitiesClaimPlotDTO[]
  plot_count: number
  own_share_acres: number
  entry_ts: string
}

export interface CitizenCapabilitiesDTO {
  land_owner_id: string | null
  kyc_status: string
  claims: CitizenCapabilitiesClaimDTO[]
  share_register_entries: Array<{
    share_reg_id: string
    schedule_id: string | null
    plot_id: string | null
    share_status: string
    acq_mode_id: unknown
  }>
  paf_families: any[]
  nominee_pools: any[]
  employment_applications: any[]
  already_employed: boolean
  persona: CitizenPersona
  is_landowner_paf: boolean
  is_paf_member: boolean
  is_nominee: boolean
  is_both: boolean
}

export interface CitizenCapabilitiesResult {
  citizen: SafeCitizenProfileDTO
  capabilities: CitizenCapabilitiesDTO
}

export interface IClaimReader {
  findByCitizen(criteria: {
    pan_hash?: string | null
    pan_hashes?: string[]
    citizen_id?: string | null
    owner_id?: string | null
  }): Promise<any[]>
}

export interface IShareRegisterReader {
  findByOwnerId(ownerId: string): Promise<any[]>
}

export interface IPafReader {
  findByCitizen(panHash: string, ownerId: string | null): Promise<any[]>
}

const MS_PER_DAY = 86_400_000
const TRANSPARENCY_WINDOW_DAYS = 21

export class CitizenCapabilitiesService {
  constructor(
    private readonly citizenRepository: ICitizenRepository,
    private readonly claimRepository: IClaimReader,
    private readonly shareRegisterRepository: IShareRegisterReader,
    private readonly pafRepository: IPafReader
  ) {}

  async getCapabilities(citizen: CitizenAuthUser): Promise<CitizenCapabilitiesResult> {
    const pan_hash = citizen.pan_hash

    // Use Promise.allSettled so a single slow/failed data fetcher doesn't
    // crash the entire citizen dashboard page. Each fetcher falls back to
    // its default empty value when it errors out.
    const settled = await Promise.allSettled([
      this.claimRepository.findByCitizen({
        pan_hash: citizen.pan_hash,
        citizen_id: citizen.id,
      }),
      citizen.owner_id
        ? this.shareRegisterRepository.findByOwnerId(citizen.owner_id)
        : Promise.resolve([]),
      // Only expose PAF family data to the actual PAF head or landowner, never to a pure nominee
      this.pafRepository.findByCitizen(citizen.pan_hash, null),
      this.citizenRepository.findNomineePoolsForCitizen
        ? this.citizenRepository.findNomineePoolsForCitizen({
            panHash: pan_hash,
            ownerId: citizen.owner_id,
          })
        : Promise.resolve([]),
      this.citizenRepository.findEmploymentApplicationsByPanHash
        ? this.citizenRepository.findEmploymentApplicationsByPanHash(pan_hash)
        : Promise.resolve([]),
    ])

    const toData = <T>(r: PromiseSettledResult<T>, fallback: T): T =>
      r.status === 'fulfilled' ? r.value : fallback

    const claims = toData(settled[0], [])
    const shareEntries = toData(settled[1], [])
    const pafFamilies = toData(settled[2], [])
    const rawNomineePools = toData(settled[3], [])
    const rawApplications = toData(settled[4], [])

    const poolIds = rawNomineePools.map((p) => p.pool_id).filter(Boolean)
    const contribIds = rawNomineePools
      .flatMap((p) => (Array.isArray(p.nominee_pool_contribution) ? p.nominee_pool_contribution : []))
      .map((c: any) => c.id)
      .filter(Boolean)

    const [signedAttachments, signedContribAttachments] = await Promise.all([
      poolIds.length > 0 && this.citizenRepository.findSignedFormAAttachmentsByPoolIds
        ? this.citizenRepository.findSignedFormAAttachmentsByPoolIds(poolIds)
        : Promise.resolve([]),
      contribIds.length > 0 && this.citizenRepository.findSignedFormAAttachmentsByContributionIds
        ? this.citizenRepository.findSignedFormAAttachmentsByContributionIds(contribIds)
        : Promise.resolve([]),
    ])

    const isNonDraftFile = (fileId?: string | null) =>
      Boolean(fileId) && !String(fileId).toUpperCase().includes('GENERATED_FORM_A_DRAFT')

    const signedAttachmentMap = new Map(
      signedAttachments.filter((a) => isNonDraftFile(a.file_id)).map((a) => [a.entity_id, a.file_id])
    )
    const signedContribAttachmentMap = new Map(
      signedContribAttachments.filter((a) => isNonDraftFile(a.file_id)).map((a) => [a.entity_id, a.file_id])
    )

    const nominee_pools = rawNomineePools.map((p) => {
      const isCandidate = p.nominee_pan_hash.toLowerCase().trim() === pan_hash.toLowerCase().trim()
      const isGrantor = citizen.owner_id ? p.owner_id === citizen.owner_id : false
      const apps = normalizePoolApplications(p.application)
      const rawContributions = Array.isArray(p.nominee_pool_contribution) ? p.nominee_pool_contribution : []
      const activeRawContributions = rawContributions.filter(
        (c: any) => !c.status || c.status === employmentConfig.contributionStatuses.ACTIVE
      )
      const activeContribCount = activeRawContributions.length
      const poolSignedDocId = signedAttachmentMap.get(p.pool_id) || null

      const contributions = rawContributions.map((c: any) => {
        const isActiveContrib = !c.status || c.status === employmentConfig.contributionStatuses.ACTIVE
        const ks = c.share_register?.khatian_share
        const lp = ks?.khatian_plot?.land_plot
        const contribSignedDocId =
          signedContribAttachmentMap.get(c.id) ||
          (isActiveContrib && activeContribCount <= 1 ? poolSignedDocId : null)

        const landownerName =
          c.landowner_name ||
          c.land_owner?.full_name ||
          ks?.land_owner?.full_name ||
          (activeContribCount <= 1 ? p.land_owner?.full_name : null) ||
          null

        const plotNo =
          c.plot_no ||
          c.share_register?.plot_no ||
          (lp
            ? formatPlotHumanReadable({
                plotTy: lp.plot_ty,
                plotNumber: lp.plot_number,
                bataNo: lp.bata_no,
                mouzaLgd: lp.mouza_lgd,
              })
            : null) ||
          null

        const khatianNo = c.khatian_no || c.share_register?.khatian_no || ks?.khatian?.khatian_no || null
        const mouza = c.mouza || c.share_register?.mouza || null

        return {
          id: c.id,
          share_acres: Number(c.share_acres ?? 0),
          status: c.status,
          share_reg_id: c.share_reg_id,
          owner_id: c.owner_id,
          form_i_claim_id: c.form_i_claim_id,
          signed_form_a_doc_id: contribSignedDocId,
          landowner_name: landownerName,
          plot_no: plotNo,
          khatian_no: khatianNo,
          mouza,
        }
      })

      const activeMappedContribs = contributions.filter(
        (c: any) => !c.status || c.status === employmentConfig.contributionStatuses.ACTIVE
      )
      const active_contribution_count = activeMappedContribs.length
      const signed_form_a_count = activeMappedContribs.filter((c: any) => Boolean(c.signed_form_a_doc_id)).length
      const all_form_a_uploaded =
        active_contribution_count > 0 && signed_form_a_count === active_contribution_count

      return {
        id: p.pool_id,
        pool_id: p.pool_id,
        nominee_name: p.nominee_name,
        nominee_pan_hash: p.nominee_pan_hash,
        nominee_pan_last4: p.nominee_pan_last4,
        proj_cd: p.proj_cd,
        project_name: p.project?.projNm || p.proj_cd,
        pooled_acreage: Number(p.pooled_acreage ?? 0),
        status: p.status,
        threshold_met: p.threshold_met,
        apply_button_unlocked: p.apply_button_unlocked,
        relationship_with_landloser: p.relationship_with_landloser || 'Nominee',
        owner_id: p.owner_id,
        landowner_name: p.land_owner?.full_name || 'Landowner / PAF Head',
        signed_form_a_doc_id:
          poolSignedDocId || (all_form_a_uploaded ? activeMappedContribs[0]?.signed_form_a_doc_id || null : null),
        all_form_a_uploaded,
        signed_form_a_count,
        active_contribution_count,
        role_in_pool: isCandidate ? 'NOMINEE' : isGrantor ? 'LANDOWNER' : 'CONTRIBUTOR',
        has_application: apps.length > 0,
        contributions,
        applications: apps.map((a: any) => ({
          application_id: a.application_id,
          application_code: a.application_code,
          state: a.state,
          job_serial_code: a.job_serial_code,
          job_serial_no: a.job_serial_no,
        })),
      }
    })

    const employment_applications = rawApplications.map((a) => ({
      application_id: a.application_id,
      application_code: a.application_code,
      proj_cd: a.proj_cd,
      project_name: a.project?.projNm || a.proj_cd,
      pool_id: a.pool_id,
      nominee_pan_hash: a.nominee_pan_hash,
      nominee_name: a.nominee_name,
      nominee_gender: a.nominee_gender,
      nominee_category: a.nominee_category,
      nominee_dob: a.nominee_dob ? a.nominee_dob.toISOString().split('T')[0] : null,
      nominee_education: a.nominee_education,
      nominee_address: a.nominee_address,
      nominee_phone: a.nominee_phone,
      state: a.state,
      form_v_data: a.form_v_data,
      form_vi_data: a.form_vi_data,
      form_c_data: a.form_c_data,
      screening_data: a.screening_data,
      female_counselling_data: a.female_counselling_data,
      publication_data: a.publication_data,
      appointment_data: a.appointment_data,
      job_serial_no: a.job_serial_no,
      job_serial_code: a.job_serial_code,
      quota_total_at_appointment: a.quota_total_at_appointment,
      pooled_acreage: Number(a.nominee_pool?.pooled_acreage ?? 0),
      landowner_name: a.nominee_pool?.land_owner?.full_name || 'Landowner / PAF Head',
      relationship_with_landloser: a.nominee_pool?.relationship_with_landloser || 'Nominee',
      entry_ts: a.entry_ts ? Number(a.entry_ts) : null,
      updt_ts: a.updt_ts ? Number(a.updt_ts) : null,
    }))

    // Compute Persona Flags
    const normalizedPanHash = pan_hash.toLowerCase().trim()
    const is_head_of_paf = pafFamilies.some(
      (pf: any) =>
        (pf.pan_hash && pf.pan_hash.toLowerCase().trim() === normalizedPanHash) ||
        (citizen.owner_id && pf.owner_id === citizen.owner_id)
    )

    const is_landowner_paf = claims.length > 0 || shareEntries.length > 0 || is_head_of_paf

    const is_paf_member = pafFamilies.some((pf: any) =>
      (pf.members || pf.paf_family_member || []).some(
        (m: any) => m.pan_hash && m.pan_hash.toLowerCase().trim() === normalizedPanHash
      )
    )

    const candidatePools = nominee_pools.filter(
      (p) => p.nominee_pan_hash.toLowerCase().trim() === normalizedPanHash
    )
    const is_nominee = candidatePools.length > 0 || employment_applications.length > 0

    const is_both = is_landowner_paf && is_nominee

    let persona: CitizenPersona = 'UNLINKED'
    if (is_both) {
      persona = 'DUAL'
    } else if (is_nominee) {
      persona = 'PURE_NOMINEE'
    } else if (is_landowner_paf) {
      persona = 'PURE_LANDOWNER'
    } else if (is_paf_member) {
      persona = 'PAF_MEMBER'
    }

    const already_employed = employment_applications.some((a) => a.state === 'APPOINTED')
    const nowMs = Date.now()

    const mappedClaims: CitizenCapabilitiesClaimDTO[] = claims.map((c: any) => {
      const submittedAt = c.submitted_at
        ? new Date(c.submitted_at)
        : c.entry_ts
        ? new Date(c.entry_ts)
        : null
      const isNoticePublished = isClaimPublicNoticePublished(c.state)
      const twEndsDate = isNoticePublished && c.transparency_window_ends_at
        ? new Date(c.transparency_window_ends_at)
        : null
      const twEnds = twEndsDate ? twEndsDate.getTime() : null
      const daysRemaining = twEnds ? Math.ceil((twEnds - nowMs) / MS_PER_DAY) : null

      const rawAcct = c.bank_account_number || ''
      const acctLast4 = rawAcct ? rawAcct.slice(-4) : ''
      const rawPlots = Array.isArray(c.form_i_claim_plot) ? c.form_i_claim_plot : []
      const mappedPlots: CitizenCapabilitiesClaimPlotDTO[] = rawPlots.map((p: any) => ({
        id: p.id,
        plot_no: p.plot_no ?? null,
        khatian_no: p.khatian_no ?? null,
        own_share_acres: p.own_share_acres != null ? Number(p.own_share_acres) : 0,
        total_ror_area: p.total_ror_area != null ? Number(p.total_ror_area) : 0,
        opted_monetary: Boolean(p.opted_monetary_in_lieu ?? p.opted_monetary_in_lieu_of_employment),
        title_approval_status: p.title_approval_status || '',
      }))
      const ownShareAcres = mappedPlots.reduce((acc, p) => acc + Number(p.own_share_acres || 0), 0)

      return {
        id: c.id,
        claim_code: c.claim_code,
        claimant_name: citizen.full_name || 'Citizen',
        father_husband_name: c.father_husband_name || citizen.father_husband_name || '',
        pan_number_masked: citizen.pan_last4 ? `•••• ${citizen.pan_last4}` : '',
        photo_doc_id: c.photo_doc_id || null,
        gender: c.gender || citizen.gender || null,
        status: c.state,
        state: c.state,
        submitted_at: submittedAt ? submittedAt.toISOString() : null,
        transparency_window_ends_at: twEndsDate ? twEndsDate.toISOString() : null,
        daysRemaining,
        signed_form_i_doc_id: c.signed_form_i_doc_id || null,
        form_v_eligible: c.form_v_eligible ?? null,
        ecl_approval_status: c.ecl_approval_status ?? null,
        bank_name: c.bank_name || null,
        bank_branch: c.bank_branch || null,
        account_number_mask: acctLast4 ? `•••• ${acctLast4}` : null,
        bank_account_number_mask: acctLast4 ? `•••• ${acctLast4}` : null,
        bank_ifsc: c.bank_ifsc || null,
        plots: mappedPlots,
        plot_count: mappedPlots.length || 1,
        own_share_acres: ownShareAcres,
        entry_ts: submittedAt
          ? submittedAt.toISOString()
          : c.entry_ts
          ? new Date(c.entry_ts).toISOString()
          : new Date().toISOString(),
      }
    })

    const capabilities: CitizenCapabilitiesDTO = {
      land_owner_id: citizen.owner_id,
      kyc_status: citizen.kyc_status,
      claims: mappedClaims,
      share_register_entries: shareEntries.map((s: any) => ({
        share_reg_id: s.share_reg_id,
        schedule_id: s.schedule_id ?? null,
        plot_id: s.plot_id ?? null,
        share_status: s.share_status,
        acq_mode_id: s.acq_mode_id ?? null,
      })),
      paf_families: pafFamilies.map((pf: any) => ({
        paf_id: pf.paf_id,
        family_head_name: pf.family_head_name,
        category: pf.category,
        census_state: pf.census_state,
        proj_cd: pf.proj_cd,
        proposal_id: pf.proposal_id,
        pan_hash: pf.pan_hash || null,
        members: (pf.members || pf.paf_family_member || []).map((m: any) => ({
          member_id: m.member_id,
          member_name: m.member_name,
          relation: m.relation,
          age: m.age,
          gender: m.gender,
          aadhaar_last4: m.aadhaar_last4,
          pan_last4: m.pan_last4,
          pan_hash: m.pan_hash || null,
          is_dependent: m.is_dependent,
        })),
        card: pf.card || pf.paf_card?.[0] || null,
        assets: (pf.assets || pf.paf_asset || []).map((a: any) => ({
          asset_id: a.asset_id,
          asset_class: a.asset_class,
          asset_type: a.asset_type,
          description: a.description,
          quantity: a.quantity ? Number(a.quantity) : null,
          unit: a.unit,
          dimensions: a.dimensions,
        })),
      })),
      nominee_pools,
      employment_applications,
      already_employed,
      persona,
      is_landowner_paf,
      is_paf_member,
      is_nominee,
      is_both,
    }

    const safeCitizen: SafeCitizenProfileDTO = {
      id: citizen.id,
      name: citizen.name || citizen.full_name,
      full_name: citizen.full_name,
      pan_hash: citizen.pan_hash,
      pan_last4: citizen.pan_last4,
      pan_number_masked: citizen.pan_last4 ? `•••• ${citizen.pan_last4}` : '',
      father_husband_name: citizen.father_husband_name ?? null,
      gender: citizen.gender ?? null,
      date_of_birth: citizen.date_of_birth ?? null,
      kyc_status: citizen.kyc_status,
      status: citizen.status,
      owner_id: citizen.owner_id,
    }

    return { citizen: safeCitizen, capabilities }
  }
}
