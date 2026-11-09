/**
 * scripts/security/backfill-citizen-mobile-hash.ts
 *
 * Safe, idempotent backfill script for Citizen Mobile Hash blind index.
 * Reads citizen accounts with encrypted mobile numbers and populates
 * `citizen.account.mobile_hash` (HMAC-SHA256) for O(1) indexed lookups.
 *
 * Pre-requisite:
 * Run raw SQL migration first:
 *   ALTER TABLE citizen.account ADD COLUMN IF NOT EXISTS mobile_hash CHAR(64);
 *   CREATE INDEX IF NOT EXISTS idx_ca_mobile_hash ON citizen.account(mobile_hash);
 *
 * Execution:
 *   npx tsx scripts/security/backfill-citizen-mobile-hash.ts
 */

import 'dotenv/config'
import { db } from '@/lib/db'
import { IdentityCryptoService } from '@/core/security/IdentityCryptoService'

async function backfillCitizenMobileHash() {
  console.log('🚀 Starting Citizen Mobile Hash Backfill...')

  // Verify column exists
  try {
    await db.$queryRaw`SELECT mobile_hash FROM citizen.account LIMIT 1`
  } catch (err: any) {
    console.error('❌ Error: Column citizen.account.mobile_hash does not exist yet.')
    console.error('Please execute the database migration SQL first:')
    console.error('  ALTER TABLE citizen.account ADD COLUMN IF NOT EXISTS mobile_hash CHAR(64);')
    console.error('  CREATE INDEX IF NOT EXISTS idx_ca_mobile_hash ON citizen.account(mobile_hash);')
    process.exit(1)
  }

  // Fetch accounts that have mobile_number_enc but null mobile_hash
  const accounts = await db.$queryRaw<Array<{ id: string; mobile_number_enc: string | null }>>`
    SELECT id, mobile_number_enc
    FROM citizen.account
    WHERE mobile_number_enc IS NOT NULL
      AND (mobile_hash IS NULL OR mobile_hash = '')
  `

  console.log(`📊 Found ${accounts.length} citizen accounts requiring mobile_hash backfill.`)

  let updatedCount = 0
  let failedCount = 0

  for (const account of accounts) {
    if (!account.mobile_number_enc) continue
    try {
      const plainMobile = IdentityCryptoService.decrypt(account.mobile_number_enc)
      if (!plainMobile) {
        console.warn(`⚠️ Warning: Could not decrypt mobile for account ${account.id}`)
        failedCount++
        continue
      }

      const mobileHash = IdentityCryptoService.hashMobile(plainMobile)
      if (!mobileHash) {
        console.warn(`⚠️ Warning: Could not compute hash for mobile in account ${account.id}`)
        failedCount++
        continue
      }

      await db.$executeRaw`
        UPDATE citizen.account
        SET mobile_hash = ${mobileHash}
        WHERE id = ${account.id}::uuid
      `
      updatedCount++
    } catch (e) {
      console.error(`❌ Failed updating account ${account.id}:`, e)
      failedCount++
    }
  }

  console.log(`✅ Backfill complete! Successfully updated: ${updatedCount}, Failed: ${failedCount}`)
}

backfillCitizenMobileHash()
  .then(() => process.exit(0))
  .catch((e) => {
    console.error('Unhandled error during backfill:', e)
    process.exit(1)
  })
