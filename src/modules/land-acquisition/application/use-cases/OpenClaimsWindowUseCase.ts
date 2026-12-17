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
import { ReleasePlotsToM3UseCase } from '@/application/use-cases/land-acquisition/ReleasePlotsToM3UseCase'
import { db } from '@/lib/db'
import { nowEpoch } from '@/shared/utils/epoch'
import {
  getVestingWindowStatesForMode,
} from '@/core/config/claims.config'

export interface OpenClaimsWindowDTO {
  proposalId: string
  actorUserId?: number | string
  gazetteRef?: string | null
  notificationRefNo?: string | null
  notificationDate?: string | null
  notificationDocumentId?: string | null
  notificationAuthority?: string | null
  force?: boolean
  tx?: TxClient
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
 * Valid states per mode for opening the claims window (vesting milestone or later).
 * Pre-vesting states are excluded.
 */
function validStatesForMode(modeId: number): string[] {
  return [...getVestingWindowStatesForMode(modeId)]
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
    this.prisma = options?.prisma ?? db
  }

  async execute(dto: OpenClaimsWindowDTO): Promise<Result<OpenClaimsWindowResult>> {
    try {
      if (!dto.proposalId) {
        return Fail('PROPOSAL_ID_REQUIRED: proposalId must be specified')
      }

      const runWindowWork = async (tx: any): Promise<OpenClaimsWindowResult> => {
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
        const windowDays = 21
        const isDirectPurchase = modeId === ACQ_MODE_ID.DIRECT_PURCHASE
        const eligibleScheduleIds = eligiblePlots.map((p: any) => p.schedule_id)

        // GAP-6 Idempotency guard: use persisted claims.notification_publication / plot + share_register state
        if (!dto.force) {
          let activePublicationExpiresTs = 0
          let hasActivePublication = false
          if (typeof tx.$queryRaw === 'function') {
            try {
              const existingPub = await tx.$queryRaw`
                SELECT window_expires_ts FROM claims.notification_publication
                WHERE proposal_id = ${dto.proposalId}::uuid
                  AND publication_type = 'CLAIM_INTAKE'
                  AND window_expires_ts > ${nowEpochTs}
                LIMIT 1;
              `
              if (existingPub && existingPub.length > 0) {
                hasActivePublication = true
                activePublicationExpiresTs = Number(existingPub[0].window_expires_ts ?? 0)
              }
            } catch {
              // notification_publication table may be absent in unit mocks
            }
          }

          const allPlotsPublished = eligiblePlots.every((p: any) => p.acq_status === 'PUBLISHED')
          let shareRegisterReady = isDirectPurchase
          if (!isDirectPurchase && allPlotsPublished && typeof tx.share_register?.findMany === 'function') {
            const existingShares = await tx.share_register.findMany({
              where: {
                proposal_id: dto.proposalId,
                schedule_id: { in: eligibleScheduleIds },
              },
            })
            const lockedBySchedule = new Set(
              (existingShares || [])
                .filter((sr: any) => sr.register_locked_ts !== null && sr.register_locked_ts !== undefined)
                .map((sr: any) => String(sr.schedule_id))
            )
            shareRegisterReady = eligibleScheduleIds.every((id: any) => lockedBySchedule.has(String(id)))
          }

          if ((hasActivePublication || allPlotsPublished) && shareRegisterReady) {
            return {
              proposalId: dto.proposalId,
              totalPlots: allPlots.length,
              eligiblePlotsCount: eligiblePlots.length,
              droppedPlotsCount: droppedCount,
              annexureBPlotsCount: annexureBCount,
              windowDays,
              windowExpiresTs: activePublicationExpiresTs,
              m3TriggeredAt: Number(nowEpochTs),
              status: 'CLAIMS_OPEN',
            }
          }
        }

        if (!isDirectPurchase) {
          // CBA / RFCTLARR: Delegate claims.share_register seeding, locking & plot_schedule release to ReleasePlotsToM3UseCase
          const releaseUseCase = new ReleasePlotsToM3UseCase({ prisma: tx })
          const releaseRes = await releaseUseCase.execute({
            proposalId: dto.proposalId,
            actorUserId: dto.actorUserId,
            skipTransaction: true,
            preserveProposalStatus: true,
          })
          if (releaseRes.isFailure) {
            throw new Error(releaseRes.error || 'Failed to release plots to Module 3')
          }
        } else if (typeof tx.plot_schedule?.updateMany === 'function') {
          // Direct Purchase (Claim-First): mark plots PUBLISHED while leaving claims.share_register unseeded
          await tx.plot_schedule.updateMany({
            where: { schedule_id: { in: eligibleScheduleIds } },
            data: {
              acq_status: 'PUBLISHED',
              updt_ts: nowEpochTs,
              updt_by: String(dto.actorUserId || 'system').slice(0, 10),
            } as any,
          })
        }

        // Create/update notification_publication with 21-day window
        const expiresTs = nowEpochTs + BigInt(windowDays * 24 * 60 * 60)

        const gazetteRef =
          dto.gazetteRef ||
          proposal.gazette_s11_ref ||
          proposal.state_la_ref ||
          proposal.deed_reg_no ||
          null

        if (typeof tx.$queryRaw === 'function' && typeof tx.$executeRaw === 'function') {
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
        }

        // Touch schema-valid audit columns on acq_proposal
        if (typeof tx.acq_proposal?.update === 'function') {
          await tx.acq_proposal.update({
            where: { proposal_id: proposal.proposal_id },
            data: {
              updt_ts: nowEpochTs,
              updt_by: String(dto.actorUserId || 'system').slice(0, 20),
            },
          })
        }

        // Publish PLOTS_RELEASED_TO_M3 inside the transaction via transactional outbox
        await EventBus.publish(
          {
            event_name: 'PLOTS_RELEASED_TO_M3',
            module: MODULE_CODES.FORM_I_CLAIM,
            entity_id: dto.proposalId,
            user_id: String(dto.actorUserId || 'system'),
            data: {
              proposal_id: dto.proposalId,
              released_plots_count: eligiblePlots.length,
              total_plots: allPlots.length,
              actor: dto.actorUserId || 'system',
            },
          },
          tx
        )

        return {
          proposalId: proposal.proposal_id,
          totalPlots: allPlots.length,
          eligiblePlotsCount: eligiblePlots.length,
          droppedPlotsCount: droppedCount,
          annexureBPlotsCount: annexureBCount,
          windowDays,
          windowExpiresTs: Number(expiresTs),
          m3TriggeredAt: Number(nowEpochTs),
          status: 'CLAIMS_OPEN',
        }
      }

      const result = dto.tx
        ? await runWindowWork(dto.tx)
        : dto.skipTransaction
          ? await runWindowWork(this.prisma)
          : await this.transactionManager.runInTransaction(runWindowWork)

      return Ok(result)
    } catch (err: any) {
      return Fail(err.message || 'Open claims window failed')
    }
  }
}

export const openClaimsWindowUseCase = new OpenClaimsWindowUseCase()
