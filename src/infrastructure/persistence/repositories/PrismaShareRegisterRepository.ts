import { db } from '@/lib/db'
import { IShareRegisterRepository } from '@/modules/land-acquisition/interfaces/IShareRegisterRepository'
import type { TxClient } from '@/core/database/ITransactionManager'
import { nowEpoch } from '@/shared/utils/epoch'
import { randomUUID } from 'crypto'
import { IdentityCryptoService } from '@/core/security/IdentityCryptoService'
import { getPlotTypeCode, generateKhatianId } from '@/shared/utils/plot.utils'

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
          confirmedShares: 0,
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
            bata_no: true,
            plot_ty: true,
            poss_status: true,
            state_lgd: true,
            mouza_lgd: true,
            to_be_acquired_area: true,
            total_ror_area: true,
            mouza: { select: { mouza_en: true, mouza_loc_vern: true } },
          },
          orderBy: { plot_no: 'asc' },
        })
      : []

    // Calculate allocated area per plot (via khatian_plot.plot_share_acres)
    const plotIds = allProposalPlots.map((p) => p.plot_id).filter((id): id is bigint => id !== null)
    const khatianPlotAllocations = plotIds.length > 0
      ? await db.khatian_plot.findMany({
          where: { plot_id: { in: plotIds } },
          select: { plot_id: true, plot_share_acres: true },
        })
      : []
    // Build allocation map: plot_id -> total allocated acres
    const allocationByPlot = new Map<string, number>()
    for (const kp of khatianPlotAllocations) {
      const key = kp.plot_id.toString()
      allocationByPlot.set(key, (allocationByPlot.get(key) || 0) + Number(kp.plot_share_acres || 0))
    }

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
    const claimedCount = rawEntries.filter((r) => r.share_status === 'CLAIMED').length
    const confirmedCount = rawEntries.filter((r) => ['CONFIRMED', 'PAID'].includes(r.share_status)).length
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
        plot_ty: ps.plot_ty,
        poss_status: ps.poss_status || 'PENDING',
        bata_no: ps.bata_no || null,
        state_lgd: ps.state_lgd ? ps.state_lgd.toString() : null,
        mouza_lgd: ps.mouza_lgd ? ps.mouza_lgd.toString() : null,
        khatian_no: '',
        area: Number(ps.to_be_acquired_area || 0),
        allocated_area: ps.plot_id ? Number((allocationByPlot.get(ps.plot_id.toString()) || 0).toFixed(4)) : 0,
        mouza_name: ps.mouza?.mouza_en || '',
      })),
      entries,
      kpi: {
        totalPlots: uniquePlots,
        totalShares: rawEntries.length,
        totalAcres: Number(totalAcres.toFixed(4)),
        claimedShares: claimedCount,
        confirmedShares: confirmedCount,
        unclaimedShares: unclaimedCount,
        autoClaimedShares: autoClaimedCount,
        isLocked,
        lockedAt: lockedTs ? new Date(Number(lockedTs) * 1000).toISOString() : null,
      },
    }
  }

  async getPlotAllocatedArea(scheduleId: string): Promise<{ total_area: number; allocated_area: number; remaining_area: number }> {
    const sched = await db.plot_schedule.findUnique({
      where: { schedule_id: BigInt(scheduleId) },
      select: { to_be_acquired_area: true, plot_id: true },
    })
    if (!sched) return { total_area: 0, allocated_area: 0, remaining_area: 0 }

    const totalArea = Number(sched.to_be_acquired_area || 0)

    // Sum plot_share_acres across all khatian_plot entries for this plot_id
    // khatian_plot.plot_share_acres = area allocated from this plot within that khatian
    let allocatedArea = 0
    if (sched.plot_id) {
      const khatianPlots = await db.khatian_plot.findMany({
        where: { plot_id: sched.plot_id },
        select: { plot_share_acres: true },
      })
      allocatedArea = khatianPlots.reduce((sum, kp) => sum + Number(kp.plot_share_acres || 0), 0)
    }

    const remainingArea = Math.max(0, totalArea - allocatedArea)
    return {
      total_area: Number(totalArea.toFixed(4)),
      allocated_area: Number(allocatedArea.toFixed(4)),
      remaining_area: Number(remainingArea.toFixed(4)),
    }
  }

  async addBatchEntries(data: {
    proposal_id: string
    schedule_id: string
    actor: string
    entries: Array<{
      khatian_no?: string
      khatian_type?: string
      owner_name: string
      owner_type?: string
      pan_no?: string
      dept_code?: string
      share_acres?: number
    }>
  }): Promise<{ created: number; share_reg_ids: string[] }> {
    const proposal = await db.acq_proposal.findUnique({
      where: { proposal_id: data.proposal_id },
      select: { acq_mode_id: true },
    })
    if (!proposal) throw new Error('Proposal not found')

    const schedId = BigInt(data.schedule_id)
    const sched = await db.plot_schedule.findUnique({
      where: { schedule_id: schedId },
      select: { plot_id: true, mouza_lgd: true, to_be_acquired_area: true },
    })
    if (!sched) throw new Error('Plot schedule not found')

    const plotId = sched.plot_id || schedId
    const schedMouzaLgd = sched.mouza_lgd
    const totalArea = Number(sched.to_be_acquired_area || 0)

    // Calculate already-allocated area for this plot (read-only, before transaction)
    let allocatedArea = 0
    if (sched.plot_id) {
      const khatianPlots = await db.khatian_plot.findMany({
        where: { plot_id: sched.plot_id },
        select: { plot_share_acres: true },
      })
      allocatedArea = khatianPlots.reduce((sum, kp) => sum + Number(kp.plot_share_acres || 0), 0)
    }

    // Validate sum of batch entries (read-only validation)
    const batchTotal = data.entries.reduce((sum, e) => sum + (Number(e.share_acres) || 0), 0)
    const remaining = totalArea - allocatedArea
    if (batchTotal > remaining + 0.0001) {
      throw new Error(
        `Area exceeds remaining: requested ${batchTotal.toFixed(4)} Ac, remaining ${remaining.toFixed(4)} Ac (total ${totalArea.toFixed(4)} Ac, allocated ${allocatedArea.toFixed(4)} Ac)`
      )
    }

    // All writes inside a single atomic transaction
    const { shareRegIds } = await db.$transaction(async (tx: any) => {
      const ids: string[] = []

      for (const entry of data.entries) {
        let ownerId: string | null = null
        if (entry.pan_no) {
          const cleanPan = entry.pan_no.trim().toUpperCase()
          const panHash = IdentityCryptoService.hashPAN(cleanPan)
          const last4 = cleanPan.slice(-4)
          if (panHash) {
            const owner = await tx.land_owner.upsert({
              where: { pan_hash: panHash },
              update: { full_name: entry.owner_name },
              create: {
                pan_hash: panHash,
                pan_last4: last4,
                full_name: entry.owner_name,
                owner_type: entry.owner_type === 'GOVT_DEPARTMENT' ? 'DEPARTMENT' : 'PERSON',
                owner_code: entry.dept_code || null,
                entry_by: data.actor,
              },
            })
            ownerId = owner.owner_id
          }
        }

        let khatianId: string | null = null
        let khatianPlotId: string | null = null
        const shareAcres = Number(entry.share_acres) || 0

        if (entry.khatian_no?.trim()) {
          const cleanKhatianNo = entry.khatian_no.trim()
          const mouzaLgd = schedMouzaLgd || BigInt(1)
          const khatianType = getPlotTypeCode(entry.khatian_type) || '1'
          khatianId = generateKhatianId({ mouzaLgd, khatianType, khatianNo: cleanKhatianNo })

          await tx.khatian.upsert({
            where: { khatian_id: khatianId },
            update: { khatian_no: cleanKhatianNo },
            create: {
              khatian_id: khatianId,
              khatian_no: cleanKhatianNo,
              mouza_lgd: mouzaLgd,
              khatian_type: khatianType,
              total_area: 0,
              entry_by: data.actor,
            },
          })

          // Upsert khatian_plot mapping with allocated area
          if (sched.plot_id && shareAcres > 0) {
            const khatianPlot = await tx.khatian_plot.upsert({
              where: { khatian_id_plot_id: { khatian_id: khatianId, plot_id: sched.plot_id } },
              update: { plot_share_acres: { increment: shareAcres }, updt_by: data.actor, updt_ts: BigInt(Math.floor(Date.now() / 1000)) },
              create: {
                khatian_id: khatianId,
                plot_id: sched.plot_id,
                plot_share_acres: shareAcres,
                entry_by: data.actor,
              },
            })
            khatianPlotId = khatianPlot.khatian_plot_id
          }
        }

        const shareRegId = `SRG-${randomUUID().slice(0, 8).toUpperCase()}`
        await tx.share_register.create({
          data: {
            share_reg_id: shareRegId,
            proposal_id: data.proposal_id,
            schedule_id: schedId,
            acq_mode_id: proposal.acq_mode_id,
            plot_id: plotId,
            khatian_id: khatianId,
            owner_id: ownerId,
            owner_type: entry.owner_type || 'CITIZEN',
            dept_code: entry.dept_code || null,
            dept_name: ['GOVT_DEPARTMENT', 'FOREST_DEPARTMENT'].includes(entry.owner_type || '') ? entry.owner_name : null,
            share_status: ['GOVT_DEPARTMENT', 'FOREST_DEPARTMENT'].includes(entry.owner_type || '') ? 'AUTO_CLAIMED' : 'UNCLAIMED',
            entry_by: data.actor,
          },
        })

        ids.push(shareRegId)
      }

      return { shareRegIds: ids }
    })

    return { created: shareRegIds.length, share_reg_ids: shareRegIds }
  }

  async addEntry(data: {
    proposal_id: string
    schedule_id?: string
    owner_name: string
    pan_no?: string
    owner_type?: string
    khatian_no?: string
    khatian_type?: string
    dept_code?: string
    share_acres?: number
    actor: string
  }): Promise<any> {
    const proposal = await db.acq_proposal.findUnique({
      where: { proposal_id: data.proposal_id },
      select: { acq_mode_id: true },
    })
    if (!proposal) throw new Error('Proposal not found')

    let schedId = data.schedule_id ? BigInt(data.schedule_id) : null
    let plotId = BigInt(1)
    let schedMouzaLgd: bigint | null = null
    let totalArea = 0

    if (schedId) {
      const sched = await db.plot_schedule.findUnique({
        where: { schedule_id: schedId },
        select: { plot_id: true, mouza_lgd: true, to_be_acquired_area: true },
      })
      if (sched?.plot_id) plotId = sched.plot_id
      if (sched?.mouza_lgd) schedMouzaLgd = sched.mouza_lgd
      totalArea = Number(sched?.to_be_acquired_area || 0)
    } else {
      const firstSched = await db.plot_schedule.findFirst({
        where: { proposal_id: data.proposal_id },
        select: { schedule_id: true, plot_id: true, mouza_lgd: true, to_be_acquired_area: true },
      })
      if (firstSched) {
        schedId = firstSched.schedule_id
        plotId = firstSched.plot_id || BigInt(firstSched.schedule_id)
        if (firstSched.mouza_lgd) schedMouzaLgd = firstSched.mouza_lgd
        totalArea = Number(firstSched.to_be_acquired_area || 0)
      } else {
        throw new Error('No plot schedule exists for this proposal to attach share')
      }
    }

    // Area validation if share_acres is specified
    const requestedAcres = Number(data.share_acres) || 0
    if (requestedAcres > 0 && plotId) {
      const khatianPlots = await db.khatian_plot.findMany({
        where: { plot_id: plotId },
        select: { plot_share_acres: true },
      })
      const allocatedArea = khatianPlots.reduce((sum, kp) => sum + Number(kp.plot_share_acres || 0), 0)
      const remaining = totalArea - allocatedArea
      if (requestedAcres > remaining + 0.0001) {
        throw new Error(
          `Area exceeds remaining: requested ${requestedAcres.toFixed(4)} Ac, remaining ${remaining.toFixed(4)} Ac (total ${totalArea.toFixed(4)} Ac, allocated ${allocatedArea.toFixed(4)} Ac)`
        )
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

    let khatianId: string | null = null
    if (data.khatian_no?.trim()) {
      const cleanKhatianNo = data.khatian_no.trim()
      const mouzaLgd = schedMouzaLgd || BigInt(1)
      const khatianType = getPlotTypeCode(data.khatian_type) || '1'
      khatianId = generateKhatianId({
        mouzaLgd,
        khatianType,
        khatianNo: cleanKhatianNo,
      })

      // Upsert master.khatian record
      await db.khatian.upsert({
        where: { khatian_id: khatianId },
        update: { khatian_no: cleanKhatianNo },
        create: {
          khatian_id: khatianId,
          khatian_no: cleanKhatianNo,
          mouza_lgd: mouzaLgd,
          khatian_type: khatianType,
          total_area: 0,
          entry_by: data.actor,
        },
      })

      // Upsert khatian_plot mapping with share area
      if (plotId && requestedAcres > 0) {
        await db.khatian_plot.upsert({
          where: { khatian_id_plot_id: { khatian_id: khatianId, plot_id: plotId } },
          update: { plot_share_acres: { increment: requestedAcres }, updt_by: data.actor, updt_ts: BigInt(Math.floor(Date.now() / 1000)) },
          create: {
            khatian_id: khatianId,
            plot_id: plotId,
            plot_share_acres: requestedAcres,
            entry_by: data.actor,
          },
        })
      }
    }

    return db.share_register.create({
      data: {
        share_reg_id: `SRG-${randomUUID().slice(0, 8).toUpperCase()}`,
        proposal_id: data.proposal_id,
        schedule_id: schedId,
        acq_mode_id: proposal.acq_mode_id,
        plot_id: plotId,
        khatian_id: khatianId,
        owner_id: ownerId,
        owner_type: data.owner_type || 'CITIZEN',
        dept_code: data.dept_code || null,
        dept_name: ['GOVT_DEPARTMENT', 'FOREST_DEPARTMENT'].includes(data.owner_type || '') ? data.owner_name : null,
        share_status: ['GOVT_DEPARTMENT', 'FOREST_DEPARTMENT'].includes(data.owner_type || '') ? 'AUTO_CLAIMED' : 'UNCLAIMED',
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
