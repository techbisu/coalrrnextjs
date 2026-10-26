import * as React from 'react'
import { redirect } from 'next/navigation'
import { db } from '@/lib/db'

export default async function NewCensusRedirectPage() {
  // If there's an active proposal, redirect to its new census page; else back to /paf-census
  const firstProposal = await db.acq_proposal.findFirst({
    select: { proposal_id: true },
    orderBy: { proposal_dt: 'desc' },
  })

  if (firstProposal?.proposal_id) {
    redirect(`/paf-census/${firstProposal.proposal_id}/new`)
  }

  redirect('/paf-census')
}
