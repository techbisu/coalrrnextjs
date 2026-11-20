import React from 'react'
import { PafFamilyDetailView } from '@/modules/paf/components/detail/PafFamilyDetailView'
import { PafIdParamSchema } from '@/shared/schemas/paf-code.schema'

export default async function PafFamilyDetailPage({
  params,
}: {
  params: Promise<{ proposalId: string; pafId: string }>
}) {
  const resolvedParams = await params
  const pafIdRaw = resolvedParams?.pafId || ''
  const proposalIdStr = resolvedParams?.proposalId || ''

  const parsed = PafIdParamSchema.safeParse(pafIdRaw)
  const cleanPafId = parsed.success ? parsed.data : pafIdRaw

  return <PafFamilyDetailView proposalId={proposalIdStr} pafId={cleanPafId} />
}
