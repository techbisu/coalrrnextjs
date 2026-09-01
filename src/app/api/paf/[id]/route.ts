import { NextResponse } from 'next/server'

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const url = new URL(req.url)
  url.pathname = `/api/paf/family/${(await params).id}`
  return NextResponse.redirect(url, 301)
}

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const url = new URL(req.url)
  url.pathname = `/api/paf/family/${(await params).id}`
  return NextResponse.redirect(url, 301)
}

export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const url = new URL(req.url)
  url.pathname = `/api/paf/family/${(await params).id}`
  return NextResponse.redirect(url, 301)
}