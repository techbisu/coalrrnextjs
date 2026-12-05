import * as React from 'react'
import { redirect } from 'next/navigation'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { WorkflowConfigViewer } from '@/shared/components/coalrr/workflow/WorkflowConfigViewer'
import { getTranslations } from 'next-intl/server'

export async function generateMetadata() {
  const t = await getTranslations('pages')
  return { title: t('metadata.workflows') || 'Workflow Configuration & Engine Registry' }
}

export default async function DashboardWorkflowsPage() {
  const auth = await authorizeApi('workflow.view')
  if (!auth.success) {
    redirect('/')
  }

  return <WorkflowConfigViewer />
}
