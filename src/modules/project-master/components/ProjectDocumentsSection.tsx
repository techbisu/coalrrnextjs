'use client'

import dynamic from 'next/dynamic'
import { GenericChecklistWorkspace } from '@/core/checklist/components/GenericChecklistWorkspace'
import { useAuth } from '@/authorization/providers/AuthProvider'
import { MODULE_CODES, CHECKABLE_ENTITY_TYPES } from '@/core/config/module-codes.config'

const ProjectBoundarySection = dynamic(
  () => import('./ProjectBoundarySection').then((m) => m.ProjectBoundarySection),
  { ssr: false, loading: () => <div className="h-64 animate-pulse bg-muted rounded-lg" /> }
)

export function ProjectDocumentsSection({ project }: { project: any }) {
  const { user } = useAuth()
  
  if (!project) return null

  return (
    <div className="grid gap-4 lg:grid-cols-3">
      {/* GIS Map */}
      <div className="lg:col-span-2">
        <ProjectBoundarySection project={project} />
      </div>

      {/* Dynamic Project Files & Clearances */}
      <GenericChecklistWorkspace
        key={`checklist-${project.id}`}
        moduleCode={MODULE_CODES.PROJECT}
        checkableType={CHECKABLE_ENTITY_TYPES.PROJECT}
        checkableId={project.id}
        userId={user?.id || 'system'}
      />
    </div>
  )
}

export default ProjectDocumentsSection
