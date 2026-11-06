import { db } from '@/lib/db'
import { IShareRegisterRepository } from '@/modules/land-acquisition/interfaces/IShareRegisterRepository'
import type { TxClient } from '@/core/database/ITransactionManager'
import { nowEpoch } from '@/shared/utils/epoch'
import { randomUUID } from 'crypto'
import { IdentityCryptoService } from '@/core/security/IdentityCryptoService'

export class PrismaShareRegisterRepository implements IShareRegisterRepository {
  private getDb(tx?: TxClient) {
    return (tx as any) ?? db
  }

  async findById(shareRegId: string, tx?: TxClient): Promise<any | null> {
    const client = this.getDb(tx)
    return client.share_register.findUnique({
      where: { share_reg_id: shareRegId },
      include: {
        khatian_share: {
          include: {
            khatian: true,
            khatian_plot: {
              include: {
                land_plot: true,
              },
            },
            land_owner: true,
          },
        },
      },
    })
  }

  async findByProposal(proposalId: string, tx?: TxClient): Promise<any[]> {
    const client = this.getDb(tx)
    return client.share_register.findMany({
      where: { proposal_id: proposalId },
      include: {
        khatian_share: {
          include: {
            khatian: true,
            khatian_plot: {
              include: {
                land_plot: true,
              },
            },
            land_owner: true,
          },
        },
      },
      orderBy: { entry_ts: 'asc' },
    })
  }

  async findBySlice(proposalId: string, khatianShareId: string, tx?: TxClient): Promise<any | null> {
    const client = this.getDb(tx)
    return client.share_register.findFirst({
      where: {
        proposal_id: proposalId,
        share_id: khatianShareId,
      },
      include: {
        khatian_share: {
          include: {
            land_owner: true,
            khatian_plot: true,
          },
        },
      },
    })
  }

  async create(data: {
    shareRegId: string
    proposalId: string
    scheduleId: bigint
    acqModeId: bigint
    plotId: bigint
    khatianId?: string | null
    khatianShareId?: string | null
    ownerId?: string | null
    ownerType?: string
    deptCode?: string | null
    deptName?: string | null
    shareStatus?: string
    claimId?: string | null
    claimSource?: string | null
    panHash?: string | null
    actor?: string
  }, tx?: TxClient): Promise<any> {
    const client = this.getDb(tx)
    const epoch = nowEpoch()
    const actor = data.actor || 'system'

    return client.share_register.create({
      data: {
        share_reg_id: data.shareRegId,
        proposal_id: data.proposalId,
        schedule_id: data.scheduleId,
        acq_mode_id: data.acqModeId,
        plot_id: data.plotId,
        khatian_id: data.khatianId || null,
        share_id: (data as any).shareId || data.khatianShareId || null,
        owner_id: data.ownerId || null,
        owner_type: data.ownerType || 'CITIZEN',
        dept_code: data.deptCode || null,
        dept_name: data.deptName || null,
        share_status: data.shareStatus || 'UNCLAIMED',
        claim_id: data.claimId || null,
        claim_source: data.claimSource || null,
        pan_hash: data.panHash || null,
        entry_by: actor,
        entry_ts: epoch,
      },
    })
  }

  async createMany(entries: Array<{
    share_reg_id: string
    proposal_id: string
    schedule_id: bigint
    acq_mode_id: bigint
    plot_id: bigint
    khatian_id?: string | null
    khatian_share_id?: string | null
    share_id?: string | null
    owner_id?: string | null
    owner_type?: string
    share_status?: string
    pan_hash?: string | null
    entry_by: string
  }>, tx?: TxClient): Promise<number> {
    const client = this.getDb(tx)
    const epoch = nowEpoch()
    const mapped = entries.map((e) => {
      const { khatian_share_id, ...rest } = e as any
      return {
        ...rest,
        share_id: (e as any).share_id ?? khatian_share_id ?? null,
        entry_ts: epoch,
      }
    })

    const result = await client.share_register.createMany({
      data: mapped,
    })
    return result.count
  }

