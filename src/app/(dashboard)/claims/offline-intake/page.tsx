import * as React from 'react'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { redirect } from 'next/navigation'
import OfflineIntakeClient from './OfflineIntakeClient'

export const metadata = {
  title: 'Offline Intake Desk (Counter-Assisted) - COALRR',
}

export default async function OfflineIntakePage() {
  const auth = await authorizeApi(['claim.create', 'claim.edit', 'surveyor', 'admin', '*'])
  if (!auth.success) {
    redirect('/claims')
  }

  const officerName = auth.user.name || 'Authorized Staff Officer'
  const officerRole =
    auth.user.roles && auth.user.roles.length > 0
      ? auth.user.roles[0].replace(/_/g, ' ').toUpperCase()
      : 'Intake Officer'

  return (
    <OfflineIntakeClient
      officerName={officerName}
      officerRole={officerRole}
    />
  )
}
