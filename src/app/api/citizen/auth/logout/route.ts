// POST /api/citizen/auth/logout — destroy the citizen session and emit explicit expired Set-Cookie headers
import { ok } from '@/app/api/_lib'
import { destroyCitizenSession, clearCitizenCookiesOnResponse } from '@/lib/citizen-auth'

export async function POST() {
  await destroyCitizenSession()
  const res = ok({ success: true })
  return clearCitizenCookiesOnResponse(res)
}
