import 'dotenv/config'
import { createRawPrismaClient } from '../../src/lib/prisma-client'

async function inspect() {
  const db = createRawPrismaClient()
  try {
    console.log('\n=== 2. MILESTONE SYNONYMS & DEPENDENCIES ===')
    const syns = ['CBA_SECTION_4_NOTIFICATION', 'CBA_SECTION_7_NOTIFICATION', 'CBA_SECTION_9_NOTIFICATION', 'CBA_SECTION_11_DECLARATION', 'MUTATION_COMPLETE']
    const synRows = await db.$queryRawUnsafe<any[]>(`
      SELECT id, milestone_code, module_code FROM public.milestone_definition WHERE milestone_code = ANY($1::text[])
    `, syns)
    console.log('Synonym rows in DB:')
    console.table(synRows)
    for (const r of synRows) {
      const deps = await db.$queryRawUnsafe<any[]>(`
        SELECT md.id, md.milestone_id, md.required_milestone_id
        FROM public.milestone_dependency md
        WHERE md.milestone_id = $1 OR md.required_milestone_id = $1;
      `, r.id)
      console.log(`Dependencies for ${r.milestone_code}:`, deps)
    }

    console.log('\n=== 3c. WORKFLOW TASKS IN LEGACY GROUPS ===')
    const targetGroupCodes = ['INITIATION', 'CROSS_COLLIERY', 'AREA_REVIEW', 'HQ_REVIEW', 'CMD_APPROVAL', 'UNIT_VERIFICATION']
    const tasks = await db.$queryRawUnsafe<any[]>(`
      SELECT workflow_task_id, phase_code, status, assigned_role
      FROM public.workflow_task
      WHERE phase_code = ANY($1::text[]);
    `, targetGroupCodes)
    console.log('tasks in legacy groups count:', tasks.length)
    console.table(tasks)

    console.log('\n=== 4. acq_proposal.overall_status ===')
    const colInfo = await db.$queryRawUnsafe<any[]>(`
      SELECT column_name, data_type, character_maximum_length
      FROM information_schema.columns
      WHERE table_schema = 'acquisition' AND table_name = 'acq_proposal' AND column_name = 'overall_status';
    `)
    console.table(colInfo)

    console.log('\n=== 5. A8 ROLE KEYS IN process_step_definition ===')
    const a8Rows = await db.$queryRawUnsafe<any[]>(`
      SELECT psd.id, psg.group_code, psd.step_key, psd.required_role
      FROM public.process_step_definition psd
      JOIN public.process_step_group psg ON psd.group_id = psg.id
      WHERE psd.required_role IN ('land_clerk', 'area_gm', 'area_land_officer', 'surveyor');
    `)
    console.log('A8 violating rows count:', a8Rows.length)
    console.table(a8Rows)

    console.log('\n=== 6. document_template_signature ===')
    const sigConstraints = await db.$queryRawUnsafe<any[]>(`
      SELECT conname, pg_get_constraintdef(oid) as def
      FROM pg_constraint
      WHERE conrelid = 'public.document_template_signature'::regclass;
    `)
    console.log('document_template_signature constraints:')
    console.table(sigConstraints)

    const sigIndexes = await db.$queryRawUnsafe<any[]>(`
      SELECT indexname, indexdef
      FROM pg_indexes
      WHERE tablename = 'document_template_signature';
    `)
    console.log('document_template_signature indexes:')
    console.table(sigIndexes)

    console.log('\n=== 7. CHECKLIST RULES ===')
    const clSample = await db.$queryRawUnsafe<any[]>(`SELECT * FROM master.checklist_requirement_rule LIMIT 1;`)
    console.log('checklist_requirement_rule keys:', Object.keys(clSample[0]))
    const clRules = await db.$queryRawUnsafe<any[]>(`
      SELECT chk_code, module_code, show_if
      FROM master.checklist_requirement_rule
      WHERE chk_code IN ('PAF_CL_002', 'PAF_CL_003', 'PAF_CL_004', 'PAF_CL_006', 'RNR_RFCTLARR_FLOORS');
    `)
    console.table(clRules)

    console.log('\n=== 8. MISSING PERMISSIONS ===')
    const pSample = await db.$queryRawUnsafe<any[]>(`SELECT * FROM public.permission LIMIT 1;`)
    console.log('permission keys:', Object.keys(pSample[0]))
    const permTables = await db.$queryRawUnsafe<any[]>(`
      SELECT table_schema, table_name FROM information_schema.tables 
      WHERE table_name LIKE '%perm%' OR table_name LIKE '%role%';
    `)
    console.table(permTables)

    const perms = await db.$queryRawUnsafe<any[]>(`
      SELECT *
      FROM public.permission
      WHERE name IN ('claim.certify', 'claim.legal_scrutiny', 'org.manage', 'user.manage');
    `)
    console.log('Found permissions:', perms)

    const adminRoles = await db.$queryRawUnsafe<any[]>(`
      SELECT * FROM public.role ORDER BY name;
    `)
    console.table(adminRoles)

    console.log('\n=== 9. process_definition CONTEXT FIELDS ===')
    const pdSample = await db.$queryRawUnsafe<any[]>(`SELECT * FROM public.process_definition LIMIT 1;`)
    console.log('process_definition keys:', Object.keys(pdSample[0]))
    const procDefs = await db.$queryRawUnsafe<any[]>(`
      SELECT *
      FROM public.process_definition;
    `)
    console.table(procDefs)

    console.log('\n=== 10. WORKFLOW TRANSITIONS COLUMNS ===')
    const wtCols = await db.$queryRawUnsafe<any[]>(`
      SELECT column_name, data_type 
      FROM information_schema.columns 
      WHERE table_schema = 'public' AND table_name = 'workflow_transitions';
    `)
    console.table(wtCols)

  } catch (err: any) {
    console.error('Inspection error:', err)
  } finally {
    await db.$disconnect()
  }
}

inspect()
