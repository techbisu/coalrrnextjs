import { getCurrentUser } from '@/lib/auth'
import { rethrowIfNextControlFlowError } from '@/lib/utils/nextjs-errors'
import { ok } from '../../_lib'
import { NextResponse } from 'next/server'

export const dynamic = 'force-dynamic'

export async function GET() {
  try {
    const user = await getCurrentUser().catch((err) => {
      rethrowIfNextControlFlowError(err)
      return null
    })
    if (!user) {
      return ok({ user: null })
    }
    return ok({ user })
  } catch (e: any) {
    return NextResponse.json({ error: e.message, stack: e.stack }, { status: 500 })
  }
}
