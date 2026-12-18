import {
  FormABatchContext,
  FormAClaimProjection,
  FormALandOwnerProjection,
  FormAPlotScheduleProjection,
  FormBBatchContext,
  FormBClaimProjection,
  FormBGrievanceProjection,
  FormBLandOwnerProjection,
  FormBPlotScheduleProjection,
  FormBPossessionRecordProjection,
  FormBProposalProjection,
  FormCBatchContext,
  FormCClaimProjection,
  FormCLandOwnerProjection,
  FormCPafFamilyProjection,
  FormCPlotScheduleProjection,
  FormCProjectProjection,
  FormCProposalProjection,
  FormDBatchContext,
  FormDClaimProjection,
  FormDLandOwnerProjection,
  FormDLedgerProjection,
  FormDMouzaProjection,
  FormDOrderProjection,
  FormDPayrollProjection,
  FormDPlotScheduleProjection,
  FormDProposalProjection,
  FormDRnrPayrollLineProjection,
  FormDShareRegisterProjection,
  FormXApplicationProjection,
  FormXBatchContext,
  FormXNomineePoolProjection,
  FormXProjectApprovalProjection,
  FormXProjectProjection,
  FormXProposalProjection,
  IDocumentQueryService,
} from '../../application/queries/IDocumentQueryService'
import { FORM_D_CONFIG } from '@/core/config/document-engine.config'
import { disbursementConfig } from '@/core/config/disbursement.config'
import { db } from '@/lib/db'
import { normalizePoolApplications } from '@/shared/utils/employment.utils'

export const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const NUMERIC_ID_PATTERN = /^\d+$/

function isValidUuid(value: unknown): value is string {
  return typeof value === 'string' && UUID_PATTERN.test(value.trim())
}

export class PrismaDocumentQueryService implements IDocumentQueryService {
  async getProposal(proposalId: string, includeRelations = true): Promise<any> {
    const isUuid = proposalId.length === 36 && proposalId.includes('-')

    if (!isUuid) {
      return await this.getProposalByProjectOrNumber(proposalId, includeRelations)
    }

    return await db.acq_proposal.findUnique({
      where: { proposal_id: proposalId as any },
      include: includeRelations
        ? {
            acqu_mode: true,
            mine: true,
            area: true,
            project: true,
            plot_schedule: {
              include: { mouza: true },
              orderBy: { schedule_id: 'asc' },
            },
          }
        : undefined,
    })
  }

  async getProposalByProjectOrNumber(applicationId: string, includeRelations = true): Promise<any> {
    return await db.acq_proposal.findFirst({
      where: { OR: [{ proposal_no: applicationId }, { proj_cd: applicationId }] },
      include: includeRelations
        ? {
            mine: true,
            area: true,
            project: true,
            plot_schedule: {
              include: { mouza: true },
              orderBy: { schedule_id: 'asc' },
            },
          }
        : undefined,
    })
  }

  async getProject(projCd: string): Promise<any> {
    return await db.project.findUnique({
      where: { projCd },
      include: { project_mines: true },
    })
  }

  async getMineMaster(mineCd: string): Promise<any> {
    return await db.mine.findUnique({ where: { mine_cd: mineCd } })
  }

  async getAreaMaster(areaCd: string): Promise<any> {
    return await db.area.findUnique({ where: { area_cd: areaCd } })
  }

  async getPlots(id: string, isUuid: boolean, includeRelations = true, mineCd?: string): Promise<any[]> {
    const plotWhereOr: any[] = []
    if (isUuid) {
      plotWhereOr.push({ proposal_id: id })
    }
    plotWhereOr.push({ acq_proposal: { proj_cd: id } })
    plotWhereOr.push({ acq_proposal: { proposal_no: id } })
    if (mineCd) {
      plotWhereOr.push({ acq_proposal: { mine_cd: mineCd } })
    }

    return await db.plot_schedule.findMany({
      where: { OR: plotWhereOr },
      include: includeRelations
        ? {
            mouza: true,
            plot_schedule_land_type: {
              include: {
                landtype: true,
                sub_landtype: true,
              },
            },
          }
        : undefined,
      orderBy: { schedule_id: 'asc' },
    })
  }

  async getAllMines(): Promise<Array<{ mine_cd: string; mine_en: string }>> {
    return db.mine
      .findMany({
        select: { mine_cd: true, mine_en: true },
        where: { is_active: true },
      })
      .catch(() => [])
  }

  async getAllAreas(): Promise<Array<{ area_cd: string; area_en: string }>> {
    return db.area
      .findMany({
        select: { area_cd: true, area_en: true },
        where: { is_active: true },
      })
      .catch(() => [])
  }

  async getFormAContext(lookupId: string): Promise<FormABatchContext | null> {
    const cleanId = String(lookupId || '').trim()
    if (!cleanId) return null

    const poolWhereOr: any[] = [{ nominee_name: cleanId }, { nominee_pan_hash: cleanId }]
    if (UUID_PATTERN.test(cleanId)) {
      poolWhereOr.unshift({ pool_id: cleanId })
    }

    const pool = await db.employment_nominee_pool.findFirst({
      where: { OR: poolWhereOr },
      include: {
        application: true,
        land_owner: true,
        nominee_pool_contribution: {
          include: {
            share_register: true,
          },
        },
      },
    })

    if (!pool) return null

    const contribRows = pool.nominee_pool_contribution ?? []
    const claimIds = [
      ...new Set(
        contribRows
          .map((c) => c.form_i_claim_id ?? c.share_register?.claim_id)
          .filter((id): id is string => Boolean(id))
      ),
    ]

    const claimRows =
      claimIds.length > 0
        ? (await db.form_i_claim.findMany({
            where: { id: { in: claimIds } },
            include: { form_i_claim_plot: true },
          })) ?? []
        : []

    const claimsById: Record<string, FormAClaimProjection> = {}
    for (const c of claimRows) {
      claimsById[c.id] = {
        id: c.id,
        claim_code: c.claim_code,
        owner_id: c.owner_id ?? null,
        claimant_name: c.claimant_name ?? null,
        ownership_source: c.ownership_source,
        photo_doc_id: c.photo_doc_id ?? null,
        caste_category: c.caste_category ?? null,
        occupation: c.occupation ?? null,
        epic_no_enc: c.epic_no_enc ?? null,
        present_address: c.present_address ?? null,
        permanent_address: c.permanent_address ?? null,
        own_share_acres: Number(c.own_share_acres ?? 0),
        form_i_claim_plot: (c.form_i_claim_plot ?? []).map((p) => ({
          id: p.id,
          form_i_claim_id: p.form_i_claim_id,
          share_reg_id: p.share_reg_id ?? null,
          khatian_id: p.khatian_id ?? null,
          plot_id: p.plot_id != null ? String(p.plot_id) : null,
          plot_schedule_id: p.plot_schedule_id ?? null,
          plot_no: p.plot_no ?? null,
          khatian_no: p.khatian_no ?? null,
          khatian_type: p.khatian_type ?? null,
          own_share_acres: Number(p.own_share_acres ?? 0),
          total_ror_area: p.total_ror_area != null ? Number(p.total_ror_area) : null,
          link_deed_no: p.link_deed_no ?? null,
          ownership_date: p.ownership_date ?? null,
          transferor_name: p.transferor_name ?? null,
        })),
      }
    }

    const rawOwnerIds = [
      pool.owner_id,
      ...claimRows.map((c) => c.owner_id),
      ...contribRows.map((c) => c.share_register?.owner_id),
      ...contribRows.map((c) => c.owner_id),
    ].filter((id): id is string => typeof id === 'string' && UUID_PATTERN.test(id))

    const uniqueOwnerIds = [...new Set(rawOwnerIds)]
    const ownerRows =
      uniqueOwnerIds.length > 0
        ? (await db.land_owner.findMany({
            where: { owner_id: { in: uniqueOwnerIds } },
          })) ?? []
        : []

    const toOwnerProjection = (o: any): FormALandOwnerProjection => ({
      owner_id: o.owner_id,
      pan_hash: o.pan_hash ?? null,
      pan_last4: o.pan_last4 ?? null,
      full_name: o.full_name,
      owner_type: o.owner_type,
      nationality: o.nationality ?? null,
      religion: o.religion ?? null,
      caste_category: o.caste_category ?? null,
      occupation: o.occupation ?? null,
      present_address: o.present_address ?? null,
      permanent_address: o.permanent_address ?? null,
    })

    const ownersById: Record<string, FormALandOwnerProjection> = {}
    if (pool.land_owner) {
      ownersById[pool.land_owner.owner_id] = toOwnerProjection(pool.land_owner)
    }
    for (const o of ownerRows) {
      ownersById[o.owner_id] = toOwnerProjection(o)
    }

    const scheduleIdSet = new Set<bigint>()
    const plotNoSet = new Set<string>()
    const plotIdSet = new Set<bigint>()

    for (const c of contribRows) {
      if (c.share_register?.schedule_id != null) {
        scheduleIdSet.add(BigInt(c.share_register.schedule_id))
      }
      if (c.share_register?.plot_id != null) {
        plotIdSet.add(BigInt(c.share_register.plot_id))
      }
      if (c.plot_id && NUMERIC_ID_PATTERN.test(c.plot_id.trim())) {
        plotIdSet.add(BigInt(c.plot_id.trim()))
      }
    }

    for (const cl of claimRows) {
      for (const pl of cl.form_i_claim_plot ?? []) {
        if (pl.plot_schedule_id && NUMERIC_ID_PATTERN.test(pl.plot_schedule_id.trim())) {
          scheduleIdSet.add(BigInt(pl.plot_schedule_id.trim()))
        }
        if (pl.plot_no && pl.plot_no.trim()) {
          plotNoSet.add(pl.plot_no.trim())
        }
        if (pl.plot_id != null) {
          plotIdSet.add(BigInt(pl.plot_id))
        }
      }
    }

    const plotScheduleOr: any[] = []
    if (scheduleIdSet.size > 0) {
      plotScheduleOr.push({ schedule_id: { in: Array.from(scheduleIdSet) } })
    }
    if (plotNoSet.size > 0) {
      plotScheduleOr.push({ plot_no: { in: Array.from(plotNoSet) } })
    }
    if (plotIdSet.size > 0) {
      plotScheduleOr.push({ plot_id: { in: Array.from(plotIdSet) } })
    }

    const scheduleRows =
      plotScheduleOr.length > 0
        ? (await db.plot_schedule.findMany({
            where: { OR: plotScheduleOr },
            include: {
              mouza: true,
              acq_proposal: {
                include: {
                  acqu_mode: true,
                },
              },
            },
          })) ?? []
        : []

    const plotSchedulesByKey: Record<string, FormAPlotScheduleProjection> = {}
    for (const ps of scheduleRows) {
      const proj: FormAPlotScheduleProjection = {
        schedule_id: String(ps.schedule_id),
        proposal_id: ps.proposal_id,
        plot_no: ps.plot_no,
        plot_number: ps.plot_number ?? null,
        plot_ty: ps.plot_ty ?? null,
        bata_no: ps.bata_no ?? null,
        state_lgd: ps.state_lgd != null ? String(ps.state_lgd) : null,
        mouza_lgd: String(ps.mouza_lgd),
        jl_no: ps.jl_no ?? null,
        plot_id: ps.plot_id != null ? String(ps.plot_id) : null,
        total_ror_area: Number(ps.total_ror_area ?? 0),
        to_be_acquired_area: Number(ps.to_be_acquired_area ?? 0),
        mouza: ps.mouza
          ? {
              mouza_lgd: String(ps.mouza.mouza_lgd),
              mouza_en: ps.mouza.mouza_en,
              mouza_loc_vern: ps.mouza.mouza_loc_vern ?? null,
              jl_no: ps.mouza.jl_no ?? null,
            }
          : null,
        acq_proposal: ps.acq_proposal
          ? {
              proposal_id: ps.acq_proposal.proposal_id,
              proposal_no: ps.acq_proposal.proposal_no,
              acq_mode_id: Number(ps.acq_proposal.acq_mode_id),
              acqu_mode: ps.acq_proposal.acqu_mode
                ? {
                    acq_mode_id: Number(ps.acq_proposal.acqu_mode.acq_mode_id),
                    aquisition_method: ps.acq_proposal.acqu_mode.aquisition_method,
                  }
                : null,
            }
          : null,
      }

      plotSchedulesByKey[`schedule:${proj.schedule_id}`] = proj
      if (proj.plot_no) {
        plotSchedulesByKey[`plot_no:${proj.plot_no}`] = proj
      }
      if (proj.plot_id) {
        plotSchedulesByKey[`plot_id:${proj.plot_id}`] = proj
      }
    }

    const apps = normalizePoolApplications(pool.application).map((a: any) => ({
      application_id: a.application_id,
      application_code: a.application_code,
      nominee_name: a.nominee_name,
      nominee_gender: a.nominee_gender,
      nominee_category: a.nominee_category ?? null,
      nominee_dob: a.nominee_dob ?? null,
      nominee_education: a.nominee_education ?? null,
      nominee_address: a.nominee_address ?? null,
      nominee_phone: a.nominee_phone ?? null,
      form_v_data: a.form_v_data && typeof a.form_v_data === 'object' ? a.form_v_data : null,
    }))

    return {
      pool: {
        pool_id: pool.pool_id,
        proj_cd: pool.proj_cd,
        nominee_name: pool.nominee_name,
        nominee_pan_hash: pool.nominee_pan_hash,
        nominee_pan_last4: pool.nominee_pan_last4 ?? null,
        pooled_acreage: Number(pool.pooled_acreage ?? 0),
        apply_button_unlocked: Boolean(pool.apply_button_unlocked),
        relationship_with_landloser: pool.relationship_with_landloser ?? null,
        owner_id: pool.owner_id ?? null,
        application: apps[0] ?? null,
        land_owner: pool.land_owner ? toOwnerProjection(pool.land_owner) : null,
        contributions: contribRows.map((c) => ({
          id: c.id,
          pool_id: c.pool_id,
          share_acres: Number(c.share_acres ?? 0),
          status: c.status,
          nomination_source: c.nomination_source,
          share_reg_id: c.share_reg_id,
          owner_id: c.owner_id ?? null,
          plot_id: c.plot_id ?? null,
          form_i_claim_id: c.form_i_claim_id ?? null,
          form_i_claim_plot_id: c.form_i_claim_plot_id ?? null,
          share_register: c.share_register
            ? {
                share_reg_id: c.share_register.share_reg_id,
                proposal_id: c.share_register.proposal_id,
                schedule_id: String(c.share_register.schedule_id),
                acq_mode_id: Number(c.share_register.acq_mode_id),
                plot_id: String(c.share_register.plot_id),
                khatian_id: c.share_register.khatian_id ?? null,
                owner_id: c.share_register.owner_id ?? null,
                claim_id: c.share_register.claim_id ?? null,
              }
            : null,
        })),
      },
      claimsById,
      ownersById,
      plotSchedulesByKey,
    }
  }

