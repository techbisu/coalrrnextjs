import * as React from 'react'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { redirect } from 'next/navigation'
import { ResettlementColonyView } from '@/shared/components/coalrr/views/ResettlementColonyView'

export const metadata = {
  title: 'Resettlement Colony Management (Module 10) - COALRR',
}

export default async function ResettlementColonyPage() {
  const auth = await authorizeApi(['rnr.view', 'colony.view', 'possession.view', 'admin', '*'])
  if (!auth.success) {
    redirect('/')
  }

  return <ResettlementColonyView />
}
