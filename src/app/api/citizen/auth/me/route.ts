// GET /api/citizen/auth/me — current citizen profile (null when not logged in)
import { ok } from '@/app/api/_lib'
import { getCurrentCitizen } from '@/lib/citizen-auth'

export async function GET() {
  const citizen = await getCurrentCitizen()
  return ok({ citizen })
}
