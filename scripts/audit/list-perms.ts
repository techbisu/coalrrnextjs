import 'dotenv/config'
import { createRawPrismaClient } from '../../src/lib/prisma-client'

async function check() {
  const db = createRawPrismaClient()
  const perms = await db.$queryRawUnsafe<any[]>(`
    SELECT name, module, group_name FROM (
      SELECT name, module, "group" as group_name FROM public.permission
    ) p ORDER BY name;
  `)
  console.log('Total permissions in DB:', perms.length)
  console.table(perms)
  await db.$disconnect()
}
check()
