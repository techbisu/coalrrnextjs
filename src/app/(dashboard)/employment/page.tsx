import * as React from 'react'
import { EmploymentView } from '@/shared/components/coalrr/views/EmploymentView'
import { getTranslations } from 'next-intl/server'

export async function generateMetadata() {
  const t = await getTranslations('pages')
  return { title: t('metadata.employment') }
}

export default function EmploymentPage() {
  return (
    <React.Suspense fallback={<div className="p-8 text-center text-sm text-muted-foreground">Loading Employment Console...</div>}>
      <EmploymentView />
    </React.Suspense>
  )
}
