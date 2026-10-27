import React from 'react'
import { PafFamilyDetailView } from '@/modules/paf/components/detail/PafFamilyDetailView'
import { PafCodeSchema } from '@/shared/schemas/paf-code.schema'

export default async function PafFamilyDetailPage({
  params,
}: {
  params: Promise<{ proposalId: string; pafId: string }>
}) {
  const resolvedParams = await params
  const pafIdRaw = resolvedParams?.pafId || ''
  const proposalIdStr = resolvedParams?.proposalId || ''

  const parsed = PafCodeSchema.safeParse(pafIdRaw)
  const cleanPafId = parsed.success ? parsed.data : pafIdRaw

  return (
    <div className="container py-8 max-w-7xl mx-auto space-y-6">
      <PafFamilyDetailView proposalId={proposalIdStr} pafId={cleanPafId} />
    </div>
  )
}
