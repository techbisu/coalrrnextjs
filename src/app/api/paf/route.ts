import { NextResponse } from 'next/server'

export async function GET(req: Request) {
  const url = new URL(req.url)
  url.pathname = '/api/paf/family'
  return NextResponse.redirect(url, 301)
}

export async function POST(req: Request) {
  const url = new URL(req.url)
  url.pathname = '/api/paf/family'
  return NextResponse.redirect(url, 301)
}
