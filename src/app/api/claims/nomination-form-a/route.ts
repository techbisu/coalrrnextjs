// GET /api/claims/nomination-form-a — List claims eligible for Statutory Nomination Form-A (Possession complete + NO monetary cash opted)
// POST /api/claims/nomination-form-a — Submit / save Nomination Form-A nomination
// PATCH /api/claims/nomination-form-a — Attach physically signed Form-A document instance
import { NextRequest } from 'next/server'
import { ok, badRequest, serverError, readJson } from '../../_lib'
import { db } from '@/lib/db'
import { getClaimsUseCase } from '@/infrastructure/di/Container'
import { nomineeClaimSchema } from '@/shared/schemas/nominee-claim.schema'
import { randomUUID, createHash } from 'crypto'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { hasRole, isPrivileged } from '@/core/authorization/utils/auth-user-guards'
import { getDisplayPlotNo } from '@/shared/utils/plot.utils'
import { CHECKABLE_ENTITY_TYPES } from '@/core/config/module-codes.config'
import { IdentityCryptoService } from '@/core/security/IdentityCryptoService'

export async function GET() {
  try {
    const auth = await authorizeApi(['claim.view', 'dashboard.view', 'project.view', '*'])
    if (!auth.success) return auth.response
    const user = auth.user

    const claimsResult = await getClaimsUseCase.execute()
    if (!claimsResult.isSuccess) {
      return serverError('Failed to load claims', claimsResult.error)
    }

    let allClaims = claimsResult.value || []

    // Privacy Scoping: If logged-in user is a Citizen (tenant_id === 'public'), return ONLY their own submitted claims!
    if (user && (user.tenant_id === 'public' || hasRole(user, 'citizen')) && !(isPrivileged(user) || hasRole(user, 'admin'))) {
      const citizenUser = user as any
      const userEmail = (user.email || '').toLowerCase().trim()
      const userName = (user.name || '').toLowerCase().trim()
      const userId = (user.id || '').toLowerCase().trim()
      let userPanHash = (citizenUser.pan_hash || citizenUser.aadhaar_hash || '').toLowerCase().trim()

      let userPlainPan = (citizenUser.pan_number || '').trim().toUpperCase()
      let ownerId = (citizenUser.owner_id || '').toLowerCase().trim()

      try {
        const acc = await db.account.findUnique({
          where: { id: user.id },
          select: { id: true, owner_id: true, pan_hash: true, pan_number_enc: true },
        })
        if (acc) {
          if (acc.owner_id) ownerId = acc.owner_id.toLowerCase().trim()
          if (acc.pan_number_enc && !userPlainPan) {
            const { IdentityCryptoService } = await import('@/core/security/IdentityCryptoService')
            userPlainPan = IdentityCryptoService.decrypt(acc.pan_number_enc) || ''
          }
        }
      } catch {
        // fallback
      }

      if (userPlainPan) {
        const { IdentityCryptoService } = await import('@/core/security/IdentityCryptoService')
        const canonicalPanHash = IdentityCryptoService.hashPAN(userPlainPan)?.toLowerCase()
        if (canonicalPanHash) userPanHash = canonicalPanHash
      }

      const allowedHashes = new Set<string>()
      if (userPanHash) allowedHashes.add(userPanHash)

      if (userPlainPan) allowedHashes.add(userPlainPan.toLowerCase())

      allClaims = allClaims.filter((c: any) => {
        const cHash = (c.citizen_id_hash || '').toLowerCase().trim()
        const cEntryBy = (c.entry_by || '').toLowerCase().trim()
        const cCitizenId = (c.citizen_id || '').toLowerCase().trim()
        const cOwnerId = (c.owner_id || '').toLowerCase().trim()

        // 1. Matches PAN hash directly (legacy or std)
        if (cHash && allowedHashes.has(cHash)) return true

        // 2. Matches via meta JSON
        if (c.meta && typeof c.meta === 'string') {
          for (const h of allowedHashes) {
            if (c.meta.toLowerCase().includes(h)) return true
          }
        }

        // 3. Matches citizen account ID or entry_by
        if (userId && (cCitizenId === userId || cEntryBy === userId)) return true

        // 4. Matches owner_id
        if (ownerId && cOwnerId === ownerId) return true

        return false
      })
    }

    // Fetch all Form 3 (FORM_III) generated document instances
    const form3Instances = await db.document_instance.findMany({
      where: { template_code: 'FORM_III' },
      select: { application_id: true },
    })
    const form3ClaimIdsSet = new Set<string>()
    for (const inst of form3Instances) {
      if (inst.application_id) {
        inst.application_id.split(',').map((s) => s.trim()).filter(Boolean).forEach((id) => form3ClaimIdsSet.add(id))
      }
    }

    // Fetch existing nominee pool contributions from DB
    const contributions = await db.employment_nominee_pool_contribution.findMany({
      include: {
        nominee_pool: true,
      },
    })
    const contributionMap = new Map(
      contributions.map((c) => [c.form_i_claim_id, c])
    )

    // Filter rule:
    // 1. Logged-in user matching (for citizen login)
    // 2. Approved from Form 1 (state === 'APPROVED' || ecl_approval_status === 'APPROVED')
    // 3. Form-III (Form 3) document generated in DB
    // 4. Monetary Cash in Lieu NOT opted for plot
    const eligibleClaims = allClaims
      .filter((c: any) => {
        const isApproved = c.state === 'APPROVED' || c.ecl_approval_status === 'APPROVED' || c.is_approved === true
        const hasForm3 = form3ClaimIdsSet.has(c.id) || form3ClaimIdsSet.has(c.claim_code)

        const rawPlots = Array.isArray(c.plots) && c.plots.length > 0 ? c.plots : (Array.isArray(c.form_i_claim_plot) && c.form_i_claim_plot.length > 0 ? c.form_i_claim_plot : [])
        const unoptedPlots = rawPlots.filter((p: any) => (p.opted_monetary_in_lieu ?? p.opted_monetary_in_lieu_of_employment) !== true && String(p.opted_monetary_in_lieu ?? p.opted_monetary_in_lieu_of_employment).toLowerCase() !== 'true')

        return isApproved && hasForm3 && unoptedPlots.length > 0
      })
      .map((c: any) => {
        const rawPlots = Array.isArray(c.plots) && c.plots.length > 0 ? c.plots : (Array.isArray(c.form_i_claim_plot) && c.form_i_claim_plot.length > 0 ? c.form_i_claim_plot : [])
        const unoptedPlots = rawPlots.filter((p: any) => (p.opted_monetary_in_lieu ?? p.opted_monetary_in_lieu_of_employment) !== true && String(p.opted_monetary_in_lieu ?? p.opted_monetary_in_lieu_of_employment).toLowerCase() !== 'true')

        const unoptedShareAcres = unoptedPlots.reduce((sum: number, p: any) => sum + (Number(p.own_share_acres || p.share_acres) || 0), 0)
        const plotNumbersStr = unoptedPlots.map((p: any) => p.display_plot_no || p.plot_no || p.plot_number).filter(Boolean).join(', ')

        const contrib = contributionMap.get(c.id)
        return {
          ...c,
          own_share_acres: unoptedShareAcres > 0 ? unoptedShareAcres : c.own_share_acres,
          plot_number: plotNumbersStr || c.plot_number,
          plots: unoptedPlots,
          form_i_claim_plot: unoptedPlots,
          nominee_info: contrib
            ? {
              id: contrib.id,
              pool_id: contrib.pool_id,
              nominee_name: contrib.nominee_pool.nominee_name,
              pooled_acreage: Number(contrib.nominee_pool.pooled_acreage ?? 0),
              apply_button_unlocked: contrib.nominee_pool.apply_button_unlocked,
              share_acres: Number(contrib.share_acres ?? 0),
              status: 'NOMINATED',
            }
            : null,
        }
      })

    // Flatten to individual plots
    const eligiblePlots: any[] = []
    for (const c of eligibleClaims) {
      const rawPlots = Array.isArray(c.plots) && c.plots.length > 0 ? c.plots : (Array.isArray(c.form_i_claim_plot) && c.form_i_claim_plot.length > 0 ? c.form_i_claim_plot : [])
      const unoptedPlots = rawPlots.filter((p: any) => (p.opted_monetary_in_lieu ?? p.opted_monetary_in_lieu_of_employment) !== true && String(p.opted_monetary_in_lieu ?? p.opted_monetary_in_lieu_of_employment).toLowerCase() !== 'true')

      for (const p of unoptedPlots) {
        eligiblePlots.push({
          plot_id: p.id,
          claim_id: c.id,
          claim_code: c.claim_code,
          claimant_name: c.claimant_name,
          father_husband_name: c.father_husband_name,
          plot_number: p.display_plot_no || p.plot_no || p.plot_number || c.plot_number,
          mouza: p.mouza || c.mouza || 'MADHAIPUR',
          khatian_no: p.khatian_no || c.khatian_no || 'N/A',
          own_share_acres: Number(p.own_share_acres || p.share_acres || 0) || Number(c.own_share_acres || 0),
          can_handover_possession: c.can_handover_possession !== false,
          opted_monetary_in_lieu_of_employment: false,
          form3_generated: true,
          nominee_info: c.nominee_info,
        })
      }
    }

    // Fetch all submitted nomination pools for the Submitted Form-A list view
    const submittedPools = await db.employment_nominee_pool.findMany({
      include: {
        nominee_pool_contribution: {
          include: {
            share_register: true,
          },
        },
        application: true,
      },
      orderBy: { updt_ts: 'desc' },
    })

    const poolIds = submittedPools.map((p) => p.pool_id)
    const signedAttachments = poolIds.length > 0
      ? await db.file_attachment.findMany({
          where: {
            entity_type: { in: [CHECKABLE_ENTITY_TYPES.NOMINEE_POOL, 'NOMINEE_POOL'] },
            entity_id: { in: poolIds },
          },
        })
      : []
    const signedDocMap = new Map(signedAttachments.map((a) => [a.entity_id, a.file_id]))

    // Batched claim lookup (contribution.form_i_claim_id ?? share_register.claim_id).
    const ndAllContribs = submittedPools.flatMap((p) => p.nominee_pool_contribution ?? [])
    const ndClaimIds = [...new Set(ndAllContribs.map((c) => c.form_i_claim_id ?? c.share_register?.claim_id).filter(Boolean))] as string[]
    const ndClaimRows = ndClaimIds.length
      ? await db.form_i_claim.findMany({
        where: { id: { in: ndClaimIds } },
        select: { id: true, claim_code: true, citizen_id_hash: true, claimant_name: true, form_i_claim_plot: true },
      })
      : []
    const ndClaimMap = new Map(ndClaimRows.map((c) => [c.id, c]))

    const owners = await db.land_owner.findMany()
    const ownerMap = new Map(owners.map((o: any) => [o.pan_hash, o]))

    const submittedNominations = submittedPools.map((pool) => {
      const contributions = (pool.nominee_pool_contribution ?? []).map((c: any) => ({
        ...c,
        form_i_claim: ndClaimMap.get(c.form_i_claim_id ?? c.share_register?.claim_id ?? '') ?? null,
      }))
      const claims = contributions.map((c) => c.form_i_claim).filter(Boolean)
      const allPlots = claims.flatMap((c: any) => c?.form_i_claim_plot || [])

      const claimantNames = Array.from(new Set(claims.map((c: any) => {
        const o: any = ownerMap.get(c.citizen_id_hash)
        return o?.full_name || c.claimant_name
      }).filter(Boolean))).join(', ') || 'N/A'
      const claimCodes = Array.from(new Set(claims.map((c) => c?.claim_code).filter(Boolean))).join(', ') || 'N/A'
      const plotNumbers = Array.from(new Set(allPlots.map((p: any) => getDisplayPlotNo(p.plot_no)).filter(Boolean))).join(', ') || 'N/A'

      return {
        id: pool.pool_id,
        nominee_name: pool.nominee_name,
        relationship_with_landloser: pool.relationship_with_landloser || 'Son',
        signed_form_a_doc_id: signedDocMap.get(pool.pool_id) || (pool as any).signed_form_a_doc_id || null,
        pooled_acreage: Number(pool.pooled_acreage ?? 0),
        apply_button_unlocked: pool.apply_button_unlocked,
        claimant_name: claimantNames,
        claim_code: claimCodes,
        plot_numbers: plotNumbers,
        entry_ts: pool.entry_ts,
        updt_ts: pool.updt_ts,
        has_application: Array.isArray(pool.application) && pool.application.length > 0,
        plots_count: allPlots.length,
      }
    })

    return ok({
      claims: eligibleClaims,
      plots: eligiblePlots,
      submitted_nominations: submittedNominations,
      total_eligible_count: eligiblePlots.length,
      nominated_count: eligiblePlots.filter((p: any) => p.nominee_info).length,
      pending_nomination_count: eligiblePlots.filter((p: any) => !p.nominee_info).length,
    })
  } catch (e: any) {
    return serverError('Failed to load nomination claims', e.message || String(e))
  }
}

