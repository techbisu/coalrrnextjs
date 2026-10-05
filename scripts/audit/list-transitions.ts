import 'dotenv/config'
import { createRawPrismaClient } from '../../src/lib/prisma-client'

async function check() {
  const db = createRawPrismaClient()
  const rows = await db.$queryRawUnsafe<any[]>(`
    SELECT transition_id, workflow_code, transition_name, from_state, to_state, required_role
    FROM public.workflow_transitions
    ORDER BY workflow_code, sort_order, transition_name;
  `)
  console.log('Total transitions:', rows.length)
  const byWf: Record<string, any[]> = {}
  for (const r of rows) {
    byWf[r.workflow_code] = byWf[r.workflow_code] || []
    byWf[r.workflow_code].push(r)
  }
  for (const [wf, list] of Object.entries(byWf)) {
    console.log(`Workflow: ${wf} (${list.length} transitions)`)
  }
  await db.$disconnect()
}
check()
