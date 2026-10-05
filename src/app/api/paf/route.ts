import { NextResponse } from 'next/server'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { PAF_PERMISSIONS } from '@/core/config/paf.config'

export async function GET(req: Request) {
  const auth = await authorizeApi(PAF_PERMISSIONS.VIEW)
  if (!auth.success) return auth.response

  const url = new URL(req.url)
  url.pathname = '/api/paf/family'
  return NextResponse.redirect(url, 301)
}

export async function POST(req: Request) {
  const auth = await authorizeApi(PAF_PERMISSIONS.CREATE)
  if (!auth.success) return auth.response

  const url = new URL(req.url)
  url.pathname = '/api/paf/family'
  return NextResponse.redirect(url, 308)
}

