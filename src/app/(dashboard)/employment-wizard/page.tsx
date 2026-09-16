import * as React from 'react'
import { EmploymentWizardView } from '@/shared/components/coalrr/views/EmploymentWizardView'
import { getTranslations } from 'next-intl/server'

export async function generateMetadata() {
  const t = await getTranslations('pages')
  return { title: t('metadata.employment_wizard') }
}

export default function EmploymentWizardPage() {
  return <EmploymentWizardView />
}
