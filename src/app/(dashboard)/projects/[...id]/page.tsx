import * as React from 'react'
import { ProjectMasterView } from '@/modules/project-master/components/ProjectMasterView'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { redirect } from 'next/navigation'
import { UrlSecurityService } from '@/lib/url/UrlSecurityService'
import { getTranslations } from 'next-intl/server'

export async function generateMetadata() {
  const t = await getTranslations('pages')
  return { title: t('metadata.project_master') }
}

export default async function ProjectDetailsPage({ params }: { params: Promise<{ id: string | string[] }> }) {
  // Enterprise Service Architecture:
  // We authorize the user on the server BEFORE rendering the client component.
  const auth = await authorizeApi('project.view')
  
  if (!auth.success) {
    redirect('/')
  }

  const { id } = await params
  const mineCd = UrlSecurityService.safeDecryptUrlParam(id)

  // Pass the mine_cd/ID down to the view to pre-select it
  return <ProjectMasterView initialMineCd={mineCd} />
}
