import type { PrismaClient } from '@/lib/generated/prisma/client'
import { randomUUID } from 'crypto'

export async function seedEmploymentApplication(db: PrismaClient) {
  console.log('🌱 Seeding employment_application...')

  const project = await db.project.findFirst()
  const pool = await db.employment_nominee_pool.findFirst()

  if (!project || !pool) return

  const existing = await db.application.findFirst({ where: { application_code: 'EMP-2026-0117' } })
  if (existing) return

  await db.application.create({
    data: {
      application_id: randomUUID(),
      application_code: 'EMP-2026-0117',
      project_id: project.projCd,
      nominee_pool_id: pool.pool_id,
      nominee_pan_hash: pool.nominee_pan_hash,
      nominee_name: pool.nominee_name,
      state: 'POOLING',
      entry_by: 'system',
    },
  })
}