  async updateStatus(shareRegId: string, shareStatus: string, claimId?: string, actor?: string, tx?: TxClient): Promise<any> {
    const client = this.getDb(tx)
    const epoch = nowEpoch()
    return client.share_register.update({
      where: { share_reg_id: shareRegId },
      data: {
        share_status: shareStatus,
        ...(claimId ? { claim_id: claimId } : {}),
        updt_by: actor || 'system',
        updt_ts: epoch,
      },
    })
  }

  async backfillPan(shareRegId: string, panHash: string, actor?: string, tx?: TxClient): Promise<any> {
    const client = this.getDb(tx)
    const epoch = nowEpoch()
    return client.share_register.update({
      where: { share_reg_id: shareRegId },
      data: {
        pan_hash: panHash,
        updt_by: actor || 'system',
        updt_ts: epoch,
      },
    })
  }

  async lockRegister(proposalId: string, lockedTs: bigint, actor?: string, tx?: TxClient): Promise<number> {
    const client = this.getDb(tx)
    const result = await client.share_register.updateMany({
      where: { proposal_id: proposalId },
      data: {
        register_locked_ts: lockedTs,
        updt_by: actor || 'system',
        updt_ts: lockedTs,
      },
    })
    return result.count
  }

  async getShareRegisterView(proposalId?: string, search?: string): Promise<any> {
    const proposals = await db.acq_proposal.findMany({
      where: { del_ts: null },
      select: {
        proposal_id: true,
        proposal_no: true,
        proj_cd: true,
        tot_acq_area: true,
        overall_status: true,
        acq_mode_id: true,
      },
      orderBy: { entry_ts: 'desc' },
      take: 50,
    })

    const targetProposalId = proposalId || proposals[0]?.proposal_id

    if (!targetProposalId) {
      return {
        proposals: [],
        entries: [],
        kpi: {
          totalPlots: 0,
          totalShares: 0,
          totalAcres: 0,
          claimedShares: 0,
          unclaimedShares: 0,
          autoClaimedShares: 0,
          isLocked: false,
          lockedAt: null,
        },
      }
    }

    const rawEntries = await db.share_register.findMany({
      where: { proposal_id: targetProposalId },
      orderBy: [{ entry_ts: 'asc' }],
    })

    const allProposalPlots = targetProposalId
      ? await db.plot_schedule.findMany({
          where: { proposal_id: targetProposalId },
          select: {
            schedule_id: true,
            plot_id: true,
            plot_no: true,
            to_be_acquired_area: true,
            total_ror_area: true,
            mouza: { select: { mouza_en: true, mouza_loc_vern: true } },
          },
          orderBy: { plot_no: 'asc' },
        })
      : []

    const scheduleIds = Array.from(new Set(rawEntries.map((e) => e.schedule_id)))
    const schedules = scheduleIds.length > 0
      ? await db.plot_schedule.findMany({
          where: { schedule_id: { in: scheduleIds } },
          select: {
            schedule_id: true,
            plot_no: true,
            to_be_acquired_area: true,
            total_ror_area: true,
            mouza: { select: { mouza_en: true, mouza_loc_vern: true } },
          },
        })
      : []
    const scheduleMap = new Map(schedules.map((s) => [s.schedule_id.toString(), s]))

    const ownerIds = Array.from(
      new Set(rawEntries.map((e) => e.owner_id).filter((id): id is string => Boolean(id)))
    )
    const owners = ownerIds.length > 0
      ? await db.land_owner.findMany({
          where: { owner_id: { in: ownerIds } },
          select: {
            owner_id: true,
            full_name: true,
            pan_last4: true,
            owner_code: true,
            owner_type: true,
          },
        })
      : []
    const ownerMap = new Map(owners.map((o) => [o.owner_id, o]))

    const khatianIds = Array.from(
      new Set(rawEntries.map((e) => e.khatian_id).filter((id): id is string => Boolean(id)))
    )
    const khatians = khatianIds.length > 0
      ? await db.khatian.findMany({
          where: { khatian_id: { in: khatianIds } },
          select: { khatian_id: true, khatian_no: true, total_area: true },
        })
      : []
    const khatianMap = new Map(khatians.map((k) => [k.khatian_id, k]))

    const claimIds = Array.from(
      new Set(rawEntries.map((e) => e.claim_id).filter((id): id is string => Boolean(id)))
    )
    const claims = claimIds.length > 0
      ? await db.form_i_claim.findMany({
          where: { id: { in: claimIds } },
          select: { id: true, claim_code: true, state: true, claimant_name: true },
        })
      : []
    const claimMap = new Map(claims.map((c) => [c.id, c]))

    let entries = rawEntries.map((row) => {
      const sched = scheduleMap.get(row.schedule_id.toString())
      const owner = row.owner_id ? ownerMap.get(row.owner_id) : null
      const khat = row.khatian_id ? khatianMap.get(row.khatian_id) : null
      const clm = row.claim_id ? claimMap.get(row.claim_id) : null

      const ownerName = owner?.full_name || row.dept_name || 'Unassigned / Govt'
      const plotNo = sched?.plot_no || row.plot_id.toString()
      const khatianNo = khat?.khatian_no || '-'
      const shareAcres = Number(sched?.to_be_acquired_area || 0)

      return {
        share_reg_id: row.share_reg_id,
        proposal_id: row.proposal_id,
        schedule_id: row.schedule_id.toString(),
        plot_id: row.plot_id.toString(),
        plot_no: plotNo,
        mouza_name: sched?.mouza?.mouza_en || '',
        khatian_id: row.khatian_id,
        khatian_no: khatianNo,
        owner_id: row.owner_id,
        owner_name: ownerName,
        pan_last4: owner?.pan_last4 || null,
        owner_code: owner?.owner_code || row.dept_code || null,
        owner_type: row.owner_type || 'CITIZEN',
        dept_code: row.dept_code,
        dept_name: row.dept_name,
        share_acres: shareAcres,
        total_ror_area: Number(sched?.total_ror_area || 0),
        share_status: row.share_status,
        claim_id: row.claim_id,
        claim_code: clm?.claim_code || null,
        claim_state: clm?.state || null,
        register_locked_ts: row.register_locked_ts ? Number(row.register_locked_ts) : null,
        entry_ts: Number(row.entry_ts),
      }
    })

    if (search) {
      const query = search.toLowerCase().trim()
      entries = entries.filter((e) =>
        e.owner_name.toLowerCase().includes(query) ||
        e.plot_no.toLowerCase().includes(query) ||
        e.khatian_no.toLowerCase().includes(query) ||
        (e.pan_last4 && e.pan_last4.toLowerCase().includes(query))
      )
    }

    const isLocked = rawEntries.some((r) => r.register_locked_ts !== null)
    const lockedTs = rawEntries.find((r) => r.register_locked_ts !== null)?.register_locked_ts
    const uniquePlots = new Set(rawEntries.map((r) => r.plot_id.toString())).size
    const totalAcres = entries.reduce((acc, curr) => acc + (curr.share_acres || 0), 0)
    const claimedCount = rawEntries.filter((r) => ['CLAIMED', 'CONFIRMED', 'PAID'].includes(r.share_status)).length
    const unclaimedCount = rawEntries.filter((r) => r.share_status === 'UNCLAIMED').length
    const autoClaimedCount = rawEntries.filter((r) => r.share_status === 'AUTO_CLAIMED').length

    return {
      selected_proposal_id: targetProposalId,
      proposals: proposals.map((p) => ({
        proposal_id: p.proposal_id,
        proposal_no: p.proposal_no,
        proj_cd: p.proj_cd,
        tot_acq_area: Number(p.tot_acq_area || 0),
        status: p.overall_status,
      })),
      plot_schedules: allProposalPlots.map((ps) => ({
        schedule_id: ps.schedule_id.toString(),
        plot_id: ps.plot_id ? ps.plot_id.toString() : ps.schedule_id.toString(),
        plot_no: ps.plot_no,
        khatian_no: '',
        area: Number(ps.to_be_acquired_area || 0),
        mouza_name: ps.mouza?.mouza_en || '',
      })),
      entries,
      kpi: {
        totalPlots: uniquePlots,
        totalShares: rawEntries.length,
        totalAcres: Number(totalAcres.toFixed(4)),
        claimedShares: claimedCount,
        unclaimedShares: unclaimedCount,
        autoClaimedShares: autoClaimedCount,
        isLocked,
        lockedAt: lockedTs ? new Date(Number(lockedTs) * 1000).toISOString() : null,
      },
    }
  }

