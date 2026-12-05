import React from 'react'
import { redirect } from 'next/navigation'
import { PafFamilyDetailView } from '@/modules/paf/components/detail/PafFamilyDetailView'
import { PafIdParamSchema } from '@/shared/schemas/paf-code.schema'
import { authorizeApi } from '@/core/authorization/middleware/authorize'

export default async function PafFamilyDetailPage({
  params,
}: {
  params: Promise<{ proposalId: string; pafId: string }>
}) {
  const auth = await authorizeApi('paf.view')
  if (!auth.success) {
    redirect('/')
  }

  const resolvedParams = await params
  const pafIdRaw = resolvedParams?.pafId || ''
  const proposalIdStr = resolvedParams?.proposalId || ''

  const parsed = PafIdParamSchema.safeParse(pafIdRaw)
  const cleanPafId = parsed.success ? parsed.data : pafIdRaw

  return <PafFamilyDetailView proposalId={proposalIdStr} pafId={cleanPafId} />
}
