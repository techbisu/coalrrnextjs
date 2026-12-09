/**
 * src/modules/land-acquisition/application/use-cases/FreezeAcquisitionBaselineUseCase.ts
 *
 * Captures the satellite baseline freeze at the declaration milestone:
 *   - CBA: SECTION_9_NOTIFICATION (→ GAZETTE_S9_PUBLISHED)
 *   - RFCTLARR: SEC_19_NOTIFIED (→ SEC_19_PUBLISHED)
 *   - DP: DEED_EXECUTED (→ DEED_EXECUTED)
 *
 * Idempotent: short-circuits if satellite_freeze row already exists for the
 * proposal + trigger_event pair.
 */

import { IUseCase } from '@/core/interfaces/UseCase.interface'
import { Result, Ok, Fail } from '@/core/result/Result'
import { ITransactionManager, TxClient } from '@/core/database/ITransactionManager'
import { PrismaTransactionManager } from '@/infrastructure/persistence/PrismaTransactionManager'
import { MODULE_CODES, ACQ_MODE_ID } from '@/core/config/module-codes.config'
import { WORKFLOW_STATES } from '@/core/workflow/config/workflow-states.config'
import { nowEpoch } from '@/shared/utils/epoch'
import crypto from 'crypto'

export interface FreezeAcquisitionBaselineDTO {
  proposalId: string
  actorUserId?: number | string
  triggerEvent: 'SECTION_9_NOTIFIED' | 'SEC_19_NOTIFIED' | 'DEED_EXECUTED'
  skipTransaction?: boolean
}

export interface FreezeAcquisitionBaselineResult {
  proposalId: string
  triggerEvent: string
  freezeCaptured: boolean
  imageryHash: string
  imageryPath: string
}

/**
 * Maps acquisition mode to its declaration (freeze) milestone trigger event.
 */
function freezeTriggerEventForMode(modeId: number): string {
  if (modeId === ACQ_MODE_ID.CBA) return 'SECTION_9_NOTIFIED'
  if (modeId === ACQ_MODE_ID.RFCTLARR) return 'SEC_19_NOTIFIED'
  return 'DEED_EXECUTED'
}

export class FreezeAcquisitionBaselineUseCase
  implements IUseCase<FreezeAcquisitionBaselineDTO, FreezeAcquisitionBaselineResult>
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

  async execute(
    dto: FreezeAcquisitionBaselineDTO
  ): Promise<Result<FreezeAcquisitionBaselineResult>> {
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
        const triggerEvent =
          dto.triggerEvent || freezeTriggerEventForMode(modeId)

        // Idempotency: skip if freeze already captured
        const existing = await tx.satellite_freeze.findFirst({
          where: {
            proposal_id: dto.proposalId,
            trigger_event: triggerEvent,
          },
        })
        if (existing) {
          return {
            proposalId: dto.proposalId,
            triggerEvent,
            freezeCaptured: false,
            imageryHash: existing.imagery_hash,
            imageryPath: existing.imagery_path,
          } as any
        }

        // Query eligible plots for baseline data
        const allPlots = await tx.plot_schedule.findMany({
          where: {
            proposal_id: dto.proposalId,
            del_ts: null,
          },
          orderBy: [{ mouza_lgd: 'asc' }, { plot_no: 'asc' }],
        })

        const plotData = JSON.stringify(
          allPlots.map((p: any) => ({
            plot_no: p.plot_no,
            mouza_lgd: p.mouza_lgd != null ? String(p.mouza_lgd) : null,
            available_area: p.available_area != null ? Number(p.available_area) : null,
          }))
        )
        const imageryHash = crypto.createHash('sha256').update(plotData).digest('hex')
        const imageryPath = `/storage/satellite/${proposal.proposal_id}/${triggerEvent}.tif`
        const capturedTs = nowEpoch()
        const actor = String(dto.actorUserId || 'system').slice(0, 64)

        await tx.satellite_freeze.create({
          data: {
            proposal_id: proposal.proposal_id,
            trigger_event: triggerEvent,
            imagery_path: imageryPath,
            imagery_hash: imageryHash,
            captured_ts: capturedTs,
            created_by: actor,
          } as any,
        })

        await tx.acq_proposal.update({
          where: { proposal_id: proposal.proposal_id },
          data: {
            freeze_dt: new Date(),
            updt_ts: capturedTs,
            updt_by: String(dto.actorUserId || 'system').slice(0, 20),
          } as any,
        })

        return {
          proposalId: proposal.proposal_id,
          triggerEvent,
          freezeCaptured: true,
          imageryHash,
          imageryPath,
        } as any
      })

      return Ok(result)
    } catch (err: any) {
      return Fail(err.message || 'Freeze acquisition baseline failed')
    }
  }
}

export const freezeAcquisitionBaselineUseCase = new FreezeAcquisitionBaselineUseCase()