  async addEntry(data: {
    proposal_id: string
    schedule_id?: string
    owner_name: string
    pan_no?: string
    owner_type?: string
    khatian_no?: string
    dept_code?: string
    actor: string
  }): Promise<any> {
    const proposal = await db.acq_proposal.findUnique({
      where: { proposal_id: data.proposal_id },
      select: { acq_mode_id: true },
    })
    if (!proposal) throw new Error('Proposal not found')

    let schedId = data.schedule_id ? BigInt(data.schedule_id) : null
    let plotId = BigInt(1)

    if (schedId) {
      const sched = await db.plot_schedule.findUnique({
        where: { schedule_id: schedId },
        select: { plot_id: true },
      })
      if (sched?.plot_id) plotId = sched.plot_id
    } else {
      const firstSched = await db.plot_schedule.findFirst({
        where: { proposal_id: data.proposal_id },
        select: { schedule_id: true, plot_id: true },
      })
      if (firstSched) {
        schedId = firstSched.schedule_id
        plotId = firstSched.plot_id || BigInt(firstSched.schedule_id)
      } else {
        throw new Error('No plot schedule exists for this proposal to attach share')
      }
    }

    let ownerId: string | null = null
    if (data.pan_no) {
      const cleanPan = data.pan_no.trim().toUpperCase()
      const panHash = IdentityCryptoService.hashPAN(cleanPan)
      const last4 = cleanPan.slice(-4)
      if (panHash) {
        const owner = await db.land_owner.upsert({
          where: { pan_hash: panHash },
          update: { full_name: data.owner_name },
          create: {
            pan_hash: panHash,
            pan_last4: last4,
            full_name: data.owner_name,
            owner_type: data.owner_type === 'GOVT_DEPARTMENT' ? 'DEPARTMENT' : 'PERSON',
            owner_code: data.dept_code || null,
            entry_by: data.actor,
          },
        })
        ownerId = owner.owner_id
      }
    }

    return db.share_register.create({
      data: {
        share_reg_id: `SRG-${randomUUID().slice(0, 8).toUpperCase()}`,
        proposal_id: data.proposal_id,
        schedule_id: schedId,
        acq_mode_id: proposal.acq_mode_id,
        plot_id: plotId,
        owner_id: ownerId,
        owner_type: data.owner_type || 'CITIZEN',
        dept_code: data.dept_code || null,
        dept_name: data.owner_type === 'GOVT_DEPARTMENT' ? data.owner_name : null,
        share_status: data.owner_type === 'GOVT_DEPARTMENT' ? 'AUTO_CLAIMED' : 'UNCLAIMED',
        entry_by: data.actor,
      },
    })
  }

  async deleteEntry(shareRegId: string): Promise<{ success: boolean; error?: string }> {
    const target = await db.share_register.findUnique({
      where: { share_reg_id: shareRegId },
    })
    if (!target) return { success: false, error: 'Entry not found' }

    if (target.share_status !== 'UNCLAIMED') {
      return { success: false, error: `Cannot delete share with status '${target.share_status}'` }
    }

    await db.share_register.delete({
      where: { share_reg_id: shareRegId },
    })

    return { success: true }
  }

  async findByOwnerId(ownerId: string, tx?: TxClient): Promise<any[]> {
    const client = this.getDb(tx)
    return client.share_register.findMany({
      where: { owner_id: ownerId },
      select: {
        share_reg_id: true,
        schedule_id: true,
        plot_id: true,
        share_status: true,
        acq_mode_id: true,
      },
    })
  }
}
