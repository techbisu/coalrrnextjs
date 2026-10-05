import 'dotenv/config'
import { createRawPrismaClient } from '../../src/lib/prisma-client'

async function inspect() {
  const db = createRawPrismaClient()
  try {
    const modules = await db.$queryRawUnsafe<any[]>(`SELECT * FROM master.app_modules ORDER BY module_code;`)
    console.table(modules)
  } finally {
    await db.$disconnect()
  }
}
inspect()
