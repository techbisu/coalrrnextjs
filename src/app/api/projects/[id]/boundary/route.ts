import { NextResponse } from 'next/server'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { projectRepository } from '@/infrastructure/di/Container'
import { ok, serverError, notFound, badRequest } from '../../../_lib'
import type { NextRequest } from 'next/server'
import { ProjectBoundarySchema } from '@/core/validation/schemas/project.schema'

type Ctx = { params: Promise<{ id: string }> }

export async function PATCH(req: NextRequest, ctx: Ctx) {
  try {
    const auth = await authorizeApi('project.edit')
    if (!auth.success) return auth.response

    const { id } = await ctx.params

    const body = await req.json()
    const parsed = ProjectBoundarySchema.safeParse(body)
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.format() }, { status: 400 })
    }

    // Check project exists via repository
    const project = await projectRepository.findById(id)
    if (!project) return notFound('Project not found')
    if (project.isLocked()) return badRequest('Cannot edit a locked baseline')

    await projectRepository.updateBoundary(id, parsed.data.boundary)

    return ok({ message: 'Boundary saved successfully.' })
  } catch (e: any) {
    return serverError('Failed to save boundary', e.message)
  }
}
