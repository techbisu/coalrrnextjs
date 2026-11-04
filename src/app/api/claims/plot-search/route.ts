import { ok, badRequest, serverError } from '@/app/api/_lib'
import type { NextRequest } from 'next/server'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { db } from '@/lib/db'
import { ACQ_MODE_ID } from '@/core/config/module-codes.config'

/**
 * GET /api/claims/plot-search
 * Mode-Aware Plot & Deed Candidate Lookup for Form-I Citizen Wizard.
 *
 * Query Parameters:
 * - mode_id: number (1 = CBA, 2 = RFCTLARR, 6 = Direct Purchase)
 * - query: string (search text: plot number, JL number, Mouza name, or deed registration number)
 * - proposal_id: string (optional UUID)
 *
 * Filter Contract C3/BR-9 Invariants:
 * - del_ts IS NULL
 * - acq_status = 'PUBLISHED'
 * - annexure_state != 'B'
 * - available_area > 0
 */
export async function GET(req: NextRequest) {
  try {
    const auth = await authorizeApi(['claim.view', 'project.view', '*'])
    if (!auth.success) return auth.response

    const { searchParams } = new URL(req.url)
    const rawModeId = searchParams.get('mode_id')
    const query = searchParams.get('query')?.trim() || ''
    const proposal_id = searchParams.get('proposal_id')?.trim() || ''

    const mode_id = rawModeId ? parseInt(rawModeId, 10) : undefined

    // Build base filter enforcing Contract C3 / BR-9
    const baseWhere: any = {
      del_ts: null,
      acq_status: 'PUBLISHED',
      NOT: {
        annexure_state: 'B',
      },
      available_area: {
        gt: 0,
      },
    }

    if (proposal_id) {
      baseWhere.proposal_id = proposal_id
    }

    // Branch strictly by acquisition regime
    if (mode_id === ACQ_MODE_ID.CBA) {
      // Mode 1 (CBA Act): Section 9 Gazette notification must be published
      baseWhere.acq_proposal = {
        acq_mode_id: ACQ_MODE_ID.CBA,
        gazette_s9_dt: { not: null },
      }
      if (query) {
        baseWhere.OR = [
          { plot_no: { contains: query, mode: 'insensitive' } },
          { jl_no: { contains: query, mode: 'insensitive' } },
          { mouza: { mouza_en: { contains: query, mode: 'insensitive' } } },
        ]
      }
    } else if (mode_id === ACQ_MODE_ID.RFCTLARR) {
      // Mode 2 (RFCTLARR 2013): Section 19 notification must be published
      baseWhere.acq_proposal = {
        acq_mode_id: ACQ_MODE_ID.RFCTLARR,
        s19_notified_dt: { not: null },
      }
      if (query) {
        baseWhere.OR = [
          { plot_no: { contains: query, mode: 'insensitive' } },
          { jl_no: { contains: query, mode: 'insensitive' } },
          { mouza: { mouza_en: { contains: query, mode: 'insensitive' } } },
        ]
      }
    } else if (mode_id === ACQ_MODE_ID.DIRECT_PURCHASE) {
      // Mode 6 (Direct Purchase): Search by Registered Deed Number (deed_reg_no)
      baseWhere.acq_proposal = {
        acq_mode_id: ACQ_MODE_ID.DIRECT_PURCHASE,
      }
      if (query) {
        baseWhere.OR = [
          { acq_proposal: { deed_reg_no: { contains: query, mode: 'insensitive' } } },
          { plot_no: { contains: query, mode: 'insensitive' } },
          { remarks: { contains: query, mode: 'insensitive' } },
        ]
      }
    } else if (mode_id !== undefined && !isNaN(mode_id)) {
      baseWhere.acq_proposal = {
        acq_mode_id: mode_id,
      }
      if (query) {
        baseWhere.OR = [
          { plot_no: { contains: query, mode: 'insensitive' } },
          { jl_no: { contains: query, mode: 'insensitive' } },
          { mouza: { mouza_en: { contains: query, mode: 'insensitive' } } },
        ]
      }
    } else if (query) {
      baseWhere.OR = [
        { plot_no: { contains: query, mode: 'insensitive' } },
        { jl_no: { contains: query, mode: 'insensitive' } },
        { mouza: { mouza_en: { contains: query, mode: 'insensitive' } } },
        { acq_proposal: { deed_reg_no: { contains: query, mode: 'insensitive' } } },
      ]
    }

    // Query matching plot schedules
    const schedules = await (db as any).plot_schedule.findMany({
      where: baseWhere,
      select: {
        schedule_id: true,
        proposal_id: true,
        plot_no: true,
        jl_no: true,
        plot_ty: true,
        total_ror_area: true,
        to_be_acquired_area: true,
        available_area: true,
        annexure_state: true,
        acq_status: true,
        remarks: true,
        state_lgd: true,
        district_lgd: true,
        block_lgd: true,
        mouza_lgd: true,
        mouza: {
          select: {
            mouza_en: true,
            jl_no: true,
          },
        },
        acq_proposal: {
          select: {
            proposal_id: true,
            acq_mode_id: true,
            deed_reg_no: true,
            deed_reg_dt: true,
            gazette_s9_ref: true,
            gazette_s9_dt: true,
            s19_notified_dt: true,
          },
        },
      },
      take: 50,
      orderBy: { plot_no: 'asc' },
    })

    // Fetch pre-populated share register slices for matched schedules
    const scheduleIds = schedules.map((s: any) => s.schedule_id)
    const slices = scheduleIds.length > 0
      ? await (db as any).share_register.findMany({
          where: {
            schedule_id: { in: scheduleIds },
          },
          include: {
            khatian_share: {
              include: {
                khatian: true,
                land_owner: true,
              },
            },
          },
          orderBy: [{ entry_ts: 'asc' }],
        })
      : []

    // Map into canonical response format
    const results = schedules.map((p) => {
      const plotSlices = slices.filter((s) => s.schedule_id === p.schedule_id)
      const firstSlice = plotSlices[0]
      const khatianNo = firstSlice?.khatian_share?.khatian?.khatian_no || ''
      const khatianType = firstSlice?.khatian_share?.khatian?.khatian_type || p.plot_ty || 'TENANCY'
      const sellerName = firstSlice?.khatian_share?.land_owner?.full_name || p.remarks || null
      const deedRegNo = p.acq_proposal?.deed_reg_no || null
      const deedDate = p.acq_proposal?.deed_reg_dt
        ? p.acq_proposal.deed_reg_dt.toISOString().split('T')[0]
        : null

      return {
        schedule_id: p.schedule_id.toString(),
        proposal_id: p.proposal_id,
        plot_no: p.plot_no,
        jl_no: p.jl_no || p.mouza?.jl_no || null,
        mouza_name: p.mouza?.mouza_en || '',
        mouza_lgd: p.mouza_lgd?.toString() || null,
        state_lgd: p.state_lgd?.toString() || null,
        district_lgd: p.district_lgd?.toString() || null,
        block_lgd: p.block_lgd?.toString() || null,
        khatian_no: khatianNo,
        khatian_type: khatianType,
        available_area: Number(p.available_area ?? p.to_be_acquired_area ?? 0),
        total_ror_area: Number(p.total_ror_area ?? 0),
        to_be_acquired_area: Number(p.to_be_acquired_area ?? 0),
        deed_reg_no: deedRegNo,
        deed_date: deedDate,
        deed_seller_name: sellerName,
        mode_id: Number(p.acq_proposal?.acq_mode_id ?? mode_id ?? 1),
        slices: plotSlices.map((s) => ({
          share_reg_id: s.share_reg_id,
          share_id: s.share_id,
          owner_id: s.owner_id,
          owner_name: s.khatian_share?.land_owner?.full_name || null,
          khatian_no: s.khatian_share?.khatian?.khatian_no || null,
          khatian_type: s.khatian_share?.khatian?.khatian_type || null,
          share_acres: Number(s.khatian_share?.share_acres ?? 0),
          share_status: s.share_status,
        })),
      }
    })

    return ok({
      success: true,
      count: results.length,
      plots: results,
    })
  } catch (err: any) {
    console.error('[API /api/claims/plot-search GET] Error:', err)
    return serverError('Failed to search plots', err?.message || String(err))
  }
}
