import { NextRequest, NextResponse } from 'next/server'
import { adminUserRepository } from '@/infrastructure/di/Container'
import { authorizeApi } from '@/core/authorization/middleware/authorize'

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const auth = await authorizeApi('user.view')
  if (!auth.success) return auth.response

  try {
    const { id } = await params
    if (!id) return NextResponse.json({ error: 'User ID required' }, { status: 400 })

    const userDetails = await adminUserRepository.getUserDetails(id)
    if (!userDetails) {
      return NextResponse.json({ error: 'User not found' }, { status: 404 })
    }

    return NextResponse.json(userDetails)
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 })
  }
}
