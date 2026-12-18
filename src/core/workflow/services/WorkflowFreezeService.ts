/**
 * src/core/workflow/services/WorkflowFreezeService.ts
 *
 * Module-agnostic workflow freeze status, assertion, batch lookup, and
 * idempotent freeze lifecycle orchestration.
 *
 * Zero module-specific imports, zero hardcoded day counts, zero direct Prisma calls.
 */

import { Result, Ok, Fail } from '@/core/result/Result'
import { nowEpoch } from '@/shared/utils/epoch'
import type {
  CreateWorkflowFreezeInput,
  FreezeStatusDTO,
  IWorkflowFreezeRepository,
  WorkflowFreezeRecord,
} from '@/core/workflow/repositories/IWorkflowFreezeRepository'
import { PrismaWorkflowFreezeRepository } from '@/infrastructure/persistence/repositories/PrismaWorkflowFreezeRepository'

export interface GetFreezeStatusOptions {
  windowDays?: number
  expiresAtTsOverride?: number | null
  tx?: unknown
  asOfTs?: number
}

export interface GetFreezeStatusBatchOptions {
  windowDays?: number
  expiresAtTsByEntity?: Record<string, number | null>
  tx?: unknown
  asOfTs?: number
}

export interface AssertEntityUnfrozenOptions {
  allowWhenWindowElapsed?: boolean
  windowDays?: number
  expiresAtTsOverride?: number | null
  blockReason?: string | null
  clearExpiredOnAllow?: boolean
  bypassActions?: string[]
  action?: string
  tx?: unknown
  asOfTs?: number
}

export class WorkflowFreezeService {
  constructor(
    private readonly repo: IWorkflowFreezeRepository = new PrismaWorkflowFreezeRepository()
  ) {}

  private computeStatus(
    freezes: WorkflowFreezeRecord[],
    nowTs: number,
    windowDays?: number,
    expiresAtTsOverride?: number | null
  ): FreezeStatusDTO {
    const activeFreeze = freezes[0] ?? null
    const totalWindowDays = windowDays ?? 0

    if (!activeFreeze) {
      return {
        isFrozen: false,
        freezeId: null,
        freezeType: null,
        reason: null,
        createdAtTs: null,
        expiresAtTs: null,
        remainingSeconds: 0,
        totalWindowDays,
        windowElapsed: false,
      }
    }

    const createdAtTs = Number(activeFreeze.created_ts)
    const expiresAtTs =
      expiresAtTsOverride !== undefined && expiresAtTsOverride !== null
        ? Number(expiresAtTsOverride)
        : totalWindowDays > 0
          ? createdAtTs + totalWindowDays * 86400
          : null

    const remainingSeconds =
      expiresAtTs !== null ? Math.max(0, expiresAtTs - nowTs) : 0
    const windowElapsed = expiresAtTs !== null && nowTs >= expiresAtTs

    return {
      isFrozen: true,
      freezeId: activeFreeze.freeze_id,
      freezeType: activeFreeze.freeze_type,
      reason: activeFreeze.reason,
      createdAtTs,
      expiresAtTs,
      remainingSeconds,
      totalWindowDays,
      windowElapsed,
    }
  }

  async getFreezeStatus(
    entityType: string,
    entityId: string,
    opts?: GetFreezeStatusOptions
  ): Promise<FreezeStatusDTO> {
    const nowTs = opts?.asOfTs ?? Number(nowEpoch())
    const freezes = await this.repo.findActiveFreezes(entityType, entityId, opts?.tx)
    return this.computeStatus(
      freezes,
      nowTs,
      opts?.windowDays,
      opts?.expiresAtTsOverride
    )
  }

  async getFreezeStatusBatch(
    entityType: string,
    entityIds: string[],
    opts?: GetFreezeStatusBatchOptions
  ): Promise<Record<string, FreezeStatusDTO>> {
    const uniqueIds = Array.from(new Set(entityIds.filter(Boolean)))
    if (uniqueIds.length === 0) return {}

    const nowTs = opts?.asOfTs ?? Number(nowEpoch())
    const freezes = await this.repo.findActiveFreezesBatch(
      entityType,
      uniqueIds,
      opts?.tx
    )

    const grouped = new Map<string, WorkflowFreezeRecord[]>()
    for (const freeze of freezes) {
      const list = grouped.get(freeze.entity_id) ?? []
      list.push(freeze)
      grouped.set(freeze.entity_id, list)
    }

    const result: Record<string, FreezeStatusDTO> = {}
    for (const id of uniqueIds) {
      result[id] = this.computeStatus(
        grouped.get(id) ?? [],
        nowTs,
        opts?.windowDays,
        opts?.expiresAtTsByEntity?.[id]
      )
    }

    return result
  }

  async assertEntityUnfrozen(
    entityType: string,
    entityId: string,
    opts?: AssertEntityUnfrozenOptions
  ): Promise<Result<void>> {
    if (
      opts?.action &&
      opts?.bypassActions?.some(
        (allowed) => allowed.toUpperCase() === opts.action!.toUpperCase()
      )
    ) {
      return Ok(undefined)
    }

    const status = await this.getFreezeStatus(entityType, entityId, {
      windowDays: opts?.windowDays,
      expiresAtTsOverride: opts?.expiresAtTsOverride,
      tx: opts?.tx,
      asOfTs: opts?.asOfTs,
    })

    if (!status.isFrozen) {
      return Ok(undefined)
    }

    if (opts?.allowWhenWindowElapsed && status.windowElapsed) {
      if (opts.blockReason && opts.blockReason.trim().length > 0) {
        return Fail(`ENTITY_FROZEN: ${opts.blockReason.trim()}`)
      }
      if (opts.clearExpiredOnAllow && status.freezeId) {
        await this.repo.clearFreeze(
          status.freezeId,
          nowEpoch(),
          'Statutory freeze window elapsed at transition',
          opts.tx
        )
      }
      return Ok(undefined)
    }

    const remainingDays =
      status.remainingSeconds > 0 ? Math.ceil(status.remainingSeconds / 86400) : 0
    const timeNote =
      status.expiresAtTs !== null
        ? status.windowElapsed
          ? ' (statutory window elapsed, pending clearance)'
          : ` (${remainingDays} day(s) remaining)`
        : ''

    return Fail(
      `ENTITY_FROZEN: ${status.reason || 'Entity has an active workflow freeze'}${timeNote}`
    )
  }

  async createOrGetActiveFreeze(
    input: CreateWorkflowFreezeInput & { tx?: unknown }
  ): Promise<WorkflowFreezeRecord> {
    const existing = await this.repo.findActiveFreezes(
      input.entityType,
      input.entityId,
      input.tx
    )
    const matching = existing.find((f) => f.freeze_type === input.freezeType)
    if (matching) {
      return matching
    }

    return this.repo.createFreeze(
      {
        entityType: input.entityType,
        entityId: input.entityId,
        freezeType: input.freezeType,
        reason: input.reason,
        createdTs: input.createdTs,
      },
      input.tx
    )
  }

  async clearFreeze(
    freezeId: string,
    clearedTs: bigint,
    clearedReason: string,
    tx?: unknown
  ): Promise<WorkflowFreezeRecord | null> {
    return this.repo.clearFreeze(freezeId, clearedTs, clearedReason, tx)
  }
}

export const workflowFreezeService = new WorkflowFreezeService()
