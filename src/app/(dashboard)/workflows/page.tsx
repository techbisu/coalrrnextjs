import * as React from 'react'
import { redirect } from 'next/navigation'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { getTranslations } from 'next-intl/server'
import { ModuleView } from '@/shared/components/coalrr/views/module-view'

export const dynamic = 'force-dynamic'

export async function generateMetadata() {
  const t = await getTranslations('pages')
  return { title: t('metadata.workflows') }
}

export default async function WorkflowsPage() {
  const auth = await authorizeApi('workflow.view')
  if (!auth.success) {
    redirect('/')
  }

  return <ModuleView view="workflows" />
}
