// Minimal end-to-end seed for the citizen portal (M3 demo-data-free edition).
// Creates exactly one land_owner + citizen.account so the OTP login + capabilities
// flow can be tested. PAN/mobile are DEMO values only.
//   PAN:    ABCDE1234F   → login by mobile ending 0001, bind PAN ABCDE1234F
// Hashes are computed inline (sha256) so the seed stays free of src/ imports —
// the seed runner executes outside the Next.js tsconfig path-alias context.
// MUST stay byte-identical to IdentityCryptoService.hashPAN / hashMobile.
import type { PrismaClient } from '@prisma/client'
import { createHash } from 'crypto'

const hashPAN = (pan: string) =>
  createHash('sha256').update(`PAN:${pan.trim().toUpperCase()}`).digest('hex')
const hashMobile = (mobile: string) =>
  createHash('sha256').update(`MOB:${mobile.replace(/\D/g, '')}`).digest('hex')

export async function seedCitizenPortal(db: PrismaClient) {
  console.log('🌱 Seeding citizen portal demo identity...')

  const pan = 'ABCDE1234F'
  const mobile = '9800000001'

  const pan_hash = hashPAN(pan)
  const pan_last4 = pan.slice(-4)
  const mobile_hash = hashMobile(mobile)
  const mobile_last4 = mobile.slice(-4)

  const owner = await db.land_owner.upsert({
    where: { pan_hash },
    update: {},
    create: {
      pan_hash,
      present_address: 'Village Kenda, Block Pandabeswar, Paschim Bardhaman',
      permanent_address: 'Village Kenda, Block Pandabeswar, Paschim Bardhaman',
      occupation: 'Farmer',
      nationality: 'Indian',
      entry_by: 'seed',
    },
  })

  await db.citizen_account.upsert({
    where: { pan_hash },
    update: { owner_id: owner.owner_id },
    create: {
      pan_hash,
      full_name: 'Ramesh Kumar Sahoo',
      gender: 'M',
      date_of_birth: '1980-01-01',
      kyc_status: 'PENDING',
      status: 'ACTIVE',
      owner_id: owner.owner_id,
      updt_by: 'seed',
    } as any,
  })

  console.log('   → demo citizen ready: PAN ABCDE1234F / mobile ••••0001')
}
