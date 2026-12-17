import {
  FormABatchContext,
  FormAClaimProjection,
  FormALandOwnerProjection,
  FormAPlotScheduleProjection,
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
