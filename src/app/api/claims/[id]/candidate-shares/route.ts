// GET /api/claims/[id]/candidate-shares
// Returns all share_register entries for the claim's plots with match analysis
import { ok, badRequest, notFound, serverError } from '../../../_lib'
import type { NextRequest } from 'next/server'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { db } from '@/lib/db'
import { IdentityCryptoService } from '@/core/security/IdentityCryptoService'

type Ctx = { params: Promise<{ id: string }> }

export async function GET(req: NextRequest, ctx: Ctx) {
  try {
    const auth = await authorizeApi(['claim.view', 'claim.adjudicate', 'claim.approve', 'claim.edit', '*'])
    if (!auth.success) return auth.response

    const { id } = await ctx.params
    if (!id) return badRequest('Claim ID is required')

    // Fetch claim with plots
    const claim = await db.form_i_claim.findUnique({
      where: { id },
      select: {
        id: true,
        claim_code: true,
        citizen_id_hash: true,
        match_status: true,
        state: true,
        proposal_id: true,
        meta: true,
        form_i_claim_plot: {
          select: {
            id: true,
            plot_schedule_id: true,
            khatian_no: true,
            own_share_acres: true,
            plot_no: true,
          },
        },
      },
    })

    if (!claim) return notFound('Claim not found')

    // Get PAN hash from claim meta
    let stdPanHash = ''
    if (claim.meta) {
      try {
        const meta = typeof claim.meta === 'string' ? JSON.parse(claim.meta) : claim.meta
        if (meta?.pan_hash) stdPanHash = meta.pan_hash
      } catch {}
    }
    if (!stdPanHash && claim.citizen_id_hash) stdPanHash = claim.citizen_id_hash

    // Get all unique schedule_ids from claim plots
    const scheduleIds = [...new Set(claim.form_i_claim_plot.map(p => p.plot_schedule_id).filter((s): s is string => s !== null))]
    const khatianNos = [...new Set(claim.form_i_claim_plot.map(p => p.khatian_no).filter(Boolean))].filter((k): k is string => k !== null)

    // Fetch all share_register entries for these schedules
    const shares = await db.share_register.findMany({
      where: {
        schedule_id: { in: scheduleIds.map(s => BigInt(s)) },
        share_status: { not: 'CANCELLED' },
      },
      include: {
        khatian_share: {
          include: {
            khatian: { select: { khatian_no: true, khatian_id: true } },
            land_owner: { select: { owner_id: true, full_name: true, pan_hash: true } },
          },
        },
      },
      orderBy: { updt_ts: 'desc' },
    })

    // Also search by khatian_no if no schedule matches
    let additionalShares: any[] = []
    if (shares.length === 0 && khatianNos.length > 0) {
      const khatianShareOptions = {
        where: { khatian_no: { in: khatianNos } },
        include: {
          share_register: {
            where: { share_status: { not: 'CANCELLED' } },
            include: {
              khatian_share: {
                include: {
                  khatian: { select: { khatian_no: true, khatian_id: true } },
                  land_owner: { select: { owner_id: true, full_name: true, pan_hash: true } },
                },
              },
            },
          },
        },
      }
      const khatianShares = await db.khatian_share.findMany(khatianShareOptions as any)
      additionalShares = khatianShares.map(ks => (ks as any).share_register).filter(Boolean)
    }

    const allShares = [...shares, ...additionalShares]

    // Analyze match for each share
    const candidateShares = allShares.map(sr => {
      const khatianNo = sr.khatian_share?.khatian?.khatian_no || sr.khatian_share?.khatian_no || ''
      const shareAcres = Number(sr.khatian_share?.share_acres ?? 0)
      const ownerName = sr.khatian_share?.land_owner?.full_name || ''
      const ownerPanHash = sr.khatian_share?.land_owner?.pan_hash || null
      const sharePanHash = sr.pan_hash || null

      const panMatch = sharePanHash ? (sharePanHash === stdPanHash) : (ownerPanHash === stdPanHash)
      const statusMatch = sr.share_status === 'UNCLAIMED'
      const khatianMatch = khatianNos.length > 0 ? khatianNos.includes(khatianNo) : true

      let matchLevel = 'NONE'
      let warnings: string[] = []

      if (!statusMatch) {
        matchLevel = 'BLOCKED'
        warnings.push(`Share status is ${sr.share_status} (must be UNCLAIMED)`)
      } else if (panMatch && khatianMatch) {
        matchLevel = 'EXACT'
      } else if (panMatch && !khatianMatch) {
        matchLevel = 'PARTIAL'
        warnings.push('PAN matches but khatian number differs')
      } else if (!panMatch && ownerPanHash && ownerPanHash === stdPanHash) {
        matchLevel = 'PARTIAL'
        warnings.push('Owner PAN matches but share PAN is missing/mismatched')
      } else if (!panMatch) {
        matchLevel = 'MISMATCH'
        warnings.push('PAN does not match claimant')
      }

      return {
        share_reg_id: sr.share_reg_id,
        schedule_id: sr.schedule_id?.toString(),
        khatian_no: khatianNo,
        khatian_id: sr.khatian_share?.khatian?.khatian_id || null,
        share_acres: shareAcres,
        share_status: sr.share_status,
        owner_name: ownerName,
        owner_pan_hash: ownerPanHash,
        share_pan_hash: sharePanHash,
        claim_id: sr.claim_id,
        claim_source: sr.claim_source,
        claim_source_detail: sr.claim_source_detail,
        match_level: matchLevel,
        warnings,
        pan_match: panMatch,
        khatian_match: khatianMatch,
        status_match: statusMatch,
        can_adjudicate: statusMatch && (matchLevel === 'EXACT' || matchLevel === 'PARTIAL'),
        area_within_tolerance: true,
      }
    })

    // Sort: EXACT first, then PARTIAL, then MISMATCH, then BLOCKED
    const sortOrder = { EXACT: 0, PARTIAL: 1, MISMATCH: 2, NONE: 3, BLOCKED: 4 }
    candidateShares.sort((a, b) => sortOrder[a.match_level] - sortOrder[b.match_level])

    return ok({
      claim_id: claim.id,
      claim_code: claim.claim_code,
      match_status: claim.match_status,
      citizen_pan_hash: stdPanHash,
      candidate_shares: candidateShares,
      summary: {
        total: candidateShares.length,
        exact: candidateShares.filter(s => s.match_level === 'EXACT').length,
        partial: candidateShares.filter(s => s.match_level === 'PARTIAL').length,
        mismatch: candidateShares.filter(s => s.match_level === 'MISMATCH').length,
        blocked: candidateShares.filter(s => s.match_level === 'BLOCKED').length,
      },
    })
  } catch (e: any) {
    console.error('[CandidateSharesAPI] Error:', e)
    return serverError(e.message || 'Failed to fetch candidate shares')
  }
}
