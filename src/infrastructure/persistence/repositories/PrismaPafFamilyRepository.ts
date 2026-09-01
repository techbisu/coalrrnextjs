/**
 * PrismaPafFamilyRepository
 *
 * Implementation of IPafFamilyRepository using Prisma.
 * NOTE: The paf.* tables are added to schema.prisma AFTER applying M16_paf.sql
 * and running `npx prisma db pull && npx prisma generate`.
 * Until then, Prisma access is via $queryRaw for new tables.
 *
 * Stubbed raw SQL calls are marked with TODO(prisma-generate).
 */
import { db } from '@/lib/db'
import { Ok, Fail, type Result } from '@/core/result/Result'
import type { IPafFamilyRepository, PafFamilyDetail, PafFamilyListItem, PafAssetRow, PafMemberRow, CreateAssetDto, CreateMemberDto, PafDuplicatePanResult } from '@/modules/paf/interfaces/IPafFamilyRepository'
import type { PafFamilyProps } from '@/domain/entities/paf/PafFamily'
import type { PafCensusState } from '@/core/config/paf.config'
import { PAF_EXEMPT_ASSET_CLASSES } from '@/core/config/paf.config'

// ============================================================
// Helper to map raw Prisma rows
// ============================================================

function rowToFamilyDetail(row: any, assets: any[], members: any[]): PafFamilyDetail {
  return {
    paf_id: row.paf_id,
    proposal_id: row.proposal_id,
    proj_cd: row.proj_cd,
    family_head_name: row.family_head_name,
    pan_hash: row.pan_hash,      // NOTE: never exposed in API response
    pan_last4: row.pan_last4,
    pan_verified: row.pan_verified,
    pan_verified_by: row.pan_verified_by,
    pan_verified_ts: row.pan_verified_ts,
    aadhaar_hash: row.aadhaar_hash,
    aadhaar_last4: row.aadhaar_last4,
    category: row.category,
    category_description: row.category_description,
    dependency_years: row.dependency_years,
    sc_st_obc: row.sc_st_obc,
    is_bpl: row.is_bpl,
    is_female_headed: row.is_female_headed,
    has_disabled_member: row.has_disabled_member,
    income_source: row.income_source,
    occupation: row.occupation,
    socioeconomic: (row.socioeconomic as Record<string, unknown>) ?? {},
    census_state: row.census_state,
    source: row.source,
    superseded_by: row.superseded_by,
    entry_by: row.entry_by,
    entry_ts: BigInt(row.entry_ts ?? 0),
    updt_by: row.updt_by,
    updt_ts: row.updt_ts ? BigInt(row.updt_ts) : null,
    assets: assets.map(rowToAsset),
    members: members.map(rowToMember),
  }
}

function rowToAsset(row: any): PafAssetRow {
  return {
    asset_id: row.asset_id,
    paf_id: row.paf_id,
    asset_class: row.asset_class,
    asset_type: row.asset_type,
    description: row.description,
    schedule_id: row.schedule_id ? BigInt(row.schedule_id) : null,
    mouza_lgd: row.mouza_lgd,
    plot_no: row.plot_no,
    geometry: row.geometry,
    quantity: Number(row.quantity),
    unit: row.unit,
    dimensions: row.dimensions,
    freeze_status: row.freeze_status,
    asset_state: row.asset_state,
    entry_ts: BigInt(row.entry_ts ?? 0),
    entry_by: row.entry_by,
  }
}

function rowToMember(row: any): PafMemberRow {
  return {
    member_id: row.member_id,
    paf_id: row.paf_id,
    member_name: row.member_name,
    relation: row.relation,
    age: row.age,
    gender: row.gender,
    aadhaar_last4: row.aadhaar_last4,
    pan_last4: row.pan_last4,
    is_dependent: row.is_dependent,
    entry_ts: BigInt(row.entry_ts ?? 0),
  }
}

// ============================================================
// Repository
// ============================================================

export class PrismaPafFamilyRepository implements IPafFamilyRepository {
  /**
   * Atomically increments the per-proposal PAF ID sequence.
   * Uses a PostgreSQL UPSERT for concurrency safety (no lost increments).
   */
  async allocatePafId(proposalId: string, projCd: string): Promise<Result<string, string>> {
    try {
      const rows = await db.$queryRaw<{ new_seq: number }[]>`
        INSERT INTO paf.paf_id_sequence (proposal_id, last_seq)
        VALUES (${proposalId}::uuid, 1)
        ON CONFLICT (proposal_id) DO UPDATE
          SET last_seq = paf.paf_id_sequence.last_seq + 1
        RETURNING last_seq AS new_seq
      `
      if (!rows.length) return Fail('paf.sequence_allocation_failed')
      const seq = rows[0].new_seq
      const pafId = `PAF/ECL/${String(seq).padStart(4, '0')}`
      return Ok(pafId)
    } catch (e) {
      return Fail(e instanceof Error ? e.message : String(e))
    }
  }

