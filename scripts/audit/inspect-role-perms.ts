import 'dotenv/config'
import { createRawPrismaClient } from '../../src/lib/prisma-client'

async function inspect() {
  const db = createRawPrismaClient()
  try {
    const rolePerms = await db.$queryRawUnsafe<any[]>(`
      SELECT r.name as role_name, p.name as perm_name
      FROM public.role_has_permission rhp
      JOIN public.role r ON rhp.role_id = r.role_id
      JOIN public.permission p ON rhp.permission_id = p.permission_id
      WHERE p.name LIKE '%workflow%' OR p.name LIKE '%proposal%' OR p.name LIKE '%payroll%'
      ORDER BY r.name, p.name;
    `)
    console.table(rolePerms.slice(0, 50))
    console.log('Total role-perm links for workflow/proposal/payroll:', rolePerms.length)
  } finally {
    await db.$disconnect()
  }
}
inspect()
