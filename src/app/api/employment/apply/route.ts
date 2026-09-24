import { db } from '@/lib/db'
import { ok, badRequest, serverError, readJson } from '../../_lib'
import type { NextRequest } from 'next/server'
import { randomUUID } from 'crypto'
import { authorizeApi } from '@/core/authorization/middleware/authorize'

export async function POST(req: NextRequest) {
  const auth = await authorizeApi('employment.apply')
  if (auth.error) return auth.error

  try {
    const body = await readJson<{ pool_id?: string }>(req)
    if (!body?.pool_id) return badRequest('pool_id is required')

    const pool = await db.employment_nominee_pool.findUnique({
      where: { pool_id: body.pool_id },
      include: {
        nominee_pool_contribution: {
          include: {
            form_i_claim: {
              include: { form_i_claim_plot: true }
            }
          }
        }
      }
    })

    if (!pool) return badRequest('Nominee pool not found')
    
    // Find the associated project ID from the plots
    let project_id = ''
    for (const contrib of pool.nominee_pool_contribution) {
      const plot_no = contrib.form_i_claim.form_i_claim_plot[0]?.plot_no || contrib.form_i_claim.form_i_claim_plot[0]?.plot_schedule_id || ''
      const schedules = await db.plot_schedule.findMany({
        where: { plot_no: plot_no },
        include: { acq_proposal: true }
      })
      if (schedules.length > 0 && schedules[0].acq_proposal?.proj_cd) {
        project_id = schedules[0].acq_proposal.proj_cd
        break
      }
    }

    if (!project_id) {
      // Fallback: just pick any project if schedule not mapped yet for prototype
      const projectClient = (db as any).Project ?? db.project
      const anyProject = await projectClient.findFirst()
      if (!anyProject) return badRequest('No projects found in system')
      project_id = anyProject.projCd
    }

    let application_code: string
    try {
      const rows = await db.$queryRawUnsafe<{ code: string }[]>(
        `SELECT employment.allocate_application_code($1) AS code`,
        project_id
      )
      application_code = rows[0]?.code || `EMP/${project_id}/0001`
    } catch {
      application_code = `EMP/${project_id}/${String(Math.floor(1 + Math.random() * 9999)).padStart(4, '0')}`
    }

    const application = await db.application.create({
      data: {
        application_id: randomUUID(),
        application_code,
        nominee_pool_id: pool.pool_id,
        project_id,
        nominee_pan_hash: pool.nominee_pan_hash,
        nominee_name: pool.nominee_name,
        state: 'Drafting',
        entry_by: auth.user.id.toString(),
      }
    })

    return ok(application, { status: 201 })
  } catch (e) {
    return serverError('Failed to create draft application', e instanceof Error ? e.message : String(e))
  }
}
