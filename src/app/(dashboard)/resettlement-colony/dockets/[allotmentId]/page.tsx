import * as React from 'react'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { redirect } from 'next/navigation'
import { AllotmentDocketView } from '@/shared/components/coalrr/colonies/AllotmentDocketView'

export const metadata = {
  title: 'Resettlement Plot Allotment Docket - COALRR',
}

export default async function AllotmentDocketPage({
  params,
}: {
  params: Promise<{ allotmentId: string }>
}) {
  const auth = await authorizeApi(['rnr.view', 'colony.view', 'possession.view', 'admin', '*'])
  if (!auth.success) {
    redirect('/')
  }

  const { allotmentId } = await params
  return <AllotmentDocketView allotmentId={allotmentId} />
}