  async getFormBContext(lookupId: string): Promise<FormBBatchContext | null> {
    const cleanId = String(lookupId || '').trim()
    if (!cleanId) return null

    const proposalInclude = {
      project: true,
      area: true,
      mine: true,
      acqu_mode: true,
      plot_schedule: {
        include: { mouza: true },
        orderBy: { schedule_id: 'asc' as const },
      },
    }

    let app: any = null
    let pool: any = null
    let record: any = null
    let proposal: any = null

    // 1. Lookup by employment.application (application_id, pool_id, application_code)
    const appWhereOr: any[] = [{ application_code: cleanId }]
    if (UUID_PATTERN.test(cleanId)) {
      appWhereOr.unshift({ application_id: cleanId }, { pool_id: cleanId })
    }
    app = await db.application.findFirst({
      where: { OR: appWhereOr },
      include: {
        project: true,
        nominee_pool: {
          include: {
            land_owner: true,
            project: true,
            nominee_pool_contribution: {
              include: { share_register: true },
            },
          },
        },
      },
    })
    if (app?.nominee_pool) {
      pool = app.nominee_pool
    }

    // 2. Fallback to employment.nominee_pool (pool_id, nominee_name, nominee_pan_hash)
    if (!app && !pool) {
      const poolWhereOr: any[] = [{ nominee_name: cleanId }, { nominee_pan_hash: cleanId }]
      if (UUID_PATTERN.test(cleanId)) {
        poolWhereOr.unshift({ pool_id: cleanId })
      }
      pool = await db.employment_nominee_pool.findFirst({
        where: { OR: poolWhereOr },
        include: {
          application: { include: { project: true } },
          land_owner: true,
          project: true,
          nominee_pool_contribution: {
            include: { share_register: true },
          },
        },
      })
      if (pool?.application) {
        app = normalizePoolApplications(pool.application)[0] ?? null
      }
    }

    // 3. Fallback to possession.record (possession_id, proposal_id)
    if (!app && !pool) {
      const recordWhereOr: any[] = [{ possession_id: cleanId }]
      if (UUID_PATTERN.test(cleanId)) {
        recordWhereOr.push({ proposal_id: cleanId })
      }
      record = await db.record.findFirst({
        where: { OR: recordWhereOr },
        orderBy: { entry_ts: 'desc' },
        include: {
          acq_proposal: {
            include: proposalInclude,
          },
        },
      })
      if (record?.acq_proposal) {
        proposal = record.acq_proposal
      }
    }

    // 4. Resolve linked acquisition.acq_proposal (from pool/app or directly by proposal_id/proposal_no)
    const contribRows: any[] = pool?.nominee_pool_contribution ?? []
    if (!proposal && (app || pool)) {
      const linkedProposalIds = [
        ...new Set(
          contribRows
            .map((c: any) => c.share_register?.proposal_id)
            .filter((id: unknown): id is string => typeof id === 'string' && UUID_PATTERN.test(id))
        ),
      ]
      const detailsProposalId =
        app?.proposal_details && typeof app.proposal_details === 'object'
          ? (app.proposal_details as Record<string, any>).proposal_id
          : null
      if (
        typeof detailsProposalId === 'string' &&
        UUID_PATTERN.test(detailsProposalId) &&
        !linkedProposalIds.includes(detailsProposalId)
      ) {
        linkedProposalIds.push(detailsProposalId)
      }

      const linkedProjCd = app?.proj_cd ?? pool?.proj_cd ?? null
      const linkedOr: any[] = []
      if (linkedProposalIds.length > 0) {
        linkedOr.push({ proposal_id: { in: linkedProposalIds } })
      } else if (linkedProjCd) {
        linkedOr.push({ proj_cd: linkedProjCd })
      }

      if (linkedOr.length > 0) {
        proposal = await db.acq_proposal.findFirst({
          where: { OR: linkedOr },
          include: {
            ...proposalInclude,
            record: {
              take: 1,
              orderBy: { entry_ts: 'desc' },
            },
          },
        })
        if (proposal?.record?.[0] && !record) {
          record = proposal.record[0]
        }
      }
    } else if (!proposal && !record && !app && !pool) {
      const proposalWhereOr: any[] = [{ proposal_no: cleanId }]
      if (UUID_PATTERN.test(cleanId)) {
        proposalWhereOr.unshift({ proposal_id: cleanId })
      }
      proposal = await db.acq_proposal.findFirst({
        where: { OR: proposalWhereOr },
        include: {
          ...proposalInclude,
          record: {
            take: 1,
            orderBy: { entry_ts: 'desc' },
          },
        },
      })
      if (proposal?.record?.[0] && !record) {
        record = proposal.record[0]
      }
    }

    if (!app && !pool && !record && !proposal) {
      return null
    }

    // 5. Batch-fetch claims.form_i_claim (+ form_i_claim_plot)
    const claimIdSet = new Set<string>()
    for (const c of contribRows) {
      const cid = c.form_i_claim_id ?? c.share_register?.claim_id
      if (typeof cid === 'string' && cid.trim()) {
        claimIdSet.add(cid.trim())
      }
    }
    if (typeof record?.claim_id === 'string' && record.claim_id.trim()) {
      claimIdSet.add(record.claim_id.trim())
    }

    let claimRows: any[] = []
    if (claimIdSet.size > 0) {
      claimRows =
        (await db.form_i_claim.findMany({
          where: { id: { in: Array.from(claimIdSet) } },
          include: { form_i_claim_plot: true },
        })) ?? []
    } else if (proposal?.proposal_id && UUID_PATTERN.test(proposal.proposal_id)) {
      claimRows =
        (await db.form_i_claim.findMany({
          where: { proposal_id: proposal.proposal_id },
          include: { form_i_claim_plot: true },
        })) ?? []
    }

    const claimsById: Record<string, FormBClaimProjection> = {}
    for (const cl of claimRows) {
      claimsById[cl.id] = {
        id: cl.id,
        claim_code: cl.claim_code,
        owner_id: cl.owner_id ?? null,
        claimant_name: cl.claimant_name ?? null,
        ownership_source: cl.ownership_source,
        form_i_claim_plot: (cl.form_i_claim_plot ?? []).map((p: any) => ({
          id: p.id,
          form_i_claim_id: p.form_i_claim_id,
          share_reg_id: p.share_reg_id ?? null,
          khatian_id: p.khatian_id ?? null,
          plot_id: p.plot_id != null ? String(p.plot_id) : null,
          plot_schedule_id: p.plot_schedule_id ?? null,
          plot_no: p.plot_no ?? null,
          khatian_no: p.khatian_no ?? null,
          khatian_type: p.khatian_type ?? null,
          own_share_acres: Number(p.own_share_acres ?? 0),
          total_ror_area: p.total_ror_area != null ? Number(p.total_ror_area) : null,
        })),
      }
    }

    // 6. Batch-fetch master.land_owner
    const rawOwnerIds = [
      pool?.owner_id,
      ...claimRows.map((c) => c.owner_id),
      ...contribRows.map((c) => c.share_register?.owner_id),
      ...contribRows.map((c) => c.owner_id),
    ].filter((id): id is string => typeof id === 'string' && UUID_PATTERN.test(id))

    const uniqueOwnerIds = [...new Set(rawOwnerIds)]
    const ownerRows =
      uniqueOwnerIds.length > 0
        ? (await db.land_owner.findMany({
            where: { owner_id: { in: uniqueOwnerIds } },
          })) ?? []
        : []

    const toFormBOwnerProjection = (o: any): FormBLandOwnerProjection => ({
      owner_id: o.owner_id,
      full_name: o.full_name,
      owner_type: o.owner_type,
    })

    const ownersById: Record<string, FormBLandOwnerProjection> = {}
    if (pool?.land_owner) {
      ownersById[pool.land_owner.owner_id] = toFormBOwnerProjection(pool.land_owner)
    }
    for (const o of ownerRows) {
      ownersById[o.owner_id] = toFormBOwnerProjection(o)
    }

    // 7. Index proposal plot_schedules and batch-fetch any additional referenced plot_schedules
    const plotSchedulesByKey: Record<string, FormBPlotScheduleProjection> = {}
    const proposalAcqMeta = proposal
      ? {
          proposal_id: proposal.proposal_id,
          proposal_no: proposal.proposal_no,
          acq_mode_id: Number(proposal.acq_mode_id),
          acqu_mode: proposal.acqu_mode
            ? {
                acq_mode_id: Number(proposal.acqu_mode.acq_mode_id),
                aquisition_method: proposal.acqu_mode.aquisition_method,
              }
            : null,
        }
      : null

    const indexPlotSchedule = (ps: any, acqMetaOverride?: any) => {
      const acqMeta =
        ps.acq_proposal
          ? {
              proposal_id: ps.acq_proposal.proposal_id,
              proposal_no: ps.acq_proposal.proposal_no,
              acq_mode_id: Number(ps.acq_proposal.acq_mode_id),
              acqu_mode: ps.acq_proposal.acqu_mode
                ? {
                    acq_mode_id: Number(ps.acq_proposal.acqu_mode.acq_mode_id),
                    aquisition_method: ps.acq_proposal.acqu_mode.aquisition_method,
                  }
                : null,
            }
          : acqMetaOverride ?? null

      const proj: FormBPlotScheduleProjection = {
        schedule_id: String(ps.schedule_id),
        proposal_id: ps.proposal_id,
        plot_no: ps.plot_no,
        plot_number: ps.plot_number ?? null,
        plot_ty: ps.plot_ty ?? null,
        bata_no: ps.bata_no ?? null,
        state_lgd: ps.state_lgd != null ? String(ps.state_lgd) : null,
        mouza_lgd: String(ps.mouza_lgd),
        jl_no: ps.jl_no ?? null,
        plot_id: ps.plot_id != null ? String(ps.plot_id) : null,
        total_ror_area: Number(ps.total_ror_area ?? 0),
        to_be_acquired_area: Number(ps.to_be_acquired_area ?? 0),
        total_poss_area: ps.total_poss_area != null ? Number(ps.total_poss_area) : null,
        mouza: ps.mouza
          ? {
              mouza_lgd: String(ps.mouza.mouza_lgd),
              mouza_en: ps.mouza.mouza_en,
              jl_no: ps.mouza.jl_no ?? null,
            }
          : null,
        acq_proposal: acqMeta,
      }

      plotSchedulesByKey[`schedule:${proj.schedule_id}`] = proj
      if (proj.plot_no) {
        plotSchedulesByKey[`plot_no:${proj.plot_no}`] = proj
      }
      if (proj.plot_id) {
        plotSchedulesByKey[`plot_id:${proj.plot_id}`] = proj
      }
    }

    for (const ps of proposal?.plot_schedule ?? []) {
      indexPlotSchedule(ps, proposalAcqMeta)
    }

    const scheduleIdSet = new Set<bigint>()
    const plotNoSet = new Set<string>()
    const plotIdSet = new Set<bigint>()

    for (const c of contribRows) {
      if (
        c.share_register?.schedule_id != null &&
        !plotSchedulesByKey[`schedule:${String(c.share_register.schedule_id)}`]
      ) {
        scheduleIdSet.add(BigInt(c.share_register.schedule_id))
      }
      if (
        c.share_register?.plot_id != null &&
        !plotSchedulesByKey[`plot_id:${String(c.share_register.plot_id)}`]
      ) {
        plotIdSet.add(BigInt(c.share_register.plot_id))
      }
      if (
        c.plot_id &&
        NUMERIC_ID_PATTERN.test(String(c.plot_id).trim()) &&
        !plotSchedulesByKey[`plot_id:${String(c.plot_id).trim()}`]
      ) {
        plotIdSet.add(BigInt(String(c.plot_id).trim()))
      }
    }

    for (const cl of claimRows) {
      for (const pl of cl.form_i_claim_plot ?? []) {
        if (
          pl.plot_schedule_id &&
          NUMERIC_ID_PATTERN.test(String(pl.plot_schedule_id).trim()) &&
          !plotSchedulesByKey[`schedule:${String(pl.plot_schedule_id).trim()}`]
        ) {
          scheduleIdSet.add(BigInt(String(pl.plot_schedule_id).trim()))
        }
        if (pl.plot_no && pl.plot_no.trim() && !plotSchedulesByKey[`plot_no:${pl.plot_no.trim()}`]) {
          plotNoSet.add(pl.plot_no.trim())
        }
        if (pl.plot_id != null && !plotSchedulesByKey[`plot_id:${String(pl.plot_id)}`]) {
          plotIdSet.add(BigInt(pl.plot_id))
        }
      }
    }

    const plotScheduleOr: any[] = []
    if (scheduleIdSet.size > 0) {
      plotScheduleOr.push({ schedule_id: { in: Array.from(scheduleIdSet) } })
    }
    if (plotNoSet.size > 0) {
      plotScheduleOr.push({ plot_no: { in: Array.from(plotNoSet) } })
    }
    if (plotIdSet.size > 0) {
      plotScheduleOr.push({ plot_id: { in: Array.from(plotIdSet) } })
    }

    if (plotScheduleOr.length > 0) {
      const extraSchedules =
        (await db.plot_schedule.findMany({
          where: { OR: plotScheduleOr },
          include: {
            mouza: true,
            acq_proposal: {
              include: { acqu_mode: true },
            },
          },
        })) ?? []
      for (const ps of extraSchedules) {
        indexPlotSchedule(ps)
      }
    }

    // 8. Batch-fetch claims.grievance by claimIds (and proposal related_id when applicable)
    const allClaimIds = Object.keys(claimsById)
    const grievanceOr: any[] = []
    if (allClaimIds.length > 0) {
      grievanceOr.push({ claim_id: { in: allClaimIds } })
    }
    if (proposal?.proposal_id) {
      grievanceOr.push({ related_id: proposal.proposal_id })
    }

    const grievanceRows =
      grievanceOr.length > 0
        ? (await db.grievance.findMany({
            where: { OR: grievanceOr },
          })) ?? []
        : []

    const grievances: FormBGrievanceProjection[] = grievanceRows.map((g: any) => ({
      id: g.id,
      grievance_code: g.grievance_code,
      claim_id: g.claim_id ?? null,
      capa_status: g.capa_status,
      resolution_type: g.resolution_type ?? null,
      resolution_note: g.resolution_note ?? null,
    }))

    const toProjectProjection = (p: any) =>
      p
        ? {
            proj_cd: p.projCd ?? p.proj_cd,
            proj_nm: p.projNm ?? p.proj_nm,
          }
        : null

    const proposalProjection: FormBProposalProjection | null = proposal
      ? {
          proposal_id: proposal.proposal_id,
          proposal_no: proposal.proposal_no,
          proposal_dt: proposal.proposal_dt ?? null,
          mine_cd: proposal.mine_cd,
          area_cd: proposal.area_cd,
          proj_cd: proposal.proj_cd,
          acq_mode_id: Number(proposal.acq_mode_id),
          purpose_justification: proposal.purpose_justification,
          pr_scheme_ref_no: proposal.pr_scheme_ref_no ?? null,
          cmd_admin_approval_ref: proposal.cmd_admin_approval_ref ?? null,
          tot_acq_area: proposal.tot_acq_area != null ? Number(proposal.tot_acq_area) : null,
          tot_aprv_area: proposal.tot_aprv_area != null ? Number(proposal.tot_aprv_area) : null,
          notification_dt: proposal.notification_dt ?? null,
          employment_proposed_count:
            proposal.employment_proposed_count != null
              ? Number(proposal.employment_proposed_count)
              : null,
          employment_system: proposal.employment_system ?? null,
          gazette_s4_ref: proposal.gazette_s4_ref ?? null,
          gazette_s7_ref: proposal.gazette_s7_ref ?? null,
          gazette_s9_ref: proposal.gazette_s9_ref ?? null,
          gazette_s11_ref: proposal.gazette_s11_ref ?? null,
          deed_reg_no: proposal.deed_reg_no ?? null,
          deed_reg_dt: proposal.deed_reg_dt ?? null,
          state_la_ref: proposal.state_la_ref ?? null,
          s19_notified_dt: proposal.s19_notified_dt ?? null,
          mutation_order_no: proposal.mutation_order_no ?? null,
          mutation_dt: proposal.mutation_dt ?? null,
          overall_status: proposal.overall_status,
          project: toProjectProjection(proposal.project),
          area: proposal.area
            ? {
                area_cd: proposal.area.area_cd,
                area_en: proposal.area.area_en,
              }
            : null,
          mine: proposal.mine
            ? {
                mine_cd: proposal.mine.mine_cd,
                mine_en: proposal.mine.mine_en,
              }
            : null,
          acqu_mode: proposal.acqu_mode
            ? {
                acq_mode_id: Number(proposal.acqu_mode.acq_mode_id),
                aquisition_method: proposal.acqu_mode.aquisition_method,
              }
            : null,
        }
      : null

    const possessionRecordProjection: FormBPossessionRecordProjection | null = record
      ? {
          possession_id: record.possession_id,
          proposal_id: record.proposal_id,
          claim_id: record.claim_id ?? null,
          status: record.status,
          client_ts: record.client_ts != null ? Number(record.client_ts) : null,
          taken_ts: record.taken_ts != null ? Number(record.taken_ts) : null,
          collector_signed_date: record.collector_signed_date ?? null,
          deed_reference: record.deed_reference ?? null,
          collector_memo_no: record.collector_memo_no ?? null,
        }
      : null

    return {
      application: app
        ? {
            application_id: app.application_id,
            application_code: app.application_code,
            proj_cd: app.proj_cd,
            pool_id: app.pool_id,
            nominee_name: app.nominee_name,
            state: app.state,
            form_v_data:
              app.form_v_data && typeof app.form_v_data === 'object' ? app.form_v_data : null,
            publication_data:
              app.publication_data && typeof app.publication_data === 'object'
                ? app.publication_data
                : null,
            publication_expires_ts:
              app.publication_expires_ts != null ? Number(app.publication_expires_ts) : null,
            entry_ts: app.entry_ts != null ? Number(app.entry_ts) : null,
            proposal_details:
              app.proposal_details && typeof app.proposal_details === 'object'
                ? app.proposal_details
                : null,
            project: toProjectProjection(app.project),
          }
        : null,
      pool: pool
        ? {
            pool_id: pool.pool_id,
            proj_cd: pool.proj_cd,
            nominee_name: pool.nominee_name,
            pooled_acreage: Number(pool.pooled_acreage ?? 0),
            threshold_met: Boolean(pool.threshold_met),
            owner_id: pool.owner_id ?? null,
            land_owner: pool.land_owner ? toFormBOwnerProjection(pool.land_owner) : null,
            project: toProjectProjection(pool.project),
            contributions: contribRows.map((c: any) => ({
              id: c.id,
              pool_id: c.pool_id,
              share_acres: Number(c.share_acres ?? 0),
              status: c.status,
              nomination_source: c.nomination_source,
              share_reg_id: c.share_reg_id,
              owner_id: c.owner_id ?? null,
              plot_id: c.plot_id ?? null,
              form_i_claim_id: c.form_i_claim_id ?? null,
              form_i_claim_plot_id: c.form_i_claim_plot_id ?? null,
              share_register: c.share_register
                ? {
                    share_reg_id: c.share_register.share_reg_id,
                    proposal_id: c.share_register.proposal_id,
                    schedule_id: String(c.share_register.schedule_id),
                    acq_mode_id: Number(c.share_register.acq_mode_id),
                    plot_id: String(c.share_register.plot_id),
                    khatian_id: c.share_register.khatian_id ?? null,
                    owner_id: c.share_register.owner_id ?? null,
                    claim_id: c.share_register.claim_id ?? null,
                  }
                : null,
            })),
          }
        : null,
      claimsById,
      ownersById,
      proposal: proposalProjection,
      plotSchedulesByKey,
      possessionRecord: possessionRecordProjection,
      grievances,
    }
  }

