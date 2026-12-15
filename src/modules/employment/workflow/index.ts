/**
 * src/modules/employment/workflow/index.ts
 *
 * Module 6 (Employment Entitlement) Workflow Plugin Export.
 * Synchronizes domain projection table (`employment.application.state`) with
 * the single-writer workflow spine on every transition.
 */

import { MODULE_CODES, CHECKABLE_ENTITY_TYPES } from '@/core/config/module-codes.config'
import { employmentConfig } from '@/core/config/employment.config'
import type {
  WorkflowModulePlugin,
  WorkflowActionDTO,
  GuardContext,
  WorkflowTaskCompleted,
} from '@/core/workflow/spine/types'
import { employmentFlow, EMPLOYMENT_STATES } from '@/core/workflow/flows/employment.flow'
import { employmentGuards } from './employment.guards'
import { nowEpoch } from '@/shared/utils/epoch'
import { parseCrossCollieryCodes } from '@/shared/utils/proposal.utils'
import { db } from '@/lib/db'

export * from './employment.guards'

/**
 * Universal transition handler for Employment Entitlement (Module 6).
 * Synchronizes `employment.application.state` and terminal metadata/milestones
 * whether routed via AdvanceEmploymentWorkflowUseCase or universal WorkflowSpineEngine.route().
 */
export async function handleEmploymentTransition(
  actionDTO: WorkflowActionDTO,
  tx: unknown
): Promise<void> {
  const client = (tx as any) || db

  let applicationId = String(
    actionDTO.entityId ||
    actionDTO.meta?.application_id ||
    actionDTO.meta?.entity_id ||
    ''
  )

  if (!applicationId && client.process?.findUnique) {
    try {
      const proc = await client.process.findUnique({
        where: { id: actionDTO.processId },
        select: { entity_id: true },
      })
      if (proc?.entity_id) {
        applicationId = proc.entity_id
      }
    } catch {}
  }

  if (!applicationId) {
    applicationId = actionDTO.processId
  }

  if (!applicationId) return

  const toState = actionDTO.toState
  const actor = String(actionDTO.actorId || 'system')
  const timestamp = nowEpoch()

  // ── APPOINT: atomic stored procedure call inside ctx.tx ──
  if (toState === EMPLOYMENT_STATES.APPOINTED) {
    const postTitle = String(actionDTO.meta?.post_title || employmentConfig.defaultPostTitle)
    const unitCd = String(actionDTO.meta?.unit_cd || '')
    const joiningDate = String(actionDTO.meta?.joining_date || '')

    if (!unitCd) {
      throw new Error('unit_cd is required for appointment (no hardcoded UNIT-01 default)')
    }

    // Execute atomic appoint_nominee() inside ctx.tx — Spine owns application.state
    const appointResult = await client.$queryRawUnsafe(`
      SELECT * FROM employment.appoint_nominee(
        $1::uuid, $2::varchar, $3::varchar, $4::varchar, $5::varchar
      )
    `, applicationId, actor, postTitle, unitCd, joiningDate)

    const row = appointResult?.[0]
    if (!row || !row.out_success || !row.out_serial_code) {
      throw new Error(row?.out_message || 'Atomic appoint_nominee failed — transaction rolled back')
    }

    // Verify job serial was allocated (fail-closed)
    if (!row.out_serial_code || String(row.out_serial_code).trim() === '') {
      throw new Error('Job serial not allocated by appoint_nominee')
    }

    // Record canonical APPOINTMENT_ISSUED milestone (fixes invalid 'APPOINTED'/'ACHIEVED')
    if (client.manual_milestone?.create) {
      await client.manual_milestone.create({
        data: {
          entity_type: CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION,
          entity_id: applicationId,
          milestone_type: employmentConfig.milestoneCodes.APPOINTMENT_ISSUED,
          outcome: 'COMPLETED',
          reference_no: String(row.out_serial_code),
          entry_by: actor,
        },
      })
    }

    return
  }

  // Non-APPOINT transitions: direct state update via Spine (single writer)
  if (client.application?.update) {
    await client.application.update({
      where: { application_id: applicationId },
      data: {
        state: toState,
        updt_ts: timestamp,
        updt_by: actor,
        ...(actionDTO.meta?.job_serial_code ? { job_serial_code: String(actionDTO.meta.job_serial_code) } : {}),
      },
    })
  }

  // Terminal state: REJECTED — release share register slice back to UNCLAIMED
  if (toState === EMPLOYMENT_STATES.REJECTED) {
    if (client.share_register?.updateMany) {
      await client.share_register.updateMany({
        where: {
          claim_id: applicationId,
          claim_source: 'CITIZEN',
        },
        data: {
          claim_id: null,
          claim_source: null,
          share_status: 'UNCLAIMED',
          updt_by: actor,
          updt_ts: timestamp,
        },
      })
    }
  }
}

