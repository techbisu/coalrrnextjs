import * as React from 'react'
import { ProjectMasterView } from '@/modules/project-master/components/ProjectMasterView'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { redirect } from 'next/navigation'
import { getTranslations } from 'next-intl/server'

export async function generateMetadata() {
  const t = await getTranslations('pages')
  return { title: t('metadata.project_master') }
}

export default async function ProjectsPage() {
  // Enterprise Service Architecture:
  // We authorize the user on the server BEFORE rendering the client component.
  const auth = await authorizeApi('project.view')
  
  if (!auth.success) {
    redirect('/')
  }

  return <ProjectMasterView />
}
