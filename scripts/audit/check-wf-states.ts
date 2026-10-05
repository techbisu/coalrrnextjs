import 'dotenv/config'
import { createRawPrismaClient } from '../../src/lib/prisma-client'

async function check() {
  const db = createRawPrismaClient()
  const states = await db.$queryRawUnsafe<any[]>(`
    SELECT *
    FROM public.workflow_states
    ORDER BY workflow_code, step_order;
  `)
  const byCode: Record<string, any[]> = {}
  for (const s of states) {
    byCode[s.workflow_code] = byCode[s.workflow_code] || []
    byCode[s.workflow_code].push(s)
  }
  for (const [code, list] of Object.entries(byCode)) {
    console.log(`\n=== Workflow: ${code} (${list.length} states) ===`)
    console.table(list.map(s => ({
      order: s.step_order,
      state: s.state_code,
      label: s.label || s.state_name || s.name || s.state_code,
      initial: s.is_initial,
      terminal: s.is_terminal
    })))
  }
  await db.$disconnect()
}
check()