export async function handleEmploymentCustomTasks(
  ctx: GuardContext
): Promise<WorkflowTaskCompleted[]> {
  const tx = (ctx.tx as any) || db
  const tasks: WorkflowTaskCompleted[] = []

  try {
    if (typeof tx.application?.findFirst === 'function') {
      const app = await tx.application.findFirst({
        where: {
          OR: [
            { application_id: ctx.entityId },
            { application_code: ctx.entityId },
          ],
        },
        include: {
          nominee_pool: {
            include: {
              nominee_pool_contribution: {
                where: { status: { in: ['ACTIVE', 'CONSUMED', 'APPROVED'] } },
              },
            },
          },
        },
      })

      if (app) {
        const pool = app.nominee_pool
        const contribs = pool?.nominee_pool_contribution || []
        const totalPledged = contribs.reduce(
          (acc: number, c: any) => acc + Number(c.share_acres ?? 0),
          0
        )
        const contributorCount = new Set(
          contribs.map((c: any) => c.owner_id || c.share_reg_id)
        ).size

        tasks.push({
          id: `nominee_share_pledge_${app.application_id}`,
          taskType: 'CUSTOM',
          title: `Nominee Pool Share Aggregation: ${totalPledged.toFixed(4)} acres pledged across ${contributorCount} landowner contribution(s) (Nominee: ${app.nominee_name})`,
          status: totalPledged >= employmentConfig.minPoolAcreage ? 'THRESHOLD_MET' : 'AGGREGATED',
          metadata: {
            applicationCode: app.application_code,
            nomineeName: app.nominee_name,
            totalPledgedAcres: totalPledged,
            contributorCount,
            nomineeCategory: app.nominee_category,
          },
        })
      }
    }
  } catch (err: any) {
    console.error('[EmploymentPlugin] Error getting custom tasks:', err)
  }

  return tasks
}

/**
 * Resolves organizational scope (area_cd, mine_cd, cross_colliery_cds) for an employment application.
 * Queries application -> nominee_pool -> nominee_pool_contribution(ACTIVE) -> share_register -> proposal/plot_schedule,
 * falling back to appointment_data.unit_cd, master.project_mine, and master.project.
 */
