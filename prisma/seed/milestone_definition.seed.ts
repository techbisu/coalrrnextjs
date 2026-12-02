import type { PrismaClient } from '@/lib/generated/prisma/client'
import { MODULE_CODES, CHECKABLE_ENTITY_TYPES } from '@/core/config/module-codes.config'
import { getSeedMilestoneDefinitions } from '@/core/config/milestone.config'

/**
 * Seeds milestone_definition + milestone_dependency rows.
 *
 * Source of truth for the CONTENT is `getSeedMilestoneDefinitions()` in
 * `src/core/config/milestone.config.ts` — the same helper used by tests.
 * The DB is the runtime source of truth; this seed keeps it in sync.
 *
 * Idempotent: upserts definitions, then replaces dependency edges for the
 * seeded definitions (delete + recreate is safe because edges are tiny and
 * derived purely from `requires`).
 */
export async function seedMilestoneDefinitions(db: PrismaClient) {
  console.log('🌱 Seeding milestone_definition + milestone_dependency...')

  const appModules = [
    { module_code: MODULE_CODES.LAND_SCHEDULE, name: 'Land Acquisition', description: 'Plot acquisition proposals, CL-1 checklists, area/HQ vetting' },
    { module_code: MODULE_CODES.COMPENSATION_PAYROLL, name: 'Compensation Payroll', description: 'Compensation calculation, award publication, and payroll generation' },
    { module_code: MODULE_CODES.EMPLOYMENT_APP, name: 'Employment Application', description: 'Land-loser employment proposals, nominee pooling, screening committee clearance' },
    { module_code: MODULE_CODES.RNR_PAYROLL, name: 'R&R Asset & Payroll', description: 'Rehabilitation & Resettlement asset valuation and payroll entitlement' },
    { module_code: MODULE_CODES.RNR_COLONY, name: 'Resettlement Colony', description: 'Resettlement colony planning, civic amenities certification, and displaced PAF plot allotment' },
    { module_code: MODULE_CODES.POSSESSION, name: 'Physical Land Possession', description: 'Physical possession scheduling, demarcation, and handover verification' },
  ]

  // Referential integrity: milestone_definition has FK to app_modules
  for (const m of appModules) {
    await db.app_modules.upsert({
      where: { module_code: m.module_code },
      update: { name: m.name, is_active: true },
      create: { ...m, is_active: true, entry_by: 'system', updt_by: 'system' },
    })
  }

  const definitions = getSeedMilestoneDefinitions()

  // 1. Upsert all definitions first (dependencies reference them by PK)
  for (const def of definitions) {
    await (db as any).milestone_definition.upsert({
      where: {
        module_code_milestone_code: {
          module_code: def.moduleCode,
          milestone_code: def.milestoneCode,
        },
      },
      update: {
        name: def.name,
        entity_type: def.entityType,
        is_active: true,
        updt_by: 'system',
      },
      create: {
        module_code: def.moduleCode,
        milestone_code: def.milestoneCode,
        name: def.name,
        entity_type: def.entityType,
        is_active: true,
        entry_by: 'system',
        updt_by: 'system',
      },
    })
  }

  // 2. Resolve PKs for dependency wiring
  const seededModuleCodes = Array.from(new Set(definitions.map((d) => d.moduleCode)))
  const allDefs = await (db as any).milestone_definition.findMany({
    where: { module_code: { in: seededModuleCodes }, is_active: true },
    select: { id: true, milestone_code: true, module_code: true },
  })
  const idByKey = new Map<string, string>(
    allDefs.map((d: { id: string; milestone_code: string; module_code: string }) => [`${d.module_code}:${d.milestone_code}`, d.id])
  )

  // 3. Recreate dependency edges from `requires`
  for (const def of definitions) {
    const milestoneId = idByKey.get(`${def.moduleCode}:${def.milestoneCode}`)
    if (!milestoneId) continue // defensive; cannot happen after step 1

    await (db as any).milestone_dependency.deleteMany({
      where: { milestone_id: milestoneId },
    })

    for (const reqCode of def.requires) {
      const requiredId = idByKey.get(`${def.moduleCode}:${reqCode}`)
      if (!requiredId) {
        console.warn(`⚠️  milestone_dependency: required milestone '${reqCode}' (for '${def.milestoneCode}') not found — skipping edge`)
        continue
      }
      await (db as any).milestone_dependency.create({
        data: {
          milestone_id: milestoneId,
          required_milestone_id: requiredId,
          condition_type: 'REQUIRED',
          is_required: true,
          entry_by: 'system',
          updt_by: 'system',
        },
      })
    }
  }

  console.log(`✅ Seeded ${definitions.length} milestone definitions across [${seededModuleCodes.join(', ')}].`)
}
