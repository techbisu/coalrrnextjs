import React from 'react'
import Link from 'next/link'
import { Button } from '@/shared/components/ui/button'

export default async function PafFamilyDetailPage({
  params,
}: {
  params: Promise<{ proposalId: string; pafId: string | string[] }>
}) {
  const resolvedParams = await params
  const pafIdRaw = resolvedParams?.pafId
  const proposalIdStr = resolvedParams?.proposalId || ''

  const pafIdStr = Array.isArray(pafIdRaw)
    ? pafIdRaw.join('/')
    : (pafIdRaw ? decodeURIComponent(pafIdRaw) : '')

  return (
    <div className="container py-8 max-w-7xl mx-auto space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">PAF Family Detail</h1>
          <p className="text-sm text-muted-foreground">
            PAF ID: <span className="font-mono text-amber-800 dark:text-amber-400 font-semibold">{pafIdStr}</span> · Proposal: {proposalIdStr}
          </p>
        </div>
        <Button variant="outline" size="sm" asChild>
          <Link href="/paf-census">← Back to Register</Link>
        </Button>
      </div>
      <div className="border rounded-xl p-8 text-center text-muted-foreground bg-card shadow-sm space-y-2">
        <p className="font-semibold text-foreground">PAF Family Record ({pafIdStr})</p>
        <p className="text-sm">Read-only summary + Workflow status + Document attachments panel.</p>
      </div>
    </div>
  )
}
