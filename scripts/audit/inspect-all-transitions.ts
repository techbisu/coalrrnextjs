import 'dotenv/config'
import { createRawPrismaClient } from '../../src/lib/prisma-client'

async function inspect() {
  const db = createRawPrismaClient()
  try {
    const rows = await db.$queryRawUnsafe<any[]>(`
      SELECT workflow_code, transition_name, from_state, to_state, required_role
      FROM public.workflow_transitions
      ORDER BY workflow_code, transition_name;
    `)
    for (const r of rows) {
      console.log(`${r.workflow_code} | ${r.transition_name} | ${r.from_state} -> ${r.to_state} | role: ${r.required_role}`)
    }
  } finally {
    await db.$disconnect()
  }
}
inspect()
