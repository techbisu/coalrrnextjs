import { db } from '@/lib/db'
import { randomUUID } from 'crypto'
import { IEmploymentRepository, ApplicationDTO } from '@/modules/employment/interfaces/IEmploymentRepository'
import { employmentConfig } from '@/core/config/employment.config'

export class PrismaEmploymentRepository implements IEmploymentRepository {
  async findById(id: string): Promise<ApplicationDTO | null> {
    const app = await db.application.findUnique({
      where: { application_id: id },
    })
    if (!app) return null
    return {
      ...app,
      pool_id: app.pool_id,
      proj_cd: app.proj_cd,
      nominee_pool_id: app.pool_id,
      project_id: app.proj_cd,
      entry_ts: app.entry_ts ? Number(app.entry_ts) : undefined,
      updt_ts: app.updt_ts ? Number(app.updt_ts) : undefined,
    }
  }

  async findByPoolId(poolId: string): Promise<ApplicationDTO | null> {
    const app = await db.application.findFirst({
      where: { pool_id: poolId },
    })
    if (!app) return null
    return {
      ...app,
      pool_id: app.pool_id,
      proj_cd: app.proj_cd,
      nominee_pool_id: app.pool_id,
      project_id: app.proj_cd,
      entry_ts: app.entry_ts ? Number(app.entry_ts) : undefined,
      updt_ts: app.updt_ts ? Number(app.updt_ts) : undefined,
    }
  }

  async createApplicationForPool(poolId: string, actorId: string): Promise<ApplicationDTO> {
    const pool = await db.employment_nominee_pool.findUnique({
      where: { pool_id: poolId },
      include: {
        nominee_pool_contribution: {
          include: {
            share_register: true,
          },
        },
      },
    })

    if (!pool) {
      throw new Error('Nominee pool not found')
    }

    // Batched claim lookup: contribution.form_i_claim_id ?? share_register.claim_id
    const poolClaimIds = [
      ...new Set(
        pool.nominee_pool_contribution
          .map((c) => c.form_i_claim_id ?? c.share_register?.claim_id)
          .filter(Boolean)
      ),
    ] as string[]

    const poolClaimRows = poolClaimIds.length
      ? await db.form_i_claim.findMany({
          where: { id: { in: poolClaimIds } },
          select: { id: true, plot_id: true },
        })
      : []
    const poolClaimMap = new Map(poolClaimRows.map((c) => [c.id, c]))

    // Find the associated project ID from the plots
    let projectId = pool.proj_cd || ''
    if (!projectId) {
      for (const contrib of pool.nominee_pool_contribution) {
        const plotNo = poolClaimMap.get(
          contrib.form_i_claim_id ?? contrib.share_register?.claim_id ?? ''
        )?.plot_id
        if (plotNo) {
          const schedules = await db.plot_schedule.findMany({
            where: { plot_no: plotNo },
            include: { acq_proposal: true },
          })
          if (schedules.length > 0 && schedules[0].acq_proposal?.proj_cd) {
            projectId = schedules[0].acq_proposal.proj_cd
            break
          }
        }
      }
    }

    if (!projectId) {
      const anyProject = await db.project.findFirst()
      if (!anyProject) {
        throw new Error('No projects found in system')
      }
      projectId = anyProject.projCd
    }

    let applicationCode: string
    try {
      const rows = await db.$queryRawUnsafe<{ code: string }[]>(
        `SELECT employment.allocate_application_code($1) AS code`,
        projectId
      )
      applicationCode = rows[0]?.code || `EMP/${projectId}/0001`
    } catch {
      applicationCode = `EMP/${projectId}/${String(Math.floor(1 + Math.random() * 9999)).padStart(4, '0')}`
    }

    const application = await db.application.create({
      data: {
        application_id: randomUUID(),
        application_code: applicationCode,
        pool_id: pool.pool_id,
        proj_cd: projectId,
        nominee_pan_hash: pool.nominee_pan_hash,
        nominee_name: pool.nominee_name,
        state: employmentConfig.appStates.POOLING,
        entry_by: actorId,
      },
    })

    return {
      ...application,
      pool_id: application.pool_id,
      proj_cd: application.proj_cd,
      nominee_pool_id: application.pool_id,
      project_id: application.proj_cd,
      entry_ts: application.entry_ts ? Number(application.entry_ts) : undefined,
      updt_ts: application.updt_ts ? Number(application.updt_ts) : undefined,
    }
  }
}
