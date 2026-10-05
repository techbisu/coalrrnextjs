import 'dotenv/config'
import { createRawPrismaClient } from '../../src/lib/prisma-client'

async function check() {
  const db = createRawPrismaClient()
  const rows = await db.$queryRawUnsafe<any[]>(`
    SELECT milestone_code, module_code
    FROM public.milestone_definition
    WHERE module_code = 'LAND_SCHEDULE'
    ORDER BY milestone_code;
  `)
  console.log('Count:', rows.length)
  console.table(rows)
  await db.$disconnect()
}
check()
