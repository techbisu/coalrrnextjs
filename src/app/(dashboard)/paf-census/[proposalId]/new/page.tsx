import React from 'react'
import Link from 'next/link'
import { redirect } from 'next/navigation'
import { Button } from '@/shared/components/ui/button'
import { PafStepperForm } from '@/modules/paf/components/stepper/PafStepperForm'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { getTranslations } from 'next-intl/server'

export default async function NewPafPage({
  params,
  searchParams,
}: {
  params: Promise<{ proposalId: string }>
  searchParams?: Promise<{ pafId?: string }>
}) {
  const auth = await authorizeApi('paf.create')
  if (!auth.success) {
    redirect('/')
  }

  const resolvedParams = await params
  const resolvedSearchParams = await searchParams
  const initialPafId = resolvedSearchParams?.pafId
  const t = await getTranslations('paf_census')

  return (
    <div className="container mx-auto">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-xl font-bold tracking-tight">
            {initialPafId
              ? t('pages.wizard_edit_title', { defaultMessage: 'Edit PAF Census Record' })
              : t('pages.wizard_title')}
          </h2>
          <p className="text-sm text-muted-foreground">{t('pages.wizard_desc')}</p>
        </div>
        <Button variant="ghost" size="sm" asChild>
          <Link href="/paf-census">{t('pages.back_to_list')}</Link>
        </Button>
      </div>
      <PafStepperForm proposalId={resolvedParams.proposalId} initialPafId={initialPafId} />
    </div>
  )
}
