import React from 'react'
import Link from 'next/link'
import { Button } from '@/shared/components/ui/button'
import { PafStepperForm } from '@/modules/paf/components/stepper/PafStepperForm'

export default async function NewPafPage({ params }: { params: Promise<{ proposalId: string }> }) {
  const resolvedParams = await params;

  return (
    <div className="container mx-auto">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-xl font-bold tracking-tight">PAF Census Wizard</h2>
          <p className="text-sm text-muted-foreground">Internal registry — multi-step · auto-saved per step</p>
        </div>
        <Button variant="ghost" size="sm" asChild>
          <Link href="/paf-census">← Back to list</Link>
        </Button>
      </div>
      <PafStepperForm proposalId={resolvedParams.proposalId} />
    </div>
  )
}
