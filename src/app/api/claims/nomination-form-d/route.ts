// GET /api/claims/nomination-form-d — List claims eligible for Nomination Form D (Possession complete + NO monetary cash opted)
// POST /api/claims/nomination-form-d — Submit / save Nomination Form-D nomination
import { NextRequest } from 'next/server'
import { ok, badRequest, serverError, readJson } from '../../_lib'
import { db } from '@/lib/db'
import { getClaimsUseCase } from '@/infrastructure/di/Container'
import { nomineeClaimSchema } from '@/shared/schemas/nominee-claim.schema'
import { randomUUID, createHash } from 'crypto'

import { authorizeApi } from '@/core/authorization/middleware/authorize'

export async function GET() {
  try {
    const auth = await authorizeApi(['claim.view', 'dashboard.view', 'project.view', '*'])
    const user = 'user' in auth ? auth.user : null

    const claimsResult = await getClaimsUseCase.execute()
    if (!claimsResult.isSuccess) {
      return serverError('Failed to load claims', claimsResult.error)
    }

    let allClaims = claimsResult.value || []

    // Privacy Scoping: If logged-in user is a Citizen (tenant_id === 'public'), return ONLY their own submitted claims!
    if (user && (user.tenant_id === 'public' || user.roles?.some((r: string) => r.toLowerCase().includes('citizen'))) && !user.roles?.some((r: string) => r.toLowerCase().includes('admin'))) {
      const userEmail = (user.email || '').toLowerCase().trim()
      const userName = (user.name || '').toLowerCase().trim()
      const userId = (user.id || '').toLowerCase().trim()
      const userAadhaarHash = (user.aadhaar_hash || '').toLowerCase().trim()

      allClaims = allClaims.filter((c: any) => {
        const entryBy = (c.entry_by || '').toLowerCase().trim()
        const claimantName = (c.claimant_name || '').toLowerCase().trim()
        const citizenIdHash = (c.citizen_id_hash || '').toLowerCase().trim()

        const matchesEntryBy = entryBy && (entryBy === userId || entryBy === userEmail || entryBy.includes(userEmail) || userId.includes(entryBy))
        const matchesName = claimantName && userName && (claimantName === userName || claimantName.includes(userName) || userName.includes(claimantName))
        const matchesAadhaar = userAadhaarHash && citizenIdHash && (userAadhaarHash === citizenIdHash || citizenIdHash.includes(userAadhaarHash))

        return matchesEntryBy || matchesName || matchesAadhaar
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
    const contributions = await db.nominee_pool_contribution.findMany({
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
    // 4. Monetary Cash in Lieu NOT opted for plot (opted_monetary_in_lieu_of_employment === false)
    const eligibleClaims = allClaims
      .filter((c: any) => {
        const isApproved = c.state === 'APPROVED' || c.ecl_approval_status === 'APPROVED' || c.is_approved === true
        const hasForm3 = form3ClaimIdsSet.has(c.id) || form3ClaimIdsSet.has(c.claim_code)

        const rawPlots = Array.isArray(c.plots) && c.plots.length > 0 ? c.plots : (Array.isArray(c.form_i_claim_plot) && c.form_i_claim_plot.length > 0 ? c.form_i_claim_plot : [])
        const unoptedPlots = rawPlots.filter((p: any) => p.opted_monetary_in_lieu_of_employment !== true && String(p.opted_monetary_in_lieu_of_employment).toLowerCase() !== 'true')

        return isApproved && hasForm3 && unoptedPlots.length > 0
      })
      .map((c: any) => {
        const rawPlots = Array.isArray(c.plots) && c.plots.length > 0 ? c.plots : (Array.isArray(c.form_i_claim_plot) && c.form_i_claim_plot.length > 0 ? c.form_i_claim_plot : [])
        const unoptedPlots = rawPlots.filter((p: any) => p.opted_monetary_in_lieu_of_employment !== true && String(p.opted_monetary_in_lieu_of_employment).toLowerCase() !== 'true')
        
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
      const unoptedPlots = rawPlots.filter((p: any) => p.opted_monetary_in_lieu_of_employment !== true && String(p.opted_monetary_in_lieu_of_employment).toLowerCase() !== 'true')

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

    return ok({
      claims: eligibleClaims,
      plots: eligiblePlots,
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

    const nomineeHash = createHash('sha256')
      .update(nominee_aadhaar_epic.trim().toUpperCase())
      .digest('hex')

    // Upsert nominee pool
    let pool = await db.nominee_pool.findUnique({
      where: { nominee_aadhaar_hash: nomineeHash },
    })

    if (!pool) {
      pool = await db.nominee_pool.create({
        data: {
          id: randomUUID(),
          nominee_aadhaar_hash: nomineeHash,
          nominee_name,
          pooled_acreage: totalShareAcres,
          apply_button_unlocked: totalShareAcres >= 2.0,
          updt_ts: new Date(),
        },
      })
    } else {
      const newPooled = Number(pool.pooled_acreage) + totalShareAcres
      pool = await db.nominee_pool.update({
        where: { id: pool.id },
        data: {
          pooled_acreage: newPooled,
          apply_button_unlocked: newPooled >= 2.0,
          updt_ts: new Date(),
        },
      })
    }

    // Create contribution link
    const contrib = await db.nominee_pool_contribution.upsert({
      where: {
        pool_id_form_i_claim_id: {
          pool_id: pool.id,
          form_i_claim_id: claim.id,
        },
      },
      update: {
        share_acres: totalShareAcres,
        updt_ts: new Date(),
      },
      create: {
        id: randomUUID(),
        pool_id: pool.id,
        form_i_claim_id: claim.id,
        share_acres: totalShareAcres,
        updt_ts: new Date(),
      },
    })

    return ok({
      success: true,
      message: `Nomination Form-D recorded successfully for ${nominee_name}`,
      contribution: contrib,
      pool,
    })
  } catch (e: any) {
    return serverError('Failed to record nomination', e.message || String(e))
  }
}
