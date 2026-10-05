import 'dotenv/config'
import { createRawPrismaClient } from '../../src/lib/prisma-client'

async function inspect() {
  const db = createRawPrismaClient()
  try {
    const rolesAndTransitions = await db.$queryRawUnsafe<any[]>(`
      SELECT DISTINCT workflow_code, required_role
      FROM public.workflow_transitions
      ORDER BY workflow_code, required_role;
    `)
    console.log('Workflow code & required roles in transitions:')
    console.table(rolesAndTransitions)

    const perms = await db.$queryRawUnsafe<any[]>(`
      SELECT name, guard_name
      FROM public.permission
      WHERE name LIKE '%workflow%' OR name LIKE '%transition%' OR name LIKE '%proposal%' OR name LIKE '%payroll%' OR name LIKE '%land%'
      ORDER BY name;
    `)
    console.log('Relevant permissions in DB:')
    console.table(perms)

    const allTransitions = await db.$queryRawUnsafe<any[]>(`
      SELECT transition_id, workflow_code, transition_name, from_state, to_state, required_role, required_step_group
      FROM public.workflow_transitions
      LIMIT 20;
    `)
    console.log('Sample transitions:')
    console.table(allTransitions)
  } finally {
    await db.$disconnect()
  }
}
inspect()
