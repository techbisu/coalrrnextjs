import * as React from 'react'
import { WorkflowInboxView } from '@/shared/components/coalrr/views/WorkflowInboxView'
import { getTranslations } from 'next-intl/server'

export async function generateMetadata() {
  const t = await getTranslations('pages')
  return { title: t('metadata.workflows') }
}

export default function WorkflowsPage() {
  return <WorkflowInboxView />
}
