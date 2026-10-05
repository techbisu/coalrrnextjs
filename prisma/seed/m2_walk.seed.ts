import { createRawPrismaClient } from '@/lib/prisma-client'
import type { PrismaClient } from '@/lib/generated/prisma/client'
import { nowEpoch } from '@/shared/utils/epoch'
import bcrypt from 'bcrypt'

/**
 * M2 Readiness Mission — T1 Walk World Seed
 *
 * Extends (never duplicates) the base seeds:
 *   - user.seed.ts already seeds the BANKOLA (4101/4103) desk roster + HQ GMs
 *     + Super Admin with correct user_org_scope rows.
 *   - role.seed.ts seeds roles BUT WIPES model_has_role and defaults any
 *     unmapped user to 'Super Administrator' — so this seed RE-ANCHORS the
 *     demo roster's canonical roles and assigns roles to the new users below.
 *
 * Adds the pieces the T2/T3 walks need that no other seed provides:
 *   1. Adjacent-mine desk users (mine M999 / area 4999 'E2E TEST AREA UI') —
 *      same six canonical roles the Form-VII adjacent signatory permissions
 *      (form_vii.sign.adjacent_*) are granted to. M999 is cross-area from the
 *      BANKOLA proposals → also serves as the MULTI_TARGET leg.
 *   2. Wrong-area negative users (area 4151 JHANJRA) for every area-tier role —
 *      scope-negative tests (T3) assert they cannot see/act on 4101 proposals.
 *   3. Role re-anchoring for the base demo roster (post role.seed wipe).
 *   4. Locked-project verification (M1 baseline lock: project.status = 1).
 *   5. Master-data verification (mouza + landtype presence) — fail-loud, no
 *      silent empty walks (BR-21 discipline applied to seed data).
 *
 * Idempotent: upserts keyed on natural keys; scope rows guarded against the
 * (observed) duplicate-scope seed hazard.
 *
 * Standalone-runnable: `npx tsx prisma/seed/m2_walk.seed.ts`
 * (run via the orchestrator too — registered AFTER seedRole in index.ts).
 */

const PASSWORD_HASH = bcrypt.hashSync('demo1234', 12)

/** Adjacent-mine desks (Form-VII cross-colliery leg). Mine M999 sits in area 4999. */
const ADJACENT_MINE_CD = 'M999'
const ADJACENT_AREA_CD = '4999'
/** Wrong-area negatives live in JHANJRA (4151) — real area, away from 4101. */
const WRONG_AREA_CD = '4151'
/** The purchasing side (existing proposals live here). */
const PURCHASE_MINE_CD = '4103'
const PURCHASE_AREA_CD = '4101'

interface DeskUser {
  email: string
  name: string
  designation: string
  role: string
  scope: { level: 'UNIT' | 'AREA' | 'HQ'; areaCd: string | null; mineCd: string | null }
}

const NEW_USERS: DeskUser[] = [
  // Adjacent-mine desks (E2E TEST COLLIERY M999) — one per adjacent signatory role
  { email: 'adj.landclerk@coalrr.gov.in', name: 'Adjacent Land Clerk', designation: 'Land Clerk (Adjacent Mine)', role: 'Land Clerk', scope: { level: 'UNIT', areaCd: ADJACENT_AREA_CD, mineCd: ADJACENT_MINE_CD } },
  { email: 'adj.surveyor@coalrr.gov.in', name: 'Adjacent Surveyor', designation: 'Unit Surveyor (Adjacent Mine)', role: 'Unit Surveyor', scope: { level: 'UNIT', areaCd: ADJACENT_AREA_CD, mineCd: ADJACENT_MINE_CD } },
  { email: 'adj.manager@coalrr.gov.in', name: 'Adjacent Colliery Manager', designation: 'Colliery Manager (Adjacent Mine)', role: 'Colliery Manager', scope: { level: 'UNIT', areaCd: ADJACENT_AREA_CD, mineCd: ADJACENT_MINE_CD } },
  { email: 'adj.agent@coalrr.gov.in', name: 'Adjacent Project Agent', designation: 'Project Agent (Adjacent Mine)', role: 'Project Agent', scope: { level: 'UNIT', areaCd: ADJACENT_AREA_CD, mineCd: ADJACENT_MINE_CD } },
  { email: 'adj.arealo@coalrr.gov.in', name: 'Adjacent Area Land Officer', designation: 'Area Land Officer (Adjacent Area)', role: 'Area Land Officer', scope: { level: 'AREA', areaCd: ADJACENT_AREA_CD, mineCd: null } },
  { email: 'adj.areagm@coalrr.gov.in', name: 'Adjacent Area GM', designation: 'Area General Manager (Adjacent Area)', role: 'Area General Manager', scope: { level: 'AREA', areaCd: ADJACENT_AREA_CD, mineCd: null } },

  // Wrong-area negatives (JHANJRA 4151) — one per area-tier role for T3 scope tests
  { email: 'wa.landcell@coalrr.gov.in', name: 'Wrong-Area Land Cell Member', designation: 'Area Land Cell Member (Wrong Area)', role: 'Area Land Cell Member', scope: { level: 'AREA', areaCd: WRONG_AREA_CD, mineCd: null } },
  { email: 'wa.arealo@coalrr.gov.in', name: 'Wrong-Area Land Officer', designation: 'Area Land Officer (Wrong Area)', role: 'Area Land Officer', scope: { level: 'AREA', areaCd: WRONG_AREA_CD, mineCd: null } },
  { email: 'wa.areagm@coalrr.gov.in', name: 'Wrong-Area Area GM', designation: 'Area General Manager (Wrong Area)', role: 'Area General Manager', scope: { level: 'AREA', areaCd: WRONG_AREA_CD, mineCd: null } },
]

