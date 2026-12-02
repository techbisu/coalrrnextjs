import { db } from '@/lib/db'
import {
  EligibleColonyPafRecord,
  IResettlementCandidateRepository,
  PopulateResettlementCandidatesParams,
  PopulateResettlementCandidatesResult,
  ResettlementCandidateRecord,
  ResettlementCandidateStatus,
} from '@/domain/repositories/IResettlementCandidateRepository'
import { RnrEntitlementCalculationService } from '@/domain/services/rnr/RnrEntitlementCalculationService'

interface MaterializedFamilyRow {
  paf_id: string
  proposal_id: string
  proj_cd: string | null
  family_head_name: string
  category: string
  socioeconomic: unknown
  resettlement_option: string | null
  housing_option: string | null
}

/**
 * PrismaResettlementCandidateRepository
 *
 * Strictly encapsulates all PostgreSQL access for `rnr.resettlement_candidate`.
 * Uses parameterized `$queryRaw` / `$executeRaw` queries so TypeScript compiles cleanly
 * even prior to running `npx prisma db pull` after M108 execution.
 */
export class PrismaResettlementCandidateRepository implements IResettlementCandidateRepository {
  async populateFromPublishedAward(
    params: PopulateResettlementCandidatesParams
  ): Promise<PopulateResettlementCandidatesResult> {
    const matRows = await db.$queryRaw<MaterializedFamilyRow[]>`
      SELECT
        pf.paf_id,
        pf.proposal_id::text AS proposal_id,
        pf.proj_cd,
        pf.family_head_name,
        pf.category,
        pf.socioeconomic,
        to_jsonb(pf)->>'resettlement_option' AS resettlement_option,
        to_jsonb(pf)->>'housing_option' AS housing_option
      FROM rnr.payroll_family_materialization pfm
      JOIN paf.paf_family pf ON pf.paf_id = pfm.paf_id
      WHERE pfm.payroll_id = ${params.payrollId}
        AND pf.superseded_by IS NULL
    `

    if (!matRows || matRows.length === 0) {
      return {
        payroll_id: params.payrollId,
        proposal_id: params.proposalId,
        proj_cd: params.projCd,
        award_no: params.awardNo,
        inserted_count: 0,
        updated_count: 0,
        skipped_count: 0,
        candidate_paf_ids: [],
      }
    }

    const pafIds = matRows.map((r) => r.paf_id)

    const [assets, cashLines, allotments, existingCands] = await Promise.all([
      db.paf_asset.findMany({
        where: { paf_id: { in: pafIds }, asset_state: 'ACTIVE' },
        select: {
          paf_id: true,
          asset_id: true,
          asset_class: true,
          asset_type: true,
          description: true,
          asset_state: true,
        },
      }),
      db.$queryRaw<Array<{ paf_id: string }>>`
        SELECT DISTINCT pl.paf_id
        FROM rnr.payroll_line pl
        LEFT JOIN rnr.payroll rp ON rp.id = pl.payroll_id
        WHERE pl.paf_id = ANY(${pafIds}::text[])
          AND UPPER(pl.line_kind) IN ('HOUSE_CASH_IN_LIEU', 'CASH_IN_LIEU', 'LUMP_SUM')
          AND (rp.state IS NULL OR UPPER(rp.state) <> 'REJECTED')
      `,
      db.$queryRaw<Array<{ paf_id: string }>>`
        SELECT DISTINCT paf_id
        FROM rnr.plot_allotment
        WHERE paf_id = ANY(${pafIds}::text[])
          AND UPPER(status) <> 'CANCELLED'
      `,
      db.$queryRaw<Array<{ paf_id: string; payroll_id: string; status: string }>>`
        SELECT paf_id, payroll_id, status
        FROM rnr.resettlement_candidate
        WHERE paf_id = ANY(${pafIds}::text[])
          AND status <> 'CANCELLED'
      `,
    ])

    const assetsByPaf = new Map<string, typeof assets>()
    for (const a of assets) {
      const list = assetsByPaf.get(a.paf_id) ?? []
      list.push(a)
      assetsByPaf.set(a.paf_id, list)
    }

    const cashInLieuSet = new Set(cashLines.map((c) => c.paf_id))
    const allottedSet = new Set(allotments.map((a) => a.paf_id))
    const existingCandByPaf = new Map(existingCands.map((c) => [c.paf_id, c]))

    let insertedCount = 0
    let updatedCount = 0
    let skippedCount = 0
    const candidatePafIds: string[] = []

    for (const row of matRows) {
      const pafAssets = (assetsByPaf.get(row.paf_id) ?? []).map((a) => ({
        asset_id: a.asset_id,
        asset_class: a.asset_class,
        asset_type: a.asset_type,
        description: a.description,
        asset_state: a.asset_state,
      }))

      // Gate 1: BR-46 residential dwelling displacement check
      const isDisplaced = RnrEntitlementCalculationService.isDisplaced({
        paf_id: row.paf_id,
        category: row.category,
        paf_assets: pafAssets,
      })
      if (!isDisplaced) {
        skippedCount++
        continue
      }

      // Gate 2: Explicit resettlement_option = 'PLOT' required (exclude CASH_IN_LIEU / LUMP_SUM / UNDECIDED)
      const option = RnrEntitlementCalculationService.normalizeResettlementOption(
        row.resettlement_option,
        row.housing_option,
        row.socioeconomic
      )
      if (option !== 'PLOT') {
        skippedCount++
        continue
      }

      // Gate 3: Exclude any PAF with a cash-in-lieu house payroll line
      if (cashInLieuSet.has(row.paf_id)) {
        skippedCount++
        continue
      }

      // Gate 4: Exclude any PAF already holding a non-cancelled plot allotment
      if (allottedSet.has(row.paf_id)) {
        skippedCount++
        continue
      }

      // Gate 5: Respect single-active-candidate-per-PAF invariant across payrolls
      const existing = existingCandByPaf.get(row.paf_id)
      if (existing && existing.payroll_id !== params.payrollId) {
        skippedCount++
        continue
      }

      const proposalUuid = params.proposalId || row.proposal_id
      const projCd = params.projCd || row.proj_cd

      const upsertRows = await db.$queryRaw<Array<{ inserted: boolean }>>`
        INSERT INTO rnr.resettlement_candidate (
          paf_id,
          payroll_id,
          proposal_id,
          proj_cd,
          award_no,
          status,
          created_by
        )
        VALUES (
          ${row.paf_id},
          ${params.payrollId},
          ${proposalUuid}::uuid,
          ${projCd},
          ${params.awardNo || null},
          'ELIGIBLE',
          ${params.actorId || 'system'}
        )
        ON CONFLICT (payroll_id, paf_id) DO UPDATE
          SET award_no = COALESCE(EXCLUDED.award_no, rnr.resettlement_candidate.award_no),
              updated_at = NOW()
        WHERE rnr.resettlement_candidate.status <> 'ALLOTTED'
        RETURNING (xmax = 0) AS inserted
      `

      if (upsertRows && upsertRows.length > 0) {
        if (upsertRows[0].inserted) {
          insertedCount++
        } else {
          updatedCount++
        }
        candidatePafIds.push(row.paf_id)
      } else {
        skippedCount++
      }
    }

    return {
      payroll_id: params.payrollId,
      proposal_id: params.proposalId,
      proj_cd: params.projCd,
      award_no: params.awardNo,
      inserted_count: insertedCount,
      updated_count: updatedCount,
      skipped_count: skippedCount,
      candidate_paf_ids: candidatePafIds,
    }
  }

