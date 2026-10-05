import 'dotenv/config'
import { createRawPrismaClient } from '../../src/lib/prisma-client'

async function check() {
  const db = createRawPrismaClient()
  const mCodes = ['CBA_SECTION_4_NOTIFICATION', 'CBA_SECTION_7_NOTIFICATION', 'CBA_SECTION_9_NOTIFICATION', 'CBA_SECTION_11_DECLARATION', 'MUTATION_COMPLETE']
  const ms = await db.$queryRawUnsafe<any[]>(`
    SELECT id, milestone_code FROM public.milestone_definition WHERE milestone_code = ANY($1::text[])
  `, mCodes)
  console.log('Milestones:', ms)
  const ids = ms.map(m => m.id)
  const deps = await db.$queryRawUnsafe<any[]>(`
    SELECT md.id, md.milestone_id, m1.milestone_code as code, md.required_milestone_id, m2.milestone_code as req_code
    FROM public.milestone_dependency md
    JOIN public.milestone_definition m1 ON md.milestone_id = m1.id
    JOIN public.milestone_definition m2 ON md.required_milestone_id = m2.id
    WHERE md.milestone_id = ANY($1::uuid[]) OR md.required_milestone_id = ANY($1::uuid[]);
  `, ids)
  console.table(deps)
  await db.$disconnect()
}
check()
