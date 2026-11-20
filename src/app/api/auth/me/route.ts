import { getCurrentUser } from '@/lib/auth'
import { ok } from '../../_lib'
import { NextResponse } from 'next/server'

export async function GET() {
  try {
    const user = await getCurrentUser().catch(() => null)
    if (!user) {
      return ok({ user: null })
    }
    return ok({ user })
  } catch (e: any) {
    return NextResponse.json({ error: e.message, stack: e.stack }, { status: 500 })
  }
}