/**
 * Base demo roster (seeded by user.seed.ts) — re-anchor canonical roles that
 * role.seed.ts's wipe + Super-Administrator-default destroys.
 */
const ROSTER_ROLE_REANCHOR: Array<{ email: string; role: string }> = [
  { email: 'landclerk@coalrr.gov.in', role: 'Land Clerk' },
  { email: 'unit@coalrr.gov.in', role: 'Unit Surveyor' },
  { email: 'manager@coalrr.gov.in', role: 'Colliery Manager' },
  { email: 'agent@coalrr.gov.in', role: 'Project Agent' },
  { email: 'area@coalrr.gov.in', role: 'Area Land Officer' },
  { email: 'landcell@coalrr.gov.in', role: 'Area Land Cell Member' },
  { email: 'areagm@coalrr.gov.in', role: 'Area General Manager' },
  { email: 'landofficer.lre@coalrr.gov.in', role: 'Land Officer LRE' },
  { email: 'gm.lre@coalrr.gov.in', role: 'GM LRE' },
  { email: 'gm.planning@coalrr.gov.in', role: 'GM Planning' },
  { email: 'gm.finance@coalrr.gov.in', role: 'GM Finance' },
  { email: 'gm.safety@coalrr.gov.in', role: 'GM Safety' },
  { email: 'superadmin@coalrr.in', role: 'Super Administrator' },
]

async function ensureRoleMap(db: PrismaClient): Promise<Map<string, string>> {
  const roles = await db.role.findMany({ select: { role_id: true, name: true } })
  const map = new Map(roles.map(r => [r.name, r.role_id]))
  const required = [
    ...NEW_USERS.map(u => u.role),
    ...ROSTER_ROLE_REANCHOR.map(r => r.role),
  ]
  const missing = [...new Set(required)].filter(name => !map.has(name))
  if (missing.length > 0) {
    throw new Error(`[m2_walk.seed] role rows missing (run seedRole first): ${missing.join(', ')}`)
  }
  return map
}

async function findFreeMobile(db: PrismaClient, email: string): Promise<string> {
  // Deterministic per email, collision-resolved by probing upward (idempotent:
  // same DB state yields the same number, and create only happens once).
  let acc = 0
  for (let i = 0; i < email.length; i++) acc = (acc * 31 + email.charCodeAt(i)) % 100000
  let candidate = 9100000000 + acc
  for (;;) {
    const taken = await db.user.findUnique({ where: { mobile: String(candidate) } })
    if (!taken) return String(candidate)
    candidate += 1
  }
}

async function upsertUser(db: PrismaClient, u: DeskUser): Promise<number> {
  const user = await db.user.upsert({
    where: { email: u.email },
    update: { name: u.name, designation: u.designation, password_hash: PASSWORD_HASH, updt_ts: new Date() },
    create: {
      email: u.email,
      name: u.name,
      designation: u.designation,
      tenant_id: 'ecl',
      password_hash: PASSWORD_HASH,
      mobile: await findFreeMobile(db, u.email),
      updt_ts: new Date(),
    },
  })
  return user.user_id
}

