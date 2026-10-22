import { ok, badRequest, serverError, readJson } from '@/app/api/_lib'
import type { NextRequest } from 'next/server'
import { db } from '@/lib/db'
import { getCurrentUser } from '@/lib/auth'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { randomUUID } from 'crypto'
import { IdentityCryptoService } from '@/core/security/IdentityCryptoService'
import { ACQ_MODE_ID } from '@/core/config/module-codes.config'
import { WORKFLOW_STATES } from '@/core/workflow/config/workflow-states.config'

/**
 * GET /api/claims/share-register
 * Query share register entries by proposal_id or return latest active proposals
 */
export async function GET(req: NextRequest) {
  try {
    const auth = await authorizeApi(['claim.view', 'dashboard.view', 'project.view', '*'])
    if (!('user' in auth)) {
      return badRequest('Unauthorized access to share register')
    }

    const { searchParams } = new URL(req.url)
    const proposal_id = searchParams.get('proposal_id')
    const search = searchParams.get('search')?.toLowerCase().trim() || ''

    // 1. Fetch available proposals with plot schedules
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

    const targetProposalId = proposal_id || proposals[0]?.proposal_id

    if (!targetProposalId) {
      return ok({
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
      })
    }

    // 2. Fetch share register entries for targetProposalId
    const rawEntries = await db.share_register.findMany({
      where: { proposal_id: targetProposalId },
      orderBy: [{ entry_ts: 'asc' }],
    })

    // Fetch all plot schedules in this proposal for the Plot selector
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

    // Fetch related schedules for existing share rows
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

    // Fetch related land owners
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

    // Fetch related khatians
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

    // Fetch related claims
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

    // 3. Assemble populated rows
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
      entries = entries.filter((e) =>
        e.owner_name.toLowerCase().includes(search) ||
        e.plot_no.toLowerCase().includes(search) ||
        e.khatian_no.toLowerCase().includes(search) ||
        (e.pan_last4 && e.pan_last4.toLowerCase().includes(search))
      )
    }

    // 4. Calculate KPIs
    const isLocked = rawEntries.some((r) => r.register_locked_ts !== null)
    const lockedTs = rawEntries.find((r) => r.register_locked_ts !== null)?.register_locked_ts
    const uniquePlots = new Set(rawEntries.map((r) => r.plot_id.toString())).size
    const totalAcres = entries.reduce((acc, curr) => acc + (curr.share_acres || 0), 0)
    const claimedCount = rawEntries.filter((r) => ['CLAIMED', 'CONFIRMED', 'PAID'].includes(r.share_status)).length
    const unclaimedCount = rawEntries.filter((r) => r.share_status === 'UNCLAIMED').length
    const autoClaimedCount = rawEntries.filter((r) => r.share_status === 'AUTO_CLAIMED').length

    return ok({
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
    })
  } catch (err: any) {
    console.error('[API /api/claims/share-register GET] Error:', err)
    return serverError('Failed to fetch share register', err?.message || String(err))
  }
}

/**
 * POST /api/claims/share-register
 * Actions: 'populate', 'add_entry', 'lock', 'delete'
 */
