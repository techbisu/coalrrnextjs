/**
 * src/modules/land-acquisition/application/use-cases/OpenClaimsWindowUseCase.ts
 *
 * Opens the citizen claims window at the vesting milestone:
 *   - CBA: SECTION_11_NOTIFICATION (→ GAZETTE_S11_PUBLISHED)
 *   - RFCTLARR: SEC_19_NOTIFIED (→ SEC_19_PUBLISHED)
 *   - DP: DEED_EXECUTED (→ DEED_EXECUTED)
 *
 * Marks eligible plots PUBLISHED-for-claims, creates notification_publication
 * with 21-day window, emits PLOTS_RELEASED_TO_M3, stamps m3_triggered_at.
 *
 * Idempotent (GAP-6): short-circuits if m3_triggered_at is set and the
 * CLAIM_INTAKE window is still open; requires explicit force flag to override.
 */

import { IUseCase } from '@/core/interfaces/UseCase.interface'
import { Result, Ok, Fail } from '@/core/result/Result'
import { ITransactionManager, TxClient } from '@/core/database/ITransactionManager'
import { PrismaTransactionManager } from '@/infrastructure/persistence/PrismaTransactionManager'
import { EventBus } from '@/core/notifications/EventBus'
import { MODULE_CODES, ACQ_MODE_ID, CHECKABLE_ENTITY_TYPES } from '@/core/config/module-codes.config'
import { WORKFLOW_STATES } from '@/core/workflow/config/workflow-states.config'
import { nowEpoch } from '@/shared/utils/epoch'
import crypto from 'crypto'

export interface OpenClaimsWindowDTO {
  proposalId: string
  actorUserId?: number | string
  gazetteRef?: string | null
  notificationRefNo?: string | null
  notificationDate?: string | null
  notificationDocumentId?: string | null
  notificationAuthority?: string | null
  force?: boolean
  skipTransaction?: boolean
}

export interface OpenClaimsWindowResult {
  proposalId: string
  totalPlots: number
  eligiblePlotsCount: number
  droppedPlotsCount: number
  annexureBPlotsCount: number
  windowDays: number
  windowExpiresTs: number
  m3TriggeredAt: number
  status: 'CLAIMS_OPEN'
}

/**
 * Maps acquisition mode to its vesting (claims-open) milestone trigger event.
 */
function vestingTriggerEventForMode(modeId: number): string {
  if (modeId === ACQ_MODE_ID.CBA) return 'SECTION_11_NOTIFIED'
  if (modeId === ACQ_MODE_ID.RFCTLARR) return 'SEC_19_NOTIFIED'
  return 'DEED_EXECUTED'
}

/**
 * Valid states per mode for opening the claims window (vesting milestone or later).
 * Pre-vesting states are excluded.
 */
function validStatesForMode(modeId: number): string[] {
  if (modeId === ACQ_MODE_ID.CBA) {
    return [
      WORKFLOW_STATES.LAND_SCHEDULE_CBA.GAZETTE_S11_PUBLISHED,
      WORKFLOW_STATES.LAND_SCHEDULE_CBA.MUTATION_PENDING,
      WORKFLOW_STATES.LAND_SCHEDULE_CBA.PUBLISHED,
    ]
  }
  if (modeId === ACQ_MODE_ID.RFCTLARR) {
    return [
      WORKFLOW_STATES.LAND_SCHEDULE_RFCTLARR.SEC19_PUBLISHED,
      WORKFLOW_STATES.LAND_SCHEDULE_RFCTLARR.MUTATION_PENDING,
      WORKFLOW_STATES.LAND_SCHEDULE_RFCTLARR.PUBLISHED,
    ]
  }
  // Direct Purchase (Mode 6) and other consensual / deed-based modes
  return [
    WORKFLOW_STATES.LAND_SCHEDULE_DP.DEED_EXECUTED,
    WORKFLOW_STATES.LAND_SCHEDULE_DP.COMPENSATION_PENDING,
    WORKFLOW_STATES.LAND_SCHEDULE_DP.MUTATION_PENDING,
    WORKFLOW_STATES.LAND_SCHEDULE_DP.PUBLISHED,
  ]
}

