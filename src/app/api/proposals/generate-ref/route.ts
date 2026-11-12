import { NextRequest, NextResponse } from 'next/server'
import { generateProposalRefNo } from '@/shared/utils/proposal-ref-generator'
import { db } from '@/lib/db'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { ok, badRequest, notFound, serverError } from '@/app/api/_lib'
import { z } from 'zod'

const GenerateRefSchema = z.object({
  project_id: z.string(),
  acq_mode_id: z.number().optional(),
  is_draft: z.boolean().optional(),
})

export async function POST(req: NextRequest) {
  const auth = await authorizeApi('proposal.create')
  if (!auth.success) return auth.response

  try {
    // Body-safeParse
    const body = await req.json()
    const parsed = GenerateRefSchema.safeParse(body)
    if (!parsed.success) {
      return badRequest('Invalid request body: ' + parsed.error.issues.map(i => i.message).join(', '))
    }

    const { project_id, acq_mode_id, is_draft } = parsed.data

    if (!project_id) {
      return badRequest('project_id is required')
    }

    // Fetch the project to get ecl_proj_cd and area_cd
    const project = await db.project.findUnique({
      where: { projCd: project_id },
      include: {
        project_mines: true,
      },
    })

    if (!project || !project.eclProjCd) {
      return notFound('Project not found or missing eclProjCd')
    }

    // Get area_cd from the mine
    let areaCd = 'UNK'
    if (project.project_mines && project.project_mines.length > 0) {
      const mine = await db.mine.findUnique({
        where: { mine_cd: project.project_mines[0].mine_cd },
      })
      if (mine && mine.area_cd) {
        areaCd = mine.area_cd
      }
    }

    const refNo = await generateProposalRefNo(project.eclProjCd, acq_mode_id ? Number(acq_mode_id) : null, areaCd, is_draft)

    return ok({ refNo })
  } catch (error: any) {
    console.error('Error generating proposal ref no:', error)
    return serverError('Failed to generate proposal ref no')
  }
}
