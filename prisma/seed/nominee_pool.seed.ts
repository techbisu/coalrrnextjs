import type { PrismaClient } from '@/lib/generated/prisma/client'
import { randomUUID } from 'crypto'
import { IdentityCryptoService } from '@/core/security/IdentityCryptoService'

export async function seedNomineePool(db: PrismaClient) {
  console.log('🌱 Seeding nominee_pool...')

  const claims = await db.form_i_claim.findMany()
  if (claims.length < 3) return

  const existing = await db.employment_nominee_pool.findFirst()
  if (existing) return
  


  const project = await db.project.findFirst()
  const projCd = project?.projCd || 'PRJ-DEMO-01'

  const nowEpoch = BigInt(Math.floor(Date.now() / 1000))
  const pool = await db.employment_nominee_pool.create({
    data: {
      pool_id: randomUUID(),
      proj_cd: projCd,
      nominee_pan_hash: IdentityCryptoService.hashPAN('ABCDE1234F')!,
      nominee_name: 'Priyanka Sahoo (Nominee)',
      pooled_acreage: '2.2500',
      apply_button_unlocked: true,
      entry_by: 'system',
      entry_ts: nowEpoch,
      updt_ts: nowEpoch,
    },
  })
  
  const shareReg = await db.share_register.findFirst()
  if (!shareReg) return

  await db.employment_nominee_pool_contribution.create({
    data: {
      id: randomUUID(),
      pool_id: pool.pool_id,
      share_reg_id: shareReg.share_reg_id,
      form_i_claim_id: claims[0].id,
      share_acres: '1.2500',
      entry_by: 'system',
      entry_ts: nowEpoch,
      updt_ts: nowEpoch,
    },
  })
  
  await db.employment_nominee_pool_contribution.create({
    data: {
      id: randomUUID(),
      pool_id: pool.pool_id,
      share_reg_id: shareReg.share_reg_id,
      form_i_claim_id: claims[2].id,
      share_acres: '1.0000',
      entry_by: 'system',
      entry_ts: nowEpoch,
      updt_ts: nowEpoch,
    },
  })
}
