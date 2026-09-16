import React from 'react'
import { PafFamilyDetailView } from '@/modules/paf/components/detail/PafFamilyDetailView'

export default async function PafFamilyDetailPage({
  params,
}: {
  params: Promise<{ proposalId: string; pafId: string | string[] }>
}) {
  const resolvedParams = await params
  const pafIdRaw = resolvedParams?.pafId
  const proposalIdStr = resolvedParams?.proposalId || ''

  const pafIdStr = Array.isArray(pafIdRaw)
    ? pafIdRaw.map((seg) => decodeURIComponent(seg)).join('/')
    : (pafIdRaw ? decodeURIComponent(pafIdRaw) : '')

  return (
    <div className="container py-8 max-w-7xl mx-auto space-y-6">
      <PafFamilyDetailView proposalId={proposalIdStr} pafId={pafIdStr} />
    </div>
  )
}
