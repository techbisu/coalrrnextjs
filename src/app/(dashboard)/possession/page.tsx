import * as React from 'react'
import { redirect } from 'next/navigation'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { PossessionWorkspaceView } from '@/shared/components/coalrr/views/PossessionWorkspaceView'
import { PossessionListView } from '@/modules/possession/components/PossessionListView'

interface PageProps {
  searchParams: Promise<{ proposal_id?: string }>
}

export async function generateMetadata() {
  return { title: 'Physical Possession' }
}

export default async function PossessionIndexPage({ searchParams }: PageProps) {
  let auth = await authorizeApi('possession.view')
  if (auth.error) {
    auth = await authorizeApi('proposal.view')
    if (auth.error) {
      auth = await authorizeApi('acquisition.view')
    }
  }

  if (auth.error) {
    redirect('/')
  }

  const resolved = await searchParams
  if (resolved.proposal_id) {
    return (
      <div className="container py-6 max-w-7xl mx-auto space-y-6">
        <PossessionWorkspaceView proposalId={resolved.proposal_id} />
      </div>
    )
  }

  return (
    <div className="container py-6 max-w-7xl mx-auto space-y-6">
      <PossessionListView />
    </div>
  )
}
