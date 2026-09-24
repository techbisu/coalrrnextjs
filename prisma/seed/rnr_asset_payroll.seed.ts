import type { PrismaClient } from '@/lib/generated/prisma/client'
import { randomUUID } from 'crypto'

export async function seedRnrAssetPayroll(db: PrismaClient) {
  console.log('🌱 Seeding rnr_asset_payroll...')

  const project = await db.project.findFirst()
  const claims = await db.form_i_claim.findMany({ include: { citizen: true } })

  if (!project || claims.length < 4) return

  const existing = await (db as any).payroll.findFirst({ where: { payroll_code: 'RNR-2025-0001' } })
  if (existing) return

  const rnr = await (db as any).payroll.create({
    data: {
      id: randomUUID(),
      project_id: project.projCd,
      payroll_code: 'RNR-2025-0001',
      state: 'Approved',
      total_award: '775000.00',
      updt_ts: new Date(),
    },
  })
  
  const rnrLines = [
    { name: claims[0].citizen?.full_name || 'Beneficiary 1', type: 'homestead', amount: '350000.00', ref: 'PWD-RR-2025-HS-001' },
    { name: claims[1].citizen?.full_name || 'Beneficiary 2', type: 'shifting_allowance', amount: '50000.00', ref: 'PWD-RR-2025-SA-001' },
    { name: claims[2].citizen?.full_name || 'Beneficiary 3', type: 'homestead', amount: '350000.00', ref: 'PWD-RR-2025-HS-001' },
    { name: claims[3].citizen?.full_name || 'Beneficiary 4', type: 'cattle_shed', amount: '75000.00', ref: 'PWD-RR-2025-CS-001' },
  ]
  
  for (const l of rnrLines) {
    await (db as any).payroll_line.create({
      data: {
        id: randomUUID(),
        payroll_id: rnr.id,
        paf_id: 'PAF-SEED-001',
        payee_name: l.name,
        asset_description: l.type,
        amount: l.amount,
        rate_snapshot: { rate: l.amount, ref: l.ref },
        updt_ts: new Date(),
      },
    })
  }
}
