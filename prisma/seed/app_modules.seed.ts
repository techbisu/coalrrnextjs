import type { PrismaClient } from '@prisma/client'

/**
 * Seed: app_modules (master schema)
 *
 * Single source of truth for module codes lives in src/core/config/module-codes.config.ts.
 * checklist_requirement_rule, milestone_definition, process_definition and workflow_reaction
 * all hold FKs (fk_chklist_module, fk_milestone_module, fk_process_module,
 * fk_workflow_reaction_module) to this table, so these rows must exist before
 * proposal_checklist / document_template seeds run.
 *
 * Note: 'LAND_ACQ_PROPOSAL' is a legacy alias that normalizeModuleCode() maps to
 * LAND_SCHEDULE — only the canonical code is stored here.
 */
export async function seedAppModules(db: PrismaClient) {
  console.log('🌱 Seeding app_modules (canonical module codes)...')

  const modules = [
    {
      module_code: 'LAND_SCHEDULE',
      name: 'Land Schedule / Acquisition Proposal',
      description: 'Proposal lifecycle for land acquisition (modes 1-6) and land schedule management.',
    },
    {
      module_code: 'COMPENSATION_PAYROLL',
      name: 'Compensation Payroll',
      description: 'Compensation disbursement payroll generation and approval workflow.',
    },
    {
      module_code: 'EMPLOYMENT_APP',
      name: 'Employment Application',
      description: 'Employment processing against land acquisition (nominee pool, Form-D).',
    },
    {
      module_code: 'FORM_I_CLAIM',
      name: 'Form-I Citizen Claim',
      description: 'Citizen-submitted Form-I claims: KYC, plot claims, title approval and certification.',
    },
    {
      module_code: 'PROJECT',
      name: 'Project Master',
      description: 'Project master data management.',
    },
  ]

  for (const m of modules) {
    await db.app_modules.upsert({
      where: { module_code: m.module_code },
      update: {
        name: m.name,
        description: m.description,
        is_active: true,
        updt_by: 'system',
      },
      create: {
        module_code: m.module_code,
        name: m.name,
        description: m.description,
        is_active: true,
        entry_by: 'system',
        updt_by: 'system',
      },
    })
  }

  console.log(`✅ Seeded ${modules.length} app_modules rows.`)
}
