/**
 * E2E Baseline Seed
 * =================
 * Creates the MINIMUM master data required to start module testing (M1-M10)
 * on a cleaned database. Everything else (claims, payrolls, PAF families,
 * disbursement orders, ledger entries, employment applications) must be
 * created THROUGH the application during testing, so each module's real
 * write paths get exercised.
 *
 * Idempotent: safe to re-run; existing rows are left untouched.
 *
 * Usage:  npx tsx scripts/e2e-baseline.ts
 *         (or: node --experimental-strip-types scripts/e2e-baseline.ts)
 *
 * Prerequisites:
 *   - Migrations applied (schemas exist: master, acquisition, disbursement...)
 *   - Config seeds already run (npx prisma db seed) so users/roles/workflows
 *     are present.
 */
import { PrismaClient } from '@prisma/client'

const db = new PrismaClient()

// Fixed identifiers so re-runs and FK references stay stable.
const PROJ_CD = 'E2E-PROJ-01'
const MINE_CD = 'E2E-MINE-01'
const AREA_CD = 'E2E-AREA-01'
const STATE_LGD = BigInt(20) // Jharkhand (present in master.state from config seeds)
const MOUZA_LGD = BigInt(314301) // 'DUMARIA' — real LGD row present in master.mouza
const PLOT_COUNT = 4
const TENANT_ID = 'ecl' // tenant used by user.seed.ts
const ENTRY_BY = 'e2e-baseline'
// Timestamp convention: entry/updt columns are unix SECONDS (see BaselineLockUseCase: Math.floor(Date.now()/1000))
const nowSec = () => BigInt(Math.floor(Date.now() / 1000))

async function main() {
  console.log('🌱 E2E Baseline Seed — start')
  console.log('----------------------------')

  // ── 1. Tenant (users seed uses 'ecl') ────────────────────────────────────
  const tenant = await db.tenant.upsert({
    where: { tenantId: TENANT_ID },
    update: {},
    create: {
      tenantId: TENANT_ID,
      tenantCode: 'E2E',
      tenantName: 'ECL Test Tenant',
      tenantType: 'INTERNAL',
      isActive: true,
      entryBy: ENTRY_BY,
      updtTs: nowSec(),
    },
  })
  console.log(`✔ tenant: ${tenant.tenantId}`)

  // ── 2. Org hierarchy: state → area → mine ───────────────────────────────
  const state = await db.state.upsert({
    where: { state_lgd: STATE_LGD },
    update: {},
    create: {
      state_lgd: STATE_LGD,
      state_en: 'Jharkhand',
      state_loc_vern: 'Jharkhand',
      is_active: true,
    },
  })

  const area = await db.area.upsert({
    where: { area_cd: AREA_CD },
    update: {},
    create: {
      area_cd: AREA_CD,
      area_en: 'E2E Test Area',
      is_active: true,
      state_lgd: state.state_lgd,
    },
  })

  const mine = await db.mine.upsert({
    where: { mine_cd: MINE_CD },
    update: {},
    create: {
      mine_cd: MINE_CD,
      mine_en: 'E2E Test Colliery',
      area_cd: area.area_cd,
      is_active: true,
      state_lgd: state.state_lgd,
    },
  })
  console.log(`✔ area: ${area.area_cd} / mine: ${mine.mine_cd}`)

  // ── 3. Project (M1 baseline) ────────────────────────────────────────────
  const existingProject = await db.project.findUnique({ where: { projCd: PROJ_CD } })
  const project = await db.project.upsert({
    where: { projCd: PROJ_CD },
    update: {
      // Self-heal legacy rows: millisecond timestamps (app convention is unix
      // seconds, see BaselineLockUseCase) and status=1 written without the
      // lockedAt that BaselineLockUseCase sets.
      ...(existingProject?.entryTs && existingProject.entryTs > nowSec() ? { entryTs: nowSec() } : {}),
      ...(existingProject?.updtTs && existingProject.updtTs > nowSec() ? { updtTs: nowSec() } : {}),
      ...(existingProject?.status === 1 && !existingProject.lockedAt ? { lockedAt: new Date() } : {}),
    },
    create: {
      projCd: PROJ_CD,
      eclProjCd: 'E2E-P-01',
      projNm: 'E2E Baseline Project',
      projectDesc: 'Minimal project for end-to-end module testing',
      totalApprovedArea: 100.0,
      totalAcquiredArea: 0,
      totalEmpSanctioned: 10,
      totalEmpCompleted: 0,
      landBudget: 1000000.0,
      rrBudget: 100000.0,
      status: 1,
      isActive: true,
      entryBy: ENTRY_BY,
      tenantId: tenant.tenantId,
      entryTs: nowSec(),
      updtTs: nowSec(),
    },
  })

  await db.project_mine.upsert({
    where: {
      proj_cd_mine_cd: { proj_cd: project.projCd, mine_cd: mine.mine_cd },
    },
    update: {},
    create: { proj_cd: project.projCd, mine_cd: mine.mine_cd },
  })
  console.log(`✔ project: ${project.projCd}`)

  // ── 4. Mouza (real LGD row) + plots (M2 FK targets) ─────────────────────
  const mouza = await db.mouza.upsert({
    where: { mouza_lgd: MOUZA_LGD },
    update: {},
    create: {
      mouza_lgd: MOUZA_LGD,
      mouza_en: 'DUMARIA',
      block_lgd: BigInt(3143),
      is_active: true,
      state_lgd: state.state_lgd,
      entry_by: ENTRY_BY,
    },
  })

  const existingPlots = await db.land_plot.count({
    where: { mouza_lgd: MOUZA_LGD },
  })
  if (existingPlots < PLOT_COUNT) {
    for (let i = existingPlots + 1; i <= PLOT_COUNT; i++) {
      await db.land_plot.create({
        data: {
          mouza_lgd: MOUZA_LGD,
          plot_ty: 'R',
          plot_number: `E2E-${String(i).padStart(3, '0')}`,
          bata_no: '',
          jl_no: '2',
          state_lgd: state.state_lgd,
          total_ror_area: 1.25,
          land_type: 'RA',
          is_active: true,
          entry_by: ENTRY_BY,
        },
      })
    }
  }
  const plotTotal = await db.land_plot.count({ where: { mouza_lgd: MOUZA_LGD } })
  console.log(`✔ mouza ${mouza.mouza_en} with ${plotTotal} plots`)

  console.log('\n✅ Baseline ready. Start testing at M1 (Project Master).')
}

main()
  .catch((e) => {
    console.error('❌ e2e-baseline failed:', e)
    process.exitCode = 1
  })
  .finally(async () => {
    await db.$disconnect()
  })
