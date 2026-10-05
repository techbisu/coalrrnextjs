import 'dotenv/config'
import { createRawPrismaClient } from '../../src/lib/prisma-client'

async function check() {
  const db = createRawPrismaClient()
  const groups = ['INITIATION', 'CROSS_COLLIERY', 'AREA_REVIEW', 'HQ_REVIEW', 'CMD_APPROVAL', 'UNIT_VERIFICATION']
  const r1 = await db.$queryRawUnsafe<any[]>(`
    SELECT count(*), step_group FROM public.process_step_tracking
    WHERE step_group = ANY($1::text[])
    GROUP BY step_group;
  `, groups)
  console.log('process_step_tracking:', r1)
  await db.$disconnect()
}
check()