  async create(props: PafFamilyProps): Promise<Result<PafFamilyDetail, string>> {
    try {
      await db.paf_family.create({
        data: {
          paf_id: props.paf_id,
          proposal_id: props.proposal_id,
          proj_cd: props.proj_cd,
          family_head_name: props.family_head_name,
          pan_hash: props.pan_hash,
          pan_last4: props.pan_last4,
          pan_verified: props.pan_verified,
          aadhaar_hash: props.aadhaar_hash ?? null,
          aadhaar_last4: props.aadhaar_last4 ?? null,
          category: props.category,
          category_description: props.category_description ?? null,
          dependency_years: props.dependency_years ?? null,
          sc_st_obc: props.sc_st_obc ?? null,
          is_bpl: props.is_bpl ?? false,
          is_female_headed: props.is_female_headed ?? false,
          has_disabled_member: props.has_disabled_member ?? false,
          income_source: props.income_source ?? null,
          occupation: props.occupation ?? null,
          socioeconomic: (props.socioeconomic ?? {}) as any,
          census_state: props.census_state,
          source: props.source,
          entry_by: props.entry_by,
          entry_ts: BigInt(props.entry_ts),
        },
      })
      const detail = await this.findById(props.paf_id)
      if (!detail) return Fail('paf.create_returned_null')
      return Ok(detail)
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e)
      if (msg.includes('uq_paf_pan_per_proposal') || msg.includes('Unique constraint')) {
        return Fail('paf.duplicate_pan_in_proposal')
      }
      return Fail(msg)
    }
  }

  async saveDraft(pafId: string, patch: Partial<PafFamilyProps>): Promise<Result<void, string>> {
    try {
      const now = Date.now()
      await db.$queryRaw`
        UPDATE paf.paf_family SET
          family_head_name  = COALESCE(${patch.family_head_name ?? null}, family_head_name),
          category          = COALESCE(${patch.category ?? null}, category),
          category_description = COALESCE(${patch.category_description ?? null}, category_description),
          dependency_years  = COALESCE(${patch.dependency_years ?? null}, dependency_years),
          sc_st_obc         = COALESCE(${patch.sc_st_obc ?? null}, sc_st_obc),
          is_bpl            = COALESCE(${patch.is_bpl ?? null}, is_bpl),
          is_female_headed  = COALESCE(${patch.is_female_headed ?? null}, is_female_headed),
          has_disabled_member = COALESCE(${patch.has_disabled_member ?? null}, has_disabled_member),
          income_source     = COALESCE(${patch.income_source ?? null}, income_source),
          occupation        = COALESCE(${patch.occupation ?? null}, occupation),
          socioeconomic     = COALESCE(${patch.socioeconomic ? JSON.stringify(patch.socioeconomic) : null}::jsonb, socioeconomic),
          updt_by           = ${patch.updt_by ?? null},
          updt_ts           = ${now}
        WHERE paf_id = ${pafId}
          AND census_state IN ('INTAKE', 'FIELDSURVEY')
          AND superseded_by IS NULL
      `
      return Ok(undefined)
    } catch (e) {
      return Fail(e instanceof Error ? e.message : String(e))
    }
  }

  async updateCensusState(pafId: string, state: PafCensusState, updtBy: string): Promise<Result<void, string>> {
    try {
      await db.$queryRaw`
        UPDATE paf.paf_family
        SET census_state = ${state}, updt_by = ${updtBy}, updt_ts = ${Date.now()}
        WHERE paf_id = ${pafId} AND superseded_by IS NULL
      `
      return Ok(undefined)
    } catch (e) {
      return Fail(e instanceof Error ? e.message : String(e))
    }
  }

  async markPanVerified(pafId: string, verifiedBy: string, verifiedTs: bigint): Promise<Result<void, string>> {
    try {
      await db.$queryRaw`
        UPDATE paf.paf_family
        SET pan_verified = true,
            pan_verified_by = ${verifiedBy},
            pan_verified_ts = ${Number(verifiedTs)},
            updt_by = ${verifiedBy},
            updt_ts = ${Date.now()}
        WHERE paf_id = ${pafId}
      `
      return Ok(undefined)
    } catch (e) {
      return Fail(e instanceof Error ? e.message : String(e))
    }
  }

  async findById(pafId: string): Promise<PafFamilyDetail | null> {
    const rows = await db.$queryRaw<any[]>`
      SELECT * FROM paf.paf_family WHERE paf_id = ${pafId} LIMIT 1
    `
    if (!rows.length) return null
    const assets = await db.$queryRaw<any[]>`
      SELECT * FROM paf.paf_asset
      WHERE paf_id = ${pafId} AND asset_state = 'ACTIVE'
      ORDER BY entry_ts ASC
    `
    const members = await db.$queryRaw<any[]>`
      SELECT * FROM paf.paf_family_member
      WHERE paf_id = ${pafId}
      ORDER BY entry_ts ASC
    `
    return rowToFamilyDetail(rows[0], assets, members)
  }

  async listByProposal(proposalId: string, page: number, pageSize: number): Promise<{
    items: PafFamilyListItem[]
    total: number
  }> {
    const offset = (page - 1) * pageSize
    const rows = await db.$queryRaw<any[]>`
      SELECT
        f.paf_id, f.proposal_id, f.proj_cd, f.family_head_name,
        f.pan_last4, f.pan_verified, f.category, f.census_state, f.entry_ts,
        COUNT(DISTINCT a.asset_id) AS asset_count,
        COUNT(DISTINCT m.member_id) AS member_count
      FROM paf.paf_family f
      LEFT JOIN paf.paf_asset a ON a.paf_id = f.paf_id AND a.asset_state = 'ACTIVE'
      LEFT JOIN paf.paf_family_member m ON m.paf_id = f.paf_id
      WHERE f.proposal_id = ${proposalId}::uuid
        AND f.superseded_by IS NULL
      GROUP BY f.paf_id
      ORDER BY f.entry_ts DESC
      LIMIT ${pageSize} OFFSET ${offset}
    `
    const totRows = await db.$queryRaw<{ cnt: bigint }[]>`
      SELECT COUNT(*) AS cnt FROM paf.paf_family
      WHERE proposal_id = ${proposalId}::uuid AND superseded_by IS NULL
    `
    return {
      items: rows.map(r => ({
        paf_id: r.paf_id,
        proposal_id: r.proposal_id,
        proj_cd: r.proj_cd,
        family_head_name: r.family_head_name,
        pan_last4: r.pan_last4,
        pan_verified: r.pan_verified,
        category: r.category,
        census_state: r.census_state,
        entry_ts: BigInt(r.entry_ts),
        asset_count: Number(r.asset_count),
        member_count: Number(r.member_count),
      })),
      total: Number(totRows[0]?.cnt ?? 0),
    }
  }

  async findDuplicatePan(proposalId: string, panHash: string, currentPafId?: string): Promise<PafDuplicatePanResult> {
    // Hard dedupe: same proposal
    const hardRows = currentPafId
      ? await db.$queryRaw<{ paf_id: string }[]>`
          SELECT paf_id FROM paf.paf_family
          WHERE proposal_id = ${proposalId}::uuid
            AND pan_hash = ${panHash}::text
            AND superseded_by IS NULL
            AND paf_id <> ${currentPafId}::text
          LIMIT 1
        `
      : await db.$queryRaw<{ paf_id: string }[]>`
          SELECT paf_id FROM paf.paf_family
          WHERE proposal_id = ${proposalId}::uuid
            AND pan_hash = ${panHash}::text
            AND superseded_by IS NULL
          LIMIT 1
        `

    if (hardRows.length > 0) {
      return { status: 'DUPLICATE_IN_PROPOS', existing_paf_id: hardRows[0].paf_id }
    }

    // Soft dedupe: cross-proposal
    const softRows = await db.$queryRaw<{ paf_id: string }[]>`
      SELECT paf_id FROM paf.paf_family
      WHERE pan_hash = ${panHash}::text
        AND superseded_by IS NULL
        AND proposal_id <> ${proposalId}::uuid
      LIMIT 5
    `

    if (softRows.length > 0) {
      return { status: 'WARNING_CROSS_PROJECT', existing_paf_ids: softRows.map((r) => r.paf_id) }
    }

    return { status: 'ok' }
  }

  async addAsset(dto: CreateAssetDto): Promise<Result<PafAssetRow, string>> {
    try {
      // Crops are automatically EXEMPT from freeze
      const freezeStatus = PAF_EXEMPT_ASSET_CLASSES.has(dto.asset_class as any) ? 'EXEMPT' : dto.freeze_status
      await db.$queryRaw`
        INSERT INTO paf.paf_asset (
          asset_id, paf_id, asset_class, asset_type, description,
          schedule_id, mouza_lgd, plot_no, geometry,
          quantity, unit, dimensions,
          freeze_status, asset_state, entry_by, entry_ts
        ) VALUES (
          ${dto.asset_id},
          ${dto.paf_id},
          ${dto.asset_class},
          ${dto.asset_type},
          ${dto.description ?? null},
          ${dto.schedule_id ?? null},
          ${dto.mouza_lgd ?? null},
          ${dto.plot_no ?? null},
          ${dto.geometry ? JSON.stringify(dto.geometry) : null}::jsonb,
          ${dto.quantity},
          ${dto.unit},
          ${dto.dimensions ? JSON.stringify(dto.dimensions) : null}::jsonb,
          ${freezeStatus},
          'ACTIVE',
          ${dto.entry_by},
          ${Number(dto.entry_ts)}
        )
      `
      const rows = await db.$queryRaw<any[]>`SELECT * FROM paf.paf_asset WHERE asset_id = ${dto.asset_id}`
      return Ok(rowToAsset(rows[0]))
    } catch (e) {
      return Fail(e instanceof Error ? e.message : String(e))
    }
  }

  async removeAsset(assetId: string, isLocked: boolean, removedBy: string, ts: bigint, reason?: string): Promise<Result<void, string>> {
    try {
      if (isLocked) {
        // Post-lock: create supersession record (audit trail preserved)
        const supId = `SUP/${assetId}`
        await db.$queryRaw`
          UPDATE paf.paf_asset
          SET asset_state = 'SUPERSEDED', superseded_by = ${supId}, updt_by = ${removedBy}, updt_ts = ${Number(ts)}
          WHERE asset_id = ${assetId}
        `
      } else {
        // Pre-lock: hard delete (still audited via process_step_tracking)
        await db.$queryRaw`
          DELETE FROM paf.paf_asset WHERE asset_id = ${assetId}
        `
      }
      return Ok(undefined)
    } catch (e) {
      return Fail(e instanceof Error ? e.message : String(e))
    }
  }

  async addMember(dto: CreateMemberDto): Promise<Result<PafMemberRow, string>> {
    try {
      await db.$queryRaw`
        INSERT INTO paf.paf_family_member (
          member_id, paf_id, member_name, relation, age, gender,
          aadhaar_hash, aadhaar_last4, pan_hash, pan_last4,
          is_dependent, entry_by, entry_ts
        ) VALUES (
          ${dto.member_id},
          ${dto.paf_id},
          ${dto.member_name},
          ${dto.relation},
          ${dto.age ?? null},
          ${dto.gender ?? null},
          ${dto.aadhaar_hash ?? null},
          ${dto.aadhaar_last4 ?? null},
          ${dto.pan_hash ?? null},
          ${dto.pan_last4 ?? null},
          ${dto.is_dependent},
          ${dto.entry_by},
          ${Number(dto.entry_ts)}
        )
      `
      const rows = await db.$queryRaw<any[]>`SELECT * FROM paf.paf_family_member WHERE member_id = ${dto.member_id}`
      return Ok(rowToMember(rows[0]))
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e)
      if (msg.includes('uq_paf_member')) return Fail('paf.duplicate_member')
      return Fail(msg)
    }
  }

  async removeMember(memberId: string, _removedBy: string): Promise<Result<void, string>> {
    try {
      await db.$queryRaw`DELETE FROM paf.paf_family_member WHERE member_id = ${memberId}`
      return Ok(undefined)
    } catch (e) {
      return Fail(e instanceof Error ? e.message : String(e))
    }
  }

  async supersede(pafId: string, newPafId: string, updtBy: string): Promise<Result<void, string>> {
    try {
      await db.$queryRaw`
        UPDATE paf.paf_family
        SET superseded_by = ${newPafId}, census_state = 'INTAKE', updt_by = ${updtBy}, updt_ts = ${Date.now()}
        WHERE paf_id = ${pafId}
      `
      return Ok(undefined)
    } catch (e) {
      return Fail(e instanceof Error ? e.message : String(e))
    }
  }
}
