import 'dotenv/config'
import { createRawPrismaClient } from '../../src/lib/prisma-client'

async function inspect() {
  const db = createRawPrismaClient()
  try {
    const rows = await db.$queryRawUnsafe<any[]>(`SELECT process_code, config_json FROM public.process_definition;`)
    for (const r of rows) {
      console.log(r.process_code, JSON.stringify(r.config_json, null, 2))
    }
  } finally {
    await db.$disconnect()
  }
}
inspect()
