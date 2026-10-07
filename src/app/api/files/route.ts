import { NextResponse } from 'next/server'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { Container } from '@/infrastructure/di/Container'

export async function GET(request: Request) {
  try {
    const auth = await authorizeApi(['file.workspace.view', 'project.view'])
    if (!auth.success) return auth.response

    const { searchParams } = new URL(request.url)
    const query = searchParams.get('q')

    const mappedFiles = await Container.fileRepository.searchActiveFiles(query || undefined, 50)

    return NextResponse.json({ success: true, data: mappedFiles })
  } catch (error: any) {
    console.error('Fetch Files Error:', error)
    return NextResponse.json({ error: 'Internal Server Error', details: error.message }, { status: 500 })
  }
}
