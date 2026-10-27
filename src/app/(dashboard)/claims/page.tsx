import * as React from 'react'
// Form‑I Claim wizard is only for citizen portal – hide from internal ECL UI
// The component is still imported for type safety but will be conditionally rendered based on permission.
import ClaimsPageClient from './ClaimsPageClient'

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
  // In internal ECL panel, creating a new Form-I claim is disabled; citizen applications occur on the citizen portal
  const initialMode = sp.mode === 'ecl_view' || sp.mode === 'view' ? sp.mode : 'list'

  return <ClaimsPageClient initialMode={initialMode} />
}