async function ensureScope(
  db: PrismaClient,
  userId: number,
  scope: DeskUser['scope'],
): Promise<void> {
  // Guard against the duplicate-scope hazard observed in dev data: match on
  // (user, level, area, mine) before creating.
  const existing = await db.user_org_scope.findFirst({
    where: {
      user_id: userId,
      scope_level: scope.level,
      area_cd: scope.areaCd,
      mine_cd: scope.mineCd,
    },
  })
  if (!existing) {
    await db.user_org_scope.create({
      data: {
        user_id: userId,
        scope_level: scope.level,
        area_cd: scope.areaCd,
        mine_cd: scope.mineCd,
        created_by: 'm2-walk-seed',
        entry_by: 'm2-walk-seed',
      },
    })
  }
}

async function ensureRole(
  db: PrismaClient,
  userId: number,
  roleName: string,
  roleMap: Map<string, string>,
): Promise<void> {
  const roleId = roleMap.get(roleName)
  if (!roleId) throw new Error(`[m2_walk.seed] role not found: ${roleName}`)
  const existing = await db.model_has_role.findFirst({
    where: { model_id: String(userId), model_type: 'user', role_id: roleId },
  })
  if (!existing) {
    await db.model_has_role.create({
      data: { model_id: String(userId), model_type: 'user', role_id: roleId, updt_ts: new Date() },
    })
  }
}

async function verifyMasterData(db: PrismaClient): Promise<void> {
  // Adjacent mine must exist (M999 'E2E TEST COLLIERY UI' in area 4999).
  const adjacentMine = await db.mine.findUnique({ where: { mine_cd: ADJACENT_MINE_CD } })
  if (!adjacentMine || !adjacentMine.is_active) {
    throw new Error(`[m2_walk.seed] adjacent mine ${ADJACENT_MINE_CD} missing/inactive — cannot run cross-colliery leg`)
  }
  if (adjacentMine.area_cd !== ADJACENT_AREA_CD) {
    throw new Error(`[m2_walk.seed] adjacent mine ${ADJACENT_MINE_CD} is in area ${adjacentMine.area_cd}, expected ${ADJACENT_AREA_CD}`)
  }

  // Purchasing mine present.
  const purchaseMine = await db.mine.findUnique({ where: { mine_cd: PURCHASE_MINE_CD } })
  if (!purchaseMine || purchaseMine.area_cd !== PURCHASE_AREA_CD) {
    throw new Error(`[m2_walk.seed] purchasing mine ${PURCHASE_MINE_CD} missing or not in area ${PURCHASE_AREA_CD}`)
  }

  // Mouza master must be populated (walk schedules reference real mouzas).
  const mouzaCount = await db.mouza.count({ where: { is_active: true } })
  if (mouzaCount === 0) {
    throw new Error('[m2_walk.seed] master.mouza is empty — plot scheduling would fail; load mouza master first')
  }

  // Land types: at least one parent type and one child sub-type (Annexure
  // land-type breakups use landt_id + sub_landt_id).
  const parentTypes = await db.landtype.count({ where: { is_active: true, p_id: null } })
  const childTypes = await db.landtype.count({ where: { is_active: true, NOT: { p_id: null } } })
  if (parentTypes === 0 || childTypes === 0) {
    throw new Error(`[m2_walk.seed] master.landtype insufficient (parents=${parentTypes}, children=${childTypes})`)
  }
}

async function ensureBaselineLock(db: PrismaClient): Promise<void> {
  // M1 baseline lock: the project owning the BANKOLA proposals must be locked
  // (Project.isLocked() === status 1). Fail loud if the referenced project is
  // missing; lock it if unlocked (idempotent).
  const proposals = await db.$queryRawUnsafe<Array<{ proj_cd: string }>>(
    `SELECT DISTINCT proj_cd FROM acquisition.acq_proposal WHERE mine_cd = $1 AND del_ts IS NULL`,
    PURCHASE_MINE_CD,
  )
  if (proposals.length === 0) {
    console.log('[m2_walk.seed] no BANKOLA proposals yet — project lock will be asserted by the walks themselves')
    return
  }
  for (const { proj_cd } of proposals) {
    const project = await db.project.findUnique({ where: { projCd: proj_cd } })
    if (!project) {
      throw new Error(`[m2_walk.seed] proposal references project ${proj_cd} which does not exist in master.project`)
    }
    if (project.status !== 1) {
      await db.project.update({
        where: { projCd: proj_cd },
        data: { status: 1, lockedAt: new Date(), updtTs: nowEpoch(), updtBy: 'm2-walk-seed' },
      })
      console.log(`[m2_walk.seed] project ${proj_cd} was unlocked — baseline lock applied (status=1)`)
    }
  }
}