  async getFormCContext(lookupId: string): Promise<FormCBatchContext | null> {
    const cleanId = String(lookupId || '').trim()
    if (!cleanId) return null

    const projectInclude = {
      project_mines: {
        include: {
          mine: {
            include: { area: true },
          },
        },
        orderBy: { is_primary: 'desc' as const },
      },
    }

    let app: any = null
    let pool: any = null

    // 1. Lookup by employment.application (application_id, pool_id, application_code, job_serial_code, nominee_pan_hash)
    const appWhereOr: any[] = [
      { application_code: cleanId },
      { job_serial_code: cleanId },
      { nominee_pan_hash: cleanId },
    ]
    if (UUID_PATTERN.test(cleanId)) {
      appWhereOr.unshift({ application_id: cleanId }, { pool_id: cleanId })
    }

    app = await db.application.findFirst({
      where: { OR: appWhereOr },
      include: {
        project: { include: projectInclude },
        nominee_pool: {
          include: {
            land_owner: true,
            project: { include: projectInclude },
            nominee_pool_contribution: {
              include: { share_register: true },
            },
          },
        },
      },
    })
    if (app?.nominee_pool) {
      pool = app.nominee_pool
    }

    // 2. Fallback to employment.nominee_pool (pool_id, nominee_pan_hash, nominee_name)
    if (!app && !pool) {
      const poolWhereOr: any[] = [{ nominee_pan_hash: cleanId }, { nominee_name: cleanId }]
      if (UUID_PATTERN.test(cleanId)) {
        poolWhereOr.unshift({ pool_id: cleanId })
      }
      pool = await db.employment_nominee_pool.findFirst({
        where: { OR: poolWhereOr },
        include: {
          application: {
            include: {
              project: { include: projectInclude },
            },
          },
          land_owner: true,
          project: { include: projectInclude },
          nominee_pool_contribution: {
            include: { share_register: true },
          },
        },
      })
      if (pool?.application) {
        app = normalizePoolApplications(pool.application)[0] ?? null
      }
    }

    if (!app && !pool) {
      return null
    }

    const contribRows: any[] = pool?.nominee_pool_contribution ?? []
    const projCd = app?.proj_cd ?? pool?.proj_cd ?? null
    const rawProject = app?.project ?? pool?.project ?? null

    const claimIds = [
      ...new Set(
        contribRows
          .map((c: any) => c.form_i_claim_id ?? c.share_register?.claim_id)
          .filter((id: unknown): id is string => typeof id === 'string' && id.trim().length > 0)
      ),
    ]

    const proposalIdSet = new Set<string>()
    for (const c of contribRows) {
      const pid = c.share_register?.proposal_id
      if (typeof pid === 'string' && UUID_PATTERN.test(pid)) {
        proposalIdSet.add(pid)
      }
    }
    const detailsProposalId =
      app?.proposal_details && typeof app.proposal_details === 'object'
        ? (app.proposal_details as Record<string, any>).proposal_id
        : null
    if (typeof detailsProposalId === 'string' && UUID_PATTERN.test(detailsProposalId)) {
      proposalIdSet.add(detailsProposalId)
    }

    // 3. Batch 1: claims.form_i_claim, acquisition.acq_proposal (+ mine + area), master.project fallback
    const [claimRows, proposalRows, resolvedProjectRow] = await Promise.all([
      claimIds.length > 0
        ? db.form_i_claim.findMany({
            where: { id: { in: claimIds } },
            include: { form_i_claim_plot: true },
          })
        : Promise.resolve([]),
      proposalIdSet.size > 0
        ? db.acq_proposal.findMany({
            where: { proposal_id: { in: Array.from(proposalIdSet) } },
            include: { area: true, mine: true },
          })
        : projCd
        ? db.acq_proposal.findMany({
            where: { proj_cd: projCd, del_ts: null },
            include: { area: true, mine: true },
            take: 5,
            orderBy: { entry_ts: 'desc' },
          })
        : Promise.resolve([]),
      !rawProject && projCd
        ? db.project.findUnique({
            where: { projCd },
            include: projectInclude,
          })
        : Promise.resolve(rawProject),
    ])

    const claimsById: Record<string, FormCClaimProjection> = {}
    for (const cl of claimRows) {
      claimsById[cl.id] = {
        id: cl.id,
        claim_code: cl.claim_code,
        owner_id: cl.owner_id ?? null,
        claimant_name: cl.claimant_name ?? null,
        ownership_source: cl.ownership_source,
        nationality: cl.nationality ?? null,
        religion: cl.religion ?? null,
        caste_category: cl.caste_category ?? null,
        epic_no_enc: cl.epic_no_enc ?? null,
        present_address: cl.present_address ?? null,
        permanent_address: cl.permanent_address ?? null,
        form_i_claim_plot: (cl.form_i_claim_plot ?? []).map((p: any) => ({
          id: p.id,
          form_i_claim_id: p.form_i_claim_id,
          share_reg_id: p.share_reg_id ?? null,
          khatian_id: p.khatian_id ?? null,
          plot_id: p.plot_id != null ? String(p.plot_id) : null,
          plot_schedule_id: p.plot_schedule_id ?? null,
          plot_no: p.plot_no ?? null,
          khatian_no: p.khatian_no ?? null,
          khatian_type: p.khatian_type ?? null,
          own_share_acres: Number(p.own_share_acres ?? 0),
          total_ror_area: p.total_ror_area != null ? Number(p.total_ror_area) : null,
        })),
      }
    }

    // 4. Collect secondary owner IDs, plot schedule keys, and PAF filter keys
    const rawOwnerIds = [
      pool?.owner_id,
      app?.nominee_owner_id,
      ...claimRows.map((c: any) => c.owner_id),
      ...contribRows.map((c: any) => c.share_register?.owner_id),
      ...contribRows.map((c: any) => c.owner_id),
    ].filter((id: unknown): id is string => typeof id === 'string' && UUID_PATTERN.test(id))
    const uniqueOwnerIds = [...new Set(rawOwnerIds)]

    const scheduleIdSet = new Set<bigint>()
    const plotIdSet = new Set<bigint>()
    const plotNoSet = new Set<string>()

    for (const c of contribRows) {
      if (c.share_register?.schedule_id != null) {
        scheduleIdSet.add(BigInt(c.share_register.schedule_id))
      }
      if (c.share_register?.plot_id != null) {
        plotIdSet.add(BigInt(c.share_register.plot_id))
      }
      if (c.plot_id && NUMERIC_ID_PATTERN.test(String(c.plot_id).trim())) {
        plotIdSet.add(BigInt(String(c.plot_id).trim()))
      }
    }

    for (const cl of claimRows) {
      for (const pl of cl.form_i_claim_plot ?? []) {
        if (pl.plot_schedule_id && NUMERIC_ID_PATTERN.test(String(pl.plot_schedule_id).trim())) {
          scheduleIdSet.add(BigInt(String(pl.plot_schedule_id).trim()))
        }
        if (pl.plot_no && pl.plot_no.trim()) {
          plotNoSet.add(pl.plot_no.trim())
        }
        if (pl.plot_id != null) {
          plotIdSet.add(BigInt(pl.plot_id))
        }
      }
    }

    const plotScheduleOr: any[] = []
    if (scheduleIdSet.size > 0) {
      plotScheduleOr.push({ schedule_id: { in: Array.from(scheduleIdSet) } })
    }
    if (plotNoSet.size > 0) {
      plotScheduleOr.push({ plot_no: { in: Array.from(plotNoSet) } })
    }
    if (plotIdSet.size > 0) {
      plotScheduleOr.push({ plot_id: { in: Array.from(plotIdSet) } })
    }

    const pafOr: any[] = []
    if (uniqueOwnerIds.length > 0 && projCd) {
      pafOr.push({ owner_id: { in: uniqueOwnerIds }, proj_cd: projCd })
    } else if (uniqueOwnerIds.length > 0) {
      pafOr.push({ owner_id: { in: uniqueOwnerIds } })
    }
    const nomineePanHash = app?.nominee_pan_hash ?? pool?.nominee_pan_hash ?? null
    if (typeof nomineePanHash === 'string' && nomineePanHash.trim() && projCd) {
      pafOr.push({ pan_hash: nomineePanHash.trim(), proj_cd: projCd })
    }

    // 5. Batch 2: master.land_owner, acquisition.plot_schedule (+ mouza + acq_proposal), paf.paf_family (+ paf_family_member)
    const [ownerRows, scheduleRows, pafFamilyRow] = await Promise.all([
      uniqueOwnerIds.length > 0
        ? db.land_owner.findMany({
            where: { owner_id: { in: uniqueOwnerIds } },
          })
        : Promise.resolve([]),
      plotScheduleOr.length > 0
        ? db.plot_schedule.findMany({
            where: { OR: plotScheduleOr },
            include: {
              mouza: true,
              acq_proposal: {
                include: { area: true, mine: true },
              },
            },
          })
        : Promise.resolve([]),
      pafOr.length > 0
        ? db.paf_family.findFirst({
            where: {
              superseded_by: null,
              OR: pafOr,
            },
            include: {
              paf_family_member: true,
            },
            orderBy: { entry_ts: 'desc' },
          })
        : Promise.resolve(null),
    ])

    const toFormCOwnerProjection = (o: any): FormCLandOwnerProjection => ({
      owner_id: o.owner_id,
      full_name: o.full_name,
      owner_type: o.owner_type,
      nationality: o.nationality ?? null,
      religion: o.religion ?? null,
      caste_category: o.caste_category ?? null,
      present_address: o.present_address ?? null,
      permanent_address: o.permanent_address ?? null,
      pan_last4: o.pan_last4 ?? null,
    })

    const ownersById: Record<string, FormCLandOwnerProjection> = {}
    if (pool?.land_owner) {
      ownersById[pool.land_owner.owner_id] = toFormCOwnerProjection(pool.land_owner)
    }
    for (const o of ownerRows) {
      ownersById[o.owner_id] = toFormCOwnerProjection(o)
    }

    const proposalsById: Record<string, FormCProposalProjection> = {}
    const registerProposal = (pr: any) => {
      if (!pr?.proposal_id || proposalsById[pr.proposal_id]) return
      proposalsById[pr.proposal_id] = {
        proposal_id: pr.proposal_id,
        proposal_no: pr.proposal_no,
        mine_cd: pr.mine_cd,
        area_cd: pr.area_cd,
        proj_cd: pr.proj_cd,
        area: pr.area
          ? {
              area_cd: pr.area.area_cd,
              area_en: pr.area.area_en,
            }
          : null,
        mine: pr.mine
          ? {
              mine_cd: pr.mine.mine_cd,
              mine_en: pr.mine.mine_en,
            }
          : null,
      }
    }
    for (const pr of proposalRows) {
      registerProposal(pr)
    }

    const plotSchedulesById: Record<string, FormCPlotScheduleProjection> = {}
    for (const ps of scheduleRows) {
      if (ps.acq_proposal) {
        registerProposal(ps.acq_proposal)
      }
      const sid = String(ps.schedule_id)
      plotSchedulesById[sid] = {
        schedule_id: sid,
        proposal_id: ps.proposal_id,
        plot_no: ps.plot_no,
        plot_number: ps.plot_number ?? null,
        plot_ty: ps.plot_ty ?? null,
        state_lgd: ps.state_lgd != null ? String(ps.state_lgd) : null,
        mouza_lgd: String(ps.mouza_lgd),
        jl_no: ps.jl_no ?? null,
        plot_id: ps.plot_id != null ? String(ps.plot_id) : null,
        total_ror_area: Number(ps.total_ror_area ?? 0),
        to_be_acquired_area: Number(ps.to_be_acquired_area ?? 0),
        mouza: ps.mouza
          ? {
              mouza_lgd: String(ps.mouza.mouza_lgd),
              mouza_en: ps.mouza.mouza_en,
              jl_no: ps.mouza.jl_no ?? null,
            }
          : null,
      }
    }

    const toJsonRecord = (val: unknown): Record<string, any> | null => {
      if (val && typeof val === 'object' && !Array.isArray(val)) {
        return val as Record<string, any>
      }
      if (typeof val === 'string' && val.trim().startsWith('{')) {
        return JSON.parse(val) as Record<string, any>
      }
      return null
    }

    const projectProjection: FormCProjectProjection | null = resolvedProjectRow
      ? {
          proj_cd: resolvedProjectRow.projCd ?? resolvedProjectRow.proj_cd,
          proj_nm: resolvedProjectRow.projNm ?? resolvedProjectRow.proj_nm,
          mines: (resolvedProjectRow.project_mines ?? [])
            .filter((pm: any) => pm?.mine)
            .map((pm: any) => ({
              mine_cd: pm.mine.mine_cd,
              mine_en: pm.mine.mine_en,
              is_primary: pm.is_primary ?? null,
              area_cd: pm.mine.area?.area_cd ?? pm.mine.area_cd ?? null,
              area_en: pm.mine.area?.area_en ?? null,
            })),
        }
      : null

    const pafFamilyProjection: FormCPafFamilyProjection | null = pafFamilyRow
      ? {
          paf_id: pafFamilyRow.paf_id,
          proposal_id: pafFamilyRow.proposal_id,
          proj_cd: pafFamilyRow.proj_cd,
          owner_id: pafFamilyRow.owner_id ?? null,
          family_head_name: pafFamilyRow.family_head_name,
          pan_last4: pafFamilyRow.pan_last4,
          aadhaar_last4: pafFamilyRow.aadhaar_last4 ?? null,
          category: pafFamilyRow.category,
          sc_st_obc: pafFamilyRow.sc_st_obc ?? null,
          has_disabled_member: pafFamilyRow.has_disabled_member ?? null,
          socioeconomic: toJsonRecord(pafFamilyRow.socioeconomic),
          paf_family_member: (pafFamilyRow.paf_family_member ?? []).map((m: any) => ({
            member_id: m.member_id,
            member_name: m.member_name,
            relation: m.relation,
            age: m.age != null ? Number(m.age) : null,
            gender: m.gender ?? null,
            aadhaar_last4: m.aadhaar_last4 ?? null,
            pan_last4: m.pan_last4 ?? null,
            is_dependent: m.is_dependent ?? null,
            owner_id: m.owner_id ?? null,
          })),
        }
      : null

    return {
      application: app
        ? {
            application_id: app.application_id,
            application_code: app.application_code,
            proj_cd: app.proj_cd,
            pool_id: app.pool_id,
            job_serial_no: app.job_serial_no != null ? Number(app.job_serial_no) : null,
            job_serial_code: app.job_serial_code ?? null,
            nominee_name: app.nominee_name,
            nominee_gender: app.nominee_gender,
            nominee_category: app.nominee_category ?? null,
            nominee_dob: app.nominee_dob ?? null,
            nominee_education: app.nominee_education ?? null,
            nominee_address: app.nominee_address ?? null,
            nominee_phone: app.nominee_phone ?? null,
            nominee_pan_hash: app.nominee_pan_hash,
            nominee_owner_id: app.nominee_owner_id ?? null,
            state: app.state,
            form_v_data: toJsonRecord(app.form_v_data),
            form_vi_data: toJsonRecord(app.form_vi_data),
            form_c_data: toJsonRecord(app.form_c_data),
            screening_data: toJsonRecord(app.screening_data),
            proposal_details: toJsonRecord(app.proposal_details),
            entry_ts: app.entry_ts != null ? Number(app.entry_ts) : null,
          }
        : null,
      pool: pool
        ? {
            pool_id: pool.pool_id,
            proj_cd: pool.proj_cd,
            owner_id: pool.owner_id ?? null,
            nominee_name: pool.nominee_name,
            nominee_pan_hash: pool.nominee_pan_hash,
            nominee_pan_last4: pool.nominee_pan_last4 ?? null,
            pooled_acreage: Number(pool.pooled_acreage ?? 0),
            relationship_with_landloser: pool.relationship_with_landloser ?? null,
            status: pool.status,
            land_owner: pool.land_owner ? toFormCOwnerProjection(pool.land_owner) : null,
            contributions: contribRows.map((c: any) => ({
              id: c.id,
              pool_id: c.pool_id,
              share_acres: Number(c.share_acres ?? 0),
              status: c.status,
              nomination_source: c.nomination_source,
              share_reg_id: c.share_reg_id,
              owner_id: c.owner_id ?? null,
              plot_id: c.plot_id ?? null,
              form_i_claim_id: c.form_i_claim_id ?? null,
              form_i_claim_plot_id: c.form_i_claim_plot_id ?? null,
              share_register: c.share_register
                ? {
                    share_reg_id: c.share_register.share_reg_id,
                    proposal_id: c.share_register.proposal_id,
                    schedule_id: String(c.share_register.schedule_id),
                    acq_mode_id: Number(c.share_register.acq_mode_id),
                    plot_id: String(c.share_register.plot_id),
                    khatian_id: c.share_register.khatian_id ?? null,
                    owner_id: c.share_register.owner_id ?? null,
                    claim_id: c.share_register.claim_id ?? null,
                  }
                : null,
            })),
          }
        : null,
      project: projectProjection,
      claimsById,
      ownersById,
      plotSchedulesById,
      proposalsById,
      pafFamily: pafFamilyProjection,
    }
  }