  async findEligibleByProjectOrColony(params: {
    projCd: string
    search?: string
  }): Promise<EligibleColonyPafRecord[]> {
    const searchPattern = params.search?.trim() ? `%${params.search.trim()}%` : null

    const rows = await db.$queryRaw<
      Array<{
        candidate_id: string
        paf_id: string
        family_head_name: string
        category: string
        sc_st_obc: string | null
        is_bpl: boolean | null
        members_count: number
        proj_cd: string | null
        proposal_id: string
        award_no: string | null
        resettlement_option: string | null
      }>
    >`
      SELECT
        rc.candidate_id::text AS candidate_id,
        rc.paf_id,
        pf.family_head_name,
        pf.category,
        pf.sc_st_obc,
        pf.is_bpl,
        COALESCE(mem.members_count, 0)::int AS members_count,
        rc.proj_cd,
        rc.proposal_id::text AS proposal_id,
        rc.award_no,
        to_jsonb(pf)->>'resettlement_option' AS resettlement_option
      FROM rnr.resettlement_candidate rc
      JOIN paf.paf_family pf ON pf.paf_id = rc.paf_id
      LEFT JOIN (
        SELECT paf_id, COUNT(*)::int AS members_count
        FROM paf.paf_family_member
        GROUP BY paf_id
      ) mem ON mem.paf_id = rc.paf_id
      WHERE rc.proj_cd = ${params.projCd}
        AND rc.status = 'ELIGIBLE'
        AND pf.superseded_by IS NULL
        AND NOT EXISTS (
          SELECT 1
          FROM rnr.plot_allotment pa
          WHERE pa.paf_id = rc.paf_id
            AND UPPER(pa.status) <> 'CANCELLED'
        )
        AND NOT EXISTS (
          SELECT 1
          FROM rnr.payroll_line pl
          LEFT JOIN rnr.payroll rp ON rp.id = pl.payroll_id
          WHERE pl.paf_id = rc.paf_id
            AND UPPER(pl.line_kind) IN ('HOUSE_CASH_IN_LIEU', 'CASH_IN_LIEU', 'LUMP_SUM')
            AND (rp.state IS NULL OR UPPER(rp.state) <> 'REJECTED')
        )
        AND (
          ${searchPattern}::text IS NULL
          OR pf.family_head_name ILIKE ${searchPattern}
          OR rc.paf_id ILIKE ${searchPattern}
        )
      ORDER BY pf.family_head_name ASC
    `

    return (rows ?? []).map((r) => ({
      candidate_id: r.candidate_id,
      paf_id: r.paf_id,
      family_head_name: r.family_head_name,
      category: r.category,
      sc_st_obc: r.sc_st_obc,
      is_bpl: r.is_bpl,
      members_count: Number(r.members_count ?? 0),
      proj_cd: r.proj_cd,
      proposal_id: r.proposal_id,
      award_no: r.award_no,
      resettlement_option: r.resettlement_option,
    }))
  }

