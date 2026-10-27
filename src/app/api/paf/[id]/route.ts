import { NextResponse } from 'next/server'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { PAF_PERMISSIONS } from '@/core/config/paf.config'
import { PafCodeSchema } from '@/shared/schemas/paf-code.schema'

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await authorizeApi(PAF_PERMISSIONS.VIEW)
  if (!auth.success) return auth.response

  const rawId = (await params).id
  const parsed = PafCodeSchema.safeParse(rawId)
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || 'validation.paf_code_checksum' },
      { status: 400 }
    )
  }

  const url = new URL(req.url)
  url.pathname = `/api/paf/family/${parsed.data}`
  return NextResponse.redirect(url, 301)
}

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await authorizeApi(PAF_PERMISSIONS.EDIT)
  if (!auth.success) return auth.response

  const rawId = (await params).id
  const parsed = PafCodeSchema.safeParse(rawId)
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || 'validation.paf_code_checksum' },
      { status: 400 }
    )
  }

  const url = new URL(req.url)
  url.pathname = `/api/paf/family/${parsed.data}`
  return NextResponse.redirect(url, 308)
}

export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const auth = await authorizeApi(PAF_PERMISSIONS.EDIT)
  if (!auth.success) return auth.response

  const rawId = (await params).id
  const parsed = PafCodeSchema.safeParse(rawId)
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || 'validation.paf_code_checksum' },
      { status: 400 }
    )
  }

  const url = new URL(req.url)
  url.pathname = `/api/paf/family/${parsed.data}`
  return NextResponse.redirect(url, 308)
}