import 'dotenv/config'
import { createRawPrismaClient } from '../../src/lib/prisma-client'

async function check() {
  const db = createRawPrismaClient()
  try {
    const row = await db.$queryRawUnsafe<any[]>(`SELECT id, milestone_code, entry_ts, updt_ts FROM public.milestone_definition LIMIT 1;`)
    console.log(row)
  } finally {
    await db.$disconnect()
  }
}
check()
