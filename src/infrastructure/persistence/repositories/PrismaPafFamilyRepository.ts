/**
 * PrismaPafFamilyRepository
 *
 * Implementation of IPafFamilyRepository using Prisma Client for paf.* schema tables.
 */
import { nowEpoch } from '@/shared/utils/epoch';
import { db } from '@/lib/db'
import { Prisma } from '@/lib/generated/prisma/client'
import { Ok, Fail, type Result } from '@/core/result/Result'
import type {
  IPafFamilyRepository,
  PafFamilyDetail,
  PafFamilyListItem,
  PafCensusStats,
  PafAssetRow,
  PafMemberRow,
  CreateAssetDto,
  CreateMemberDto,
  UpdateAssetDto,
  UpdateMemberDto,
  PafDuplicatePanResult,
  PafCardRow,
  CreatePafCardDto,
  PafMatchedSource,
  PreverifiedProfile,
} from '@/modules/paf/interfaces/IPafFamilyRepository'
import { IdentityCryptoService } from '@/core/security/IdentityCryptoService'
import type { PafFamilyProps } from '@/domain/entities/paf/PafFamily'
import type { PafCensusState } from '@/core/config/paf.config'
import { PAF_EXEMPT_ASSET_CLASSES, PAF_FILE_ENTITY_TYPES } from '@/core/config/paf.config'
import { PafId } from '@/domain/value-objects/PafId'
import { randomUUID } from 'crypto'
import { ITransactionManager, TxClient } from '@/core/database/ITransactionManager'
import { PrismaTransactionManager } from '@/infrastructure/persistence/PrismaTransactionManager'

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
    owner_id: row.owner_id ?? null,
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
    justification: row.justification ?? null,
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
    pan_hash: row.pan_hash ?? null,
    is_dependent: row.is_dependent,
    owner_id: row.owner_id ?? null,
    entry_ts: BigInt(row.entry_ts ?? 0),
  }
}

// ============================================================
// Repository
// ============================================================

export class PrismaPafFamilyRepository implements IPafFamilyRepository {
  private transactionManager: ITransactionManager

  constructor(transactionManager?: ITransactionManager) {
    this.transactionManager = transactionManager ?? new PrismaTransactionManager()
  }

  /**
   * Resolves the project code (master.project.proj_cd) for a proposal.
   * Satisfies fk_paf_family_project foreign key constraint.
   */
  async findProjectCodeByProposalId(proposalId: string): Promise<string | null> {
    try {
      if (proposalId) {
        const proposal = await db.acq_proposal.findUnique({
          where: { proposal_id: proposalId },
          select: { proj_cd: true },
        })
        if (proposal?.proj_cd) {
          return proposal.proj_cd
        }
      }
      const defaultProject = await db.project.findFirst({
        where: { isActive: true },
        select: { projCd: true },
      })
      return defaultProject?.projCd ?? '204999M9990001'
    } catch {
      return null
    }
  }

  /**
   * Allocates a unique PAF ID matching the digital card sample code:
   * Format: XXXX-AAAA-XXXX-XXXX (e.g. D763-4101-E9FD-ADC9)
   * Embeds the proposal/area code inside the ID with 48 bits of cryptographic entropy.
   * Performs collision-free database verification against paf.paf_family.
   */
  async allocatePafId(areaOrProposalId?: string): Promise<Result<string, string>> {
    try {
      let areaCd = ''
      const param = areaOrProposalId?.trim()

      if (param) {
        // If param looks like a UUID (proposalId), query proposal's area_cd
        if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(param)) {
          const proposal = await db.acq_proposal.findUnique({
            where: { proposal_id: param },
            select: { area_cd: true },
          })
          if (proposal?.area_cd) {
            areaCd = String(proposal.area_cd)
          }
        } else if (/^\d{1,6}$/.test(param)) {
          // Direct numeric area code passed (e.g. '4101' or '101')
          areaCd = param
        } else {
          // Project code or string with embedded digits
          const clean = param.replace(/[^0-9]/g, '')
          if (clean.length > 0) {
            areaCd = clean.slice(0, 4)
          }
        }
      }

      // Fail loud: missing area_cd returns named error (BR-21), never a silent default
      if (!areaCd || !areaCd.replace(/\D/g, '')) {
        return Fail('PAF_ID_AREA_REQUIRED')
      }

      // Generate unique 16-digit numeric PAF ID (DEC-11, BR-36) with embedded area code
      // Retry loop to guarantee zero database collision
      const MAX_ATTEMPTS = 5
      for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
        const candidate = PafId.generate(areaCd)
        const existing = await db.paf_family.findUnique({
          where: { paf_id: candidate },
          select: { paf_id: true },
        })
        if (!existing) {
          return Ok(candidate)
        }
      }

