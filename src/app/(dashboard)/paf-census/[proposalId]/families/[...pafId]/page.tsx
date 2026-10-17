import React from 'react'
import { PafFamilyDetailView } from '@/modules/paf/components/detail/PafFamilyDetailView'
import { PafCodeSchema } from '@/shared/schemas/paf-code.schema'

export default async function PafFamilyDetailPage({
  params,
}: {
  params: Promise<{ proposalId: string; pafId: string | string[] }>
}) {
  const resolvedParams = await params
  const pafIdRaw = resolvedParams?.pafId
  const proposalIdStr = resolvedParams?.proposalId || ''

  const pafIdStr = Array.isArray(pafIdRaw)
    ? pafIdRaw.join('')
    : (pafIdRaw || '')

  const parsed = PafCodeSchema.safeParse(pafIdStr)
  const cleanPafId = parsed.success ? parsed.data : pafIdStr

  return (
    <div className="container py-8 max-w-7xl mx-auto space-y-6">
      <PafFamilyDetailView proposalId={proposalIdStr} pafId={cleanPafId} />
    </div>
  )
}
