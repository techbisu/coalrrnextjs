import { NextResponse } from 'next/server'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { PAF_PERMISSIONS } from '@/core/config/paf.config'
import { resolvePafParam } from '@/modules/paf/services/PafIdParamResolver'

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await authorizeApi(PAF_PERMISSIONS.VIEW)
  if (!auth.success) return auth.response

  const rawId = (await params).id
  const resolved = await resolvePafParam(rawId)
  if (resolved.isFailure) {
    return NextResponse.json({ error: resolved.error }, { status: 400 })
  }

  const url = new URL(req.url)
  url.pathname = `/api/paf/family/${resolved.value}`
  return NextResponse.redirect(url, 301)
}

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await authorizeApi(PAF_PERMISSIONS.EDIT)
  if (!auth.success) return auth.response

  const rawId = (await params).id
  const resolved = await resolvePafParam(rawId)
  if (resolved.isFailure) {
    return NextResponse.json({ error: resolved.error }, { status: 400 })
  }

  const url = new URL(req.url)
  url.pathname = `/api/paf/family/${resolved.value}`
  return NextResponse.redirect(url, 308)
}

export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await authorizeApi(PAF_PERMISSIONS.EDIT)
  if (!auth.success) return auth.response

  const rawId = (await params).id
  const resolved = await resolvePafParam(rawId)
  if (resolved.isFailure) {
    return NextResponse.json({ error: resolved.error }, { status: 400 })
  }

  const url = new URL(req.url)
  url.pathname = `/api/paf/family/${resolved.value}`
  return NextResponse.redirect(url, 308)
}
