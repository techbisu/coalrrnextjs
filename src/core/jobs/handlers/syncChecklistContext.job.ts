import { db } from '@/lib/db'
import { ACQ_LAND_SCHEDULE, ACQ_MODE_ID } from '@/core/config/module-codes.config'
import { proposalConfig } from '@/core/config/proposal.config'

export interface SyncChecklistContextPayload {
  entityId: string // proposal_id
}

export type JobResult<T = void> =
  | { isSuccess: true; value?: T }
  | { isSuccess: false; error: Error }

export type JobHandler<P, R = void> = (payload: P) => Promise<JobResult<R>>

/**
 * syncChecklistContext Job Handler
 *
 * Scans proposal and plot schedule records for a given proposal ID,
 * aggregates dynamic land types, and caches the resolved flags into
 * `checklist_entity_context` table for fast O(1) checklist condition evaluations.
 */
export const syncChecklistContextHandler = async (payload: SyncChecklistContextPayload): Promise<JobResult<void>> => {
  const { entityId } = payload

  if (!entityId) {
    return { isSuccess: false, error: new Error('entityId is required') }
  }

  // 1. Fetch Proposal
  const proposal = await db.acq_proposal.findUnique({
    where: { proposal_id: entityId },
    select: {
      proposal_id: true,
      acq_mode_id: true,
      proj_cd: true,
      overall_status: true,
      total_employment_cost_est: true,
      cross_colliery_cds: true,
      tot_acq_area: true,
      grand_total_cost_est: true,
      employment_proposed_count: true,
    }
  })

  if (!proposal) {
    return { isSuccess: false, error: new Error(`Proposal not found for ID: ${entityId}`) }
  }

  // 2. Fetch Plot Schedules and Land Types (including sub_landt_id)
  const plots = await db.plot_schedule.findMany({
    where: { proposal_id: entityId },
    select: {
      plot_schedule_land_type: {
        select: {
          landt_id: true,
          sub_landt_id: true,
          area_to_acquire: true
        }
      }
    }
  })

  // Extract ALL landt_ids — both primary and sub land type
  const landtIds = new Set<string>()
  plots.forEach(p => {
    p.plot_schedule_land_type.forEach((lt: any) => {
      if (lt.landt_id) landtIds.add(String(lt.landt_id))
      if (lt.sub_landt_id) landtIds.add(String(lt.sub_landt_id))
    })
  })

  // Fetch Land Type Master Names for both primary and sub IDs
  const landTypes = await (db.landtype as any).findMany({
    where: {
      landt_id: {
        in: Array.from(landtIds).map(id => BigInt(id))
      }
    }
  })

  const typeNameMap = new Map<string, string>()
  if (Array.isArray(landTypes)) {
    landTypes.forEach((lt: any) => {
      const name = lt.land_type ? String(lt.land_type).toLowerCase() : ''
      const masterCat = lt.master_category ? String(lt.master_category).toLowerCase() : ''
      typeNameMap.set(String(lt.landt_id), `${name} ${masterCat}`)
    })
  }

  // 3. Derived Land Classification Flags
  // Evaluate BOTH landt_id (primary) and sub_landt_id (sub land type) for each plot row
  let has_tribal_land = false
  let has_debottar_land = false
  let has_displacement = false
  let has_forest_land = false
  let has_tenancy_land = false
  let has_govt_land = false
  let has_patta_land = false
  let has_disputed_land = false

  const evaluateLandTypeName = (typeName: string) => {
    if (typeName.includes('tribal') || typeName.includes('cnt') || typeName.includes('spt')) has_tribal_land = true
    if (typeName.includes('debottar') || typeName.includes('deity')) has_debottar_land = true
    if (typeName.includes('habitation') || typeName.includes('bastu') || typeName.includes('residential') || typeName.includes('ghar') || typeName.includes('house')) has_displacement = true
    if (typeName.includes('forest')) has_forest_land = true
    if (typeName.includes('tenancy') || typeName.includes('raiyati') || typeName.includes('rayati')) has_tenancy_land = true
    if (typeName.includes('govt') || typeName.includes('gair majarua') || typeName.includes('gm')) has_govt_land = true
    if (typeName.includes('patta')) { has_govt_land = true; has_patta_land = true }
  }

  for (const p of plots) {
    for (const lt of p.plot_schedule_land_type as any[]) {
      // Check primary land type
      const primaryName = typeNameMap.get(String(lt.landt_id))
      if (primaryName) evaluateLandTypeName(primaryName)

      // Check sub land type (this is where Tribal Land, etc. live)
      if (lt.sub_landt_id) {
        const subName = typeNameMap.get(String(lt.sub_landt_id))
        if (subName) evaluateLandTypeName(subName)
      }
    }
  }

  // 4. Check project data for clearances, employment, and baseline limit breaches
  let has_statutory_clearances = false
  let has_employment_involvement = false
  let is_board_approval_req_computed = false
  
  if (proposal.proj_cd) {
    const project = await db.project.findUnique({
      where: { projCd: proposal.proj_cd }
    })

    if (project) {
      if (project.statutoryClearances && Object.keys(project.statutoryClearances as object).length > 0) {
        has_statutory_clearances = true
      }
      if ((project.totalEmpSanctioned && project.totalEmpSanctioned > 0) || (proposal.total_employment_cost_est && Number(proposal.total_employment_cost_est) > 0)) {
        has_employment_involvement = true
      }

      // Check project baseline limits breach (only if baseline is locked)
      if (project.status === 1) {
        const projectAcreLimit = Number(project.totalApprovedArea || 0)
        const projectBudgetCeiling = Number(project.landBudget || 0) + Number(project.rrBudget || 0)
        const projectEmploymentQuota = Number(project.totalEmpSanctioned || 0)

        // Sum of other proposals' acquired area
        const otherPlotsSum = await db.plot_schedule.aggregate({
          where: {
            proposal_id: { not: entityId },
            acq_proposal: {
              proj_cd: proposal.proj_cd,
              overall_status: { notIn: [...proposalConfig.inactivePlotStatuses] }
            },
            acq_status: { notIn: [...proposalConfig.inactivePlotStatuses] }
          },
          _sum: {
            to_be_acquired_area: true
          }
        })
        const otherArea = Number(otherPlotsSum._sum.to_be_acquired_area || 0)

        // Sum of other proposals' cost
        const otherProposalsSum = await db.acq_proposal.aggregate({
          where: {
            proj_cd: proposal.proj_cd,
            proposal_id: { not: entityId },
            overall_status: { notIn: [...proposalConfig.inactivePlotStatuses] }
          },
          _sum: {
            grand_total_cost_est: true,
            employment_proposed_count: true
          }
        })
        const otherBudget = Number(otherProposalsSum._sum.grand_total_cost_est || 0)
        const otherJobs = Number(otherProposalsSum._sum.employment_proposed_count || 0)

        // Current proposal values
        const currentProposalArea = Number(proposal.tot_acq_area || 0)
        const currentProposalBudget = Number(proposal.grand_total_cost_est || 0)
        const currentProposalJobs = Number(proposal.employment_proposed_count || 0)

        if (
          (otherArea + currentProposalArea > projectAcreLimit) ||
          (otherBudget + currentProposalBudget > projectBudgetCeiling) ||
          (otherJobs + currentProposalJobs > projectEmploymentQuota)
        ) {
          is_board_approval_req_computed = true
        }
      }
    }
  }

  // 5. Fetch entity_flag for MANUAL-ONLY flags (disputed, formal_negotiation, board_approval)
  const flags = await db.entity_flag.findMany({
    where: { entity_type: ACQ_LAND_SCHEDULE, entity_id: entityId }
  }).catch(() => [])

  const flagMap: Record<string, any> = {}
  if (Array.isArray(flags)) {
    for (const f of flags) {
      flagMap[f.flag_code] = f.flag_value
    }
  }

  // 6. Construct Context Object
  // Priority rules:
  //   - PLOT-DERIVED flags (forest, tribal, tenancy, debottar, displacement, govt, patta):
  //       computed value WINS — if ANY plot has that land type, flag = true
  //       entity_flag row is only a fallback when no plots exist
  //   - MANUAL-ONLY flags (disputed, formal_negotiation, board_approval):
  //       entity_flag WINS — these require explicit human input, not derivable from plots
  const is_cross_colliery = Array.isArray(proposal.cross_colliery_cds) && proposal.cross_colliery_cds.length > 0

  // For plot-derived flags: use computed value if plots exist, else fall back to entity_flag
  const hasPlotsData = plots.length > 0
  const resolved_has_forest_land   = hasPlotsData ? has_forest_land   : (flagMap['has_forest_land']   ?? false)
  const resolved_has_tribal_land   = hasPlotsData ? has_tribal_land   : (flagMap['has_tribal_land']   ?? false)
  const resolved_has_debottar_land = hasPlotsData ? has_debottar_land : (flagMap['has_debottar_land'] ?? false)
  const resolved_has_tenancy_land  = hasPlotsData ? has_tenancy_land  : (flagMap['has_tenancy_land']  ?? false)
  const resolved_has_govt_land     = hasPlotsData ? has_govt_land     : (flagMap['has_govt_land']     ?? false)
  const resolved_has_patta_land    = hasPlotsData ? has_patta_land    : (flagMap['has_patta_land']    ?? false)
  const resolved_has_displacement  = hasPlotsData ? has_displacement  : (flagMap['has_displacement']  ?? false)

  // For manual flags: entity_flag always wins (human input)
  const resolved_has_disputed_land    = flagMap['is_disputed_land']         ?? false
  const resolved_has_formal_negotiation = flagMap['has_formal_negotiation'] ?? (Number(proposal.acq_mode_id) === ACQ_MODE_ID.DIRECT_PURCHASE)
  
  // If baseline check says it's breached, it ALWAYS requires board approval.
  // Otherwise, fallback to the user's manual override checkbox in entity_flag (defaults to false if not set).
  const resolved_is_board_approval_req = is_board_approval_req_computed || (flagMap['requires_board_approval'] ?? false)

  const contextData = {
    parentId:                   proposal.proj_cd,
    has_tribal_land:            resolved_has_tribal_land,
    has_debottar_land:          resolved_has_debottar_land,
    has_displacement:           resolved_has_displacement,
    has_forest_land:            resolved_has_forest_land,
    has_tenancy_land:           resolved_has_tenancy_land,
    has_govt_land:              resolved_has_govt_land,
    has_patta_land:             resolved_has_patta_land,
    has_disputed_land:          resolved_has_disputed_land,
    has_statutory_clearances,
    has_employment_involvement,
    has_formal_negotiation:     resolved_has_formal_negotiation,
    is_cross_colliery,
    acqModeId:            Number(proposal.acq_mode_id),
    is_rfctlarr:          Number(proposal.acq_mode_id) === ACQ_MODE_ID.RFCTLARR,
    is_board_approval_req: resolved_is_board_approval_req,
    stage: proposal.overall_status
  }

  // 7. Write computed flags back to entity_flag so the table stays in sync
  if (hasPlotsData) {
    const plotDerivedFlags: Record<string, boolean> = {
      has_forest_land:   resolved_has_forest_land,
      has_tribal_land:   resolved_has_tribal_land,
      has_debottar_land: resolved_has_debottar_land,
      has_tenancy_land:  resolved_has_tenancy_land,
      has_govt_land:     resolved_has_govt_land,
      has_patta_land:    resolved_has_patta_land,
      has_displacement:  resolved_has_displacement,
      requires_board_approval: resolved_is_board_approval_req,
    }
    for (const [flag_code, flag_value] of Object.entries(plotDerivedFlags)) {
      await db.entity_flag.upsert({
        where: {
          entity_type_entity_id_flag_code: {
            entity_type: ACQ_LAND_SCHEDULE,
            entity_id: entityId,
            flag_code,
          }
        },
        update: { flag_value, source: 'SYSTEM', updt_by: 'system' },
        create: {
          entity_type: ACQ_LAND_SCHEDULE,
          entity_id: entityId,
          flag_code,
          flag_value,
          source: 'SYSTEM',
          entry_by: 'system',
          updt_by: 'system',
        }
      }).catch((e: any) => console.warn(`[syncChecklistContext] entity_flag upsert failed for ${flag_code}:`, e.message))
    }
  }

  const targetCheckableType = ACQ_LAND_SCHEDULE
  
  // 8. Upsert into checklist_entity_context
  await db.checklist_entity_context.upsert({
    where: {
      checkable_type_checkable_id: {
        checkable_type: targetCheckableType,
        checkable_id: entityId
      }
    },
    update: {
      context_data: contextData,
      updt_ts: new Date()
    },
    create: {
      checkable_type: targetCheckableType,
      checkable_id: entityId,
      context_data: contextData
    }
  })

  return { isSuccess: true }
}
