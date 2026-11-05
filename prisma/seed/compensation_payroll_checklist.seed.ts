import type { PrismaClient } from '@/lib/generated/prisma/client'
import { MODULE_CODES } from '@/core/config/module-codes.config'

export async function seedCompensationPayrollChecklist(db: PrismaClient) {
  console.log('🌱 Seeding checklist_requirement_rule [COMPENSATION_PAYROLL]...')

  // 1. Ensure master.app_modules entry exists
  await db.app_modules.upsert({
    where: { module_code: MODULE_CODES.COMPENSATION_PAYROLL },
    update: { name: 'Land Compensation Payroll', is_active: true },
    create: {
      module_code: MODULE_CODES.COMPENSATION_PAYROLL,
      name: 'Land Compensation Payroll',
      description: 'M4 Land compensation payroll calculation and statutory awards',
      is_active: true,
      entry_by: 'system',
      updt_by: 'system',
    },
  })

  const rules = [
    {
      id: 'COMP_PAYROLL_VALUATION_RECONCILED',
      module_code: MODULE_CODES.COMPENSATION_PAYROLL,
      requirement_type: 'boolean',
      title: 'Valuation Reconciliation Clearance',
      description: 'Verify compensation payroll line items total matches the payroll total award amount without discrepancy.',
      is_mandatory: true,
      display_order: 10,
      show_if: {
        or: [
          { op: 'eq', field: 'current_stage_cd', value: 'UnitSubmitted' },
          { op: 'eq', field: 'state', value: 'UnitSubmitted' },
        ],
      },
      input_schema: null,
      inherit_from: null,
    },
    {
      id: 'COMP_PAYROLL_ANTI_DUP_SIGNED',
      module_code: MODULE_CODES.COMPENSATION_PAYROLL,
      requirement_type: 'document_upload',
      title: 'Anti-Duplication Certificate (4-Signature Ceremony)',
      description: 'Mandatory 4-signature anti-duplication affidavit signed by Surveyor, Land Dealing Official, Mine Manager, and Project Officer.',
      is_mandatory: true,
      display_order: 20,
      show_if: {
        or: [
          { op: 'eq', field: 'current_stage_cd', value: 'UnitSubmitted' },
          { op: 'eq', field: 'state', value: 'UnitSubmitted' },
        ],
      },
      input_schema: null,
      inherit_from: null,
    },
    {
      id: 'COMP_PAYROLL_PAN_VERIFIED',
      module_code: MODULE_CODES.COMPENSATION_PAYROLL,
      requirement_type: 'boolean',
      title: 'Payee PAN Verification & Deduplication',
      description: 'Verify valid Income Tax PAN last-4 and hash on all compensation payroll line items.',
      is_mandatory: true,
      display_order: 30,
      show_if: {
        or: [
          { op: 'eq', field: 'current_stage_cd', value: 'AreaVetting' },
          { op: 'eq', field: 'state', value: 'AreaVetting' },
        ],
      },
      input_schema: null,
      inherit_from: null,
    },
    {
      id: 'COMP_PAYROLL_SOLATIUM_MULTIPLIER',
      module_code: MODULE_CODES.COMPENSATION_PAYROLL,
      requirement_type: 'boolean',
      title: 'Statutory Solatium & Multiplier Audit',
      description: 'Statutory solatium audit compliance (RFCTLARR 2013 100% solatium / CBA Act 1957 30% solatium and rural/urban market value multiplication factor).',
      is_mandatory: true,
      display_order: 40,
      show_if: {
        or: [
          { op: 'eq', field: 'current_stage_cd', value: 'HqVetting' },
          { op: 'eq', field: 'state', value: 'HqVetting' },
        ],
      },
      input_schema: null,
      inherit_from: null,
    },
    {
      id: 'COMP_PAYROLL_CMD_SANCTION_RECORD',
      module_code: MODULE_CODES.COMPENSATION_PAYROLL,
      requirement_type: 'document_upload',
      title: 'CMD Administrative Sanction Order',
      description: 'Scanned copy of the CMD administrative sanction order approving the land compensation award.',
      is_mandatory: true,
      display_order: 50,
      show_if: {
        or: [
          { op: 'eq', field: 'current_stage_cd', value: 'CmdSanction' },
          { op: 'eq', field: 'state', value: 'CmdSanction' },
        ],
      },
      input_schema: null,
      inherit_from: null,
    },
  ]

  for (const rule of rules) {
    await db.checklist_requirement_rule.upsert({
      where: { chk_code: rule.id },
      update: {
        module_code: rule.module_code,
        title: rule.title,
        description: rule.description,
        requirement_type: rule.requirement_type,
        is_mandatory: rule.is_mandatory,
        display_order: rule.display_order,
        show_if: rule.show_if as any,
        is_active: true,
        updt_by: 'system',
      },
      create: {
        chk_code: rule.id,
        module_code: rule.module_code,
        requirement_type: rule.requirement_type,
        title: rule.title,
        description: rule.description,
        is_mandatory: rule.is_mandatory,
        display_order: rule.display_order,
        show_if: rule.show_if as any,
        is_active: true,
        entry_by: 'system',
        updt_by: 'system',
      },
    })
  }

  console.log('✅ Seeded 5 Module 4 compensation payroll checklist rules.')
}
