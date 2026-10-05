import 'dotenv/config'
import { createRawPrismaClient } from '../../src/lib/prisma-client'

async function check() {
  const db = createRawPrismaClient()
  try {
    const cols = await db.$queryRawUnsafe<any[]>(`
      SELECT table_schema, table_name, column_name, data_type
      FROM information_schema.columns
      WHERE column_name IN ('updt_ts', 'entry_ts')
        AND table_name IN (
          'acq_proposal', 'process_step_definition', 'document_template_signature',
          'milestone_definition', 'checklist_requirement_rule', 'process_step_group',
          'process_definition', 'permission', 'role_has_permission', 'workflow_transitions'
        );
    `)
    console.table(cols)
  } finally {
    await db.$disconnect()
  }
}
check()