export async function POST(req: NextRequest) {
  try {
    const auth = await authorizeApi(['claim.create', 'claim.edit', 'dashboard.view', '*'])
    if (!('user' in auth)) {
      return badRequest('Unauthorized access')
    }
    const user = auth.user
    const body = await readJson<any>(req)
    const { action, proposal_id } = body || {}

    if (!action) {
      return badRequest('Action is required')
    }

    // ═══ 1. ACTION: POPULATE FROM SCHEDULE ═══
    if (action === 'populate') {
      if (!proposal_id) return badRequest('proposal_id is required for populate')

      const proposal = await db.acq_proposal.findUnique({
        where: { proposal_id },
        select: { proposal_id: true, acq_mode_id: true, overall_status: true },
      })
      if (!proposal) return badRequest('Proposal not found')

      // R-1: Proposal Notification Gate (Contract C1 M2 -> M3)
      // Share register can only be populated once proposal is statutorily notified / deed executed
      const STATUTORY_POPULATE_STATES_BY_MODE: Record<number, string[]> = {
        [ACQ_MODE_ID.CBA]: [
          WORKFLOW_STATES.LAND_SCHEDULE_CBA.GAZETTE_S9_PUBLISHED,
          WORKFLOW_STATES.LAND_SCHEDULE_CBA.GAZETTE_S11_PENDING,
          WORKFLOW_STATES.LAND_SCHEDULE_CBA.GAZETTE_S11_PUBLISHED,
          WORKFLOW_STATES.LAND_SCHEDULE_CBA.MUTATION_PENDING,
          WORKFLOW_STATES.LAND_SCHEDULE_CBA.PUBLISHED,
        ],
        [ACQ_MODE_ID.RFCTLARR]: [
          WORKFLOW_STATES.LAND_SCHEDULE_RFCTLARR.SEC19_PUBLISHED,
          WORKFLOW_STATES.LAND_SCHEDULE_RFCTLARR.MUTATION_PENDING,
          WORKFLOW_STATES.LAND_SCHEDULE_RFCTLARR.PUBLISHED,
        ],
        [ACQ_MODE_ID.DIRECT_PURCHASE]: [
          WORKFLOW_STATES.LAND_SCHEDULE_DP.DEED_EXECUTED,
          WORKFLOW_STATES.LAND_SCHEDULE_DP.COMPENSATION_PENDING,
          WORKFLOW_STATES.LAND_SCHEDULE_DP.MUTATION_PENDING,
          WORKFLOW_STATES.LAND_SCHEDULE_DP.PUBLISHED,
        ],
      }

      const modeId = Number(proposal.acq_mode_id)
      const allowedStates = STATUTORY_POPULATE_STATES_BY_MODE[modeId]
      if (allowedStates && (!proposal.overall_status || !allowedStates.includes(proposal.overall_status))) {
        return badRequest(
          `Proposal status '${proposal.overall_status || 'UNKNOWN'}' is not statutorily notified for acquisition mode ${modeId}. Allowed states: ${allowedStates.join(', ')}`,
          {
            code: 'claims.proposal_not_statutorily_notified',
            current_status: proposal.overall_status,
            allowed_states: allowedStates,
          }
        )
      }

      const schedules = await db.plot_schedule.findMany({
        where: {
          proposal_id,
          del_ts: null,
          acq_status: { notIn: ['DROPPED'] },
          available_area: { gt: 0 },
          to_be_acquired_area: { gt: 0 },
          NOT: {
            annexure_state: 'B',
          },
        },
      })

      if (schedules.length === 0) {
        return badRequest('No plot schedules found for this proposal')
      }

      let createdCount = 0
      for (const sched of schedules) {
        const plotId = sched.plot_id || BigInt(sched.schedule_id)
        
        // Check if entries already exist for this schedule
        const existing = await db.share_register.findFirst({
          where: {
            proposal_id,
            schedule_id: sched.schedule_id,
          },
        })

        if (!existing) {
          // Check if there are khatians for this plot
          const khatians = await db.khatian.findMany({
            where: { plot_id: plotId },
            include: {
              khatian_share: {
                include: {
                  land_owner: true,
                },
              },
            },
          })

          if (khatians.length > 0 && khatians.some((k) => k.khatian_share.length > 0)) {
            for (const khat of khatians) {
              for (const sh of khat.khatian_share) {
                // R-7: Exclude ECL-owned or already mutated shares from citizen claim register
                const isEclOwner =
                  (sh.land_owner?.owner_code && sh.land_owner.owner_code.toUpperCase().startsWith('ECL')) ||
                  sh.land_owner?.owner_type === 'COMPANY' ||
                  sh.land_owner?.owner_type === 'ENTITY'
                const isMutatedToEcl = sh.status === 'MUTATED_TO_ECL'

                if (isEclOwner || isMutatedToEcl) {
                  continue
                }

                await db.share_register.create({
                  data: {
                    share_reg_id: `SRG-${randomUUID().slice(0, 8).toUpperCase()}`,
                    proposal_id,
                    schedule_id: sched.schedule_id,
                    acq_mode_id: proposal.acq_mode_id,
                    plot_id: plotId,
                    khatian_id: khat.khatian_id,
                    owner_id: sh.owner_id,
                    owner_type: 'CITIZEN',
                    share_status: 'UNCLAIMED',
                    entry_by: String(user.id || 'system'),
                  },
                })
                createdCount++
              }
            }
          } else {
            // Create default unclaimed row for this plot
            await db.share_register.create({
              data: {
                share_reg_id: `SRG-${randomUUID().slice(0, 8).toUpperCase()}`,
                proposal_id,
                schedule_id: sched.schedule_id,
                acq_mode_id: proposal.acq_mode_id,
                plot_id: plotId,
                owner_type: 'CITIZEN',
                share_status: 'UNCLAIMED',
                entry_by: String(user.id || 'system'),
              },
            })
            createdCount++
          }
        }
      }

      return ok({
        success: true,
        message: `Successfully populated ${createdCount} share register entries from proposal schedules.`,
        createdCount,
      })
    }

    // ═══ 2. ACTION: ADD ENTRY ═══
    if (action === 'add_entry') {
      const {
        schedule_id,
        plot_no,
        owner_name,
        pan_no,
        owner_type = 'CITIZEN',
        khatian_no,
        dept_code,
      } = body

      if (!proposal_id || !owner_name) {
        return badRequest('proposal_id and owner_name are required')
      }

      const proposal = await db.acq_proposal.findUnique({
        where: { proposal_id },
        select: { acq_mode_id: true },
      })
      if (!proposal) return badRequest('Proposal not found')

      let schedId = schedule_id ? BigInt(schedule_id) : null
      let plotId = BigInt(1)

      if (schedId) {
        const sched = await db.plot_schedule.findUnique({
          where: { schedule_id: schedId },
          select: { plot_id: true },
        })
        if (sched?.plot_id) plotId = sched.plot_id
      } else {
        const firstSched = await db.plot_schedule.findFirst({
          where: { proposal_id },
          select: { schedule_id: true, plot_id: true },
        })
        if (firstSched) {
          schedId = firstSched.schedule_id
          plotId = firstSched.plot_id || BigInt(firstSched.schedule_id)
        } else {
          return badRequest('No plot schedule exists for this proposal to attach share')
        }
      }

      // Upsert land_owner if citizen or department
      let ownerId: string | null = null
      if (pan_no) {
        const cleanPan = pan_no.trim().toUpperCase()
        const panHash = IdentityCryptoService.hashPAN(cleanPan)
        const last4 = cleanPan.slice(-4)
        if (panHash) {
          const owner = await db.land_owner.upsert({
            where: { pan_hash: panHash },
            update: { full_name: owner_name },
            create: {
              pan_hash: panHash,
              pan_last4: last4,
              full_name: owner_name,
              owner_type: owner_type === 'GOVT_DEPARTMENT' ? 'DEPARTMENT' : 'PERSON',
              owner_code: dept_code || null,
              entry_by: String(user.id || 'system'),
            },
          })
          ownerId = owner.owner_id
        }
      }

      // Create share entry
      const newEntry = await db.share_register.create({
        data: {
          share_reg_id: `SRG-${randomUUID().slice(0, 8).toUpperCase()}`,
          proposal_id,
          schedule_id: schedId,
          acq_mode_id: proposal.acq_mode_id,
          plot_id: plotId,
          owner_id: ownerId,
          owner_type,
          dept_code: dept_code || null,
          dept_name: owner_type === 'GOVT_DEPARTMENT' ? owner_name : null,
          share_status: owner_type === 'GOVT_DEPARTMENT' ? 'AUTO_CLAIMED' : 'UNCLAIMED',
          entry_by: String(user.id || 'system'),
        },
      })

      return ok({
        success: true,
        message: 'Share register entry added successfully',
        entry: newEntry,
      })
    }

    // ═══ 3. ACTION: LOCK SHARE REGISTER ═══
    if (action === 'lock') {
      if (!proposal_id) return badRequest('proposal_id is required for lock')

      const count = await db.share_register.count({
        where: { proposal_id },
      })

      if (count === 0) {
        return badRequest('Cannot lock an empty share register. Populate entries first.')
      }

      const nowEpoch = BigInt(Math.floor(Date.now() / 1000))

      await db.share_register.updateMany({
        where: { proposal_id },
        data: {
          register_locked_ts: nowEpoch,
          updt_by: String(user.id || 'system'),
        },
      })

      return ok({
        success: true,
        message: 'Share Register successfully LOCKED. Citizen claim submission window is now officially opened.',
        locked_ts: Number(nowEpoch),
      })
    }

    // ═══ 4. ACTION: DELETE ENTRY ═══
    if (action === 'delete') {
      const { share_reg_id } = body
      if (!share_reg_id) return badRequest('share_reg_id is required')

      const target = await db.share_register.findUnique({
        where: { share_reg_id },
      })
      if (!target) return badRequest('Entry not found')

      if (target.share_status !== 'UNCLAIMED') {
        return badRequest(`Cannot delete share with status '${target.share_status}'`)
      }

      await db.share_register.delete({
        where: { share_reg_id },
      })

      return ok({ success: true, message: 'Share register entry deleted' })
    }

    return badRequest(`Unknown action: ${action}`)
  } catch (err: any) {
    console.error('[API /api/claims/share-register POST] Error:', err)
    return serverError('Failed to process share register action', err?.message || String(err))
  }
}
