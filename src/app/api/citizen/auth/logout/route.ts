// POST /api/citizen/auth/logout — destroy the citizen session
import { ok } from '@/app/api/_lib'
import { destroyCitizenSession } from '@/lib/citizen-auth'

export async function POST() {
  await destroyCitizenSession()
  return ok({ success: true })
}
