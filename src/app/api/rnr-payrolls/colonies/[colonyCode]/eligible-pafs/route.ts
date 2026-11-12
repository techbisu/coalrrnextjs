// GET /api/rnr-payrolls/colonies/[colonyCode]/eligible-pafs — Get displaced PAFs eligible for plot allotment (BR-46)
import { ok, badRequest, serverError } from '@/app/api/_lib'
import type { NextRequest } from 'next/server'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { db } from '@/lib/db'
import { RnrEntitlementCalculationService } from '@/domain/services/rnr/RnrEntitlementCalculationService'

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ colonyCode: string }> }
) {
  try {
    const auth = await authorizeApi(['rnr.view', 'colony.view', 'possession.view', 'admin', '*'])
    if (!auth.success) return auth.response

    const { colonyCode } = await params
    if (!colonyCode) {
      return badRequest('colonyCode is required')
    }

    // Find the colony to check its parent project if configured
    const colony = await db.colony.findUnique({
      where: { colony_code: colonyCode.trim().toUpperCase() },
    })

    const familyWhere: any = {}
    if (colony?.proj_cd) {
      familyWhere.proj_cd = colony.proj_cd
    }

    // Fetch candidate families with their assets and members
    const families = await db.paf_family.findMany({
      where: familyWhere,
      include: {
        paf_asset: true,
        paf_family_member: true,
      },
      take: 100,
    })

    // Fetch existing allotments to exclude already allotted families
    const existingAllotments = await db.plot_allotment.findMany({
      select: { paf_id: true },
    })
    const allottedPafIds = new Set(existingAllotments.map((a) => a.paf_id))

    // Filter families eligible under BR-46 (isDisplaced = true and unallotted)
    const eligible = families
      .filter((f) => {
        if (allottedPafIds.has(f.paf_id)) return false
        const censusInput = {
          paf_id: f.paf_id,
          proposal_id: f.proposal_id,
          category: f.category,
          is_bpl: f.is_bpl ?? false,
          is_sc: f.sc_st_obc === 'SC',
          is_st: f.sc_st_obc === 'ST',
          sc_st_obc: f.sc_st_obc,
          is_female_headed: f.is_female_headed ?? false,
          has_disabled_member: f.has_disabled_member ?? false,
          socioeconomic: f.socioeconomic,
          paf_assets: f.paf_asset.map((a) => ({
            asset_id: a.asset_id,
            asset_class: a.asset_class,
            asset_type: a.asset_type,
            description: a.description,
            quantity: a.quantity?.toString(),
            asset_state: a.asset_state,
          })),
        }
        return RnrEntitlementCalculationService.isDisplaced(censusInput)
      })
      .map((f) => ({
        paf_id: f.paf_id,
        family_head_name: f.family_head_name,
        category: f.category,
        sc_st_obc: f.sc_st_obc,
        is_bpl: f.is_bpl,
        members_count: f.paf_family_member.length,
        proj_cd: f.proj_cd,
      }))

    return ok(eligible)
  } catch (e) {
    console.error('[GET /api/rnr-payrolls/colonies/[colonyCode]/eligible-pafs] Unexpected error:', e)
    return serverError('Failed to fetch eligible displaced PAFs')
  }
}
