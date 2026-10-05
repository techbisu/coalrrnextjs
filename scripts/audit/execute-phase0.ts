import 'dotenv/config'
import { createRawPrismaClient } from '../../src/lib/prisma-client'
import { writeFileSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'

async function main() {
  const db = createRawPrismaClient()
  try {
    console.log('=== STEP 2: BACKFILL acquisition.acq_proposal ===')
    // Check constraints and triggers
    const constraints = await db.$queryRawUnsafe<any[]>(`
      SELECT conname, pg_get_constraintdef(c.oid) as def
      FROM pg_constraint c
      JOIN pg_class cl ON cl.oid = c.conrelid
      JOIN pg_namespace n ON n.oid = cl.relnamespace
      WHERE n.nspname = 'acquisition' AND cl.relname = 'acq_proposal';
    `)
    console.log('Constraints on acquisition.acq_proposal:')
    console.table(constraints)

    const triggers = await db.$queryRawUnsafe<any[]>(`
      SELECT tgname, pg_get_triggerdef(t.oid) as def
      FROM pg_trigger t
      JOIN pg_class cl ON cl.oid = t.tgrelid
      JOIN pg_namespace n ON n.oid = cl.relnamespace
      WHERE n.nspname = 'acquisition' AND cl.relname = 'acq_proposal' AND NOT t.tgisinternal;
    `)
    console.log('Triggers on acquisition.acq_proposal:')
    console.table(triggers)

    // Execute backfill
    console.log('Running backfill update...')
    const updateResult = await db.$executeRawUnsafe(`
      UPDATE acquisition.acq_proposal
      SET workflow_code = CASE
        WHEN acq_mode_id = 1 THEN 'LAND_SCHEDULE_CBA'
        WHEN acq_mode_id = 2 THEN 'LAND_SCHEDULE_RFCTLARR'
        WHEN acq_mode_id IN (3, 4, 5, 6) THEN 'LAND_SCHEDULE_DP'
        ELSE workflow_code
      END
      WHERE workflow_code IS NULL;
    `)
    console.log('Rows updated:', updateResult)

    // Verify proposals
    const proposalsAfter = await db.$queryRawUnsafe<any[]>(`
      SELECT proposal_id, acq_mode_id, workflow_code, current_stage_cd, overall_status
      FROM acquisition.acq_proposal
      ORDER BY proposal_id;
    `)
    console.log('Proposals after backfill:')
    console.table(proposalsAfter)

    console.log('\n=== STEP 6: CONFIG BASELINE DUMP ===')
    const configTables = [
      { schema: 'public', table: 'workflow_states' },
      { schema: 'public', table: 'workflow_transitions' },
      { schema: 'public', table: 'process_definition' },
      { schema: 'public', table: 'process_step_group' },
      { schema: 'public', table: 'process_step_definition' },
      { schema: 'master', table: 'checklist_requirement_rule' },
      { schema: 'public', table: 'milestone_definition' },
      { schema: 'public', table: 'milestone_dependency' },
      { schema: 'public', table: 'document_template_signature' },
    ]

    const dumpData: Record<string, any[]> = {}
    for (const { schema, table } of configTables) {
      const rows = await db.$queryRawUnsafe<any[]>(`SELECT * FROM "${schema}"."${table}";`)
      const serializedRows = rows.map(row => {
        const clean: Record<string, any> = {}
        for (const [k, v] of Object.entries(row)) {
          if (typeof v === 'bigint') {
            clean[k] = Number(v)
          } else if (v instanceof Date) {
            clean[k] = v.toISOString()
          } else {
            clean[k] = v
          }
        }
        return clean
      })
      console.log(`Table ${schema}.${table}: ${serializedRows.length} rows`)
      dumpData[`${schema}.${table}`] = serializedRows
    }

    const outDir = join(process.cwd(), 'scripts', 'audit', 'out')
    mkdirSync(outDir, { recursive: true })
    const outFile = join(outDir, 'config-baseline.json')
    writeFileSync(outFile, JSON.stringify(dumpData, null, 2), 'utf8')
    console.log('Successfully wrote config baseline to', outFile)

  } catch (err) {
    console.error('Error during execution:', err)
  } finally {
    await db.$disconnect()
  }
}

main()
