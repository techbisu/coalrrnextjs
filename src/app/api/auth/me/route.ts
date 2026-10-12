import { getCurrentUser } from '@/lib/auth'
import { ok } from '../../_lib'
import { NextResponse } from 'next/server'
// Force Turbopack reload to clear memory cache

import type { NextRequest } from 'next/server'

export async function GET(req: NextRequest) {
  try {
    const referer = req.headers.get('referer') || ''
    const isCitizenPortal = referer.includes('/citizen')

    const { getCurrentCitizen } = await import('@/lib/citizen-auth')
    const citizen = await getCurrentCitizen().catch(() => null)
    let user = await getCurrentUser().catch(() => null)

    // If on citizen portal and citizen session is active, return citizen profile
    if (citizen && (isCitizenPortal || !user)) {
      return ok({
        user: {
          id: citizen.id,
          tenant_id: 'public',
          roles: ['citizen'],
          permissions: [
            'claim.view',
            'claim.create',
            'claim.submit',
            'claim.edit',
            'dashboard.view',
            'document.view',
            'document.generate',
            'document.save',
            '*',
          ],
          email: `${citizen.pan_last4}@citizen.local`,
          mobile: citizen.mobile || null,
          name: citizen.full_name,
          full_name: citizen.full_name,
          designation: 'Citizen',
          scope: { all: true, tenant_id: 'public' },
          pan_hash: citizen.pan_hash || '',
          pan_number: citizen.pan_number || null,
          pan_last4: citizen.pan_last4 || null,
          owner_id: citizen.owner_id || null,
          is_citizen: true,
        },
      })
    }

    if (!user) {
      return ok({ user: null })
    }
    return ok({ user })
  } catch (e: any) {
    return NextResponse.json({ error: e.message, stack: e.stack }, { status: 500 })
  }
}
