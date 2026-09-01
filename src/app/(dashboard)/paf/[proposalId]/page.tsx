import React from 'react'

export default async function PafFamilyDetailPage({ params }: { params: { proposalId: string } }) {
  return (
    <div className="container py-8 max-w-7xl mx-auto space-y-6">
      <div>
        <h1 className="text-3xl font-bold">PAF Family Detail</h1>
        <p className="text-muted-foreground">{params.proposalId}</p>
      </div>
      <div className="border rounded-md p-8 text-center text-muted-foreground bg-accent/10">
        Read-only summary + Workflow sidebar + Checklist panel goes here.
      </div>
    </div>
  )
}
