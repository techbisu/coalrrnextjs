import type { PrismaClient } from '@prisma/client'
import { randomUUID } from 'crypto'

export async function seedRnrAssetPayroll(db: PrismaClient) {
  console.log('🌱 Seeding rnr_asset_payroll...')

  const project = await db.project.findFirst()
  const claims = await db.form_i_claim.findMany()
  const losers = await db.land_loser_master.findMany()
  const loserMap = new Map(losers.map(l => [l.citizen_id_hash, l]))

  if (!project || claims.length < 4) return

  const existing = await db.rnr_asset_payroll.findFirst({ where: { payroll_code: 'RNR-2025-0001' } })
  if (existing) return

  const rnr = await db.rnr_asset_payroll.create({
    data: {
      id: randomUUID(),
      project_id: project.projCd,
      payroll_code: 'RNR-2025-0001',
      state: 'Approved',
      total_value: '775000.00',
      updt_ts: new Date(),
    },
  })
  
  const rnrLines = [
    { name: loserMap.get(claims[0].citizen_id_hash)?.full_name || 'Beneficiary 1', type: 'homestead', amount: '350000.00', ref: 'PWD-RR-2025-HS-001' },
    { name: loserMap.get(claims[1].citizen_id_hash)?.full_name || 'Beneficiary 2', type: 'shifting_allowance', amount: '50000.00', ref: 'PWD-RR-2025-SA-001' },
    { name: loserMap.get(claims[2].citizen_id_hash)?.full_name || 'Beneficiary 3', type: 'homestead', amount: '350000.00', ref: 'PWD-RR-2025-HS-001' },
    { name: loserMap.get(claims[3].citizen_id_hash)?.full_name || 'Beneficiary 4', type: 'cattle_shed', amount: '75000.00', ref: 'PWD-RR-2025-CS-001' },
  ]
  
  for (const l of rnrLines) {
    await db.rnr_asset_payroll_line.create({
      data: { id: randomUUID(), payroll_id: rnr.id, beneficiary_name: l.name, entitlement_type: l.type, valuation_amount: l.amount, pwd_rate_reference: l.ref, formula_snapshot: JSON.stringify({ rate: l.amount }), updt_ts: new Date() },
    })
  }
}
