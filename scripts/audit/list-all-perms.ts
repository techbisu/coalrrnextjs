import 'dotenv/config'
import { createRawPrismaClient } from '../../src/lib/prisma-client'

async function inspect() {
  const db = createRawPrismaClient()
  try {
    const perms = await db.$queryRawUnsafe<any[]>(`
      SELECT permission_id, name, guard_name FROM public.permission ORDER BY name;
    `)
    console.log('Total permissions:', perms.length)
    console.table(perms)
  } finally {
    await db.$disconnect()
  }
}
inspect()
