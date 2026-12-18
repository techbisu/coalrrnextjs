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
  IDocumentQueryService,
} from '../../application/queries/IDocumentQueryService'
import { db } from '@/lib/db'
import { normalizePoolApplications } from '@/shared/utils/employment.utils'

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const NUMERIC_ID_PATTERN = /^\d+$/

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
