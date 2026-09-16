import * as React from 'react'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { redirect } from 'next/navigation'
import { PossessionWorkspaceView } from '@/shared/components/coalrr/views/PossessionWorkspaceView'

interface PageProps {
  params: Promise<{ proposalId: string }>
}

export async function generateMetadata() {
  return { title: 'Physical Possession Workspace' }
}

export default async function PossessionProposalPage({ params }: PageProps) {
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

  const { proposalId } = await params

  return (
    <div className="container py-6 max-w-7xl mx-auto space-y-6">
      <PossessionWorkspaceView proposalId={proposalId} />
    </div>
  )
}
