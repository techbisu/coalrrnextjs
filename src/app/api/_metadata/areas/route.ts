import { Container } from '@/core/di/Container'
import { NextResponse } from 'next/server'
import { getCurrentUser } from '@/lib/auth'

export async function GET() {
  const user = await getCurrentUser()
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  
  try {
    const areas = await Container.masterLookupRepository.getAreas(true)
    return NextResponse.json(areas)
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 })
  }
}