  async getFormDContext(lookupId: string): Promise<FormDBatchContext | null> {
    const cleanId = String(lookupId || '').trim()
    if (!cleanId) return null

    const isUuid = isValidUuid(cleanId)
    const proposalInclude = {
      project: true,
      area: true,
      mine: true,
      plot_schedule: {
        include: { mouza: true },
        orderBy: { schedule_id: 'asc' as const },
      },
    }
    const orderInclude = {
      order_line: {
        include: {
          share_register: {
            include: { khatian_share: true },
          },
        },
      },
      form_d_ledger: {
        orderBy: { paid_at: 'desc' as const },
        take: 1,
      },
      acq_proposal: {
        include: proposalInclude,
      },
    }

    let ledger: any = null
    let order: any = null
    let payroll: any = null
    let claim: any = null
    let proposal: any = null

    // 1. Anchor lookup: disbursement.form_d_ledger
    const ledgerWhereOr: any[] = [
      { id: cleanId },
      { idempotency_key: cleanId },
      { rtgs_utr_reference: cleanId },
    ]
    if (isUuid) {
      ledgerWhereOr.push({ order_id: cleanId })
    }
    ledger = await db.form_d_ledger.findFirst({
      where: { OR: ledgerWhereOr },
      include: {
        order: {
          include: {
            order_line: {
              include: {
                share_register: {
                  include: { khatian_share: true },
                },
              },
            },
            acq_proposal: {
              include: proposalInclude,
            },
          },
        },
      },
      orderBy: { paid_at: 'desc' },
    })
    if (ledger?.order) {
      order = ledger.order
      if (order.acq_proposal) {
        proposal = order.acq_proposal
      }
    }

    // 2. Anchor fallback: disbursement.order
    if (!order) {
      const orderWhereOr: any[] = [{ order_no: cleanId }, { rtgs_urn: cleanId }]
      if (isUuid) {
        orderWhereOr.unshift({ order_id: cleanId })
      }
      order = await db.order.findFirst({
        where: { OR: orderWhereOr },
        include: orderInclude,
      })
      if (order?.form_d_ledger?.[0] && !ledger) {
        ledger = order.form_d_ledger[0]
      }
      if (order?.acq_proposal && !proposal) {
        proposal = order.acq_proposal
      }
    }

    // 3. Anchor fallback: payroll.compensation_payroll
    if (!ledger && !order) {
      const payrollWhereOr: any[] = [
        { id: cleanId },
        { award_no: cleanId },
        { payroll_code: cleanId },
      ]
      if (isUuid) {
        payrollWhereOr.push({ proposal_id: cleanId })
      }
      payroll = await db.compensation_payroll.findFirst({
        where: { OR: payrollWhereOr },
        include: {
          compensation_payroll_line: true,
          acq_proposal: {
            include: proposalInclude,
          },
        },
      })
      if (payroll?.acq_proposal && !proposal) {
        proposal = payroll.acq_proposal
      }
    }

    // 4. Anchor fallback: claims.form_i_claim
    if (!ledger && !order && !payroll) {
      claim = await db.form_i_claim.findFirst({
        where: { OR: [{ id: cleanId }, { claim_code: cleanId }] },
        include: { form_i_claim_plot: true },
      })
    }

    // 5. Anchor fallback: acquisition.acq_proposal
    if (!ledger && !order && !payroll && !claim && !proposal) {
      const proposalWhereOr: any[] = [{ proposal_no: cleanId }]
      if (isUuid) {
        proposalWhereOr.unshift({ proposal_id: cleanId })
      }
      proposal = await db.acq_proposal.findFirst({
        where: { OR: proposalWhereOr },
        include: {
          ...proposalInclude,
          order: {
            include: {
              order_line: {
                include: {
                  share_register: {
                    include: { khatian_share: true },
                  },
                },
              },
              form_d_ledger: {
                orderBy: { paid_at: 'desc' },
                take: 1,
              },
            },
            orderBy: { entry_ts: 'desc' },
            take: 1,
          },
          compensation_payroll: {
            include: { compensation_payroll_line: true },
            orderBy: { entry_ts: 'desc' },
            take: 1,
          },
        },
      })
      if (proposal?.order?.[0]) {
        order = proposal.order[0]
        if (order.form_d_ledger?.[0] && !ledger) {
          ledger = order.form_d_ledger[0]
        }
      }
      if (proposal?.compensation_payroll?.[0] && !payroll) {
        payroll = proposal.compensation_payroll[0]
      }
    }

    if (!ledger && !order && !payroll && !claim && !proposal) {
      return null
    }

    // 6. Batch 1: hydrate missing proposal, linked order/payroll, and rnr.payroll IDs
    const resolvedProposalId: string | null =
      proposal?.proposal_id ??
      order?.proposal_id ??
      ledger?.proposal_id ??
      payroll?.proposal_id ??
      claim?.proposal_id ??
      null

    const orderLandPayrollIds: string[] = Array.from(
      new Set<string>(
        ((order?.order_line ?? []) as any[])
          .filter(
            (l) =>
              !FORM_D_CONFIG.rnrSourceModules.includes(String(l.source_module || '')) &&
              typeof l.payroll_id === 'string' &&
              l.payroll_id.trim().length > 0
          )
          .map((l) => String(l.payroll_id).trim())
      )
    )

    const [hydratedProposal, hydratedOrder, hydratedPayroll, rnrPayrollRows] = await Promise.all([
      !proposal && isValidUuid(resolvedProposalId)
        ? db.acq_proposal.findUnique({
            where: { proposal_id: resolvedProposalId },
            include: proposalInclude,
          })
        : Promise.resolve(proposal),
      !order && isValidUuid(ledger?.order_id)
        ? db.order.findUnique({
            where: { order_id: ledger.order_id },
            include: orderInclude,
          })
        : !order && payroll?.id
        ? db.order.findFirst({
            where: {
              order_line: { some: { payroll_id: payroll.id } },
            },
            include: orderInclude,
            orderBy: { entry_ts: 'desc' },
          })
        : Promise.resolve(order),
      !payroll && orderLandPayrollIds.length > 0
        ? db.compensation_payroll.findFirst({
            where: { id: { in: orderLandPayrollIds } },
            include: { compensation_payroll_line: true },
          })
        : !payroll && isValidUuid(resolvedProposalId) && !order && !ledger
        ? db.compensation_payroll.findFirst({
            where: { proposal_id: resolvedProposalId },
            include: { compensation_payroll_line: true },
            orderBy: { entry_ts: 'desc' },
          })
        : Promise.resolve(payroll),
      isValidUuid(resolvedProposalId)
        ? db.payroll.findMany({
            where: { proposal_id: resolvedProposalId },
            select: { id: true },
          })
        : Promise.resolve([]),
    ])

    proposal = hydratedProposal ?? proposal
    order = hydratedOrder ?? order
    payroll = hydratedPayroll ?? payroll
    if (!ledger && order?.form_d_ledger?.[0]) {
      ledger = order.form_d_ledger[0]
    }

    // 7. Batch 2: claims, missing share_registers, and rnr.payroll_line
    const orderLines: any[] = order?.order_line ?? []
    const payrollLines: any[] = payroll?.compensation_payroll_line ?? []

    const claimIdSet = new Set<string>()
    if (claim?.id) claimIdSet.add(claim.id)
    for (const ol of orderLines) {
      if (typeof ol.claim_id === 'string' && ol.claim_id.trim()) {
        claimIdSet.add(ol.claim_id.trim())
      }
      if (typeof ol.share_register?.claim_id === 'string' && ol.share_register.claim_id.trim()) {
        claimIdSet.add(ol.share_register.claim_id.trim())
      }
    }
    for (const pl of payrollLines) {
      if (typeof pl.claim_id === 'string' && pl.claim_id.trim()) {
        claimIdSet.add(pl.claim_id.trim())
      }
    }
    const missingClaimIds = Array.from(claimIdSet).filter((id) => !claim || claim.id !== id)

    const existingShareRegIds = new Set<string>(
      orderLines
        .map((ol) => ol.share_register?.share_reg_id)
        .filter((id): id is string => typeof id === 'string' && id.trim().length > 0)
    )
    const missingShareRegIds = [
      ...new Set(
        payrollLines
          .map((pl) => pl.share_reg_id)
          .filter(
            (id): id is string =>
              typeof id === 'string' && id.trim().length > 0 && !existingShareRegIds.has(id)
          )
      ),
    ]

    const rnrPayrollIdSet = new Set<string>(
      (rnrPayrollRows ?? []).map((r: any) => String(r.id)).filter(Boolean)
    )
    const rnrOrderLineIds: string[] = []
    const pafIds: string[] = []
    for (const ol of orderLines) {
      const isRnrLine = FORM_D_CONFIG.rnrSourceModules.includes(String(ol.source_module || ''))
      if (isRnrLine && typeof ol.payroll_id === 'string' && ol.payroll_id.trim()) {
        rnrPayrollIdSet.add(ol.payroll_id.trim())
      }
      if (isRnrLine && typeof ol.payroll_line_id === 'string' && ol.payroll_line_id.trim()) {
        rnrOrderLineIds.push(ol.payroll_line_id.trim())
      }
      if (typeof ol.paf_id === 'string' && ol.paf_id.trim()) {
        pafIds.push(ol.paf_id.trim())
      }
    }

    const anchorOwnerIds = [
      ...new Set(
        [
          order?.owner_id,
          claim?.owner_id,
          ...orderLines.map((ol) => ol.share_register?.owner_id),
          ...orderLines.map((ol) => ol.share_register?.khatian_share?.owner_id),
          ...payrollLines.map((pl) => pl.owner_id),
        ].filter(isValidUuid)
      ),
    ]
    const anchorPanHashes = [
      ...new Set(
        [
          order?.payee_pan_hash,
          ledger?.payee_pan_hash,
          ...payrollLines.map((pl) => pl.payee_pan_hash),
        ].filter((h): h is string => typeof h === 'string' && h.trim().length > 0)
      ),
    ]

    const rnrPayrollIds = Array.from(rnrPayrollIdSet)
    const uniqueRnrLineIds = [...new Set(rnrOrderLineIds)]
    const uniquePafIds = [...new Set(pafIds)]

    let rnrLineWhere: any = null
    const payeeScopeOr: any[] = []
    if (anchorOwnerIds.length > 0) {
      payeeScopeOr.push({ owner_id: { in: anchorOwnerIds } })
    }
    if (anchorPanHashes.length > 0) {
      payeeScopeOr.push({ payee_pan_hash: { in: anchorPanHashes } })
    }
    if (uniquePafIds.length > 0) {
      payeeScopeOr.push({ paf_id: { in: uniquePafIds } })
    }
    if (uniqueRnrLineIds.length > 0) {
      payeeScopeOr.push({ id: { in: uniqueRnrLineIds } })
    }

    if (uniqueRnrLineIds.length > 0 || uniquePafIds.length > 0) {
      const orClauses: any[] = []
      if (uniqueRnrLineIds.length > 0) orClauses.push({ id: { in: uniqueRnrLineIds } })
      if (uniquePafIds.length > 0) orClauses.push({ paf_id: { in: uniquePafIds } })
      if (rnrPayrollIds.length > 0 && payeeScopeOr.length > 0) {
        orClauses.push({
          payroll_id: { in: rnrPayrollIds },
          OR: payeeScopeOr,
        })
      }
      rnrLineWhere = { OR: orClauses }
    } else if (rnrPayrollIds.length > 0) {
      const isSinglePayeeAnchor = Boolean(order || ledger || claim) && payeeScopeOr.length > 0
      rnrLineWhere = isSinglePayeeAnchor
        ? { payroll_id: { in: rnrPayrollIds }, OR: payeeScopeOr }
        : { payroll_id: { in: rnrPayrollIds } }
    } else if (payeeScopeOr.length > 0) {
      rnrLineWhere = { OR: payeeScopeOr }
    }

    const [extraClaimRows, extraShareRegRows, rnrLineRows] = await Promise.all([
      missingClaimIds.length > 0
        ? db.form_i_claim.findMany({
            where: { id: { in: missingClaimIds } },
            include: { form_i_claim_plot: true },
          })
        : Promise.resolve([]),
      missingShareRegIds.length > 0
        ? db.share_register.findMany({
            where: { share_reg_id: { in: missingShareRegIds } },
            include: { khatian_share: true },
          })
        : Promise.resolve([]),
      rnrLineWhere
        ? db.payroll_line.findMany({
            where: rnrLineWhere,
            orderBy: { entry_ts: 'asc' },
          })
        : Promise.resolve([]),
    ])

    const allClaimRows: any[] = [...(claim ? [claim] : []), ...(extraClaimRows ?? [])]
    const claimsById: Record<string, FormDClaimProjection> = {}
    for (const cl of allClaimRows) {
      if (!cl?.id || claimsById[cl.id]) continue
      claimsById[cl.id] = {
        id: cl.id,
        claim_code: cl.claim_code,
        proposal_id: cl.proposal_id ?? null,
        owner_id: cl.owner_id ?? null,
        claimant_name: cl.claimant_name ?? null,
        bank_name: cl.bank_name ?? null,
        bank_branch: cl.bank_branch ?? null,
        bank_account_number: cl.bank_account_number ?? null,
        bank_ifsc: cl.bank_ifsc ?? null,
        own_share_acres: Number(cl.own_share_acres ?? 0),
        form_i_claim_plot: (cl.form_i_claim_plot ?? []).map((p: any) => ({
          id: p.id,
          form_i_claim_id: p.form_i_claim_id,
          share_reg_id: p.share_reg_id ?? null,
          khatian_id: p.khatian_id ?? null,
          plot_id: p.plot_id != null ? String(p.plot_id) : null,
          plot_schedule_id: p.plot_schedule_id ?? null,
          plot_no: p.plot_no ?? null,
          khatian_no: p.khatian_no ?? null,
          khatian_type: p.khatian_type ?? null,
          own_share_acres: Number(p.own_share_acres ?? 0),
          total_ror_area: p.total_ror_area != null ? Number(p.total_ror_area) : null,
        })),
      }
    }

    const toShareRegProjection = (sr: any): FormDShareRegisterProjection => ({
      share_reg_id: sr.share_reg_id,
      proposal_id: sr.proposal_id,
      schedule_id: String(sr.schedule_id),
      acq_mode_id: Number(sr.acq_mode_id),
      plot_id: String(sr.plot_id),
      khatian_id: sr.khatian_id ?? null,
      owner_id: sr.owner_id ?? null,
      claim_id: sr.claim_id ?? null,
      share_id: sr.share_id ?? null,
      pan_hash: sr.pan_hash ?? null,
      khatian_share: sr.khatian_share
        ? {
            share_id: sr.khatian_share.share_id,
            owner_id: sr.khatian_share.owner_id,
            share_acres: Number(sr.khatian_share.share_acres ?? 0),
          }
        : null,
    })

    const shareRegistersById: Record<string, FormDShareRegisterProjection> = {}
    for (const ol of orderLines) {
      if (ol.share_register?.share_reg_id) {
        shareRegistersById[ol.share_register.share_reg_id] = toShareRegProjection(ol.share_register)
      }
    }
    for (const sr of extraShareRegRows ?? []) {
      if (sr?.share_reg_id) {
        shareRegistersById[sr.share_reg_id] = toShareRegProjection(sr)
      }
    }

    // 8. Batch 3: land_owner, plot_schedule (+ mouza), and extra mouza rows
    const allOwnerIds = [
      ...new Set(
        [
          ...anchorOwnerIds,
          ...allClaimRows.map((c) => c.owner_id),
          ...Object.values(shareRegistersById).map((sr) => sr.owner_id),
          ...Object.values(shareRegistersById).map((sr) => sr.khatian_share?.owner_id),
          ...(rnrLineRows ?? []).map((r: any) => r.owner_id),
        ].filter(isValidUuid)
      ),
    ]

    const plotSchedulesByKey: Record<string, FormDPlotScheduleProjection> = {}
    const mouzasByLgd: Record<string, FormDMouzaProjection> = {}

    const indexPlotScheduleD = (ps: any) => {
      const mouzaProj: FormDMouzaProjection | null = ps.mouza
        ? {
            mouza_lgd: String(ps.mouza.mouza_lgd),
            mouza_en: ps.mouza.mouza_en,
            jl_no: ps.mouza.jl_no ?? null,
          }
        : null
      if (mouzaProj) {
        mouzasByLgd[mouzaProj.mouza_lgd] = mouzaProj
      }
      const proj: FormDPlotScheduleProjection = {
        schedule_id: String(ps.schedule_id),
        proposal_id: ps.proposal_id,
        plot_id: ps.plot_id != null ? String(ps.plot_id) : null,
        plot_no: ps.plot_no,
        plot_number: ps.plot_number ?? null,
        plot_ty: ps.plot_ty ?? null,
        state_lgd: ps.state_lgd != null ? String(ps.state_lgd) : null,
        mouza_lgd: String(ps.mouza_lgd),
        jl_no: ps.jl_no ?? null,
        total_ror_area: Number(ps.total_ror_area ?? 0),
        to_be_acquired_area: Number(ps.to_be_acquired_area ?? 0),
        total_poss_area: ps.total_poss_area != null ? Number(ps.total_poss_area) : null,
        mouza: mouzaProj,
      }
      plotSchedulesByKey[`schedule:${proj.schedule_id}`] = proj
      if (proj.plot_id) {
        plotSchedulesByKey[`plot_id:${proj.plot_id}`] = proj
      }
      if (proj.plot_no) {
        plotSchedulesByKey[`plot_no:${proj.plot_no}`] = proj
      }
    }

    for (const ps of proposal?.plot_schedule ?? []) {
      indexPlotScheduleD(ps)
    }

    const scheduleIdSet = new Set<bigint>()
    const plotIdSet = new Set<bigint>()
    const plotNoSet = new Set<string>()
    const mouzaLgdSet = new Set<bigint>()

    if (ledger?.plot_id != null && !plotSchedulesByKey[`plot_id:${String(ledger.plot_id)}`]) {
      plotIdSet.add(BigInt(ledger.plot_id))
    }

    for (const sr of Object.values(shareRegistersById)) {
      if (sr.schedule_id && !plotSchedulesByKey[`schedule:${sr.schedule_id}`]) {
        if (NUMERIC_ID_PATTERN.test(sr.schedule_id)) {
          scheduleIdSet.add(BigInt(sr.schedule_id))
        }
      }
      if (sr.plot_id && !plotSchedulesByKey[`plot_id:${sr.plot_id}`]) {
        if (NUMERIC_ID_PATTERN.test(sr.plot_id)) {
          plotIdSet.add(BigInt(sr.plot_id))
        }
      }
    }

    for (const pl of payrollLines) {
      if (pl.plot_no && !plotSchedulesByKey[`plot_no:${String(pl.plot_no).trim()}`]) {
        plotNoSet.add(String(pl.plot_no).trim())
      }
      if (pl.mouza_lgd != null && !mouzasByLgd[String(pl.mouza_lgd)]) {
        mouzaLgdSet.add(BigInt(pl.mouza_lgd))
      }
    }

    for (const rl of rnrLineRows ?? []) {
      if (rl.plot_no && !plotSchedulesByKey[`plot_no:${String(rl.plot_no).trim()}`]) {
        plotNoSet.add(String(rl.plot_no).trim())
      }
    }

    for (const cl of allClaimRows) {
      for (const cp of cl.form_i_claim_plot ?? []) {
        if (
          cp.plot_schedule_id &&
          NUMERIC_ID_PATTERN.test(String(cp.plot_schedule_id).trim()) &&
          !plotSchedulesByKey[`schedule:${String(cp.plot_schedule_id).trim()}`]
        ) {
          scheduleIdSet.add(BigInt(String(cp.plot_schedule_id).trim()))
        }
        if (cp.plot_id != null && !plotSchedulesByKey[`plot_id:${String(cp.plot_id)}`]) {
          plotIdSet.add(BigInt(cp.plot_id))
        }
        if (cp.plot_no && !plotSchedulesByKey[`plot_no:${String(cp.plot_no).trim()}`]) {
          plotNoSet.add(String(cp.plot_no).trim())
        }
      }
    }

    const plotScheduleOr: any[] = []
    if (scheduleIdSet.size > 0) {
      plotScheduleOr.push({ schedule_id: { in: Array.from(scheduleIdSet) } })
    }
    if (plotIdSet.size > 0) {
      plotScheduleOr.push({ plot_id: { in: Array.from(plotIdSet) } })
    }
    if (plotNoSet.size > 0) {
      plotScheduleOr.push({ plot_no: { in: Array.from(plotNoSet) } })
    }

    const [ownerRows, extraSchedules, extraMouzas] = await Promise.all([
      allOwnerIds.length > 0
        ? db.land_owner.findMany({
            where: { owner_id: { in: allOwnerIds } },
          })
        : Promise.resolve([]),
      plotScheduleOr.length > 0
        ? db.plot_schedule.findMany({
            where: isValidUuid(resolvedProposalId)
              ? { proposal_id: resolvedProposalId, OR: plotScheduleOr }
              : { OR: plotScheduleOr },
            include: { mouza: true },
          })
        : Promise.resolve([]),
      mouzaLgdSet.size > 0
        ? db.mouza.findMany({
            where: { mouza_lgd: { in: Array.from(mouzaLgdSet) } },
          })
        : Promise.resolve([]),
    ])

    for (const ps of extraSchedules ?? []) {
      indexPlotScheduleD(ps)
    }
    for (const m of extraMouzas ?? []) {
      const lgd = String(m.mouza_lgd)
      mouzasByLgd[lgd] = {
        mouza_lgd: lgd,
        mouza_en: m.mouza_en,
        jl_no: m.jl_no ?? null,
      }
    }

    const ownersById: Record<string, FormDLandOwnerProjection> = {}
    for (const o of ownerRows ?? []) {
      ownersById[o.owner_id] = {
        owner_id: o.owner_id,
        full_name: o.full_name,
        owner_type: o.owner_type,
        pan_last4: o.pan_last4 ?? null,
      }
    }

    const ledgerProjection: FormDLedgerProjection | null = ledger
      ? {
          id: ledger.id,
          order_id: ledger.order_id ?? null,
          proposal_id: ledger.proposal_id,
          plot_id: ledger.plot_id != null ? String(ledger.plot_id) : null,
          payee_type: ledger.payee_type,
          payee_pan_hash: ledger.payee_pan_hash ?? null,
          payee_dept_code: ledger.payee_dept_code ?? null,
          payee_name: ledger.payee_name ?? null,
          amount_land: Number(ledger.amount_land ?? 0),
          amount_rnr: Number(ledger.amount_rnr ?? 0),
          rtgs_utr_reference: ledger.rtgs_utr_reference ?? null,
          row_hash: ledger.row_hash ?? null,
          idempotency_key: ledger.idempotency_key ?? null,
          paid_at: ledger.paid_at ?? null,
          state: ledger.state,
        }
      : null

    const normalizeEncBytes = (val: unknown): string | null => {
      if (val == null) return null
      if (typeof val === 'string') return val
      if (Buffer.isBuffer(val) || val instanceof Uint8Array) {
        return Buffer.from(val).toString('utf8')
      }
      return String(val)
    }

    const orderProjection: FormDOrderProjection | null = order
      ? {
          order_id: order.order_id,
          order_no: order.order_no ?? null,
          proposal_id: order.proposal_id,
          order_type: order.order_type,
          payee_type: order.payee_type,
          owner_id: order.owner_id ?? null,
          payee_pan_hash: order.payee_pan_hash ?? null,
          payee_pan_last4: order.payee_pan_last4 ?? null,
          bank_details_enc: normalizeEncBytes(order.bank_details_enc),
          total_amount: Number(order.total_amount ?? 0),
          amount_land: Number(order.amount_land ?? 0),
          amount_rnr: Number(order.amount_rnr ?? 0),
          status: order.status,
          rtgs_urn: order.rtgs_urn ?? null,
          executed_ts: order.executed_ts != null ? Number(order.executed_ts) : null,
          order_line: orderLines.map((ol: any) => ({
            line_id: ol.line_id,
            order_id: ol.order_id,
            source_module: ol.source_module,
            payroll_id: ol.payroll_id,
            payroll_line_id: ol.payroll_line_id,
            share_reg_id: ol.share_reg_id ?? null,
            claim_id: ol.claim_id ?? null,
            paf_id: ol.paf_id ?? null,
            covers_land: Boolean(ol.covers_land),
            plots: ol.plots ?? null,
            amount: Number(ol.amount ?? 0),
            ledger_entry_id: ol.ledger_entry_id ?? null,
            monetary_in_lieu: Boolean(ol.monetary_in_lieu),
            status: ol.status,
            share_register: ol.share_register ? toShareRegProjection(ol.share_register) : null,
          })),
        }
      : null

    const payrollProjection: FormDPayrollProjection | null = payroll
      ? {
          id: payroll.id,
          proj_cd: payroll.proj_cd,
          payroll_code: payroll.payroll_code,
          award_no: payroll.award_no ?? null,
          proposal_id: payroll.proposal_id ?? null,
          acq_mode_id: payroll.acq_mode_id != null ? Number(payroll.acq_mode_id) : null,
          total_award: Number(payroll.total_award ?? 0),
          state: payroll.state,
          entry_ts: payroll.entry_ts ?? null,
          compensation_payroll_line: payrollLines.map((pl: any) => ({
            id: pl.id,
            payroll_id: pl.payroll_id,
            landowner_name: pl.landowner_name,
            plot_reference: pl.plot_reference,
            land_value: Number(pl.land_value ?? 0),
            asset_value: Number(pl.asset_value ?? 0),
            solatium_amount: Number(pl.solatium_amount ?? 0),
            escalation_amount: Number(pl.escalation_amount ?? 0),
            total_award: Number(pl.total_award ?? 0),
            share_reg_id: pl.share_reg_id ?? null,
            claim_id: pl.claim_id ?? null,
            form_i_claim_plot_id: pl.form_i_claim_plot_id ?? null,
            owner_id: pl.owner_id ?? null,
            payee_pan_hash: pl.payee_pan_hash ?? null,
            payee_pan_last4: pl.payee_pan_last4 ?? null,
            payee_type: pl.payee_type ?? null,
            monetary_in_lieu: Boolean(pl.monetary_in_lieu),
            plot_no: pl.plot_no ?? null,
            khatian_no: pl.khatian_no ?? null,
            mouza_lgd: pl.mouza_lgd != null ? String(pl.mouza_lgd) : null,
            own_share_acres: Number(pl.own_share_acres ?? 0),
            payment_status: pl.payment_status ?? null,
          })),
        }
      : null

    const rnrLinesProjection: FormDRnrPayrollLineProjection[] = (rnrLineRows ?? []).map(
      (rl: any) => ({
        id: rl.id,
        payroll_id: rl.payroll_id,
        line_kind: rl.line_kind,
        paf_id: rl.paf_id,
        payee_name: rl.payee_name ?? null,
        asset_class: rl.asset_class ?? null,
        asset_description: rl.asset_description ?? null,
        amount: Number(rl.amount ?? 0),
        owner_id: rl.owner_id ?? null,
        payee_pan_hash: rl.payee_pan_hash ?? null,
        payee_pan_last4: rl.payee_pan_last4 ?? null,
        plot_no: rl.plot_no ?? null,
      })
    )

    const proposalProjection: FormDProposalProjection | null = proposal
      ? {
          proposal_id: proposal.proposal_id,
          proposal_no: proposal.proposal_no,
          proj_cd: proposal.proj_cd,
          mine_cd: proposal.mine_cd,
          area_cd: proposal.area_cd,
          tot_aprv_area: proposal.tot_aprv_area != null ? Number(proposal.tot_aprv_area) : null,
          tot_acq_area: proposal.tot_acq_area != null ? Number(proposal.tot_acq_area) : null,
          project: proposal.project
            ? {
                proj_cd: proposal.project.projCd ?? proposal.project.proj_cd,
                proj_nm: proposal.project.projNm ?? proposal.project.proj_nm,
              }
            : null,
          area: proposal.area
            ? {
                area_cd: proposal.area.area_cd,
                area_en: proposal.area.area_en,
              }
            : null,
          mine: proposal.mine
            ? {
                mine_cd: proposal.mine.mine_cd,
                mine_en: proposal.mine.mine_en,
              }
            : null,
        }
      : null

    return {
      ledger: ledgerProjection,
      order: orderProjection,
      payroll: payrollProjection,
      rnrLines: rnrLinesProjection,
      proposal: proposalProjection,
      claimsById,
      ownersById,
      plotSchedulesByKey,
      mouzasByLgd,
      shareRegistersById,
    }
  }

