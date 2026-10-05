import 'dotenv/config'
import { createRawPrismaClient } from '../../src/lib/prisma-client'

async function check() {
  const db = createRawPrismaClient()
  try {
    const tables = ['app_modules', 'permission', 'role_has_permission', 'process_step_group']
    for (const t of tables) {
      const cons = await db.$queryRawUnsafe<any[]>(`
        SELECT conname, pg_get_constraintdef(oid) as def
        FROM pg_constraint
        WHERE conrelid = ('master.' || $1)::regclass OR conrelid = ('public.' || $1)::regclass;
      `, t).catch(async () => {
        return await db.$queryRawUnsafe<any[]>(`
          SELECT conname, pg_get_constraintdef(oid) as def
          FROM pg_constraint
          WHERE conrelid = $1::regclass;
        `, t).catch(() => [])
      })
      console.log(`Constraints for ${t}:`)
      console.table(cons)
    }
  } finally {
    await db.$disconnect()
  }
}
check()
