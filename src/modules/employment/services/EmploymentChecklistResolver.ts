import { IChecklistContextResolver } from '@/core/checklist/interfaces/IChecklistContextResolver'
import { db } from '@/lib/db'
import { CHECKABLE_ENTITY_TYPES } from '@/core/config/module-codes.config'
import { employmentConfig } from '@/core/config/employment.config'
import { ConditionContextBuilder } from '@/core/flags/services/ConditionContextBuilder'

export class EmploymentChecklistResolver implements IChecklistContextResolver {
  constructor(private contextBuilder?: ConditionContextBuilder) {}

  async resolve(entityId: string): Promise<Record<string, any>> {
    let factContext: Record<string, any> = {}

    if (this.contextBuilder) {
      try {
        const conditionContext = await this.contextBuilder.buildContext(
          CHECKABLE_ENTITY_TYPES.EMPLOYMENT_APPLICATION,
          entityId
        )
        factContext = conditionContext.toDictionary()
      } catch (err: any) {
        console.warn(`[EmploymentChecklistResolver] Failed to resolve ConditionContext for ${entityId}:`, err.message)
      }
    }

    // Resolve domain entities (application, nominee pool, project)
    const app = await db.application.findUnique({
      where: { application_id: entityId },
      include: {
        project: { include: { acq_proposal: true } },
        nominee_pool: {
          include: {
            nominee_pool_contribution: {
              where: { status: employmentConfig.contributionStatuses.ACTIVE },
              include: {
                share_register: true,
              },
            },
          },
        },
      },
    }).catch(() => null)

    if (!app) {
      // Fallback to checking process table for mock/temporary instances
      const proc = await db.process.findFirst({
        where: { entity_id: entityId },
        select: { state: true, flow_code: true },
      }).catch(() => null)

      return {
        application_id: entityId,
        state: proc?.state || 'DRAFT',
        stage: proc?.state || 'DRAFT',
        status: proc?.state || 'DRAFT',
        current_state: proc?.state || 'DRAFT',
        // Legacy show_if compatibility key backed by public.process.state
        current_stage_cd: proc?.state || 'DRAFT',
        acq_mode_id: null,
        has_patta_land: factContext.has_patta_land ?? false,
        pool_has_patta_land: factContext.pool_has_patta_land ?? false,
        ...factContext,
      }
    }

    // ── Derive has_patta_land ──
    let hasPattaLand = factContext.has_patta_land !== undefined ? Boolean(factContext.has_patta_land) : false

    if (!hasPattaLand) {
      // 1. Check Project Master approved patta area
      if (Number(app.project?.approved_patta_area || 0) > 0) {
        hasPattaLand = true
      }

      // 2. Check active contributions in the nominee pool
      const contributions = app.nominee_pool?.nominee_pool_contribution || []
      for (const c of contributions) {
        const sr = c.share_register
        if (!sr) continue
        const ownerType = sr.owner_type ? String(sr.owner_type).toUpperCase() : ''
        if (ownerType === 'PATTA_HOLDER' || ownerType.includes('PATTA')) {
          hasPattaLand = true
          break
        }
      }

      // 3. Check contributing plot schedule land type
      if (!hasPattaLand && contributions.length > 0) {
        const scheduleIds = contributions
          .map((c: any) => c.share_register?.schedule_id)
          .filter((id: any): id is bigint => id != null)

        if (scheduleIds.length > 0) {
          try {
            const pattaPlot = await db.plot_schedule_land_type.findFirst({
              where: {
                schedule_id: { in: scheduleIds },
                landtype: {
                  land_type: { contains: 'PATTA', mode: 'insensitive' },
                },
              },
            })
            if (pattaPlot) {
              hasPattaLand = true
            }
          } catch {
            // Non-blocking fallback
          }
        }
      }
    }

    const pool = app.nominee_pool
    const contributionModes = (pool?.nominee_pool_contribution || [])
      .map((c) => c?.share_register?.acq_mode_id)
      .filter((v) => v !== null && v !== undefined)
      .map((v) => Number(v))
    const uniqueModes = new Set(contributionModes)
    let acqModeId: number | null = null
    if (contributionModes.length > 0 && uniqueModes.size === 1) {
      acqModeId = contributionModes[0]
    } else if (Array.isArray(app.project?.acq_proposal) && app.project.acq_proposal.length > 0) {
      const fallback = app.project.acq_proposal[0]?.acq_mode_id
      acqModeId = fallback !== null && fallback !== undefined ? Number(fallback) : null
    }
    const pooledAcreage = Number(pool?.pooled_acreage || 0)
    const isFemale = app.nominee_gender === employmentConfig.genders.FEMALE

    return {
      application_id: app.application_id,
      application_code: app.application_code,
      proj_cd: app.proj_cd,
      acq_mode_id: acqModeId,
      pool_id: app.pool_id,
      nominee_pan_hash: app.nominee_pan_hash,
      nominee_name: app.nominee_name,
      nominee_gender: app.nominee_gender,
      nominee_category: app.nominee_category,
      is_female_nominee: isFemale,
      has_female_nominee: isFemale,
      has_patta_land: hasPattaLand,
      pool_has_patta_land: hasPattaLand,
      state: app.state,
      stage: app.state,
      status: app.state,
      current_state: app.state,
      // Legacy show_if compatibility key backed by employment.application.state
      current_stage_cd: app.state,
      pool_threshold_met: pooledAcreage >= employmentConfig.minPoolAcreage,
      pool_pooled_acreage: pooledAcreage,
      pool_status: pool?.status ?? employmentConfig.poolStatuses.FORMING,
      ...factContext, // Overrides from entity_flag take highest precedence
    }
  }
}

