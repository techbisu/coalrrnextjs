import React from 'react'
import Link from 'next/link'
import { Button } from '@/shared/components/ui/button'
import { PafStepperForm } from '@/modules/paf/components/stepper/PafStepperForm'
import { getTranslations } from 'next-intl/server'

export default async function NewPafPage({ params }: { params: Promise<{ proposalId: string }> }) {
  const resolvedParams = await params;
  const t = await getTranslations('paf_census');

  return (
    <div className="container mx-auto">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-xl font-bold tracking-tight">{t('pages.wizard_title')}</h2>
          <p className="text-sm text-muted-foreground">{t('pages.wizard_desc')}</p>
        </div>
        <Button variant="ghost" size="sm" asChild>
          <Link href="/paf-census">{t('pages.back_to_list')}</Link>
        </Button>
      </div>
      <PafStepperForm proposalId={resolvedParams.proposalId} />
    </div>
  )
}
