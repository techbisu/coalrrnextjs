import * as React from 'react'
import { FormIWizardView } from '@/shared/components/coalrr/views/FormIWizardView'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { redirect } from 'next/navigation'

export const metadata = {
  title: 'Claims - COALRR',
}

export default async function ClaimsPage({
  searchParams,
}: {
  searchParams?: Promise<{ mode?: string; create?: string }>
}) {
  const auth = await authorizeApi('claim.view')
  if (!auth.success) {
    redirect('/')
  }

  const sp = searchParams ? await searchParams : {}
  const initialMode = sp.create === 'true' || sp.mode === 'wizard' ? 'wizard' : 'list'
  return <FormIWizardView initialMode={initialMode as any} />
}
