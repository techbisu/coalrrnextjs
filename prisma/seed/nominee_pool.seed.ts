import type { PrismaClient } from '@/lib/generated/prisma/client'
import { createHash, randomUUID } from 'crypto'

export async function seedNomineePool(db: PrismaClient) {
  console.log('🌱 Seeding canonical employment_nominee_pool...')

  // Check existing canonical record first
  const existing = await db.employment_nominee_pool.findFirst()
  if (existing) {
    console.log('ℹ️ employment_nominee_pool already has data, skipping.')
    return
  }

  // Ensure a project exists to link against (canonical FK: proj_cd -> master.project.proj_cd)
  const project = await db.project.findFirst()
  const projCd = project ? project.projCd : 'PROJ_001'

  const hashPan = (pan: string) => createHash('sha256').update(pan).digest('hex')

  const pool = await db.employment_nominee_pool.create({
    data: {
      pool_id: randomUUID(),
      nominee_pan_hash: hashPan('ABCDE1234F'),
      nominee_pan_last4: '1234',
      proj_cd: projCd,
      nominee_name: 'Priyanka Sahoo (Nominee)',
      pooled_acreage: 2.2500,
      status: 'FORMING',
      threshold_met: true,
      apply_button_unlocked: true,
      entry_by: 'system',
      relationship_with_landloser: 'DAUGHTER'
    },
  })

  // Optional: seed contribution if share_register or form_i_claim exists
  const shareReg = await db.share_register.findFirst()
  if (shareReg) {
    await db.employment_nominee_pool_contribution.create({
      data: {
        id: randomUUID(),
        pool_id: pool.pool_id,
        share_reg_id: shareReg.share_reg_id,
        share_acres: 2.2500,
        status: 'ACTIVE',
        nomination_source: 'PORTAL',
        entry_by: 'system'
      }
    })
  }

  console.log('✔ Seeded employment_nominee_pool successfully.')
}
