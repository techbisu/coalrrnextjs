// GET /api/claims/nomination-form-d — List claims eligible for Nomination Form D (Possession complete + NO monetary cash opted)
// POST /api/claims/nomination-form-d — Submit / save Nomination Form-D nomination
import { NextRequest } from 'next/server'
import { ok, badRequest, serverError, readJson } from '../../_lib'
import { db } from '@/lib/db'
import { getClaimsUseCase } from '@/infrastructure/di/Container'
import { nomineeClaimSchema } from '@/shared/schemas/nominee-claim.schema'
import { getDisplayPlotNo } from '@/shared/utils/plot.utils'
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
          mouza: p.mouza || c.mouza || 'N/A',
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
    const submittedPools = await db.nominee_pool.findMany({
      include: {
        nominee_pool_contribution: {
          include: {
            form_i_claim: {
              select: {
                id: true,
                claim_code: true,
                citizen_id_hash: true,
              },
            },
          },
        },
        nominee_plot_contribution: true,
        employment_application: true,
      },
      orderBy: { updt_ts: 'desc' },
    })

    const losers = await db.land_loser_master.findMany()
    const loserMap = new Map(losers.map((l: any) => [l.citizen_id_hash, l]))

    const submittedNominations = submittedPools.map((pool) => {
      const contributions = pool.nominee_pool_contribution || []
      const plotContribs = pool.nominee_plot_contribution || []
      const claims = contributions.map((c) => c.form_i_claim).filter(Boolean)

      const claimantNames = Array.from(new Set(claims.map((c: any) => {
        const l: any = loserMap.get(c.citizen_id_hash)
        return l?.full_name || c.claimant_name
      }).filter(Boolean))).join(', ') || 'N/A'
      const claimCodes = Array.from(new Set(claims.map((c) => c.claim_code).filter(Boolean))).join(', ') || 'N/A'
      const plotNumbers = Array.from(new Set(plotContribs.map((p) => getDisplayPlotNo(p.plot_number)).filter(Boolean))).join(', ') || 'N/A'

      return {
        id: pool.id,
        nominee_name: pool.nominee_name,
        relationship_with_landloser: pool.relationship_with_landloser || 'Son',
        father_husband_name: pool.father_husband_name || 'N/A',
        nominee_aadhaar_epic: pool.nominee_aadhaar_epic || 'N/A',
        nominee_pan_no: (pool as any).nominee_pan_no || 'N/A',
        signed_form_a_doc_id: (pool as any).signed_form_a_doc_id || null,
        date_of_birth: pool.date_of_birth || 'N/A',
        gender: pool.gender || 'Male',
        caste_category: pool.caste_category || 'General',
        educational_qualification: pool.educational_qualification || 'N/A',
        pooled_acreage: Number(pool.pooled_acreage ?? 0),
        apply_button_unlocked: pool.apply_button_unlocked,
        claimant_name: claimantNames,
        claim_code: claimCodes,
        plot_numbers: plotNumbers,
        entry_ts: pool.entry_ts,
        updt_ts: pool.updt_ts,
        has_employment_application: Array.isArray(pool.employment_application) && pool.employment_application.length > 0,
        plots_count: plotContribs.length,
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

    // Fetch all selected plots across any claims to handle multi-plot and cross-claim pooling correctly
    let plotIds: string[] = []
    const plotAllocations: any[] = Array.isArray(body.plot_allocations) ? body.plot_allocations : []
    if (plotAllocations.length > 0) {
      plotIds = plotAllocations.map((a: any) => a.plot_id).filter(Boolean)
    } else if (Array.isArray(body.selected_plot_ids) && body.selected_plot_ids.length > 0) {
      plotIds = body.selected_plot_ids
    } else if (body.plot_id) {
      plotIds = [body.plot_id]
    }

    const dbPlots = plotIds.length > 0
      ? await db.form_i_claim_plot.findMany({
          where: { id: { in: plotIds } },
          include: { form_i_claim: true },
        })
      : []

    const validPlots = dbPlots.length > 0 ? dbPlots : (claim.form_i_claim_plot || [])

    const allocationsMap = new Map<string, any>()
    plotAllocations.forEach((a: any) => {
      if (a.plot_id) allocationsMap.set(a.plot_id, a)
    })

    // Calculate total pooled acreage from individual plots
    let computedTotalShareAcres = 0
    const resolvedPlotContribs: any[] = []
    const claimShareMap = new Map<string, number>()

    for (const p of validPlots) {
      const alloc = allocationsMap.get(p.id)
      const allocShare = alloc?.allocated_share_acres !== undefined && !isNaN(Number(alloc.allocated_share_acres))
        ? Number(alloc.allocated_share_acres)
        : Number(p.own_share_acres || 0)
      
      const plotNum = p.plot_no || (p as any).display_plot_no || alloc?.plot_number || 'N/A'
      const claimId = p.form_i_claim_id || claim.id

      computedTotalShareAcres += allocShare
      claimShareMap.set(claimId, (claimShareMap.get(claimId) || 0) + allocShare)

      resolvedPlotContribs.push({
        form_i_claim_plot_id: p.id,
        form_i_claim_id: claimId,
        plot_number: plotNum,
        nominated_share_acres: allocShare,
      })
    }

    if (computedTotalShareAcres === 0) {
      computedTotalShareAcres = Number(body.nominated_share_acres || 1.0)
    }

    const totalShareAcres = computedTotalShareAcres

    const nomineeHash = createHash('sha256')
      .update(nominee_aadhaar_epic.trim().toUpperCase())
      .digest('hex')

    const extendedNomineeData = {
      nominee_name,
      relationship_with_landloser: relationship_with_landloser || body.relationship_with_landloser || 'Son',
      father_husband_name: body.father_husband_name || '',
      date_of_birth: date_of_birth || body.date_of_birth || '',
      present_address: body.present_address || '',
      permanent_address: body.permanent_address || '',
      gender: body.gender || 'Male',
      caste_category: body.caste_category || 'General',
      reason_for_nomination: body.reason_for_nomination || '',
      nominee_aadhaar_epic: nominee_aadhaar_epic.trim().toUpperCase(),
      nominee_pan_no: (body.nominee_pan_no || body.pan_no || '').trim().toUpperCase(),
      educational_qualification: educational_qualification || body.educational_qualification || '',
      updt_ts: new Date(),
    }

    // Upsert nominee pool with full nominee details
    let pool = await db.nominee_pool.findUnique({
      where: { nominee_aadhaar_hash: nomineeHash },
    })

    if (!pool) {
      pool = await db.nominee_pool.create({
        data: {
          id: randomUUID(),
          nominee_aadhaar_hash: nomineeHash,
          ...extendedNomineeData,
          pooled_acreage: totalShareAcres,
          apply_button_unlocked: totalShareAcres >= 2.0,
        },
      })
    } else {
      pool = await db.nominee_pool.update({
        where: { id: pool.id },
        data: {
          ...extendedNomineeData,
          pooled_acreage: totalShareAcres,
          apply_button_unlocked: totalShareAcres >= 2.0,
        },
      })
    }

    // Create / update contribution link for each involved claim
    for (const [cId, share] of claimShareMap.entries()) {
      await db.nominee_pool_contribution.upsert({
        where: {
          pool_id_form_i_claim_id: {
            pool_id: pool.id,
            form_i_claim_id: cId,
          },
        },
        update: {
          share_acres: share,
          updt_ts: new Date(),
        },
        create: {
          id: randomUUID(),
          pool_id: pool.id,
          form_i_claim_id: cId,
          share_acres: share,
          updt_ts: new Date(),
        },
      })
    }

    // Clean up old plot contributions for this pool if re-nominating
    if (resolvedPlotContribs.length > 0) {
      await db.nominee_plot_contribution.deleteMany({
        where: {
          pool_id: pool.id,
          form_i_claim_plot_id: { in: resolvedPlotContribs.map((r) => r.form_i_claim_plot_id) },
        },
      })

      // Create plot linking table entries (nominee_plot_contribution) with exact individual plot share
      for (const rpc of resolvedPlotContribs) {
        await db.nominee_plot_contribution.create({
          data: {
            id: randomUUID(),
            pool_id: pool.id,
            form_i_claim_id: rpc.form_i_claim_id,
            form_i_claim_plot_id: rpc.form_i_claim_plot_id,
            plot_number: rpc.plot_number,
            nominated_share_acres: rpc.nominated_share_acres,
            entry_ts: new Date(),
            updt_ts: new Date(),
          },
        })
      }
    }

    return ok({
      success: true,
      message: `Nomination Form-D recorded successfully for ${nominee_name}`,
      pool,
    })
  } catch (e: any) {
    return serverError('Failed to record nomination', e.message || String(e))
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const body = await readJson<{ pool_id: string; signed_form_a_doc_id: string }>(req)
    if (!body || !body.pool_id || !body.signed_form_a_doc_id) {
      return badRequest('pool_id and signed_form_a_doc_id are required')
    }
    await db.$executeRawUnsafe(
      `UPDATE public.nominee_pool SET signed_form_a_doc_id = $1, updt_ts = NOW() WHERE id = $2`,
      body.signed_form_a_doc_id,
      body.pool_id
    )
    return ok({ success: true, pool_id: body.pool_id, signed_form_a_doc_id: body.signed_form_a_doc_id })
  } catch (e: any) {
    return serverError('Failed to update signed Form-A document', e.message || String(e))
  }
}