  async getFormXContext(lookupId: string): Promise<FormXBatchContext | null> {
    const cleanId = String(lookupId || '').trim()
    if (!cleanId) return null

    const isUuid = UUID_PATTERN.test(cleanId)
    const projectInclude = {
      project_mines: {
        include: {
          mine: {
            include: { area: true },
          },
        },
        orderBy: { is_primary: 'desc' as const },
      },
    }

    // 1. Anchor lookup by employment.application (guarding UUID columns)
    const appWhereOr: any[] = [{ application_code: cleanId }, { job_serial_code: cleanId }]
    if (isUuid) {
      appWhereOr.unshift({ application_id: cleanId }, { pool_id: cleanId })
    }

    const app: any = await db.application.findFirst({
      where: { OR: appWhereOr },
      include: {
        project: { include: projectInclude },
        nominee_pool: {
          include: {
            nominee_pool_contribution: {
              include: { share_register: true },
            },
          },
        },
      },
    })

    // 2. Fallback anchor lookup by acquisition.acq_proposal (guarding UUID column)
    let initialProposal: any = null
    if (!app) {
      const proposalWhereOr: any[] = [{ proposal_no: cleanId }, { proj_cd: cleanId }]
      if (isUuid) {
        proposalWhereOr.unshift({ proposal_id: cleanId })
      }
      initialProposal = await db.acq_proposal.findFirst({
        where: { OR: proposalWhereOr },
        include: {
          area: true,
          mine: { include: { area: true } },
          project: { include: projectInclude },
        },
      })
    }

    if (!app && !initialProposal) {
      return null
    }

    const pool: any = app?.nominee_pool ?? null
    const contribRows: any[] = pool?.nominee_pool_contribution ?? []
    const linkedProposalIds = [
      ...new Set(
        contribRows
          .map((c: any) => c.share_register?.proposal_id)
          .filter(isValidUuid)
      ),
    ]
    const detailsProposalId =
      app?.proposal_details && typeof app.proposal_details === 'object'
        ? (app.proposal_details as Record<string, any>).proposal_id
        : null
    if (isValidUuid(detailsProposalId) && !linkedProposalIds.includes(detailsProposalId)) {
      linkedProposalIds.push(detailsProposalId)
    }

    const projCd: string | null = app?.proj_cd ?? pool?.proj_cd ?? initialProposal?.proj_cd ?? null
    const rawProject = app?.project ?? initialProposal?.project ?? null

    // 3. Batch-fetch proposal (if needed), project (if needed), latest active master.proj_aprv, and JOB_CONSUMED count
    const [resolvedProposal, resolvedProject, projAprv, jobConsumedCount] = await Promise.all([
      initialProposal
        ? Promise.resolve(initialProposal)
        : linkedProposalIds.length > 0
        ? db.acq_proposal.findFirst({
            where: { proposal_id: { in: linkedProposalIds }, del_ts: null },
            include: {
              area: true,
              mine: { include: { area: true } },
            },
            orderBy: { entry_ts: 'desc' },
          })
        : projCd
        ? db.acq_proposal.findFirst({
            where: { proj_cd: projCd, del_ts: null },
            include: {
              area: true,
              mine: { include: { area: true } },
            },
            orderBy: { entry_ts: 'desc' },
          })
        : Promise.resolve(null),
      !rawProject && projCd
        ? db.project.findUnique({
            where: { projCd },
            include: projectInclude,
          })
        : Promise.resolve(rawProject),
      projCd
        ? db.projAprv.findFirst({
            where: { projCd, isActive: true, delTs: null },
            orderBy: [{ aprvDt: 'desc' }, { aprvCd: 'desc' }],
          })
        : Promise.resolve(null),
      projCd
        ? db.entitlement_ledger.count({
            where: {
              proj_cd: projCd,
              delta_type: disbursementConfig.entitlementDeltaTypes.JOB_CONSUMED,
            },
          })
        : Promise.resolve(0),
    ])

    const applicationProjection: FormXApplicationProjection | null = app
      ? {
          application_id: app.application_id,
          application_code: app.application_code,
          proj_cd: app.proj_cd,
          pool_id: app.pool_id,
          nominee_name: app.nominee_name,
          job_serial_no: app.job_serial_no != null ? Number(app.job_serial_no) : null,
          job_serial_code: app.job_serial_code ?? null,
          quota_total_at_appointment:
            app.quota_total_at_appointment != null ? Number(app.quota_total_at_appointment) : null,
          entry_ts: app.entry_ts != null ? Number(app.entry_ts) : null,
          proposal_details:
            app.proposal_details && typeof app.proposal_details === 'object'
              ? (app.proposal_details as Record<string, any>)
              : null,
          form_v_data:
            app.form_v_data && typeof app.form_v_data === 'object'
              ? (app.form_v_data as Record<string, any>)
              : null,
        }
      : null

    const nomineePoolProjection: FormXNomineePoolProjection | null = pool
      ? {
          pool_id: pool.pool_id,
          proj_cd: pool.proj_cd,
          pooled_acreage: Number(pool.pooled_acreage ?? 0),
          status: pool.status,
        }
      : null

    const projectProjection: FormXProjectProjection | null = resolvedProject
      ? {
          proj_cd: resolvedProject.projCd ?? resolvedProject.proj_cd,
          proj_nm: resolvedProject.projNm ?? resolvedProject.proj_nm,
          total_approved_area:
            (resolvedProject.totalApprovedArea ?? resolvedProject.total_approved_area) != null
              ? Number(resolvedProject.totalApprovedArea ?? resolvedProject.total_approved_area)
              : null,
          total_emp_sanctioned:
            (resolvedProject.totalEmpSanctioned ?? resolvedProject.total_emp_sanctioned) != null
              ? Number(resolvedProject.totalEmpSanctioned ?? resolvedProject.total_emp_sanctioned)
              : null,
          total_emp_completed:
            (resolvedProject.totalEmpCompleted ?? resolvedProject.total_emp_completed) != null
              ? Number(resolvedProject.totalEmpCompleted ?? resolvedProject.total_emp_completed)
              : null,
          project_mines: (resolvedProject.project_mines ?? []).map((pm: any) => ({
            proj_cd: pm.proj_cd,
            mine_cd: pm.mine_cd,
            is_primary: pm.is_primary ?? null,
            mine: pm.mine
              ? {
                  mine_cd: pm.mine.mine_cd,
                  mine_en: pm.mine.mine_en,
                  area: pm.mine.area
                    ? {
                        area_cd: pm.mine.area.area_cd,
                        area_en: pm.mine.area.area_en,
                      }
                    : null,
                }
              : null,
          })),
        }
      : null

    const projectApprovalProjection: FormXProjectApprovalProjection | null = projAprv
      ? {
          aprv_cd: String(projAprv.aprvCd ?? (projAprv as any).aprv_cd),
          proj_cd: projAprv.projCd ?? (projAprv as any).proj_cd,
          aprv_area:
            (projAprv.aprvArea ?? (projAprv as any).aprv_area) != null
              ? Number(projAprv.aprvArea ?? (projAprv as any).aprv_area)
              : null,
          emp_sanc:
            (projAprv.empSanc ?? (projAprv as any).emp_sanc) != null
              ? Number(projAprv.empSanc ?? (projAprv as any).emp_sanc)
              : null,
          aprv_ref_no: projAprv.aprvRefNo ?? (projAprv as any).aprv_ref_no ?? null,
          aprv_dt: projAprv.aprvDt ?? (projAprv as any).aprv_dt ?? null,
        }
      : null

    const proposalProjection: FormXProposalProjection | null = resolvedProposal
      ? {
          proposal_id: resolvedProposal.proposal_id,
          proposal_no: resolvedProposal.proposal_no,
          proj_cd: resolvedProposal.proj_cd,
          tot_aprv_area:
            resolvedProposal.tot_aprv_area != null ? Number(resolvedProposal.tot_aprv_area) : null,
          tot_acq_area:
            resolvedProposal.tot_acq_area != null ? Number(resolvedProposal.tot_acq_area) : null,
          proposal_dt: resolvedProposal.proposal_dt ?? null,
          cmd_admin_approval_ref: resolvedProposal.cmd_admin_approval_ref ?? null,
          pr_scheme_ref_no: resolvedProposal.pr_scheme_ref_no ?? null,
          area: resolvedProposal.area
            ? {
                area_cd: resolvedProposal.area.area_cd,
                area_en: resolvedProposal.area.area_en,
              }
            : null,
          mine: resolvedProposal.mine
            ? {
                mine_cd: resolvedProposal.mine.mine_cd,
                mine_en: resolvedProposal.mine.mine_en,
                area: resolvedProposal.mine.area
                  ? {
                      area_cd: resolvedProposal.mine.area.area_cd,
                      area_en: resolvedProposal.mine.area.area_en,
                    }
                  : null,
              }
            : null,
        }
      : null

    return {
      application: applicationProjection,
      nomineePool: nomineePoolProjection,
      project: projectProjection,
      projectApproval: projectApprovalProjection,
      proposal: proposalProjection,
      jobConsumedCount: Number(jobConsumedCount ?? 0),
    }
  }

  async getFileStoragePath(fileIdOrName: string): Promise<string | null> {
    const cleanTarget = String(fileIdOrName || '').trim()
    if (!cleanTarget) return null

    const fileRec = await db.file_record.findFirst({
      where: {
        OR: [{ file_id: cleanTarget }, { original_name: cleanTarget }],
      },
      include: {
        file_version: {
          orderBy: { version_number: 'desc' },
          take: 1,
        },
      },
    })

    return fileRec?.file_version?.[0]?.storage_path ?? null
  }
}
