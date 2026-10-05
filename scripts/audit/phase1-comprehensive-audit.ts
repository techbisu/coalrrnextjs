import 'dotenv/config'
import { createRawPrismaClient } from '../../src/lib/prisma-client'
import { readFileSync, readdirSync, statSync, writeFileSync, mkdirSync } from 'node:fs'
import { join, relative } from 'node:path'

const ROOT = process.cwd()

async function main() {
  const db = createRawPrismaClient()
  try {
    console.log('--- STARTING PHASE 1 COMPREHENSIVE AUDIT ---')

    // 1. Fetch all live DB data
    const workflowStates = await db.$queryRawUnsafe<any[]>(`SELECT * FROM public.workflow_states ORDER BY workflow_code, step_order;`)
    const workflowTransitions = await db.$queryRawUnsafe<any[]>(`SELECT * FROM public.workflow_transitions ORDER BY workflow_code;`)
    const processDefs = await db.$queryRawUnsafe<any[]>(`SELECT * FROM public.process_definition ORDER BY process_code;`)
    const processStepGroups = await db.$queryRawUnsafe<any[]>(`SELECT * FROM public.process_step_group ORDER BY process_code, display_order;`)
    const processStepDefs = await db.$queryRawUnsafe<any[]>(`
      SELECT psd.*, psg.group_code, psg.process_code
      FROM public.process_step_definition psd
      JOIN public.process_step_group psg ON psd.group_id = psg.id
      ORDER BY psg.process_code, psg.group_code, psd.step_order;
    `)
    const checklistRules = await db.$queryRawUnsafe<any[]>(`SELECT * FROM master.checklist_requirement_rule ORDER BY module_code, display_order;`)
    const milestoneDefs = await db.$queryRawUnsafe<any[]>(`SELECT * FROM public.milestone_definition ORDER BY module_code, milestone_code;`)
    const milestoneDeps = await db.$queryRawUnsafe<any[]>(`SELECT * FROM public.milestone_dependency;`)
    const docSigs = await db.$queryRawUnsafe<any[]>(`SELECT * FROM public.document_template_signature ORDER BY template_code, display_order;`)
    const roles = await db.$queryRawUnsafe<any[]>(`SELECT * FROM public.role ORDER BY name;`)
    const permissions = await db.$queryRawUnsafe<any[]>(`SELECT * FROM public.permission ORDER BY name;`)
    const appModules = await db.$queryRawUnsafe<any[]>(`SELECT * FROM master.app_modules ORDER BY module_code;`)
    const acquModes = await db.$queryRawUnsafe<any[]>(`SELECT * FROM master.acqu_mode ORDER BY acq_mode_id;`)
    const proposals = await db.$queryRawUnsafe<any[]>(`SELECT * FROM acquisition.acq_proposal ORDER BY proposal_id;`)

    console.log('Data loaded successfully:')
    console.log(`- workflow_states: ${workflowStates.length}`)
    console.log(`- workflow_transitions: ${workflowTransitions.length}`)
    console.log(`- process_definition: ${processDefs.length}`)
    console.log(`- process_step_group: ${processStepGroups.length}`)
    console.log(`- process_step_definition: ${processStepDefs.length}`)
    console.log(`- checklist_requirement_rule: ${checklistRules.length}`)
    console.log(`- milestone_definition: ${milestoneDefs.length}`)
    console.log(`- milestone_dependency: ${milestoneDeps.length}`)
    console.log(`- document_template_signature: ${docSigs.length}`)
    console.log(`- role: ${roles.length}`)
    console.log(`- permission: ${permissions.length}`)
    console.log(`- app_modules: ${appModules.length}`)
    console.log(`- acqu_mode: ${acquModes.length}`)
    console.log(`- acq_proposal: ${proposals.length}`)

    // 2. Database remnants check: tables, views, columns, sequences
    const allTables = await db.$queryRawUnsafe<any[]>(`
      SELECT table_schema, table_name, table_type
      FROM information_schema.tables 
      WHERE table_schema NOT IN ('pg_catalog', 'information_schema')
      ORDER BY table_schema, table_name;
    `)
    const allColumns = await db.$queryRawUnsafe<any[]>(`
      SELECT table_schema, table_name, column_name
      FROM information_schema.columns 
      WHERE table_schema NOT IN ('pg_catalog', 'information_schema')
        AND (column_name LIKE '%legacy%' OR column_name LIKE '%old%')
      ORDER BY table_schema, table_name, column_name;
    `)
    console.log('Columns with legacy/old:', allColumns)

    // Check specific tables: claims.mode_fork_reaction, rnr.award_sequence, payroll.award_sequence, acquisition.mode_fork_reaction
    const checkTableExists = (schema: string, name: string) => 
      allTables.some(t => t.table_schema === schema && t.table_name === name)

    console.log('claims.mode_fork_reaction exists:', checkTableExists('claims', 'mode_fork_reaction'))
    console.log('acquisition.mode_fork_reaction exists:', checkTableExists('acquisition', 'mode_fork_reaction'))
    console.log('rnr.award_sequence exists:', checkTableExists('rnr', 'award_sequence'))
    console.log('payroll.award_sequence exists:', checkTableExists('payroll', 'award_sequence'))

    if (checkTableExists('acquisition', 'mode_fork_reaction')) {
      const rows = await db.$queryRawUnsafe<any[]>(`SELECT * FROM acquisition.mode_fork_reaction;`)
      console.log('acquisition.mode_fork_reaction row count:', rows.length)
    }
    if (checkTableExists('claims', 'mode_fork_reaction')) {
      const rows = await db.$queryRawUnsafe<any[]>(`SELECT * FROM claims.mode_fork_reaction;`)
      console.log('claims.mode_fork_reaction row count:', rows.length)
    }
    if (checkTableExists('payroll', 'award_sequence')) {
      const rows = await db.$queryRawUnsafe<any[]>(`SELECT * FROM payroll.award_sequence;`)
      console.log('payroll.award_sequence row count:', rows.length)
    }
    if (checkTableExists('rnr', 'award_sequence')) {
      const rows = await db.$queryRawUnsafe<any[]>(`SELECT * FROM rnr.award_sequence;`)
      console.log('rnr.award_sequence row count:', rows.length)
    }

    // BFS / DFS Cycle check on milestone_dependency
    console.log('--- CHECKING MILESTONE DEPENDENCY CYCLES ---')
    const adj = new Map<string, string[]>()
    const inDegree = new Map<string, number>()
    const milestoneMap = new Map<string, any>()
    for (const m of milestoneDefs) {
      milestoneMap.set(m.id, m)
      adj.set(m.id, [])
      inDegree.set(m.id, 0)
    }
    for (const d of milestoneDeps) {
      // d.milestone_id depends on d.required_milestone_id:
      // Edge: required_milestone_id -> milestone_id
      const u = d.required_milestone_id
      const v = d.milestone_id
      if (adj.has(u)) {
        adj.get(u)!.push(v)
      } else {
        adj.set(u, [v])
      }
      inDegree.set(v, (inDegree.get(v) || 0) + 1)
    }

    // Kahn's algorithm (BFS topological sort)
    const queue: string[] = []
    for (const [id, deg] of inDegree.entries()) {
      if (deg === 0) queue.push(id)
    }
    let visitedCount = 0
    while (queue.length > 0) {
      const curr = queue.shift()!
      visitedCount++
      for (const nxt of (adj.get(curr) || [])) {
        const d = (inDegree.get(nxt) || 1) - 1
        inDegree.set(nxt, d)
        if (d === 0) queue.push(nxt)
      }
    }
    const hasCycle = visitedCount < milestoneMap.size
    console.log(`Milestone cycle check: total nodes = ${milestoneMap.size}, visited = ${visitedCount}, hasCycle = ${hasCycle}`)

    // Save intermediate audit data for register generation
    const auditData = {
      workflowStates,
      workflowTransitions,
      processDefs,
      processStepGroups,
      processStepDefs,
      checklistRules,
      milestoneDefs,
      milestoneDeps,
      docSigs,
      roles,
      permissions,
      appModules,
      acquModes,
      proposals,
      allTables,
      allColumns,
      hasMilestoneCycle: hasCycle,
    }

    writeFileSync(join(ROOT, 'scripts', 'audit', 'out', 'phase1-audit-data.json'), JSON.stringify(auditData, (k, v) => typeof v === 'bigint' ? Number(v) : v, 2), 'utf8')
    console.log('Saved audit data to scripts/audit/out/phase1-audit-data.json')

  } catch (err) {
    console.error('Audit failed:', err)
  } finally {
    await db.$disconnect()
  }
}

main()