export async function resolveEmploymentEntityScope(
  entityId: string,
  tx?: any
): Promise<{
  area_cd?: string | null
  mine_cd?: string | null
  cross_colliery_cds?: string[] | null
} | null> {
  const client = tx || db
  let app: any = null

  const appSelect = {
    application_id: true,
    proj_cd: true,
    pool_id: true,
    appointment_data: true,
    nominee_pool: {
      select: {
        proj_cd: true,
        nominee_pool_contribution: {
          where: { status: { in: ['ACTIVE', 'CONSUMED', 'APPROVED'] } },
          orderBy: { entry_ts: 'asc' },
          select: {
            share_register: {
              select: {
                proposal_id: true,
                schedule_id: true,
              },
            },
          },
        },
      },
    },
  }

  if (typeof client.application?.findFirst === 'function') {
    app = await client.application.findFirst({
      where: {
        OR: [
          { application_id: entityId },
          { application_code: entityId },
        ],
      },
      select: appSelect,
    })
  } else if (typeof client.application?.findUnique === 'function') {
    app = await client.application.findUnique({
      where: { application_id: entityId },
      select: appSelect,
    })
  }

  if (!app) {
    return null
  }

  let areaCd: string | null = null
  let mineCd: string | null = null
  const crossCollierySet = new Set<string>()

  const collectProposalScope = (prop: any) => {
    if (!prop) return
    if (!areaCd && prop.area_cd) areaCd = String(prop.area_cd)
    if (!mineCd && prop.mine_cd) mineCd = String(prop.mine_cd)
    if (prop.mine_cd && mineCd && String(prop.mine_cd) !== mineCd) {
      crossCollierySet.add(String(prop.mine_cd))
    }
    for (const code of parseCrossCollieryCodes(prop.cross_colliery_cds)) {
      crossCollierySet.add(code)
    }
  }

  // 1. Resolve from pool -> nominee_pool_contribution -> share_register -> proposal / plot_schedule
  let contribs: any[] = Array.isArray(app.nominee_pool?.nominee_pool_contribution)
    ? app.nominee_pool.nominee_pool_contribution
    : []

  if (
    contribs.length === 0 &&
    app.pool_id &&
    typeof client.employment_nominee_pool_contribution?.findMany === 'function'
  ) {
    contribs = await client.employment_nominee_pool_contribution.findMany({
      where: {
        pool_id: app.pool_id,
        status: { in: ['ACTIVE', 'CONSUMED', 'APPROVED'] },
      },
      orderBy: { entry_ts: 'asc' },
      select: {
        share_register: {
          select: {
            proposal_id: true,
            schedule_id: true,
          },
        },
      },
    })
  }

  const proposalIds = Array.from(
    new Set(
      contribs
        .map((c: any) => c?.share_register?.proposal_id)
        .filter((id: unknown): id is string => typeof id === 'string' && id.trim().length > 0)
    )
  )
  const scheduleIds = contribs
    .map((c: any) => c?.share_register?.schedule_id)
    .filter((id: unknown) => id !== null && id !== undefined)

  if (proposalIds.length > 0) {
    if (typeof client.acq_proposal?.findMany === 'function') {
      const proposals = await client.acq_proposal.findMany({
        where: { proposal_id: { in: proposalIds } },
        select: { area_cd: true, mine_cd: true, cross_colliery_cds: true },
      })
      for (const prop of proposals || []) {
        collectProposalScope(prop)
      }
    } else if (typeof client.acq_proposal?.findUnique === 'function') {
      for (const proposalId of proposalIds) {
        const prop = await client.acq_proposal.findUnique({
          where: { proposal_id: proposalId },
          select: { area_cd: true, mine_cd: true, cross_colliery_cds: true },
        })
        collectProposalScope(prop)
      }
    }
  }

  if ((!areaCd || !mineCd) && scheduleIds.length > 0 && typeof client.plot_schedule?.findMany === 'function') {
    const schedules = await client.plot_schedule.findMany({
      where: { schedule_id: { in: scheduleIds } },
      select: {
        acq_proposal: { select: { area_cd: true, mine_cd: true, cross_colliery_cds: true } },
      },
    })
    for (const sched of schedules || []) {
      collectProposalScope(sched?.acq_proposal)
    }
  }

  // 2. Check explicit appointment unit_cd if present
  const apptUnitCd =
    app.appointment_data && typeof app.appointment_data === 'object'
      ? (app.appointment_data as Record<string, unknown>).unit_cd
      : undefined
  if (typeof apptUnitCd === 'string' && apptUnitCd.trim()) {
    const trimmedUnit = apptUnitCd.trim()
    if (!mineCd) mineCd = trimmedUnit
    if (!areaCd && typeof client.mine?.findUnique === 'function') {
      const explicitMine = await client.mine.findUnique({
        where: { mine_cd: trimmedUnit },
        select: { area_cd: true, mine_cd: true },
      })
      if (explicitMine?.area_cd) areaCd = String(explicitMine.area_cd)
      if (!mineCd && explicitMine?.mine_cd) mineCd = String(explicitMine.mine_cd)
    }
  }

  // 3. Fallback to master.project / master.project_mine
  const projCd = app.proj_cd || app.nominee_pool?.proj_cd
  if ((!areaCd || !mineCd) && projCd) {
    if (typeof client.project_mine?.findMany === 'function') {
      const pms = await client.project_mine.findMany({
        where: { proj_cd: projCd, mine: { is_active: true, del_ts: null } },
        orderBy: [{ is_primary: 'desc' }, { updt_ts: 'desc' }, { mine_cd: 'asc' }],
        include: { mine: { select: { area_cd: true, mine_cd: true } } },
      })
      for (const pm of pms || []) {
        if (pm?.mine) {
          if (!areaCd && pm.mine.area_cd) areaCd = String(pm.mine.area_cd)
          if (!mineCd && pm.mine.mine_cd) mineCd = String(pm.mine.mine_cd)
          if (pm.mine.mine_cd && mineCd && String(pm.mine.mine_cd) !== mineCd) {
            crossCollierySet.add(String(pm.mine.mine_cd))
          }
        }
      }
    }

    if ((!areaCd || !mineCd) && typeof client.project_mine?.findFirst === 'function') {
      const pm = await client.project_mine.findFirst({
        where: { proj_cd: projCd },
        orderBy: [{ is_primary: 'desc' }, { updt_ts: 'desc' }, { mine_cd: 'asc' }],
        include: { mine: { select: { area_cd: true, mine_cd: true } } },
      })
      if (pm?.mine) {
        if (!areaCd && pm.mine.area_cd) areaCd = String(pm.mine.area_cd)
        if (!mineCd && pm.mine.mine_cd) mineCd = String(pm.mine.mine_cd)
      }
    }

    if ((!areaCd || !mineCd) && typeof client.project?.findUnique === 'function') {
      const proj = await client.project.findUnique({
        where: { projCd },
        select: {
          project_mines: {
            orderBy: [{ is_primary: 'desc' }, { updt_ts: 'desc' }, { mine_cd: 'asc' }],
            select: { mine: { select: { area_cd: true, mine_cd: true } } },
          },
          acq_proposal: {
            select: { area_cd: true, mine_cd: true, cross_colliery_cds: true },
            take: 5,
          },
        },
      })
      for (const pm of proj?.project_mines || []) {
        if (pm?.mine) {
          if (!areaCd && pm.mine.area_cd) areaCd = String(pm.mine.area_cd)
          if (!mineCd && pm.mine.mine_cd) mineCd = String(pm.mine.mine_cd)
          if (pm.mine.mine_cd && mineCd && String(pm.mine.mine_cd) !== mineCd) {
            crossCollierySet.add(String(pm.mine.mine_cd))
          }
        }
      }
      for (const prop of proj?.acq_proposal || []) {
        collectProposalScope(prop)
      }
    }

    if ((!areaCd || !mineCd) && typeof client.acq_proposal?.findMany === 'function') {
      const projProposals = await client.acq_proposal.findMany({
        where: { proj_cd: projCd, del_ts: null },
        select: { area_cd: true, mine_cd: true, cross_colliery_cds: true },
        take: 5,
      })
      for (const prop of projProposals || []) {
        collectProposalScope(prop)
      }
    }
  }

  return {
    area_cd: areaCd,
    mine_cd: mineCd,
    cross_colliery_cds: Array.from(crossCollierySet),
  }
}

export const employmentPlugin: WorkflowModulePlugin = {
  moduleCode: MODULE_CODES.EMPLOYMENT_APP,
  flowCode: 'EMPLOYMENT_APP',
  flow: employmentFlow,
  guards: employmentGuards,
  getCustomTasks: handleEmploymentCustomTasks,
  onTransition: handleEmploymentTransition,
  resolveEntityScope: resolveEmploymentEntityScope,
}
