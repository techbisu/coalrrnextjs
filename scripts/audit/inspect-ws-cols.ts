import 'dotenv/config'
import { createRawPrismaClient } from '../../src/lib/prisma-client'

async function inspect() {
  const db = createRawPrismaClient()
  try {
    const cols = await db.$queryRawUnsafe<any[]>(`
      SELECT column_name, data_type 
      FROM information_schema.columns 
      WHERE table_name = 'workflow_states' ORDER BY ordinal_position;
    `)
    console.table(cols)
  } finally {
    await db.$disconnect()
  }
}
inspect()
