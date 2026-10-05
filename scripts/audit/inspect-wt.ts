import 'dotenv/config'
import { createRawPrismaClient } from '../../src/lib/prisma-client'

async function check() {
  const db = createRawPrismaClient()
  const rows = await db.$queryRawUnsafe<any[]>(`
    SELECT DISTINCT workflow_code, required_role
    FROM public.workflow_transitions
    ORDER BY workflow_code, required_role;
  `)
  console.table(rows)

  const sample = await db.$queryRawUnsafe<any[]>(`
    SELECT transition_id, workflow_code, from_state, to_state, required_role
    FROM public.workflow_transitions
    LIMIT 20;
  `)
  console.table(sample)
  await db.$disconnect()
}
check()
