import React from 'react'
import { getTranslations } from 'next-intl/server'

export default async function ListPafFamiliesPage({ params }: { params: { proposalId: string } }) {
  const t = await getTranslations('paf_census')
  return (
    <div className="container py-8 max-w-7xl mx-auto space-y-6">
      <div>
        <h1 className="text-3xl font-bold">{t('pages.families_title')}</h1>
        <p className="text-muted-foreground">{t('pages.families_desc', { proposalId: params.proposalId })}</p>
      </div>
      <div className="border rounded-md p-8 text-center text-muted-foreground bg-accent/10">
        {t('pages.placeholder_table')}
      </div>
    </div>
  )
}