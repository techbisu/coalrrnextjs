import * as React from 'react'
import { redirect } from 'next/navigation'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { ModuleView } from '@/shared/components/coalrr/views/module-view'

export async function generateMetadata() {
  return { title: 'Disbursement & Permanent Ledger Workspace - COALRR' }
}

export default async function DisbursementPage() {
  const auth = await authorizeApi('disbursement.view')
  if (!auth.success) {
    redirect('/')
  }

  return <ModuleView view="disbursement" />
}
