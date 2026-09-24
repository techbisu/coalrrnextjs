import { NextResponse } from 'next/server'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { PAF_PERMISSIONS } from '@/core/config/paf.config'

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await authorizeApi(PAF_PERMISSIONS.VIEW)
  if (auth.error) return auth.error

  const id = encodeURIComponent(decodeURIComponent((await params).id))
  const url = new URL(req.url)
  url.pathname = `/api/paf/family/${id}`
  return NextResponse.redirect(url, 301)
}

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await authorizeApi(PAF_PERMISSIONS.EDIT)
  if (auth.error) return auth.error

  const id = encodeURIComponent(decodeURIComponent((await params).id))
  const url = new URL(req.url)
  url.pathname = `/api/paf/family/${id}`
  return NextResponse.redirect(url, 308)
}

export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await authorizeApi(PAF_PERMISSIONS.EDIT)
  if (auth.error) return auth.error

  const id = encodeURIComponent(decodeURIComponent((await params).id))
  const url = new URL(req.url)
  url.pathname = `/api/paf/family/${id}`
  return NextResponse.redirect(url, 308)
}