  async markStatus(
    pafId: string,
    status: ResettlementCandidateStatus,
    tx?: unknown
  ): Promise<void> {
    const client = (tx as any) || db
    await client.$executeRaw`
      UPDATE rnr.resettlement_candidate
      SET status = ${status},
          updated_at = NOW()
      WHERE paf_id = ${pafId}
        AND status <> 'CANCELLED'
    `
  }

  async findCandidateByPafId(pafId: string): Promise<ResettlementCandidateRecord | null> {
    const rows = await db.$queryRaw<
      Array<{
        candidate_id: string
        paf_id: string
        payroll_id: string
        proposal_id: string
        proj_cd: string | null
        award_no: string | null
        status: ResettlementCandidateStatus
        created_at: Date | string
        updated_at: Date | string
        created_by: string | null
      }>
    >`
      SELECT
        candidate_id::text AS candidate_id,
        paf_id,
        payroll_id,
        proposal_id::text AS proposal_id,
        proj_cd,
        award_no,
        status,
        created_at,
        updated_at,
        created_by
      FROM rnr.resettlement_candidate
      WHERE paf_id = ${pafId}
        AND status <> 'CANCELLED'
      ORDER BY created_at DESC
      LIMIT 1
    `

    if (!rows || rows.length === 0) return null
    const r = rows[0]
    return {
      candidate_id: r.candidate_id,
      paf_id: r.paf_id,
      payroll_id: r.payroll_id,
      proposal_id: r.proposal_id,
      proj_cd: r.proj_cd,
      award_no: r.award_no,
      status: r.status,
      created_at: r.created_at instanceof Date ? r.created_at.toISOString() : String(r.created_at),
      updated_at: r.updated_at instanceof Date ? r.updated_at.toISOString() : String(r.updated_at),
      created_by: r.created_by,
    }
  }
}
