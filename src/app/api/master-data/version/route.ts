import { NextResponse } from 'next/server'
import { Container } from '@/core/di/Container'
import { getCurrentUser } from '@/lib/auth'
import { getCurrentCitizen } from '@/lib/citizen-auth'
import { unauthorized } from '@/app/api/_lib'

/**
 * GET /api/master-data/version
 *
 * Returns a version string derived from the latest `updt_ts` across all
 * tracked master tables. Clients compare this against their locally stored
 * version and invalidate their cache when it changes.
 *
 * Response is cached by the browser / CDN for 60 seconds to avoid hammering
 * the DB on every app load.
 */
export async function GET() {
  const user = await getCurrentUser()
  const citizen = user ? null : await getCurrentCitizen().catch(() => null)
  if (!user && !citizen) return unauthorized()

  try {
    const version = await Container.masterLookupRepository.getLatestMasterVersion()

    return NextResponse.json(
      { version },
      {
        headers: {
          // Cache for 60s — frequent enough to detect changes, rare enough to not hammer DB
          'Cache-Control': 'public, max-age=60, stale-while-revalidate=30',
        },
      }
    )
  } catch (error: any) {
    console.error('Master version check error:', error.message)
    // Return a random fallback so the client doesn't cache a broken version
    return NextResponse.json({ version: `error_${Date.now()}` }, { status: 200 })
  }
}
