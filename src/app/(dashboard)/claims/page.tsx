import * as React from 'react'
import { FormIWizardView } from '@/shared/components/coalrr/views/FormIWizardView'
import { getTranslations } from 'next-intl/server'

export async function generateMetadata() {
  const t = await getTranslations('pages')
  return { title: t('metadata.claims') }
}

export default function ClaimsPage() {
  return <FormIWizardView />
}
