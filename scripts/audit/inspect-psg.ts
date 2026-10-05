import 'dotenv/config'
import { createRawPrismaClient } from '../../src/lib/prisma-client'

async function inspect() {
  const db = createRawPrismaClient()
  try {
    const psgCols = await db.$queryRawUnsafe<any[]>(`
      SELECT column_name, data_type, is_nullable
      FROM information_schema.columns
      WHERE table_name = 'process_step_group' ORDER BY ordinal_position;
    `)
    console.log('process_step_group columns:')
    console.table(psgCols)

    const psg = await db.$queryRawUnsafe<any[]>(`
      SELECT id, process_code, group_code, group_label, display_order, required_for_transition
      FROM public.process_step_group
      ORDER BY process_code, display_order;
    `)
    console.log('process_step_group count:', psg.length)
    console.table(psg)

    const wfMachines = await db.$queryRawUnsafe<any[]>(`
      SELECT workflow_code, count(*) as state_count
      FROM public.workflow_states
      GROUP BY workflow_code ORDER BY workflow_code;
    `)
    console.log('Workflow machines & state counts:')
    console.table(wfMachines)

  } finally {
    await db.$disconnect()
  }
}
inspect()