export async function POST(req: NextRequest) {
  try {
    const auth = await authorizeApi(['pool.contribute', 'pool.create', 'employment.apply', '*'])
    if (!auth.success) return auth.response

    const body = await readJson<any>(req)
    const parseResult = nomineeClaimSchema.safeParse(body)
    if (!parseResult.success) {
      const msg = parseResult.error.issues[0]?.message || 'Validation error'
      return badRequest(msg)
    }

    const {
      claim_id,
      nominee_name,
      relationship_with_landloser,
      nominee_aadhaar_epic,
      date_of_birth,
      educational_qualification,
      nomination_share_percentage,
    } = parseResult.data

    // Fetch claim to verify existence and land share
    const claim = await db.form_i_claim.findUnique({
      where: { id: claim_id },
      include: { form_i_claim_plot: true },
    })

    if (!claim) {
      return badRequest('Form-I Claim not found')
    }

    // Calculate total available plot share area for this claim/selected plots
    const maxAvailablePlotShare = (claim.form_i_claim_plot || []).reduce(
      (sum, p) => sum + (Number(p.own_share_acres) || 0),
      0
    )

    const nominatedShareInput = Number(body.nominated_share_acres || body.total_nominated_share_acres || 0)

    // BACKEND VALIDATION: Nominee Share Area cannot be greater than Total Plot Share Area
    if (nominatedShareInput > 0 && maxAvailablePlotShare > 0 && nominatedShareInput > maxAvailablePlotShare) {
      return badRequest(
        `Nominee Share Area (${nominatedShareInput.toFixed(4)} Acres) cannot be greater than Total Plot Share Area (${maxAvailablePlotShare.toFixed(4)} Acres)`
      )
    }

    const totalShareAcres = nominatedShareInput > 0 ? nominatedShareInput : (maxAvailablePlotShare || 1.0)

    const cleanNomineeId = nominee_aadhaar_epic.trim().toUpperCase()
    const nomineeHash = IdentityCryptoService.hashPAN(cleanNomineeId)!



    // Upsert nominee pool
    let pool = await db.employment_nominee_pool.findFirst({
      where: { nominee_pan_hash: nomineeHash },
    })

    if (!pool) {
      pool = await db.employment_nominee_pool.create({
        data: {
          pool_id: randomUUID(),
          nominee_pan_hash: nomineeHash,
          proj_cd: (claim as any).proj_cd || 'DEFAULT',
          nominee_name,
          pooled_acreage: totalShareAcres as any,
          apply_button_unlocked: totalShareAcres >= 2.0,
          entry_by: 'PORTAL',
        },
      })
    } else {
      const newPooled = Number(pool.pooled_acreage) + totalShareAcres
      pool = await db.employment_nominee_pool.update({
        where: { pool_id: pool.pool_id },
        data: {
          pooled_acreage: newPooled as any,
          apply_button_unlocked: newPooled >= 2.0,
        },
      })
    }

    // Create contribution link
    const contrib = await db.employment_nominee_pool_contribution.upsert({
      where: {
        pool_id_share_reg_id: {
          pool_id: pool.pool_id,
          share_reg_id: claim.id,
        },
      },
      update: {
        share_acres: totalShareAcres as any,
      },
      create: {
        id: randomUUID(),
        pool_id: pool.pool_id,
        share_reg_id: claim.id,
        form_i_claim_id: claim.id,
        share_acres: totalShareAcres as any,
        nomination_source: 'PORTAL',
      },
    })

    return ok({
      success: true,
      message: `Nomination Form-A recorded successfully for ${nominee_name}`,
      contribution: contrib,
      pool,
    })
  } catch (e: any) {
    return serverError('Failed to record nomination', e.message || String(e))
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const auth = await authorizeApi(['pool.file.workspace.upload', 'pool.contribute', 'employment.apply', '*'])
    if (!auth.success) return auth.response

    const body = await readJson<{ pool_id: string; signed_form_a_doc_id: string }>(req)
    if (!body || !body.pool_id || !body.signed_form_a_doc_id) {
      return badRequest('pool_id and signed_form_a_doc_id are required')
    }

    const existing = await db.file_attachment.findFirst({
      where: {
        entity_type: { in: [CHECKABLE_ENTITY_TYPES.NOMINEE_POOL, 'NOMINEE_POOL'] },
        entity_id: body.pool_id,
      },
    })

    if (existing) {
      await db.file_attachment.update({
        where: { file_attachment_id: existing.file_attachment_id },
        data: {
          file_id: body.signed_form_a_doc_id,
          updt_ts: new Date(),
          updt_by: auth.user?.id || 'system',
        },
      })
    } else {
      await db.file_attachment.create({
        data: {
          file_attachment_id: randomUUID(),
          entity_type: CHECKABLE_ENTITY_TYPES.NOMINEE_POOL,
          entity_id: body.pool_id,
          file_id: body.signed_form_a_doc_id,
          entry_ts: new Date(),
          updt_ts: new Date(),
          entry_by: auth.user?.id || 'system',
        },
      })
    }

    return ok({ success: true, pool_id: body.pool_id, signed_form_a_doc_id: body.signed_form_a_doc_id })
  } catch (e: any) {
    return serverError('Failed to update signed Form-A document', e.message || String(e))
  }
}
