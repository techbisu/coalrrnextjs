import type { PrismaClient } from '@/lib/generated/prisma/client'

/**
 * Land Acquisition proposal fixtures — one per acquisition-mode family, so
 * all three workflow stage tracks (CBA / DP / RFCTLARR) can be visually
 * verified end-to-end.
 *
 * Mode semantics (src/core/config/module-codes.config.ts + master.acqu_mode):
 *   acq_mode_id 1 = CBA (A&D) Act 1957      → machine LAND_SCHEDULE_CBA (20 stages)
 *   acq_mode_id 2 = RFCTLARR Act 2013       → machine LAND_SCHEDULE_RFCTLARR (4 stages)
 *   acq_mode_id 6 = Direct Purchase         → machine LAND_SCHEDULE_DP (4 stages)
 *
 * The existing proposal (ECL/.../ACQ/0001, mode 6) is created via the UI;
 * this seed adds CBA (SCH-2026-CBA-01) and RFCTLARR (SCH-2026-RF-01) drafts
 * idempotently. Workflow process instances auto-spawn on first page visit
 * (WorkflowSnapshotQueryService), so plain DB rows are sufficient.
 */
export async function seedLandSchedule(db: PrismaClient) {
  console.log('🌱 Seeding land-acquisition mode fixtures...')

  const project = await db.project.findFirst()
  if (!project) {
    console.warn('  ⚠️ No project found — skipping land-acquisition fixtures.')
    return
  }

  // Reuse any active plots already in the schedule table (seeded or UI-created)
  const plots = await db.plot_schedule.findMany({
    orderBy: { entry_ts: 'asc' },
    take: 8,
  })

  const fixtures: Array<{
    proposal_no: string
    acq_mode_id: number
    purpose: string
    area_cd: string
    mine_cd: string
    tot_acq_area: number
  }> = [
    {
      proposal_no: 'SCH-2026-CBA-01',
      acq_mode_id: 1, // CBA (A&D) Act 1957 → LAND_SCHEDULE_CBA
      purpose: 'Mode fixture — CBA (A&D) Act 1957 gazette staircase workflow',
      area_cd: '4101',
      mine_cd: '4103',
      tot_acq_area: 18.75,
    },
    {
      proposal_no: 'SCH-2026-RF-01',
      acq_mode_id: 2, // RFCTLARR Act 2013 → LAND_SCHEDULE_RFCTLARR
      purpose: 'Mode fixture — RFCTLARR Act 2013 notification workflow',
      area_cd: '4101',
      mine_cd: '4103',
      tot_acq_area: 12.4,
    },
  ]

  for (const fx of fixtures) {
    const existing = await db.acq_proposal.findFirst({
      where: { proposal_no: fx.proposal_no },
    })
    const proposal =
      existing ??
      (await db.acq_proposal.create({
        data: {
          proj_cd: project.projCd,
          proposal_no: fx.proposal_no,
          acq_mode_id: BigInt(fx.acq_mode_id),
          current_stage_cd: 'Drafting',
          overall_status: 'Drafting',
          purpose_justification: fx.purpose,
          entry_by: 'system',
          area_cd: fx.area_cd,
          mine_cd: fx.mine_cd,
          tot_acq_area: fx.tot_acq_area,
          proposal_dt: new Date(Date.now() - 7 * 86400000),
          is_within_pr_limit: true,
        },
      }))

    // Attach up to two plot rows so the proposal has schedule items —
    // reuses the seeded mouza. Runs EVEN WHEN the proposal already exists:
    // fixtures created while the plot_schedule audit trigger was broken
    // (M53 drift, fixed by M54) have zero plots, and re-runs must heal
    // them. Plot numbers are keyed by acquisition mode so fixtures never
    // collide with each other; the dup-check keeps re-runs idempotent.
    const mouza = await db.mouza.findFirst({ where: { is_active: true } })
    let attached = 0
    if (mouza) {
      for (let i = 1; i <= 2; i++) {
        const plotNo = `19281905${fx.acq_mode_id}990${i}` // mode-keyed, unique
        const dup = await db.plot_schedule.findFirst({ where: { plot_no: plotNo } })
        if (dup) continue
        await db.plot_schedule.create({
          data: {
            proposal_id: proposal.proposal_id,
            plot_no: plotNo,
            mouza_lgd: mouza.mouza_lgd,
            jl_no: mouza.jl_no,
            acq_status: 'PROPOSED',
            entry_by: 'system',
            to_be_acquired_area: i === 1 ? 3.5 : 2.25,
          },
        })
        attached++
      }
    }

    console.log(
      existing
        ? attached > 0
          ? `  ♻️ ${fx.proposal_no} existed — attached ${attached} plot(s) (post-M54 healing)`
          : `  ↺ ${fx.proposal_no} exists — plots already present`
        : `  ✅ ${fx.proposal_no} created (mode ${fx.acq_mode_id}) with ${attached} plot(s)`
    )
  }

  console.log('  ✅ Land-acquisition mode fixtures ready.')
}

// Allow targeted execution: npx tsx prisma/seed/land_schedule.seed.ts
// (uses the src/lib/db singleton with driver adapter; no-op when imported by index)
const isDirectRun =
  process.argv[1] && /land_schedule\.seed\.(ts|js)$/.test(process.argv[1].replace(/\\/g, '/'))
if (isDirectRun) {
  import('dotenv/config')
    .then(async () => {
      const { db } = await import('../../src/lib/db')
      await seedLandSchedule(db as unknown as PrismaClient)
      process.exit(0)
    })
    .catch((e) => {
      console.error(e)
      process.exit(1)
    })
}
