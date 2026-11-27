// GET /api/citizen/capabilities — what the logged-in citizen can do in the portal.
// Computes persona-adaptive metadata: DUAL, PURE_NOMINEE, PURE_LANDOWNER, PAF_MEMBER, UNLINKED.
import { ok, serverError } from '@/app/api/_lib'
import { db } from '@/lib/db'
import { getCurrentCitizen } from '@/lib/citizen-auth'
import { claimRepository, shareRegisterRepository, pafFamilyRepository, pafRepository } from '@/infrastructure/di/Container'
import { CHECKABLE_ENTITY_TYPES } from '@/core/config/module-codes.config'

export async function GET() {
  try {
    const citizen = await getCurrentCitizen()
    if (!citizen) return ok({ citizen: null, capabilities: null })

    const pan_hash = citizen.pan_hash
    const pafRepo = pafFamilyRepository || pafRepository

    const orPoolConditions: any[] = [{ nominee_pan_hash: pan_hash }]
    if (citizen.owner_id) {
      orPoolConditions.push({ owner_id: citizen.owner_id })
      orPoolConditions.push({ nominee_pool_contribution: { some: { owner_id: citizen.owner_id } } })
    }

    const [claims, shareEntries, pafFamilies, rawNomineePools, rawApplications] = await Promise.all([
      claimRepository.findByCitizen({
        pan_hash: citizen.pan_hash,
        citizen_id: citizen.id,
      }),
      citizen.owner_id
        ? shareRegisterRepository.findByOwnerId(citizen.owner_id)
        : Promise.resolve([]),
      // Only expose PAF family data to the actual PAF head or landowner, never to a pure nominee
      pafRepo.findByCitizen(citizen.pan_hash, null),
      db.employment_nominee_pool.findMany({
        where: {
          OR: orPoolConditions,
        },
        include: {
          project: { select: { projCd: true, projNm: true } },
          land_owner: { select: { full_name: true, pan_last4: true } },
          nominee_pool_contribution: {
            include: {
              share_register: true,
            },
          },
          application: true,
        },
        orderBy: { entry_ts: 'desc' },
      }),
      db.application.findMany({
        where: {
          nominee_pan_hash: pan_hash,
        },
        include: {
          project: { select: { projCd: true, projNm: true } },
          nominee_pool: {
            include: {
              land_owner: { select: { full_name: true, pan_last4: true } },
            },
          },
        },
        orderBy: { entry_ts: 'desc' },
      }),
    ])

    const claimIds = claims.map((c) => c.id).filter(Boolean)
    const photoMap = new Map<string, string>()
    if (claimIds.length > 0) {
      try {
        const photoFiles = await db.file_attachment.findMany({
          where: {
            entity_id: { in: claimIds },
            module: 'LAND_LOSER_PHOTO',
          },
          select: { entity_id: true, file_id: true },
        })
        photoFiles.forEach((pf) => {
          if (pf.entity_id && pf.file_id) photoMap.set(pf.entity_id, pf.file_id)
        })
      } catch {}
    }

    // Attach physically signed Form-A document instance IDs if uploaded
    const poolIds = rawNomineePools.map((p) => p.pool_id)
    const signedAttachments = poolIds.length > 0
      ? await db.file_attachment.findMany({
          where: {
            entity_type: { in: [CHECKABLE_ENTITY_TYPES.NOMINEE_POOL, 'NOMINEE_POOL'] },
            entity_id: { in: poolIds },
          },
          select: { entity_id: true, file_id: true },
        })
      : []
    const signedAttachmentMap = new Map(signedAttachments.map((a) => [a.entity_id, a.file_id]))

    const nominee_pools = rawNomineePools.map((p) => {
      const isCandidate = p.nominee_pan_hash.toLowerCase().trim() === pan_hash.toLowerCase().trim()
      const isGrantor = citizen.owner_id ? p.owner_id === citizen.owner_id : false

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
        signed_form_a_doc_id: signedAttachmentMap.get(p.pool_id) || null,
        role_in_pool: isCandidate ? 'NOMINEE' : (isGrantor ? 'LANDOWNER' : 'CONTRIBUTOR'),
        has_application: (p.application || []).length > 0,
        contributions: (p.nominee_pool_contribution || []).map((c) => ({
          id: c.id,
          share_acres: Number(c.share_acres ?? 0),
          status: c.status,
          share_reg_id: c.share_reg_id,
          owner_id: c.owner_id,
          form_i_claim_id: c.form_i_claim_id,
        })),
        applications: (p.application || []).map((a) => ({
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
    const is_head_of_paf = pafFamilies.some(
      (pf: any) =>
        (pf.pan_hash && pf.pan_hash.toLowerCase().trim() === pan_hash.toLowerCase().trim()) ||
        (citizen.owner_id && pf.owner_id === citizen.owner_id)
    )

    const is_landowner_paf = claims.length > 0 || shareEntries.length > 0 || is_head_of_paf

    const is_paf_member = pafFamilies.some((pf: any) =>
      (pf.members || pf.paf_family_member || []).some(
        (m: any) => m.pan_hash && m.pan_hash.toLowerCase().trim() === pan_hash.toLowerCase().trim()
      )
    )

    const candidatePools = nominee_pools.filter(
      (p) => p.nominee_pan_hash.toLowerCase().trim() === pan_hash.toLowerCase().trim()
    )
    const is_nominee = candidatePools.length > 0 || employment_applications.length > 0

    const is_both = is_landowner_paf && is_nominee

    type CitizenPersona = 'DUAL' | 'PURE_NOMINEE' | 'PURE_LANDOWNER' | 'PAF_MEMBER' | 'UNLINKED'
    let persona: CitizenPersona = 'UNLINKED'
    if (is_both) {
      persona = 'DUAL'
    } else if (is_nominee) {
      persona = 'PURE_NOMINEE'
    } else if (is_landowner_paf) {
      persona = 'PURE_LANDOWNER'
    } else if (is_paf_member) {
      persona = 'PAF_MEMBER'
    } else {
      persona = 'UNLINKED'
    }

    const already_employed = employment_applications.some((a) => a.state === 'APPOINTED')

    const capabilities = {
      land_owner_id: citizen.owner_id,
      kyc_status: citizen.kyc_status,
      claims: claims.map((c) => {
        const submittedAt = c.submitted_at ? new Date(c.submitted_at) : (c.entry_ts ? new Date(c.entry_ts) : null)
        const twEndsDate = c.transparency_window_ends_at
          ? new Date(c.transparency_window_ends_at)
          : (submittedAt ? new Date(submittedAt.getTime() + 21 * 86400000) : null)
        const twEnds = twEndsDate ? twEndsDate.getTime() : null
        const daysRemaining = twEnds ? Math.ceil((twEnds - Date.now()) / 86400000) : null

        const rawAcct = c.bank_account_number || ''
        const acctLast4 = rawAcct ? rawAcct.slice(-4) : ''

        return {
          id: c.id,
          claim_code: c.claim_code,
          claimant_name: citizen.full_name || 'Citizen',
          father_husband_name: c.father_husband_name || citizen.father_husband_name || '',
          pan_number_masked: citizen.pan_last4 ? `•••• ${citizen.pan_last4}` : '',
          photo_doc_id: c.photo_doc_id || photoMap.get(c.id) || null,
          gender: c.gender || citizen.gender || null,
          status: c.state,
          state: c.state,
          submitted_at: c.submitted_at,
          transparency_window_ends_at: twEndsDate ? twEndsDate.toISOString() : null,
          daysRemaining,
          signed_form_i_doc_id: (c as any).signed_form_i_doc_id || null,
          form_v_eligible: (c as any).form_v_eligible ?? null,
          ecl_approval_status: (c as any).ecl_approval_status ?? null,
          bank_name: c.bank_name || null,
          bank_branch: c.bank_branch || null,
          account_number_mask: acctLast4 ? `•••• ${acctLast4}` : null,
          bank_account_number_mask: acctLast4 ? `•••• ${acctLast4}` : null,
          bank_ifsc: c.bank_ifsc || null,
          plots: c.form_i_claim_plot.map((p) => ({
            id: p.id,
            plot_no: p.plot_no,
            khatian_no: p.khatian_no,
            own_share_acres: p.own_share_acres,
            total_ror_area: p.total_ror_area,
            opted_monetary: p.opted_monetary_in_lieu,
            title_approval_status: p.title_approval_status,
          })),
        }
      }),
      share_register_entries: shareEntries.map((s) => ({
        share_reg_id: s.share_reg_id,
        schedule_id: s.schedule_id,
        plot_id: s.plot_id,
        share_status: s.share_status,
        acq_mode_id: s.acq_mode_id,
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

    const safeCitizen = {
      ...citizen,
      pan_number: undefined,
      pan_number_masked: citizen.pan_last4 ? `•••• ${citizen.pan_last4}` : '',
    }

    return ok({ citizen: safeCitizen, capabilities })
  } catch (e) {
    return serverError('Failed to load capabilities', e instanceof Error ? e.message : String(e))
  }
}
