import * as React from 'react'
import { FormIWizardView } from '@/shared/components/coalrr/views/FormIWizardView'

export const metadata = {
  title: 'Claims - COALRR',
}

export default async function ClaimsPage({
  searchParams,
}: {
  searchParams?: Promise<{ mode?: string; create?: string }>
}) {
  const sp = searchParams ? await searchParams : {}
  const initialMode = sp.create === 'true' || sp.mode === 'wizard' ? 'wizard' : 'list'
  return <FormIWizardView initialMode={initialMode as any} />
}
