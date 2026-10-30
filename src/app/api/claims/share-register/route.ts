import { ok, badRequest, serverError, readJson } from '@/app/api/_lib'
import type { NextRequest } from 'next/server'
import { authorizeApi } from '@/core/authorization/middleware/authorize'
import { randomUUID } from 'crypto'
import { db } from '@/lib/db'
import { IdentityCryptoService } from '@/core/security/IdentityCryptoService'
import { ACQ_MODE_ID } from '@/core/config/module-codes.config'
import { WORKFLOW_STATES } from '@/core/workflow/config/workflow-states.config'
import { lockShareRegisterUseCase, shareRegisterRepository } from '@/infrastructure/di/modules/land.di'

/**
 * GET /api/claims/share-register
 * Query share register entries by proposal_id or return latest active proposals
 */
export async function GET(req: NextRequest) {
  try {
    const auth = await authorizeApi(['claim.view', 'dashboard.view', 'project.view', '*'])
    if (!auth.success) return auth.response

    const { searchParams } = new URL(req.url)
    const proposal_id = searchParams.get('proposal_id')
    const search = searchParams.get('search')?.toLowerCase().trim() || ''

    const data = await shareRegisterRepository.getShareRegisterView(proposal_id || undefined, search)
    return ok(data)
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
    if (!auth.success) return auth.response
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
          'APPROVED',
        ],
        [ACQ_MODE_ID.RFCTLARR]: [
          WORKFLOW_STATES.LAND_SCHEDULE_RFCTLARR.SEC19_PUBLISHED,
          WORKFLOW_STATES.LAND_SCHEDULE_RFCTLARR.MUTATION_PENDING,
          WORKFLOW_STATES.LAND_SCHEDULE_RFCTLARR.PUBLISHED,
          'APPROVED',
        ],
        [ACQ_MODE_ID.DIRECT_PURCHASE]: [
          WORKFLOW_STATES.LAND_SCHEDULE_DP.DEED_EXECUTED,
          WORKFLOW_STATES.LAND_SCHEDULE_DP.COMPENSATION_PENDING,
          WORKFLOW_STATES.LAND_SCHEDULE_DP.MUTATION_PENDING,
          WORKFLOW_STATES.LAND_SCHEDULE_DP.PUBLISHED,
          'APPROVED',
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
          const khatians = await (db as any).khatian.findMany({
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

      try {
        const newEntry = await shareRegisterRepository.addEntry({
          proposal_id,
          schedule_id,
          owner_name,
          pan_no,
          owner_type,
          khatian_no,
          dept_code,
          actor: String(user.id || 'system'),
        })

        return ok({
          success: true,
          message: 'Share register entry added successfully',
          entry: newEntry,
        })
      } catch (err: any) {
        return badRequest(err.message || 'Failed to add share register entry')
      }
    }

    // ═══ 3. ACTION: LOCK SHARE REGISTER ═══
    if (action === 'lock') {
      if (!proposal_id) return badRequest('proposal_id is required for lock')

      const result = await lockShareRegisterUseCase.execute({
        proposal_id,
        actor: String(user.id || 'system'),
      })

      if (result.isFailure) {
        return badRequest(result.error as string)
      }

      return ok({
        success: true,
        message: 'Share Register successfully LOCKED. Citizen claim submission window is now officially opened.',
        locked_ts: Number(result.value.locked_ts),
        lockedCount: result.value.locked_count,
      })
    }

    // ═══ 4. ACTION: DELETE ENTRY ═══
    if (action === 'delete') {
      const { share_reg_id } = body
      if (!share_reg_id) return badRequest('share_reg_id is required')

      const result = await shareRegisterRepository.deleteEntry(share_reg_id)
      if (!result.success) {
        return badRequest(result.error || 'Failed to delete share register entry')
      }

      return ok({ success: true, message: 'Share register entry deleted' })
    }

    return badRequest(`Unknown action: ${action}`)
  } catch (err: any) {
    console.error('[API /api/claims/share-register POST] Error:', err)
    return serverError('Failed to process share register action', err?.message || String(err))
  }
}
