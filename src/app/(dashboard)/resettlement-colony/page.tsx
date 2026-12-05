import * as React from 'react'
import { redirect } from 'next/navigation'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { ModuleView } from '@/shared/components/coalrr/views/module-view'

export const metadata = {
  title: 'Resettlement Colony Management (Module 10) - COALRR',
}

export default async function ResettlementColonyPage() {
  const auth = await authorizeApi(['rnr.view', 'colony.view', 'possession.view', 'admin', '*'])
  if (!auth.success) {
    redirect('/')
  }

  return <ModuleView view="resettlement-colony" />
}