      return Fail(`PAF_ID_ALLOCATION_COLLISION_EXHAUSTED: Failed after ${MAX_ATTEMPTS} attempts`)
    } catch (e) {
      if (e instanceof Error && e.message === 'PAF_ID_AREA_REQUIRED') {
        return Fail('PAF_ID_AREA_REQUIRED')
      }
      return Fail(e instanceof Error ? e.message : String(e))
    }
  }

  async create(props: PafFamilyProps): Promise<Result<PafFamilyDetail, string>> {
    let currentPafId = props.paf_id
    const MAX_INSERT_ATTEMPTS = 3

    // Ensure proj_cd is a valid project in master.project to satisfy fk_paf_family_project
    let targetProjCd = props.proj_cd
    if (!targetProjCd || targetProjCd === 'ECL') {
      const resolved = await this.findProjectCodeByProposalId(props.proposal_id)
      if (resolved) {
        targetProjCd = resolved
      } else {
        targetProjCd = '204999M9990001'
      }
    }

    for (let attempt = 1; attempt <= MAX_INSERT_ATTEMPTS; attempt++) {
      try {
        await db.paf_family.create({
          data: {
            paf_id: currentPafId,
            proposal_id: props.proposal_id,
            proj_cd: targetProjCd,
            family_head_name: props.family_head_name,
            pan_hash: props.pan_hash,
            pan_last4: props.pan_last4,
            pan_verified: props.pan_verified,
            pan_verified_by: props.pan_verified_by ?? null,
            pan_verified_ts: props.pan_verified_ts ?? null,
            aadhaar_hash: props.aadhaar_hash ?? null,
            aadhaar_last4: props.aadhaar_last4 ?? null,
            owner_id: props.owner_id ?? null,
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
        const detail = await this.findById(currentPafId)
        if (!detail) return Fail('paf.create_returned_null')
        return Ok(detail)
      } catch (e: any) {
        const msg = e instanceof Error ? e.message : String(e)

        // Check if collision is on primary key paf_id (microsecond concurrency race)
        const isPafIdCollision =
          msg.includes('paf_family_pkey') ||
          msg.includes('Key (paf_id)') ||
          (e?.code === 'P2002' && (e?.meta?.target?.includes?.('paf_id') || msg.includes('paf_id')))

        if (isPafIdCollision && attempt < MAX_INSERT_ATTEMPTS) {
          const realloc = await this.allocatePafId(props.proposal_id)
          if (realloc.isSuccess) {
            currentPafId = realloc.value
            continue
          }
        }

        if (
          msg.includes('uq_paf_pan_per_proposal') ||
          msg.includes('pan_hash') ||
          (e?.code === 'P2002' && (e?.meta?.target?.includes?.('pan_hash') || e?.meta?.target?.includes?.('proposal_id')))
        ) {
          return Fail('paf.duplicate_pan_in_proposal')
        }

        if (isPafIdCollision) {
          return Fail('paf.paf_id_collision')
        }

        return Fail(msg)
      }
    }

    return Fail('paf.create_failed_after_retries')
  }

  async saveDraft(pafId: string, patch: Partial<PafFamilyProps>): Promise<Result<void, string>> {
    try {
      const now = Date.now()
      await db.$executeRaw`
        UPDATE paf.paf_family SET
          family_head_name  = COALESCE(${patch.family_head_name ?? null}, family_head_name),
          owner_id          = COALESCE(${patch.owner_id ?? null}::uuid, owner_id),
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
          AND census_state != 'LOCKED'
          AND superseded_by IS NULL
      `
      return Ok(undefined)
    } catch (e) {
      return Fail(e instanceof Error ? e.message : String(e))
    }
  }

  async updateCensusState(
    pafId: string,
    state: PafCensusState,
    updtBy: string,
    tx?: unknown
  ): Promise<Result<void, string>> {
    try {
      const client = (tx ?? db) as typeof db
      const res = await client.paf_family.updateMany({
        where: { paf_id: pafId, superseded_by: null },
        data: {
          census_state: state,
          updt_by: updtBy,
          updt_ts: BigInt(Date.now()),
        },
      })
      // A zero-row update means the family is missing or superseded. Reporting
      // success here would let a caller "lock" a record that no longer exists.
      if (!res || res.count < 1) {
        return Fail('paf.not_found_or_superseded')
      }
      return Ok(undefined)
    } catch (e) {
      return Fail(e instanceof Error ? e.message : String(e))
    }
  }

  async markPanVerified(pafId: string, verifiedBy: string, verifiedTs: bigint): Promise<Result<void, string>> {
    try {
      await db.paf_family.updateMany({
        where: { paf_id: pafId },
        data: {
          pan_verified: true,
          pan_verified_by: verifiedBy,
          pan_verified_ts: verifiedTs,
          updt_by: verifiedBy,
          updt_ts: BigInt(Date.now()),
        },
      })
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
    let cards: any[] = []
    try {
      cards = (await db.$queryRaw<any[]>`
        SELECT * FROM paf.paf_card
        WHERE paf_id = ${pafId} AND card_status = 'ACTIVE'
        ORDER BY entry_ts DESC
        LIMIT 1
      `) ?? []
    } catch {
      cards = []
    }

    let proposal: any = null
    try {
      proposal = await db.acq_proposal.findUnique({
        where: { proposal_id: rows[0].proposal_id },
        select: { notification_dt: true, gazette_s4_dt: true, gazette_s9_dt: true, proposal_dt: true },
      })
    } catch {
      proposal = null
    }

    const cutOff = proposal?.notification_dt || proposal?.gazette_s4_dt || proposal?.gazette_s9_dt || proposal?.proposal_dt || null

    const detail = rowToFamilyDetail(rows[0], assets, members)
    detail.cut_off_date = cutOff ? (cutOff instanceof Date ? cutOff.toISOString() : String(cutOff)) : null
    if (cards && cards.length) {
      (detail as any).card = cards[0]
    }
    return detail
  }

  async listByProposal(
    proposalId?: string,
    page: number = 1,
    pageSize: number = 25,
    options?: { censusState?: string; search?: string }
  ): Promise<{
    items: PafFamilyListItem[]
    total: number
    stats: PafCensusStats
  }> {
    const offset = (page - 1) * pageSize

    // Base WHERE conditions for item rows
    const conditions: Prisma.Sql[] = [Prisma.sql`f.superseded_by IS NULL`]
    if (proposalId) {
      conditions.push(Prisma.sql`f.proposal_id = ${proposalId}::uuid`)
    }
    if (options?.censusState) {
      conditions.push(Prisma.sql`f.census_state = ${options.censusState}`)
    }
    if (options?.search) {
      const s = `%${options.search}%`
      conditions.push(Prisma.sql`(f.family_head_name ILIKE ${s} OR f.paf_id ILIKE ${s})`)
    }
    const whereClause = Prisma.sql`WHERE ${Prisma.join(conditions, ' AND ')}`

    // Count query conditions (without aliases)
    const countConditions: Prisma.Sql[] = [Prisma.sql`superseded_by IS NULL`]
    if (proposalId) {
      countConditions.push(Prisma.sql`proposal_id = ${proposalId}::uuid`)
    }
    if (options?.censusState) {
      countConditions.push(Prisma.sql`census_state = ${options.censusState}`)
    }
    if (options?.search) {
      const s = `%${options.search}%`
      countConditions.push(Prisma.sql`(family_head_name ILIKE ${s} OR paf_id ILIKE ${s})`)
    }
    const countWhereClause = Prisma.sql`WHERE ${Prisma.join(countConditions, ' AND ')}`

    // Stats conditions (proposal-scoped, independent of search / status filters)
    const statsConditions: Prisma.Sql[] = [Prisma.sql`superseded_by IS NULL`]
    if (proposalId) {
      statsConditions.push(Prisma.sql`proposal_id = ${proposalId}::uuid`)
    }
    const statsWhereClause = Prisma.sql`WHERE ${Prisma.join(statsConditions, ' AND ')}`

    const [rows, totRows, statRows] = await Promise.all([
      db.$queryRaw<any[]>`
        SELECT
          f.paf_id, f.proposal_id, f.proj_cd, f.family_head_name,
          f.pan_last4, f.pan_verified, f.category, f.census_state, f.entry_ts,
          COUNT(DISTINCT a.asset_id) AS asset_count,
          COUNT(DISTINCT m.member_id) AS member_count
        FROM paf.paf_family f
        LEFT JOIN paf.paf_asset a ON a.paf_id = f.paf_id AND a.asset_state = 'ACTIVE'
        LEFT JOIN paf.paf_family_member m ON m.paf_id = f.paf_id
        ${whereClause}
        GROUP BY f.paf_id
        ORDER BY f.entry_ts DESC
        LIMIT ${pageSize} OFFSET ${offset}
      `,
      db.$queryRaw<{ cnt: bigint }[]>`
        SELECT COUNT(*) AS cnt FROM paf.paf_family
        ${countWhereClause}
      `,
      db.$queryRaw<{ census_state: string; count: bigint }[]>`
        SELECT census_state, COUNT(*) AS count
        FROM paf.paf_family
        ${statsWhereClause}
        GROUP BY census_state
      `,
    ])

    let totalCount = 0
    let verifiedCount = 0
    let lockedCount = 0
    let pendingCount = 0

    for (const r of statRows) {
      const c = Number(r.count)
      totalCount += c
      if (r.census_state === 'VERIFIED' || r.census_state === 'VERIFICATION') {
        verifiedCount += c
      } else if (r.census_state === 'LOCKED') {
        lockedCount += c
      } else {
        pendingCount += c
      }
    }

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
      stats: {
        total: totalCount,
        verified: verifiedCount,
        locked: lockedCount,
        pending: pendingCount,
      },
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

    // Cross-DB Identity Verification & Auto-Attestation
    let is_preverified = false
    let matched_source: PafMatchedSource | undefined
    let matched_owner_id: string | null = null
    const profile: PreverifiedProfile = {}

    // a) master.land_owner (where pan_hash = :panHash)
    try {
      const landOwners = await db.$queryRaw<
        Array<{
          owner_id: string
          full_name: string
          caste_category: string | null
          occupation: string | null
          present_address: string | null
          permanent_address: string | null
        }>
      >`
        SELECT owner_id, full_name, caste_category, occupation, present_address, permanent_address
        FROM master.land_owner
        WHERE pan_hash = ${panHash}::text
        LIMIT 1
      `
      if (landOwners.length > 0) {
        const lo = landOwners[0]
        is_preverified = true
        matched_source = 'LAND_OWNER'
        matched_owner_id = lo.owner_id
        if (lo.full_name) profile.family_head_name = lo.full_name
        if (lo.caste_category) profile.caste_category = lo.caste_category
        if (lo.occupation) profile.occupation = lo.occupation
        const addr = lo.present_address || lo.permanent_address
        if (addr) profile.address = addr
      }
    } catch {
      // Continue next source
    }

    // b) citizen.account (where pan_hash = :panHash)
    try {
      const citizenAccounts = await db.$queryRaw<
        Array<{
          id: string
          owner_id: string | null
          full_name: string
          mobile_number_enc: string | null
          date_of_birth: string | null
          father_husband_name: string | null
          gender: string | null
          status: string
        }>
      >`
        SELECT id, owner_id, full_name, mobile_number_enc, date_of_birth, father_husband_name, gender, status
        FROM citizen.account
        WHERE pan_hash = ${panHash}::text
        LIMIT 1
      `
      if (citizenAccounts.length > 0) {
        const ca = citizenAccounts[0]
        if (!is_preverified) {
          is_preverified = true
          matched_source = 'CITIZEN'
        }
        if (!matched_owner_id && ca.owner_id) {
          matched_owner_id = ca.owner_id
        }
        if (!profile.family_head_name && ca.full_name) {
          profile.family_head_name = ca.full_name
        }
        if (!profile.gender && ca.gender) {
          profile.gender = ca.gender
        }
        if (ca.mobile_number_enc && !profile.contact_number) {
          try {
            profile.contact_number = IdentityCryptoService.decrypt(ca.mobile_number_enc)
          } catch {
            profile.contact_number = null
          }
        }
        if (!profile.date_of_birth && ca.date_of_birth) {
          profile.date_of_birth = ca.date_of_birth
        }
        if (!profile.father_spouse_name && ca.father_husband_name) {
          profile.father_spouse_name = ca.father_husband_name
        }
      }
    } catch {
      // Continue next source
    }

    // c) employment.application / employment.nominee_pool (where nominee_pan_hash = :panHash)
    try {
      const empApps = await db.$queryRaw<
        Array<{
          application_id: string
          nominee_name: string
          nominee_gender: string | null
          nominee_category: string | null
          nominee_dob: Date | string | null
          nominee_address: string | null
          nominee_phone: string | null
          nominee_owner_id: string | null
        }>
      >`
        SELECT application_id, nominee_name, nominee_gender, nominee_category, nominee_dob, nominee_address, nominee_phone, nominee_owner_id
        FROM employment.application
        WHERE nominee_pan_hash = ${panHash}::text
        LIMIT 1
      `
      if (empApps.length > 0) {
        const ea = empApps[0]
        if (!is_preverified) {
          is_preverified = true
          matched_source = 'NOMINEE'
        }
        if (!matched_owner_id && ea.nominee_owner_id) {
          matched_owner_id = ea.nominee_owner_id
        }
        if (!profile.family_head_name && ea.nominee_name) {
          profile.family_head_name = ea.nominee_name
        }
        if (!profile.gender && ea.nominee_gender) {
          profile.gender = ea.nominee_gender
        }
        if (!profile.caste_category && ea.nominee_category) {
          profile.caste_category = ea.nominee_category
        }
        if (!profile.date_of_birth && ea.nominee_dob) {
          profile.date_of_birth =
            ea.nominee_dob instanceof Date
              ? ea.nominee_dob.toISOString().split('T')[0]
              : String(ea.nominee_dob)
        }
        if (!profile.address && ea.nominee_address) {
          profile.address = ea.nominee_address
        }
        if (!profile.contact_number && ea.nominee_phone) {
          profile.contact_number = ea.nominee_phone
        }
      } else {
        const nominees = await db.$queryRaw<
          Array<{
            pool_id: string
            nominee_name: string
            owner_id: string | null
          }>
        >`
          SELECT pool_id, nominee_name, owner_id
          FROM employment.nominee_pool
          WHERE nominee_pan_hash = ${panHash}::text
          LIMIT 1
        `
        if (nominees.length > 0) {
          const np = nominees[0]
          if (!is_preverified) {
            is_preverified = true
            matched_source = 'NOMINEE'
          }
          if (!matched_owner_id && np.owner_id) {
            matched_owner_id = np.owner_id
          }
          if (!profile.family_head_name && np.nominee_name) {
            profile.family_head_name = np.nominee_name
          }
        }
      }
    } catch {
      // Continue next source
    }

    // d) claims.form_i_claim / claims.share_register (where pan_hash = :panHash)
    try {
      const claims = await db.$queryRaw<
        Array<{
          id: string | null
          claimant_name: string | null
          owner_id: string | null
          caste_category: string | null
          occupation: string | null
          present_address: string | null
          permanent_address: string | null
          bank_name: string | null
          bank_branch: string | null
          bank_account_number: string | null
          bank_ifsc: string | null
          sr_claimant_name: string | null
          sr_owner_id: string | null
        }>
      >`
        SELECT c.id, c.claimant_name, c.owner_id, c.caste_category, c.occupation,
               c.present_address, c.permanent_address, c.bank_name, c.bank_branch,
               c.bank_account_number, c.bank_ifsc,
               sr.claimant_name as sr_claimant_name, sr.owner_id as sr_owner_id
        FROM claims.share_register sr
        LEFT JOIN claims.form_i_claim c ON (sr.claim_id = c.id OR sr.share_reg_id = c.share_reg_id)
        WHERE sr.pan_hash = ${panHash}::text
        LIMIT 1
      `
      if (claims.length > 0) {
        const cl = claims[0]
        if (!is_preverified) {
          is_preverified = true
          matched_source = 'CLAIM'
        }
        if (!matched_owner_id && (cl.owner_id || cl.sr_owner_id)) {
          matched_owner_id = cl.owner_id || cl.sr_owner_id
        }
        if (!profile.family_head_name && (cl.claimant_name || cl.sr_claimant_name)) {
          profile.family_head_name = cl.claimant_name || cl.sr_claimant_name
        }
        if (!profile.caste_category && cl.caste_category) {
          profile.caste_category = cl.caste_category
        }
        if (!profile.occupation && cl.occupation) {
          profile.occupation = cl.occupation
        }
        const cAddr = cl.present_address || cl.permanent_address
        if (!profile.address && cAddr) {
          profile.address = cAddr
        }
        if (!profile.bank_details && (cl.bank_name || cl.bank_account_number || cl.bank_ifsc)) {
          profile.bank_details = {
            bank_name: cl.bank_name || null,
            account_number: cl.bank_account_number || null,
            ifsc_code: cl.bank_ifsc || null,
            branch_name: cl.bank_branch || null,
            account_type: 'SAVINGS',
          }
        }
      }
    } catch {
      // Continue next source
    }

    // e) paf.paf_family (where pan_hash = :panHash AND pan_verified = true)
    try {
      const pafRows = await db.$queryRaw<
        Array<{
          paf_id: string
          family_head_name: string
          gender: string | null
          sc_st_obc: string | null
          occupation: string | null
          owner_id: string | null
          socioeconomic: any
          is_female_headed: boolean | null
        }>
      >`
        SELECT paf_id, family_head_name, gender, sc_st_obc, occupation, owner_id, socioeconomic, is_female_headed
        FROM paf.paf_family
        WHERE pan_hash = ${panHash}::text
          AND pan_verified = true
          AND superseded_by IS NULL
        LIMIT 1
      `
      if (pafRows.length > 0) {
        const pf = pafRows[0]
        if (!is_preverified) {
          is_preverified = true
          matched_source = 'PAF'
        }
        if (!matched_owner_id && pf.owner_id) {
          matched_owner_id = pf.owner_id
        }
        if (!profile.family_head_name && pf.family_head_name) {
          profile.family_head_name = pf.family_head_name
        }
        if (!profile.gender && (pf.gender || pf.is_female_headed)) {
          profile.gender = pf.gender || (pf.is_female_headed ? 'F' : 'M')
        }
        if (!profile.caste_category && pf.sc_st_obc) {
          profile.caste_category = pf.sc_st_obc
        }
        if (!profile.occupation && pf.occupation) {
          profile.occupation = pf.occupation
        }
        const socio = typeof pf.socioeconomic === 'object' && pf.socioeconomic !== null ? pf.socioeconomic : {}
        if (!profile.contact_number && socio.contact_number) {
          profile.contact_number = socio.contact_number
        }
        if (!profile.date_of_birth && socio.date_of_birth) {
          profile.date_of_birth = socio.date_of_birth
        }
        if (!profile.father_spouse_name && socio.father_spouse_name) {
          profile.father_spouse_name = socio.father_spouse_name
        }
        if (!profile.bank_details && socio.bank_details) {
          const bd = socio.bank_details
          let accNum = bd.account_number || null
          if (!accNum && bd.bank_account_enc) {
            try {
              accNum = IdentityCryptoService.decrypt(bd.bank_account_enc)
            } catch {
              accNum = bd.bank_account_masked || null
            }
          }
          profile.bank_details = {
            bank_name: bd.bank_name || null,
            account_number: accNum || bd.bank_account_masked || null,
            ifsc_code: bd.ifsc_code || null,
            branch_name: bd.branch_name || null,
            account_type: bd.account_type || 'SAVINGS',
          }
        }
      }
    } catch {
      // Continue next source
    }

    // f) public.bank_account (where pan_hash = :panHash)
    try {
      const bankAccounts = await db.$queryRaw<
        Array<{
          bank_name: string | null
          branch_name: string | null
          account_number_mask: string | null
          account_number_enc: any
          ifsc_code: string | null
          account_type: string | null
          account_holder_name: string | null
        }>
      >`
        SELECT bank_name, branch_name, account_number_mask, account_number_enc, ifsc_code, account_type, account_holder_name
        FROM public.bank_account
        WHERE pan_hash = ${panHash}::text
          AND is_active = true
        LIMIT 1
      `
      if (bankAccounts.length > 0) {
        const ba = bankAccounts[0]
        if (!is_preverified) {
          is_preverified = true
          matched_source = 'LAND_OWNER'
        }
        if (!profile.family_head_name && ba.account_holder_name) {
          profile.family_head_name = ba.account_holder_name
        }
        if (!profile.bank_details && (ba.bank_name || ba.account_number_mask || ba.ifsc_code)) {
          let accNum = ba.account_number_mask || null
          if (ba.account_number_enc) {
            try {
              const encStr = Buffer.isBuffer(ba.account_number_enc)
                ? ba.account_number_enc.toString('utf8')
                : String(ba.account_number_enc)
              const dec = IdentityCryptoService.decrypt(encStr)
              if (dec) accNum = dec
            } catch {
              // fallback
            }
          }
          profile.bank_details = {
            bank_name: ba.bank_name || null,
            account_number: accNum,
            ifsc_code: ba.ifsc_code || null,
            branch_name: ba.branch_name || null,
            account_type: ba.account_type || 'SAVINGS',
          }
        }
      }
    } catch {
      // Continue
    }

    // If land_owner wasn't the first match, verify if land_owner exists to link matched_owner_id
    if (!matched_owner_id) {
      try {
        const lo = await this.findLandOwnerByPanHash(panHash)
        if (lo?.owner_id) {
          matched_owner_id = lo.owner_id
        }
      } catch {
        // Ignore
      }
    }

    const baseResult: PafDuplicatePanResult =
      softRows.length > 0
        ? { status: 'WARNING_CROSS_PROJECT', existing_paf_ids: softRows.map((r) => r.paf_id) }
        : { status: 'ok' }

    if (is_preverified) {
      baseResult.is_preverified = true
      baseResult.matched_source = matched_source
      baseResult.matched_owner_id = matched_owner_id
      baseResult.profile = profile
    }

    return baseResult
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

      const dims = (dto.dimensions || {}) as Record<string, any>
      const photoId = dims.photo_file_id
      if (photoId && typeof photoId === 'string') {
        try {
          await db.file_attachment.upsert({
            where: {
              file_id_entity_type_entity_id: {
                file_id: photoId,
                entity_type: PAF_FILE_ENTITY_TYPES.ASSET,
                entity_id: dto.asset_id,
              },
            },
            create: {
              file_attachment_id: randomUUID(),
              file_id: photoId,
              entity_type: PAF_FILE_ENTITY_TYPES.ASSET,
              entity_id: dto.asset_id,
              module: 'paf',
              attached_by: dto.entry_by,
              updt_ts: new Date(),
            },
            update: {
              updt_ts: new Date(),
            },
          })
        } catch {}
      }

      const rows = await db.$queryRaw<any[]>`SELECT * FROM paf.paf_asset WHERE asset_id = ${dto.asset_id}`
      return Ok(rowToAsset(rows[0]))
    } catch (e) {
      return Fail(e instanceof Error ? e.message : String(e))
    }
  }

  async updateAsset(assetId: string, dto: UpdateAssetDto): Promise<Result<PafAssetRow, string>> {
    try {
      const data: Record<string, any> = {}
      if (dto.asset_class !== undefined) data.asset_class = dto.asset_class
      if (dto.asset_type !== undefined) data.asset_type = dto.asset_type
      if (dto.description !== undefined) data.description = dto.description
      if (dto.quantity !== undefined) data.quantity = dto.quantity
      if (dto.unit !== undefined) data.unit = dto.unit
      if (dto.plot_no !== undefined) data.plot_no = dto.plot_no
      if (dto.schedule_id !== undefined) data.schedule_id = dto.schedule_id ? BigInt(dto.schedule_id) : null
      if (dto.mouza_lgd !== undefined) data.mouza_lgd = dto.mouza_lgd ? BigInt(dto.mouza_lgd) : null
      if (dto.dimensions !== undefined) data.dimensions = dto.dimensions
      if (dto.geometry !== undefined) data.geometry = dto.geometry
      if (dto.justification !== undefined) data.justification = dto.justification
      if (dto.updt_by !== undefined) data.updt_by = dto.updt_by
      data.updt_ts = BigInt(Date.now())

      await db.paf_asset.update({
        where: { asset_id: assetId },
        data,
      })

      if (dto.dimensions) {
        const photoId = (dto.dimensions as any).photo_file_id
        if (photoId && typeof photoId === 'string') {
          try {
            await db.file_attachment.upsert({
              where: {
                file_id_entity_type_entity_id: {
                  file_id: photoId,
                  entity_type: PAF_FILE_ENTITY_TYPES.ASSET,
                  entity_id: assetId,
                },
              },
              create: {
                file_attachment_id: randomUUID(),
                file_id: photoId,
                entity_type: PAF_FILE_ENTITY_TYPES.ASSET,
                entity_id: assetId,
                module: 'paf',
                attached_by: dto.updt_by || 'system',
                updt_ts: new Date(),
              },
              update: {
                updt_ts: new Date(),
              },
            })
          } catch {}
        }
      }

      const rows = await db.$queryRaw<any[]>`SELECT * FROM paf.paf_asset WHERE asset_id = ${assetId}`
      if (!rows.length) return Fail('paf.asset_not_found')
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

  async updateAssetJustification(assetId: string, justification: string, updtBy: string): Promise<Result<void, string>> {
    try {
      await db.$executeRaw`
        UPDATE paf.paf_asset
        SET justification = ${justification}, updt_by = ${updtBy}, updt_ts = ${Date.now()}
        WHERE asset_id = ${assetId}
      `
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

  async updateMember(memberId: string, dto: UpdateMemberDto): Promise<Result<PafMemberRow, string>> {
    try {
      const data: Record<string, any> = {}
      if (dto.member_name !== undefined) data.member_name = dto.member_name
      if (dto.relation !== undefined) data.relation = dto.relation
      if (dto.age !== undefined) data.age = dto.age
      if (dto.gender !== undefined) data.gender = dto.gender
      if (dto.is_dependent !== undefined) data.is_dependent = dto.is_dependent
      if (dto.pan_hash !== undefined) data.pan_hash = dto.pan_hash
      if (dto.pan_last4 !== undefined) data.pan_last4 = dto.pan_last4
      if (dto.aadhaar_hash !== undefined) data.aadhaar_hash = dto.aadhaar_hash
      if (dto.aadhaar_last4 !== undefined) data.aadhaar_last4 = dto.aadhaar_last4
      if (dto.owner_id !== undefined) data.owner_id = dto.owner_id

      await db.paf_family_member.update({
        where: { member_id: memberId },
        data,
      })

      const rows = await db.$queryRaw<any[]>`SELECT * FROM paf.paf_family_member WHERE member_id = ${memberId}`
      if (!rows.length) return Fail('paf.member_not_found')
      return Ok(rowToMember(rows[0]))
    } catch (e) {
      return Fail(e instanceof Error ? e.message : String(e))
    }
  }

  async removeMember(memberId: string, _removedBy: string): Promise<Result<void, string>> {
    try {
      await db.paf_family_member.deleteMany({
        where: { member_id: memberId },
      })
      return Ok(undefined)
    } catch (e) {
      return Fail(e instanceof Error ? e.message : String(e))
    }
  }

  async saveMembers(pafId: string, members: CreateMemberDto[]): Promise<Result<void, string>> {
      try {
        await this.transactionManager.runInTransaction(async (tx: TxClient) => {
          const incomingIds = members.map((m) => m.member_id)
        await tx.paf_family_member.deleteMany({
          where: {
            paf_id: pafId,
            member_id: { notIn: incomingIds },
          },
        })
        // Preserve upsert semantics without N round-trips: update existing rows,
      // bulk-insert only the new ones (entry_ts is set exactly once, on create).
      const existingMemberIds = new Set(
        (
          await tx.paf_family_member.findMany({
            where: { member_id: { in: members.map((m) => m.member_id) } },
            select: { member_id: true },
          })
        ).map((r) => r.member_id),
      )

      for (const m of members.filter((m) => existingMemberIds.has(m.member_id))) {
        await tx.paf_family_member.updateMany({
          where: { member_id: m.member_id },
          data: {
            member_name: m.member_name,
            relation: m.relation,
            age: m.age ?? null,
            gender: m.gender ?? null,
            aadhaar_hash: m.aadhaar_hash ?? null,
            aadhaar_last4: m.aadhaar_last4 ?? null,
            pan_hash: m.pan_hash ?? null,
            pan_last4: m.pan_last4 ?? null,
            is_dependent: m.is_dependent,
            ...(m.owner_id !== undefined ? { owner_id: m.owner_id } : {}),
          },
        })
      }

      const newMembers = members.filter((m) => !existingMemberIds.has(m.member_id))
      if (newMembers.length > 0) {
        await tx.paf_family_member.createMany({
          data: newMembers.map((m) => ({
            member_id: m.member_id,
            paf_id: m.paf_id,
            member_name: m.member_name,
            relation: m.relation,
            age: m.age ?? null,
            gender: m.gender ?? null,
            aadhaar_hash: m.aadhaar_hash ?? null,
            aadhaar_last4: m.aadhaar_last4 ?? null,
            pan_hash: m.pan_hash ?? null,
            pan_last4: m.pan_last4 ?? null,
            is_dependent: m.is_dependent,
            owner_id: m.owner_id ?? null,
            entry_by: m.entry_by,
            entry_ts: BigInt(m.entry_ts),
          })),
        })
      }
    })
    return Ok(undefined)
    } catch (e: any) {
      return Fail(e.message ?? 'Failed to save members')
    }
  }

  async saveAssets(pafId: string, assets: CreateAssetDto[]): Promise<Result<void, string>> {
      try {
        await this.transactionManager.runInTransaction(async (tx: TxClient) => {
          const incomingIds = assets.map((a) => a.asset_id)
        await tx.paf_asset.deleteMany({
          where: {
            paf_id: pafId,
            asset_id: { notIn: incomingIds },
          },
        })
        // Same upsert-preserving split as saveMembers: existing rows update,
      // new rows bulk-insert. Per-row conditional updates (freeze_status only
      // when provided, justification only when defined) are preserved exactly.
      const existingAssetIds = new Set(
        (
          await tx.paf_asset.findMany({
            where: { asset_id: { in: assets.map((a) => a.asset_id) } },
            select: { asset_id: true },
          })
        ).map((r) => r.asset_id),
      )

      for (const a of assets.filter((a) => existingAssetIds.has(a.asset_id))) {
        const freezeStatus = PAF_EXEMPT_ASSET_CLASSES.has(a.asset_class as any) ? 'EXEMPT' : a.freeze_status
        await tx.paf_asset.updateMany({
          where: { asset_id: a.asset_id },
          data: {
            asset_class: a.asset_class,
            asset_type: a.asset_type,
            description: a.description ?? null,
            schedule_id: a.schedule_id ? BigInt(a.schedule_id) : null,
            mouza_lgd: a.mouza_lgd ? BigInt(a.mouza_lgd) : null,
            plot_no: a.plot_no ?? null,
            geometry: (a.geometry ?? undefined) as any,
            quantity: a.quantity as any,
            unit: a.unit,
            dimensions: (a.dimensions ?? undefined) as any,
            ...(a.freeze_status ? { freeze_status: freezeStatus } : {}),
            ...(a.justification !== undefined ? { justification: a.justification } : {}),
            updt_by: a.entry_by,
            updt_ts: nowEpoch(),
          },
        })
      }

      const newAssets = assets.filter((a) => !existingAssetIds.has(a.asset_id))
      if (newAssets.length > 0) {
        await tx.paf_asset.createMany({
          data: newAssets.map((a) => ({
            asset_id: a.asset_id,
            paf_id: a.paf_id,
            asset_class: a.asset_class,
            asset_type: a.asset_type,
            description: a.description ?? null,
            schedule_id: a.schedule_id ? BigInt(a.schedule_id) : null,
            mouza_lgd: a.mouza_lgd ? BigInt(a.mouza_lgd) : null,
            plot_no: a.plot_no ?? null,
            geometry: (a.geometry ?? undefined) as any,
            quantity: a.quantity as any,
            unit: a.unit,
            dimensions: (a.dimensions ?? undefined) as any,
            freeze_status: PAF_EXEMPT_ASSET_CLASSES.has(a.asset_class as any) ? 'EXEMPT' : a.freeze_status,
            justification: a.justification ?? null,
            entry_by: a.entry_by,
            entry_ts: BigInt(a.entry_ts),
          })),
        })
      }

      for (const a of assets) {
        const dims = (a.dimensions || {}) as Record<string, any>
        const photoId = dims.photo_file_id
        if (photoId && typeof photoId === 'string') {
          try {
            await tx.file_attachment.upsert({
              where: {
                file_id_entity_type_entity_id: {
                  file_id: photoId,
                  entity_type: PAF_FILE_ENTITY_TYPES.ASSET,
                  entity_id: a.asset_id,
                },
              },
              create: {
                file_attachment_id: randomUUID(),
                file_id: photoId,
                entity_type: PAF_FILE_ENTITY_TYPES.ASSET,
                entity_id: a.asset_id,
                module: 'paf',
                attached_by: a.entry_by,
                updt_ts: new Date(),
              },
              update: {
                updt_ts: new Date(),
              },
            })
          } catch {}
        }
      }
    })
    return Ok(undefined)
    } catch (e: any) {
      return Fail(e.message ?? 'Failed to save assets')
    }
  }

  async supersede(pafId: string, newPafId: string, updtBy: string): Promise<Result<void, string>> {
    try {
      await db.paf_family.updateMany({
        where: { paf_id: pafId },
        data: {
          superseded_by: newPafId,
          updt_by: updtBy,
          updt_ts: BigInt(Date.now()),
        },
      })
      return Ok(undefined)
    } catch (e) {
      return Fail(e instanceof Error ? e.message : String(e))
    }
  }

  async findByPanHash(proposalId: string, panHash: string): Promise<PafFamilyDetail | null> {
    const rows = await db.$queryRaw<any[]>`
      SELECT * FROM paf.paf_family
      WHERE proposal_id = ${proposalId}::uuid
        AND pan_hash = ${panHash}::text
        AND superseded_by IS NULL
      LIMIT 1
    `
    if (!rows.length) return null
    const pafId = rows[0].paf_id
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

  async findByCitizen(panHash: string, ownerId?: string | null): Promise<PafFamilyDetail[]> {
    const cleanPan = panHash?.trim()
    const cleanOwner = ownerId?.trim()

    const orConditions: any[] = []
    if (cleanPan) {
      orConditions.push({ pan_hash: cleanPan })
      orConditions.push({
        paf_family_member: {
          some: { pan_hash: cleanPan },
        },
      })
    }
    if (cleanOwner) {
      orConditions.push({ owner_id: cleanOwner })
      orConditions.push({
        paf_family_member: {
          some: { owner_id: cleanOwner },
        },
      })
    }
    if (orConditions.length === 0) {
      return []
    }

    const rows = await db.paf_family.findMany({
      where: {
        OR: orConditions,
        superseded_by: null,
      },
      include: {
        paf_family_member: {
          orderBy: { entry_ts: 'asc' },
        },
        paf_card: true,
        paf_asset: {
          where: { asset_state: 'ACTIVE' },
          orderBy: { entry_ts: 'asc' },
        },
      },
      orderBy: { entry_ts: 'desc' },
    })

    return rows.map((r) => {
      const detail = rowToFamilyDetail(r, r.paf_asset, r.paf_family_member)
      if (r.paf_card && r.paf_card.card_status === 'ACTIVE') {
        (detail as any).card = r.paf_card
      }
      return detail
    })
  }

  async findLandOwnerByPanHash(panHash: string): Promise<{ owner_id: string } | null> {
    try {
      const rows = await db.$queryRaw<{ owner_id: string }[]>`
        SELECT owner_id FROM master.land_owner
        WHERE pan_hash = ${panHash}::text
        LIMIT 1
      `
      return rows.length ? { owner_id: rows[0].owner_id } : null
    } catch {
      return null
    }
  }

  async transaction<T>(fn: (tx: TxClient) => Promise<T>): Promise<T> {
      return this.transactionManager.runInTransaction(fn, { timeout: 20_000 } as any)
    }

  async getActiveCard(pafId: string, tx?: unknown): Promise<PafCardRow | null> {
    return this.getActiveCardByPafId(pafId, tx)
  }

  async getActiveCardByPafId(pafId: string, tx?: unknown): Promise<PafCardRow | null> {
    try {
      const client = (tx ?? db) as typeof db
      const rows = await client.$queryRaw<any[]>`
        SELECT * FROM paf.paf_card
        WHERE paf_id = ${pafId}
          AND card_status = 'ACTIVE'
          AND superseded_by IS NULL
        LIMIT 1
      `
      if (!rows.length) return null
      const r = rows[0]
      return {
        card_id: r.card_id,
        paf_id: r.paf_id,
        card_no: r.card_no,
        card_type: r.card_type,
        card_status: r.card_status,
        issued_ts: r.issued_ts ? BigInt(r.issued_ts) : null,
        issued_by: r.issued_by ?? null,
        card_data: typeof r.card_data === 'string' ? JSON.parse(r.card_data) : (r.card_data ?? {}),
        qr_code_data: r.qr_code_data ?? null,
        superseded_by: r.superseded_by ?? null,
        entry_by: r.entry_by,
        entry_ts: BigInt(r.entry_ts ?? 0),
        updt_by: r.updt_by ?? null,
        updt_ts: r.updt_ts ? BigInt(r.updt_ts) : null,
      }
    } catch {
      return null
    }
  }

  async createCard(dto: CreatePafCardDto, tx?: unknown): Promise<Result<PafCardRow, string>> {
    try {
      const client = (tx ?? db) as typeof db
      const cardId = dto.card_id || randomUUID()
      const cardType = dto.card_type ?? 'ORIGINAL'
      const cardStatus = dto.card_status ?? 'ACTIVE'
      const issuedTs = dto.issued_ts ? Number(dto.issued_ts) : Date.now()
      const entryTs = dto.entry_ts ? Number(dto.entry_ts) : Date.now()
      const cardDataJson = JSON.stringify(dto.card_data ?? {})
      const qrData = dto.qr_code_data ?? null

      await client.$executeRaw`
        INSERT INTO paf.paf_card (
          card_id, paf_id, card_no, card_type, card_status,
          issued_ts, issued_by, card_data, qr_code_data,
          entry_by, entry_ts
        ) VALUES (
          ${cardId}::uuid, ${dto.paf_id}, ${dto.card_no}, ${cardType}, ${cardStatus},
          ${issuedTs}, ${dto.issued_by}, ${cardDataJson}::jsonb, ${qrData},
          ${dto.entry_by}, ${entryTs}
        )
      `

      return Ok({
        card_id: cardId,
        paf_id: dto.paf_id,
        card_no: dto.card_no,
        card_type: cardType,
        card_status: cardStatus,
        issued_ts: BigInt(issuedTs),
        issued_by: dto.issued_by,
        card_data: dto.card_data,
        qr_code_data: qrData,
        superseded_by: null,
        entry_by: dto.entry_by,
        entry_ts: BigInt(entryTs),
        updt_by: null,
        updt_ts: null,
      })
    } catch (e: any) {
      return Fail(e.message ?? 'Failed to create PAF card')
    }
  }

  async supersedeCard(
    oldCardId: string,
    newCardId: string,
    updtBy: string,
    tx?: unknown
  ): Promise<Result<void, string>> {
    try {
      const client = (tx ?? db) as typeof db
      const affected = await client.$executeRaw`
        UPDATE paf.paf_card
        SET card_status = 'REPLACED',
            superseded_by = ${newCardId}::uuid,
            updt_by = ${updtBy},
            updt_ts = ${Date.now()}
        WHERE card_id = ${oldCardId}::uuid
      `
      if (typeof affected === 'number' && affected < 1) {
        return Fail('paf.card_not_found_for_supersession')
      }
      return Ok(undefined)
    } catch (e: any) {
      return Fail(e.message ?? 'Failed to supersede PAF card')
    }
  }
}
