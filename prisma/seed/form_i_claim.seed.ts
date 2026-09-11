// @ts-nocheck
import type { PrismaClient } from '@prisma/client'
import { createHash, randomUUID } from 'crypto'

// Canonical identity hash (M33): sha256('PAN:' + UPPER(pan)), 64 hex chars.
// The claim links to master.land_owner via owner_id; the demo PAN owner is
// created here if the citizen_portal seed has not run yet.
const hashPAN = (pan: string) =>
  createHash('sha256').update(`PAN:${pan.trim().toUpperCase()}`).digest('hex')

export async function seedFormIClaim(db: PrismaClient) {
  console.log('🌱 Seeding form_i_claim...')

  const plots = await db.plot_schedule.findMany()
  if (plots.length < 4) {
    console.log('Skipping form_i_claim seed, not enough plots found')
    return
  }

  const claimsData = [
    { plot_id: plots[0].id, pan: 'ABCDE1234F', name: 'Ramesh Kumar Sahoo', share: '12.5000', optEmp: true, bank: 'SBIN0001234', ifsc: 'SBIN0001234', state: 'Published', submittedDaysAgo: 25 },
    { plot_id: plots[1].id, pan: 'BCDEA2345G', name: 'Sita Devi Mohanty', share: '8.2500', optEmp: false, bank: 'ICIC0005678', ifsc: 'ICIC0005678', state: 'TransparencyWindow', submittedDaysAgo: 8 },
    { plot_id: plots[2].id, pan: 'CDEAB3456H', name: 'Bhagirathi Behera', share: '15.7500', optEmp: true, bank: 'PUNB0009012', ifsc: 'PUNB0009012', state: 'TitleScrutiny', submittedDaysAgo: 3 },
    { plot_id: plots[3].id, pan: 'DEABC4567J', name: 'Anjali Pradhan', share: '6.0000', optEmp: true, bank: 'UBIN0003456', ifsc: 'UBIN0003456', state: 'Drafting', submittedDaysAgo: 0 },
  ]

  for (const c of claimsData) {
    const submitted_at = c.submittedDaysAgo > 0 ? new Date(Date.now() - c.submittedDaysAgo * 86400000) : null
    const twEnds = submitted_at ? new Date(submitted_at.getTime() + 21 * 86400000) : null
    const pan_hash = hashPAN(c.pan)

    const owner = await db.land_owner.upsert({
      where: { pan_hash },
      update: {},
      create: {
        pan_hash,
        pan_last4: c.pan.slice(-4),
        full_name: c.name,
        bank_name: c.bank,
        bank_ifsc: c.ifsc,
        entry_by: 'seed',
      },
    })

    // Check if exists
    const existing = await db.form_i_claim.findFirst({
      where: { claim_code: `FORM1-2026-${String(claimsData.indexOf(c) + 1).padStart(4, '0')}` }
    })

    if (!existing) {
      await db.form_i_claim.create({
        data: {
          id: randomUUID(),
          claim_code: `FORM1-2026-${String(claimsData.indexOf(c) + 1).padStart(4, '0')}`,
          owner_id: owner.owner_id,
          form_v_eligible: Number(c.share) >= 2.0,
          state: c.state,
          submitted_at,
          transparency_window_ends_at: twEnds,
          entry_by: 'seed',
          updt_ts: new Date(),
          form_i_claim_plot: {
            create: {
              id: randomUUID(),
              plot_schedule_id: c.plot_id,
              plot_no: c.plot_id,
              own_share_acres: c.share,
              opted_monetary_in_lieu: c.optEmp,
            },
          },
        },
      })
    }
  }
}
