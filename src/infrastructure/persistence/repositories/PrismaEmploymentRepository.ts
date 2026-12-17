import { db } from '@/lib/db'
import { randomUUID } from 'crypto'
import { IEmploymentRepository, ApplicationDTO, AppointNomineeResult } from '@/modules/employment/interfaces/IEmploymentRepository'
import { employmentConfig } from '@/core/config/employment.config'
import { CHECKABLE_ENTITY_TYPES } from '@/core/config/module-codes.config'
import { WORKFLOW_STAGE } from '@/core/config/workflow-stages'
import { nowEpoch } from '@/shared/utils/epoch'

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

    // Find the associated project code strictly from the pool or contributing plots
    let projectId = pool.proj_cd || ''
    if (!projectId) {
      for (const contrib of pool.nominee_pool_contribution) {
        const claimId = contrib.form_i_claim_id ?? contrib.share_register?.claim_id ?? ''
        const claimRow = poolClaimMap.get(claimId)
        if (claimRow?.plot_id) {
          const schedules = await db.plot_schedule.findMany({
            where: { plot_no: claimRow.plot_id },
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
      throw new Error(
        `PROJECT_RESOLUTION_FAILED: Cannot establish project for nominee pool '${poolId}'. Neither the nominee pool nor any contributing claim plots are linked to an acquisition proposal with a valid proj_cd.`
      )
    }

    if (db.project?.findUnique) {
      const validProject = await db.project.findUnique({ where: { projCd: projectId } }).catch(() => null)
      if (!validProject && (db.project as any).findFirst) {
        throw new Error(`PROJECT_RESOLUTION_FAILED: Project '${projectId}' does not exist in master.project`)
      }
    }

    let applicationCode: string
    try {
      const rows = await db.$queryRawUnsafe<{ code: string }[]>(
        `SELECT employment.allocate_application_code($1) AS code`,
        projectId
      )
      if (!rows[0]?.code) {
        throw new Error('Database allocator returned no code')
      }
      applicationCode = rows[0].code
    } catch (e: any) {
      throw new Error(
        `Failed to allocate application code: employment.allocate_application_code() unavailable (${e?.message})`
      )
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

  async findApplicationById(id: string): Promise<any | null> {
    return db.application.findUnique({
      where: { application_id: id },
      include: {
        nominee_pool: {
          include: {
            nominee_pool_contribution: true,
          },
        },
      },
    })
  }

  async getProjectByCode(projCd: string): Promise<{ projCd: string; totalEmpSanctioned?: number | null } | null> {
    return db.project.findUnique({
      where: { projCd },
      select: {
        projCd: true,
        totalEmpSanctioned: true,
      },
    })
  }

  async getActiveFreezesForEntity(entityType: string, entityId: string): Promise<any[]> {
    return db.workflow_freeze.findMany({
      where: {
        entity_type: entityType,
        entity_id: entityId,
        status: 'ACTIVE',
      },
    })
  }

  async getExistingJobConsumption(panHash: string, excludeApplicationId?: string): Promise<any | null> {
    const where: any = {
      payee_pan_hash: panHash,
      delta_type: 'JOB_CONSUMED',
    }
    if (excludeApplicationId) {
      where.NOT = { employment_app_id: excludeApplicationId }
    }
    return db.entitlement_ledger.findFirst({ where })
  }

  async countConsumedJobsForProject(projCd: string): Promise<number> {
    return db.entitlement_ledger.count({
      where: {
        proj_cd: projCd,
        delta_type: 'JOB_CONSUMED',
      },
    })
  }

  async getUnpossessedPlots(poolId: string): Promise<any[]> {
    return db.$queryRawUnsafe<any[]>(
      `SELECT 1
       FROM employment.nominee_pool_contribution pc
       JOIN claims.share_register sr ON sr.share_reg_id = pc.share_reg_id
       WHERE pc.pool_id = $1::uuid
         AND pc.status  = 'ACTIVE'
         AND EXISTS (
           SELECT 1 FROM acquisition.plot_schedule ps
           WHERE ps.schedule_id   = sr.schedule_id
             AND ps.poss_status  != 'TAKEN'
         ) LIMIT 1`,
      poolId
    )
  }

  /**
   * BR-02 XOR Gate 9: Share-level monetary exhaustion check for a nominee pool.
   * Joins strictly on `npc.share_reg_id = sr.share_reg_id` so co-owners on the same plot
   * whose shares retain employment eligibility are never blocked.
   */
  async getMonetaryExhaustedSharesForPool(
    poolId: string
  ): Promise<Array<{ share_reg_id: string; plot_no: string; owner_name?: string; reason?: string }>> {
    const rows = await db.$queryRawUnsafe<
      Array<{
        share_reg_id: string
        plot_no: string | null
        owner_name: string | null
        reason: string | null
      }>
    >(
      `SELECT
         npc.share_reg_id,
         COALESCE(ps.plot_no, lp.plot_number, npc.plot_id, '') AS plot_no,
         lo.full_name AS owner_name,
         CASE
           WHEN sr.share_status IN ('EXHAUSTED_MONETARY', 'CANCELLED') THEN 'SHARE_STATUS_' || sr.share_status
           WHEN EXISTS (
             SELECT 1
             FROM disbursement.entitlement_ledger el
             WHERE el.share_reg_id = npc.share_reg_id
               AND el.delta_type = 'AREA_EXHAUSTED_MONETARY'
           ) THEN 'LEDGER_AREA_EXHAUSTED_MONETARY'
           ELSE 'OPTED_MONETARY_IN_LIEU'
         END AS reason
       FROM employment.nominee_pool_contribution npc
       LEFT JOIN claims.share_register sr
         ON sr.share_reg_id = npc.share_reg_id
       LEFT JOIN claims.form_i_claim_plot fcp
         ON fcp.id = npc.form_i_claim_plot_id
       LEFT JOIN acquisition.plot_schedule ps
         ON ps.schedule_id = sr.schedule_id
       LEFT JOIN master.land_plot lp
         ON lp.plot_id = sr.plot_id
       LEFT JOIN master.land_owner lo
         ON lo.owner_id = sr.owner_id
       WHERE npc.pool_id = $1::uuid
         AND npc.status <> 'REVOKED'
         AND (
           sr.share_status IN ('EXHAUSTED_MONETARY', 'CANCELLED')
           OR EXISTS (
             SELECT 1
             FROM disbursement.entitlement_ledger el
             WHERE el.share_reg_id = npc.share_reg_id
               AND el.delta_type = 'AREA_EXHAUSTED_MONETARY'
           )
           OR COALESCE(fcp.opted_monetary_in_lieu, false) = true
           OR EXISTS (
             SELECT 1
             FROM claims.form_i_claim_plot fcp2
             WHERE fcp2.share_reg_id = npc.share_reg_id
               AND fcp2.opted_monetary_in_lieu = true
           )
         )`,
      poolId
    )

    return (rows ?? []).map((row) => ({
      share_reg_id: row.share_reg_id,
      plot_no: row.plot_no ?? '',
      owner_name: row.owner_name ?? undefined,
      reason: row.reason ?? undefined,
    }))
  }
  async appointNominee(params: {
    applicationId: string
    actor: string
    postTitle: string
    unitCd: string
    joiningDate: string
  }): Promise<AppointNomineeResult> {
    const rows = await db.$queryRawUnsafe<AppointNomineeResult[]>(
      `SELECT success, out_serial_code, error_code, error_message
       FROM employment.appoint_nominee($1::uuid, $2, $3, $4, $5::date)`,
      params.applicationId,
      params.actor,
      params.postTitle,
      params.unitCd,
      params.joiningDate
    )
    if (!rows || rows.length === 0) {
      return {
        success: false,
        out_serial_code: null,
        error_code: 'NO_RESPONSE',
        error_message: 'employment.appointment_failed_no_response',
      }
    }
    return rows[0]
  }

  async findPoolById(poolId: string): Promise<any | null> {
    return db.employment_nominee_pool.findUnique({
      where: { pool_id: poolId },
      include: {
        nominee_pool_contribution: {
          include: {
            share_register: true,
          },
        },
        application: true,
        land_owner: true,
        project: true,
      },
    })
  }

  async findPoolsByPanHash(panHash: string): Promise<any[]> {
    const pools = await db.employment_nominee_pool.findMany({
      where: {
        nominee_pan_hash: panHash,
        status: { not: 'REVOKED' },
      },
      include: {
        application: {
          select: { application_id: true, state: true },
        },
      },
    })
    const poolIds = pools.map((p) => p.pool_id)
    if (poolIds.length === 0) return []

    const attachments = await db.file_attachment.findMany({
      where: {
        entity_type: { in: [CHECKABLE_ENTITY_TYPES.NOMINEE_POOL, 'NOMINEE_POOL', 'nominee_pool'] },
        entity_id: { in: poolIds },
      },
      select: { entity_id: true, file_id: true },
    })
    const docMap = new Map(attachments.map((a) => [a.entity_id, a.file_id]))
    return pools.map((p) => ({
      ...p,
      signed_form_a_doc_id: (p as any).signed_form_a_doc_id || docMap.get(p.pool_id) || null,
    }))
  }

  async findApplicationsByPanHash(panHash: string): Promise<any[]> {
    return db.application.findMany({
      where: { nominee_pan_hash: panHash },
    })
  }

  async createApplication(data: {
    poolId: string
    projCd: string
    nomineePanHash: string
    nomineeName: string
    nomineeGender?: string
    nomineeDob?: Date | null
    nomineeCategory?: string
    nomineeEducation?: string | null
    nomineeAddress?: string | null
    nomineePhone?: string | null
    formVData?: Record<string, any> | null
    formVIData?: Record<string, any> | null
    state: string
    actorId: string
    nomineeOwnerId?: string | null
  }, tx?: unknown): Promise<ApplicationDTO> {
    const client = (tx as any) || db
    const randomUUID = (await import('crypto')).randomUUID

    let applicationCode: string
    try {
      const rows = await (client as any).$queryRawUnsafe(
        `SELECT employment.allocate_application_code($1) AS code`,
        data.projCd
      )
      if (!rows[0]?.code) {
        throw new Error('Database allocator returned no code')
      }
      applicationCode = rows[0].code
    } catch (e: any) {
      throw new Error(`Failed to allocate application code: ${e?.message}`)
    }

    const created = await client.application.create({
      data: {
        application_id: randomUUID(),
        application_code: applicationCode,
        pool_id: data.poolId,
        proj_cd: data.projCd,
        nominee_pan_hash: data.nomineePanHash,
        nominee_owner_id: data.nomineeOwnerId || null,
        nominee_name: data.nomineeName,
        nominee_gender: data.nomineeGender || 'M',
        nominee_dob: data.nomineeDob || null,
        nominee_category: data.nomineeCategory || 'General',
        nominee_education: data.nomineeEducation || null,
        nominee_address: data.nomineeAddress || null,
        nominee_phone: data.nomineePhone || null,
        state: data.state,
        form_v_data: (data.formVData ?? null) as any,
        form_vi_data: (data.formVIData ?? null) as any,
        entry_by: data.actorId,
        entry_ts: nowEpoch(),
      },
    })

    return {
      ...created,
      pool_id: created.pool_id,
      proj_cd: created.proj_cd,
      nominee_pool_id: created.pool_id,
      project_id: created.proj_cd,
      entry_ts: created.entry_ts ? Number(created.entry_ts) : undefined,
      updt_ts: created.updt_ts ? Number(created.updt_ts) : undefined,
    }
  }

  async updateApplicationFields(id: string, data: Record<string, any>, tx?: unknown): Promise<ApplicationDTO | null> {
    const client = (tx as any) || db
    const updated = await client.application.update({
      where: { application_id: id },
      data: {
        ...data,
        updt_ts: nowEpoch(),
      },
    })
    return {
      ...updated,
      pool_id: updated.pool_id,
      proj_cd: updated.proj_cd,
      nominee_pool_id: updated.pool_id,
      project_id: updated.proj_cd,
      entry_ts: updated.entry_ts ? Number(updated.entry_ts) : undefined,
      updt_ts: updated.updt_ts ? Number(updated.updt_ts) : undefined,
    }
  }

  async updateProposalDetails(id: string, details: Record<string, any>, actorId: string, tx?: unknown): Promise<void> {
    const client = (tx as any) || db
    await client.application.update({
      where: { application_id: id },
      data: {
        proposal_details: details,
        updt_by: actorId,
        updt_ts: nowEpoch(),
      },
    })
  }

  async getPrimaryMineCodeForProject(projCd: string, tx?: unknown): Promise<string | null> {
    const client = (tx as any) || db
    const proposal = await client.acq_proposal.findFirst({
      where: { proj_cd: projCd },
      select: { mine_cd: true },
    })
    return proposal?.mine_cd || null
  }

  async upsertApplication(params: {
    poolId: string
    projCd: string
    nomineePanHash: string
    nomineeName: string
    nomineeGender?: string
    nomineeDob?: Date | null
    nomineeCategory?: string
    nomineeEducation?: string | null
    nomineeAddress?: string | null
    nomineePhone?: string | null
    formVData?: Record<string, any> | null
    formVIData?: Record<string, any> | null
    state: string
    actorId: string
    nomineeOwnerId?: string | null
  }): Promise<ApplicationDTO> {
    const existing = await db.application.findFirst({
      where: { pool_id: params.poolId },
    })

    if (existing) {
      const updated = await db.application.update({
        where: { application_id: existing.application_id },
        data: {
          nominee_name: params.nomineeName,
          nominee_gender: params.nomineeGender || existing.nominee_gender,
          nominee_dob: params.nomineeDob !== undefined ? params.nomineeDob : existing.nominee_dob,
          nominee_category: params.nomineeCategory || existing.nominee_category,
          nominee_education: params.nomineeEducation !== undefined ? params.nomineeEducation : existing.nominee_education,
          nominee_address: params.nomineeAddress !== undefined ? params.nomineeAddress : existing.nominee_address,
          nominee_phone: params.nomineePhone !== undefined ? params.nomineePhone : existing.nominee_phone,
          form_v_data: (params.formVData ?? existing.form_v_data) as any,
          form_vi_data: (params.formVIData ?? existing.form_vi_data) as any,
          state: params.state === WORKFLOW_STAGE.DRAFTING ? employmentConfig.appStates.POOLING : (params.state || employmentConfig.appStates.POOLING),
          updt_by: params.actorId,
          updt_ts: nowEpoch(),
        },
      })
      return {
        ...updated,
        pool_id: updated.pool_id,
        proj_cd: updated.proj_cd,
        nominee_pool_id: updated.pool_id,
        project_id: updated.proj_cd,
        entry_ts: updated.entry_ts ? Number(updated.entry_ts) : undefined,
        updt_ts: updated.updt_ts ? Number(updated.updt_ts) : undefined,
      }
    }

    let applicationCode: string
    try {
      const rows = await db.$queryRawUnsafe<{ code: string }[]>(
        `SELECT employment.allocate_application_code($1) AS code`,
        params.projCd
      )
      if (!rows[0]?.code) {
        throw new Error('Database allocator returned no code')
      }
      applicationCode = rows[0].code
    } catch (e: any) {
      throw new Error(
        `Failed to allocate application code: employment.allocate_application_code() unavailable (${e?.message})`
      )
    }

    const created = await db.application.create({
      data: {
        application_id: randomUUID(),
        application_code: applicationCode,
        pool_id: params.poolId,
        proj_cd: params.projCd,
        nominee_pan_hash: params.nomineePanHash,
        nominee_owner_id: params.nomineeOwnerId || null,
        nominee_name: params.nomineeName,
        nominee_gender: params.nomineeGender || 'M',
        nominee_dob: params.nomineeDob || null,
        nominee_category: params.nomineeCategory || 'General',
        nominee_education: params.nomineeEducation || null,
        nominee_address: params.nomineeAddress || null,
        nominee_phone: params.nomineePhone || null,
        state: params.state,
        form_v_data: (params.formVData ?? null) as any,
        form_vi_data: (params.formVIData ?? null) as any,
        entry_by: params.actorId,
        entry_ts: nowEpoch(),
      },
    })

    return {
      ...created,
      pool_id: created.pool_id,
      proj_cd: created.proj_cd,
      nominee_pool_id: created.pool_id,
      project_id: created.proj_cd,
      entry_ts: created.entry_ts ? Number(created.entry_ts) : undefined,
      updt_ts: created.updt_ts ? Number(created.updt_ts) : undefined,
    }
  }

  async updatePoolStatus(poolId: string, status: string, actorId?: string, tx?: unknown): Promise<void> {
    const client = (tx as any) || db
    await client.employment_nominee_pool.update({
      where: { pool_id: poolId },
      data: {
        status,
        updt_by: actorId,
        updt_ts: nowEpoch(),
      },
    })
  }

  async findMedicalBoardApplication(id: string) {
    return db.application.findUnique({
      where: { application_id: id },
      select: {
        application_id: true,
        application_code: true,
        nominee_name: true,
        state: true,
        screening_data: true,
      },
    })
  }

  async updateMedicalBoardApplication(
    id: string,
    data: { screening_data: Record<string, unknown>; actorId: string }
  ) {
    return db.application.update({
      where: { application_id: id },
      data: {
        screening_data: data.screening_data as object,
        updt_ts: nowEpoch(),
        updt_by: data.actorId,
      },
      select: {
        application_id: true,
        application_code: true,
        nominee_name: true,
        state: true,
        screening_data: true,
      },
    })
  }

  async findMilestoneByType(entityType: string, entityId: string, milestoneType: string) {
    return db.manual_milestone.findFirst({
      where: {
        entity_type: entityType,
        entity_id: entityId,
        milestone_type: milestoneType,
      },
    })
  }

  async createMilestone(data: Record<string, unknown>) {
    return db.manual_milestone.create({ data: data as any })
  }

  async updateMilestone(id: string, data: Record<string, unknown>) {
    return db.manual_milestone.update({
      where: { id },
      data: data as any,
    })
  }

  async syncEmploymentMedicalVerification(
    applicationId: string,
    verified: boolean,
    actorId: string,
    medicalStatus?: string
  ): Promise<void> {
    const app = await db.application.findUnique({
      where: { application_id: applicationId },
      select: { screening_data: true },
    })
    if (!app) return
    const existing = (app.screening_data as Record<string, any>) || {}
    const medicalBoard = { ...((existing.medical_board as Record<string, any>) || {}) }
    if (medicalStatus) medicalBoard.medical_status = medicalStatus
    await db.application.update({
      where: { application_id: applicationId },
      data: {
        screening_data: {
          ...existing,
          medical_board: medicalBoard,
          medical_fitness_verified: verified,
        } as object,
        updt_ts: nowEpoch(),
        updt_by: actorId,
      },
    })
  }

  async syncEmploymentPoliceClearance(applicationId: string, actorId: string): Promise<void> {
    const app = await db.application.findUnique({
      where: { application_id: applicationId },
      select: { screening_data: true },
    })
    if (!app) return
    const existing = (app.screening_data as Record<string, any>) || {}
    await db.application.update({
      where: { application_id: applicationId },
      data: {
        screening_data: {
          ...existing,
          police_clearance_verified: true,
        } as object,
        updt_ts: nowEpoch(),
        updt_by: actorId,
      },
    })
  }
}
