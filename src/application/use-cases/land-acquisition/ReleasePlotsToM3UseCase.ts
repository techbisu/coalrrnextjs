/**
 * src/application/use-cases/land-acquisition/ReleasePlotsToM3UseCase.ts
 *
 * Clean Architecture Use Case: Release Unencumbered Land Acquisition Plots to Module 3 (Claims).
 * Materializes verified plot schedule slices into claims.share_register upon terminal publication
 * or physical possession handover, locking the available acreage and enabling seamless citizen intake.
 */

import { IUseCase, Result, Ok, Fail } from '@/core'
import { MODULE_CODES, ACQ_MODE_ID } from '@/core/config/module-codes.config'
import { nowEpoch } from '@/shared/utils/epoch'
import { v4 as randomUUID } from 'uuid'
import { ITransactionManager, TxClient } from '@/core/database/ITransactionManager'

export interface ReleasePlotsToM3Request {
  proposalId: string
  actorUserId?: number | string
  skipTransaction?: boolean
  targetStatus?: string
}

export interface ReleasePlotsToM3Result {
  proposalId: string
  releasedPlotsCount: number
  totalSlicesCreated: number
  totalAcreageLocked: number
  status: 'RELEASED'
}

import { PrismaTransactionManager } from '@/infrastructure/persistence/PrismaTransactionManager'
import { db } from '@/lib/db'

export class ReleasePlotsToM3UseCase
  implements IUseCase<ReleasePlotsToM3Request, ReleasePlotsToM3Result>
{
  private transactionManager: ITransactionManager
  private eventBus?: { publish: (event: any, tx?: any) => Promise<void> }
  private prismaClient?: any

  constructor(options?: {
    prisma?: any
    transactionManager?: ITransactionManager
    eventBus?: { publish: (event: any, tx?: any) => Promise<void> }
  }) {
    this.prismaClient = options?.prisma
    this.transactionManager =
      options?.transactionManager ??
      (options?.prisma
        ? {
            runInTransaction: async (fn: (tx: any) => Promise<any>) => fn(options.prisma),
          }
        : new PrismaTransactionManager())
    this.eventBus = options?.eventBus
  }

  private async getTransactionManager(): Promise<ITransactionManager> {
    return this.transactionManager
  }

  private getSharedClient(): any {
    return this.prismaClient ?? db
  }

  async execute(request: ReleasePlotsToM3Request): Promise<Result<ReleasePlotsToM3Result>> {
    try {
      const { proposalId, actorUserId, targetStatus } = request
      if (!proposalId) {
        return Fail('PROPOSAL_ID_REQUIRED: proposalId must be specified to release plots to Module 3')
      }

      const txManager = await this.getTransactionManager()

      if (!request.skipTransaction) {
        return await txManager.runInTransaction(async (txClient: TxClient) => {
          return await this.executeRelease(txClient, proposalId, actorUserId, targetStatus)
        })
      } else {
        const client = await this.getSharedClient()
        return await this.executeRelease(client, proposalId, actorUserId, targetStatus)
      }
    } catch (err: any) {
      return Fail(`RELEASE_PLOTS_TO_M3_FAILED: ${err.message}`)
    }
  }

  private async executeRelease(
    txClient: TxClient,
    proposalId: string,
    actorUserId?: number | string,
    targetStatus?: string
  ): Promise<Result<ReleasePlotsToM3Result>> {
    const client = txClient as any
    // 1. Fetch land acquisition proposal
    const proposal = await client.acq_proposal.findUnique({
      where: { proposal_id: proposalId },
    })

    if (!proposal) {
      return Fail(`PROPOSAL_NOT_FOUND: Land acquisition proposal "${proposalId}" not found`)
    }

    // 2. Query verified plot schedules (excluding Annexure B per BR-9 Golden Invariant)
    const rawSchedules = await client.plot_schedule.findMany({
      where: {
        proposal_id: proposalId,
        del_ts: null,
        NOT: [
          { annexure_state: 'B' },
          { annexure_state: 'ANNEXURE_B' },
        ],
      },
    })

    const schedules = (rawSchedules || []).filter((sched: any) => {
      if (sched.acq_status === 'DROPPED') return false
      if (sched.annexure_state === 'B' || sched.annexure_state === 'ANNEXURE_B') return false
      const totalRor = Number(sched.total_ror_area || 0)
      const prevPurchased = Number(sched.previously_purchased_area || 0)
      if (prevPurchased >= totalRor && totalRor > 0) return false
      const availArea = Number(
        sched.available_area !== null && sched.available_area !== undefined
          ? sched.available_area
          : totalRor - prevPurchased
      )
      return availArea > 0
    })

    if (!schedules || schedules.length === 0) {
      return Fail(`NO_PLOTS_FOUND: No unencumbered plot schedules found for proposal "${proposalId}" to release`)
    }

    let totalSlicesCreated = 0
    let totalAcreageLocked = 0
    const actor = String(actorUserId || 'system')
    const epoch = nowEpoch()

    // 3. Atomically populate claims.share_register slices and lock acreage
    for (const sched of schedules) {
      const totalRor = Number(sched.total_ror_area || 0)
      const prevPurchased = Number(sched.previously_purchased_area || 0)
      const availArea = Number(
        sched.available_area !== null && sched.available_area !== undefined
          ? sched.available_area
          : totalRor - prevPurchased
      )
      totalAcreageLocked += availArea

      // Check if share register entry already exists
      const existing = await client.share_register?.findFirst?.({
        where: {
          proposal_id: proposalId,
          schedule_id: sched.schedule_id,
        },
      })

      if (!existing && client.share_register?.create) {
        const shareRegId = `SRG-${randomUUID().slice(0, 8).toUpperCase()}`
        await client.share_register.create({
          data: {
            share_reg_id: shareRegId,
            proposal_id: proposalId,
            schedule_id: sched.schedule_id,
            acq_mode_id: BigInt(proposal.acq_mode_id ?? ACQ_MODE_ID.CBA),
            plot_id: sched.plot_id ?? sched.schedule_id,
            owner_type: 'CITIZEN',
            share_status: 'UNCLAIMED',
            entry_by: actor,
            entry_ts: epoch,
          },
        })
        totalSlicesCreated++
      }

      // Mark plot schedule as PUBLISHED in Module 3
      if (client.plot_schedule?.update) {
        await client.plot_schedule.update({
          where: { schedule_id: sched.schedule_id },
          data: {
            acq_status: 'PUBLISHED',
            updt_by: actor,
            updt_ts: epoch,
          },
        })
      }
    }

    // 4. Update proposal status
    const updatedStatus = targetStatus || proposal.overall_status || 'PUBLISHED'
    if (client.acq_proposal?.update) {
      await client.acq_proposal.update({
        where: { proposal_id: proposalId },
        data: {
          overall_status: updatedStatus,
          updt_by: actor,
          updt_ts: epoch,
        },
      })
    }

    // 5. Emit domain event for Module 3 intake enablement
    const eventPayload = {
      event_name: 'PLOTS_RELEASED_TO_M3',
      module: MODULE_CODES.FORM_I_CLAIM,
      entity_id: proposalId,
      timestamp: Date.now(),
      data: {
        proposal_id: proposalId,
        released_plots_count: schedules.length,
        total_slices_created: totalSlicesCreated,
        total_acreage_locked: totalAcreageLocked,
      },
    }

    if (this.eventBus) {
      await this.eventBus.publish(eventPayload, client)
    }

    return Ok({
      proposalId,
      releasedPlotsCount: schedules.length,
      totalSlicesCreated,
      totalAcreageLocked,
      status: 'RELEASED',
    })
  }
}