export class OpenClaimsWindowUseCase
  implements IUseCase<OpenClaimsWindowDTO, OpenClaimsWindowResult>
{
  private readonly transactionManager: ITransactionManager
  private readonly prisma: any

  constructor(options?: {
    transactionManager?: ITransactionManager
    prisma?: any
  }) {
    this.transactionManager = options?.transactionManager ?? new PrismaTransactionManager()
    this.prisma = options?.prisma ?? (globalThis as any).db
  }

  async execute(dto: OpenClaimsWindowDTO): Promise<Result<OpenClaimsWindowResult>> {
    try {
      if (!dto.proposalId) {
        return Fail('PROPOSAL_ID_REQUIRED: proposalId must be specified')
      }

      const result = await this.transactionManager.runInTransaction(async (tx: any) => {
        const proposal = await tx.acq_proposal.findUnique({
          where: { proposal_id: dto.proposalId },
        })
        if (!proposal) {
          throw new Error(`PROPOSAL_NOT_FOUND: ${dto.proposalId}`)
        }

        const modeId = Number(proposal.acq_mode_id)
        const currentStatus = proposal.overall_status || ''
        const validStates = validStatesForMode(modeId)

        if (!validStates.includes(currentStatus)) {
          throw new Error(
            `PROPOSAL_NOT_STATUTORILY_VESTED: Proposal is at status "${currentStatus}". ` +
            `Claims window opens at vesting milestone.`
          )
        }

        // GAP-6: Idempotency guard — if m3_triggered_at is set and window still open, short-circuit
        if (!dto.force && proposal.m3_triggered_at) {
          try {
            const existingPub = await tx.$queryRaw`
              SELECT window_expires_ts FROM claims.notification_publication
              WHERE proposal_id = ${dto.proposalId}::uuid
                AND publication_type = 'CLAIM_INTAKE'
                AND window_expires_ts > ${nowEpoch()}
              LIMIT 1;
            `
            if (existingPub && existingPub.length > 0) {
              return {
                proposalId: dto.proposalId,
                totalPlots: 0,
                eligiblePlotsCount: 0,
                droppedPlotsCount: 0,
                annexureBPlotsCount: 0,
                windowDays: 21,
                windowExpiresTs: 0,
                m3TriggeredAt: Number(proposal.m3_triggered_at),
                status: 'CLAIMS_OPEN'
              } as any
            }
          } catch {
            // publication table may not exist; proceed anyway
          }
        }

        // Query all active plot schedules
        const allPlots = await tx.plot_schedule.findMany({
          where: {
            proposal_id: dto.proposalId,
            del_ts: null,
          },
          orderBy: [{ mouza_lgd: 'asc' }, { plot_no: 'asc' }],
        })

        if (!allPlots || allPlots.length === 0) {
          throw new Error(`NO_PLOTS_FOUND: No active plot schedules found`)
        }

        // Filter eligible plots under Contract C3 / BR-9
        let droppedCount = 0
        let annexureBCount = 0
        const eligiblePlots: any[] = []

        for (const p of allPlots) {
          const totalRor = Number(p.total_ror_area || 0)
          const prevPurchased = Number(p.previously_purchased_area || 0)
          const avail =
            p.available_area !== null && p.available_area !== undefined
              ? Number(p.available_area)
              : totalRor - prevPurchased

          if (p.acq_status === 'DROPPED') {
            droppedCount++
          } else if (
            p.annexure_state === 'B' ||
            p.annexure_state === 'ANNEXURE_B' ||
            prevPurchased >= totalRor
          ) {
            annexureBCount++
          } else if (avail > 0) {
            eligiblePlots.push(p)
          }
        }

        if (eligiblePlots.length === 0) {
          throw new Error(
            `NO_ELIGIBLE_PLOTS: No eligible plots under Contract C3 / BR-9 ` +
            `(Total: ${allPlots.length}, Dropped: ${droppedCount}, Annexure B: ${annexureBCount})`
          )
        }

        const nowEpochTs = nowEpoch()
        const eligibleScheduleIds = eligiblePlots.map((p: any) => p.schedule_id)

        // Mark eligible plots PUBLISHED-for-claims
        await tx.plot_schedule.updateMany({
          where: { schedule_id: { in: eligibleScheduleIds } },
          data: {
            acq_status: 'PUBLISHED',
            updt_ts: nowEpochTs,
            updt_by: String(dto.actorUserId || 'system').slice(0, 10),
          } as any,
        })

        // Resolve pool_id from proposal's project (employment_nominee_pool links via proj_cd)
        let poolId = ''
        try {
          const pool = await tx.employment_nominee_pool.findFirst({
            where: { proj_cd: proposal.proj_cd },
            select: { pool_id: true },
          })
          poolId = pool?.pool_id || ''
        } catch {
          // pool may not exist yet; share register entries will use empty pool_id
        }

        // POPULATE SHARE REGISTER at vesting milestone (CBA/RFCTLARR/DP)
        // Creates UNCLAIMED slices so citizens can submit Form-I claims against them
        const existingShares = await tx.employment_nominee_pool_contribution.findMany({
          where: {
            proposal_id: dto.proposalId,
          },
        })

        if (existingShares.length === 0 && poolId) {
          const shareRegisterEntries = eligiblePlots.map((p: any) => ({
            id: crypto.randomUUID(),
            pool_id: poolId,
            share_reg_id: `SRG-${dto.proposalId}-${p.schedule_id}`,
            proposal_id: dto.proposalId,
            schedule_id: p.schedule_id,
            form_i_claim_id: null,
            share_acres: p.available_area != null ? Number(p.available_area) : Number(p.total_ror_area || 0) - Number(p.previously_purchased_area || 0),
            status: 'UNCLAIMED',
            owner_type: 'CITIZEN',
            nomination_source: 'PORTAL',
            entry_by: String(dto.actorUserId || 'system'),
          } as any))

          if (shareRegisterEntries.length > 0) {
            await tx.employment_nominee_pool_contribution.createMany({
              data: shareRegisterEntries,
            })
          }
        }

        // Lock share register (stamp register_locked_ts) so Gate 3 in SubmitClaimUseCase passes
        await tx.employment_nominee_pool.updateMany({
          where: { proposal_id: dto.proposalId },
          data: {
            register_locked_ts: nowEpochTs,
            register_locked_by: String(dto.actorUserId || 'system'),
          } as any,
        })

        // Create/update notification_publication with 21-day window
        const windowDays = 21
        const expiresTs = nowEpochTs + BigInt(windowDays * 24 * 60 * 60)

        const gazetteRef =
          dto.gazetteRef ||
          proposal.gazette_s11_ref ||
          proposal.state_la_ref ||
          proposal.deed_reg_no ||
          null

        try {
          const existingPub = await tx.$queryRaw`
            SELECT publication_id FROM claims.notification_publication
            WHERE proposal_id = ${dto.proposalId}::uuid
              AND publication_type = 'CLAIM_INTAKE'
            LIMIT 1;
          `

          if (!existingPub || existingPub.length === 0) {
            await tx.$executeRaw`
              INSERT INTO claims.notification_publication (
                publication_type, entity_type, entity_id, proposal_id,
                window_days, published_ts, window_expires_ts, is_window_clear, gazette_ref
              ) VALUES (
                'CLAIM_INTAKE', ${CHECKABLE_ENTITY_TYPES.ACQ_LAND_SCHEDULE},
                ${dto.proposalId}::uuid, ${dto.proposalId}::uuid,
                ${windowDays}, ${nowEpochTs}, ${expiresTs}, false, ${gazetteRef}
              );
            `
          } else {
            await tx.$executeRaw`
              UPDATE claims.notification_publication
              SET published_ts = ${nowEpochTs},
                  window_expires_ts = ${expiresTs},
                  is_window_clear = false,
                  gazette_ref = COALESCE(${gazetteRef}, gazette_ref)
              WHERE proposal_id = ${dto.proposalId}::uuid AND publication_type = 'CLAIM_INTAKE';
            `
          }
        } catch (pubErr: any) {
          console.warn('[OpenClaimsWindowUseCase] notification_publication warning:', pubErr?.message)
        }

        // Update proposal with m3 trigger info
        await tx.acq_proposal.update({
          where: { proposal_id: proposal.proposal_id },
          data: {
            m3_triggered_at: new Date(),
            m3_triggered_by: String(dto.actorUserId || 'system'),
            updt_ts: nowEpochTs,
            updt_by: String(dto.actorUserId || 'system').slice(0, 20),
            ...(dto.notificationRefNo ? { m3_notification_ref_no: dto.notificationRefNo } : {}),
            ...(dto.notificationDate ? { m3_notification_date: new Date(dto.notificationDate) } : {}),
            ...(dto.notificationDocumentId ? { m3_notification_doc_id: dto.notificationDocumentId } : {}),
            ...(dto.notificationAuthority ? { m3_notification_authority: dto.notificationAuthority } : {}),
          } as any,
        })

        return {
          proposalId: proposal.proposal_id,
          totalPlots: allPlots.length,
          eligiblePlotsCount: eligiblePlots.length,
          droppedPlotsCount: droppedCount,
          annexureBPlotsCount: annexureBCount,
          windowDays,
          windowExpiresTs: Number(expiresTs),
          m3TriggeredAt: nowEpochTs,
          status: 'CLAIMS_OPEN'
        } as any
      })

      // Emit domain events outside transaction (after commit)
      await EventBus.publish({
        event_name: 'PLOTS_RELEASED_TO_M3',
        module: MODULE_CODES.FORM_I_CLAIM,
        entity_id: dto.proposalId,
        user_id: String(dto.actorUserId || 'system'),
        data: {
          proposal_id: dto.proposalId,
          released_plots_count: result.eligiblePlotsCount,
          total_plots: result.totalPlots,
          actor: dto.actorUserId || 'system',
        },
      })

      return Ok(result)
    } catch (err: any) {
      return Fail(err.message || 'Open claims window failed')
    }
  }
}

export const openClaimsWindowUseCase = new OpenClaimsWindowUseCase()
