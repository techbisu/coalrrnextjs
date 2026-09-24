// POST /api/auth/register — Public citizen registration
import { db } from '@/lib/db'
import { createSession } from '@/lib/auth'
import { ok, badRequest, serverError, readJson } from '../../_lib'
import { createHash } from 'crypto'
import type { NextRequest } from 'next/server'
import { authRateLimiter, getClientIdentifier } from '@/infrastructure/security'

export async function POST(req: NextRequest) {
  // Rate limit: 5 req/min per IP, fail-closed (spam registration protection)
  const rl = authRateLimiter.check(getClientIdentifier(req))
  if (!rl.allowed) {
    return new Response('Too Many Requests', {
      status: 429,
      headers: { 'Retry-After': String(rl.retryAfter ?? 60), 'X-RateLimit-Limit': '5', 'X-RateLimit-Remaining': '0' },
    })
  }
  try {
    const body = await readJson<{ aadhaarNumber?: string; name?: string; mobile?: string; plot_id?: string; otp?: string }>(req)
    if (!body?.aadhaarNumber || !body.name || !body.mobile) return badRequest('aadhaarNumber, name, mobile required')
    const cleaned = body.aadhaarNumber.replace(/\D/g, '')
    if (cleaned.length !== 12) return badRequest('Aadhaar must be 12 digits')
    if (!/^\d{10}$/.test(body.mobile)) return badRequest('Mobile must be 10 digits')
    if (!body.otp || !/^\d{6}$/.test(body.otp)) return badRequest('Valid 6-digit OTP required')
    const aadhaar_hash = createHash('sha256').update(body.aadhaarNumber).digest('hex').slice(0, 16)
    const existing = await db.user.findUnique({ where: { aadhaar_hash } })
    if (existing) return badRequest('Aadhaar already registered. Please login instead.')
    const existingMobile = await db.user.findUnique({ where: { mobile: body.mobile } })
    if (existingMobile) return badRequest('Mobile number already registered.')
    const user = await db.user.create({
      data: { tenant_id: 'public', name: body.name, mobile: body.mobile, aadhaar_hash, verified_at: new Date(), updt_ts: new Date() },
    })
    
    // Assign citizen role
    const role = await db.role.findFirst({ where: { name: 'citizen' } });
    if (role) {
      await db.model_has_role.create({
        data: {
          role_id: role.role_id,
          model_type: 'user',
          model_id: user.user_id.toString(),
          updt_ts: new Date()
        }
      });
    }

    const authUser = await createSession(user.user_id.toString())
    return ok({ user: { id: authUser.id, name: authUser.name, tenant_id: authUser.tenant_id, mobile: authUser.mobile }, message: 'Registration successful.' }, { status: 201 })
  } catch (e) {
    return serverError('Registration failed', e instanceof Error ? e.message : String(e))
  }
}
