import 'dotenv/config'
import { createRawPrismaClient } from '../../src/lib/prisma-client'

async function inspect() {
  const db = createRawPrismaClient()
  try {
    const dpStates = await db.$queryRawUnsafe<any[]>(`
      SELECT state_code, state_name, step_order, is_terminal
      FROM public.workflow_states
      WHERE workflow_code = 'LAND_SCHEDULE_DP'
      ORDER BY step_order;
    `)
    console.log('LAND_SCHEDULE_DP states:')
    console.table(dpStates)

    const rftStates = await db.$queryRawUnsafe<any[]>(`
      SELECT state_code, state_name, step_order, is_terminal
      FROM public.workflow_states
      WHERE workflow_code = 'LAND_SCHEDULE_RFCTLARR'
      ORDER BY step_order;
    `)
    console.log('LAND_SCHEDULE_RFCTLARR states:')
    console.table(rftStates)

  } finally {
    await db.$disconnect()
  }
}
inspect()
