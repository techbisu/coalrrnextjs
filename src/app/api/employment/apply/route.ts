import { db } from '@/lib/db'
import { ok, badRequest, serverError, readJson } from '../../_lib'
import type { NextRequest } from 'next/server'
import { randomUUID } from 'crypto'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { employmentConfig } from '@/core/config/employment.config'

export async function POST(req: NextRequest) {
  const auth = await authorizeApi('employment.apply')
  if (!auth.success) return auth.response

  try {
    const body = await readJson<{ pool_id?: string }>(req)
    if (!body?.pool_id) return badRequest('pool_id is required')

    const pool = await db.employment_nominee_pool.findUnique({
      where: { pool_id: body.pool_id },
      include: {
        nominee_pool_contribution: {
          include: {
            share_register: true,
          },
        },
      },
    })

    if (!pool) return badRequest('Nominee pool not found')

    // Batched claim lookup: contribution.form_i_claim_id ?? share_register.claim_id.
    const poolClaimIds = [...new Set(pool.nominee_pool_contribution.map((c) => c.form_i_claim_id ?? c.share_register?.claim_id).filter(Boolean))] as string[]
    const poolClaimRows = poolClaimIds.length
      ? await db.form_i_claim.findMany({ where: { id: { in: poolClaimIds } }, select: { id: true, plot_id: true } })
      : []
    const poolClaimMap = new Map(poolClaimRows.map((c) => [c.id, c]))
    
    // Find the associated project ID from the plots
    let project_id = pool.proj_cd || ''
    if (!project_id) {
      for (const contrib of pool.nominee_pool_contribution) {
        const plot_no = poolClaimMap.get(contrib.form_i_claim_id ?? contrib.share_register?.claim_id ?? '')?.plot_id
        if (plot_no) {
          const schedules = await db.plot_schedule.findMany({
            where: { plot_no: plot_no },
            include: { acq_proposal: true }
          })
          if (schedules.length > 0 && schedules[0].acq_proposal?.proj_cd) {
            project_id = schedules[0].acq_proposal.proj_cd
            break
          }
        }
      }
    }

    if (!project_id) {
      // Fallback: just pick any project if schedule not mapped yet for prototype
      const projectClient = db.project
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
        // Canonical initial state of the 9-state employment machine
        // (employmentConfig SSoT; DB CHECK chk rejects any other value).
        state: employmentConfig.appStates.POOLING,
        entry_by: auth.user.id.toString(),
      }
    })

    return ok(application, { status: 201 })
  } catch (e) {
    return serverError('Failed to create draft application', e instanceof Error ? e.message : String(e))
  }
}
