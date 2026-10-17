import * as React from 'react'
import { WorkflowConfigViewer } from '@/shared/components/coalrr/workflow/WorkflowConfigViewer'
import { getTranslations } from 'next-intl/server'

export async function generateMetadata() {
  const t = await getTranslations('pages')
  return { title: t('metadata.workflows') || 'Workflow Configuration & Engine Registry' }
}

export default function DashboardWorkflowsPage() {
  return <WorkflowConfigViewer />
}
