import type { PrismaClient } from '@/lib/generated/prisma/client'

export async function seedAcquMode(db: PrismaClient) {
  console.log('🌱 Seeding acqu_mode...')

  const modes = [
    { acq_mode_id: BigInt(1), aquisition_method: "CBA (A&D) Act 1957" },
    { acq_mode_id: BigInt(2), aquisition_method: "RFCTLARR Act 2013" },
    { acq_mode_id: BigInt(4), aquisition_method: "Lease Government Land" },
    { acq_mode_id: BigInt(5), aquisition_method: "Diversion of Forest Land (FC Act 1980)" },
    { acq_mode_id: BigInt(7), aquisition_method: "Inherited land" },
    { acq_mode_id: BigInt(3), aquisition_method: "LTS/ Transfer of Government Land" },
    { acq_mode_id: BigInt(6), aquisition_method: "Direct Purchase" },
    { acq_mode_id: BigInt(8), aquisition_method: "LA Act / WB LAND (R&A) Act 1948" },
    { acq_mode_id: BigInt(9), aquisition_method: "Lease Tenancy Land" }
  ]

  for (const mode of modes) {
    await db.acqu_mode.upsert({
      where: { acq_mode_id: mode.acq_mode_id },
      update: { aquisition_method: mode.aquisition_method },
      create: mode,
    })
  }

  // ── Initial workflow phase per acquisition mode ──────────────────────────
  // The initial_phase_cd column is added by db/migrations/M33_initial_phase_flags.sql.
  // Guarded raw update: seeds must not fail when the column is not yet applied
  // (Prisma client is regenerated only after `prisma db pull && prisma generate`).
  const initialPhases: Array<{ id: number; phase: string }> = [
    { id: 1, phase: 'CBA_PREPARATION' },
    { id: 2, phase: 'RFCTLARR_PREPARATION' },
    // Modes 3–5 ride the DP machine (deed-concluding modes; canonical namespace)
    { id: 3, phase: 'DP_PREPARATION' },
    { id: 4, phase: 'DP_PREPARATION' },
    { id: 5, phase: 'DP_PREPARATION' },
    { id: 6, phase: 'DP_PREPARATION' },
  ]
  try {
    for (const { id, phase } of initialPhases) {
      // Parameterized tagged-template (values are seed literals, but never build
      // raw SQL by string concatenation — security.md)
      await db.$executeRaw`UPDATE master.acqu_mode SET initial_phase_cd = ${phase} WHERE acq_mode_id = ${id}`
    }
  } catch {
    console.info('[seedAcquMode] initial_phase_cd column not present yet — run db/migrations/M33_initial_phase_flags.sql, then re-seed.')
  }
}