export async function seedM2WalkWorld(db: PrismaClient) {
  console.log('Seeding M2 walk world (adjacent mine desks, wrong-area negatives, role re-anchor)...')

  const roleMap = await ensureRoleMap(db)
  await verifyMasterData(db)

  for (const u of NEW_USERS) {
    const userId = await upsertUser(db, u)
    await ensureRole(db, userId, u.role, roleMap)
    await ensureScope(db, userId, u.scope)
  }

  // Role re-anchor for the base roster (post role.seed wipe).
  for (const { email, role } of ROSTER_ROLE_REANCHOR) {
    const user = await db.user.findUnique({ where: { email } })
    if (user) {
      await ensureRole(db, user.user_id, role, roleMap)
    } else {
      console.warn(`[m2_walk.seed] roster user not found (skipping re-anchor): ${email}`)
    }
  }

  // BR-23 desk-tier completeness (mirrors M66): 'Unit Surveyor' is a desk
  // role on CBA_CROSS_COLLIERY + DP/RFCTLARR_PREPARATION and must hold
  // tier.unit_office or TransitionRouter route resolution throws (BR-23).
  const surveyorRoleId = roleMap.get('Unit Surveyor')
  const unitTierPerm = await db.permission.findFirst({ where: { name: 'tier.unit_office' }, select: { permission_id: true } })
  if (surveyorRoleId && unitTierPerm) {
    await db.role_has_permission.upsert({
      where: { role_id_permission_id: { role_id: surveyorRoleId, permission_id: unitTierPerm.permission_id } },
      update: {},
      create: { role_id: surveyorRoleId, permission_id: unitTierPerm.permission_id, entry_by: 'm2-walk-seed', updt_ts: new Date() },
    })
  } else {
    console.warn('[m2_walk.seed] Unit Surveyor tier grant skipped (role/permission row missing — run seedRole)')
  }

  // Execution-leg desks (mirror M67): the 10 bare DP/RFCTLARR execution
  // groups get a Land Officer LRE desk, or TransitionRouter refuses every
  // forward INTO those states (BR-21 config defect).
  const EXEC_GROUPS = [
    'DP_DOCKET_ISSUED', 'DP_NEGOTIATION', 'DP_RATE_FINALIZATION', 'DP_DEED_EXECUTION',
    'DP_COMPENSATION', 'DP_MUTATION',
    'RFCTLARR_STATE_LA_APP', 'RFCTLARR_COST_DEPOSIT', 'RFCTLARR_SEC19_NOTIFICATION', 'RFCTLARR_MUTATION',
  ]
  const bareGroups = await db.process_step_group.findMany({
    where: { process_code: 'LAND_SCHEDULE', is_active: true, group_code: { in: EXEC_GROUPS } },
    select: { id: true, group_code: true, group_label: true },
  })
  for (const g of bareGroups) {
    const hasDefs = await db.process_step_definition.findFirst({ where: { group_id: g.id }, select: { id: true } })
    if (!hasDefs) {
      await db.process_step_definition.create({
        data: {
          id: crypto.randomUUID(),
          group_id: g.id,
          step_key: `${g.group_code}_EXEC`,
          step_label: `${g.group_label} — execution desk`,
          step_order: 1,
          required_role: 'Land Officer LRE',
          is_mandatory: true,
          task_type: 'REVIEW',
          entry_by: 'm2-walk-seed',
          updt_by: 'm2-walk-seed',
        },
      })
    }
  }

  await ensureBaselineLock(db)

  console.log('✅ M2 walk world seeded.')
}

if (require.main === module) {
  const db = createRawPrismaClient()
  seedM2WalkWorld(db)
    .then(() => db.$disconnect())
    .catch(err => {
      console.error('❌ m2_walk seed failed:', err)
      return db.$disconnect().then(() => process.exit(1))
    })
}
