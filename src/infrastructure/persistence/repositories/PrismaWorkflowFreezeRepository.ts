/**
 * src/infrastructure/persistence/repositories/PrismaWorkflowFreezeRepository.ts
 *
 * Prisma repository adapter for `disbursement.workflow_freeze`.
 * 100% module-agnostic: normalizes entityType via `normalizeCheckableEntityType`
 * with canonical/uppercase/lowercase variants and zero module-specific branching.
 */

import { db } from '@/lib/db'
import { normalizeCheckableEntityType } from '@/core/config/module-codes.config'
import type {
  CreateWorkflowFreezeInput,
  IWorkflowFreezeRepository,
  WorkflowFreezeRecord,
} from '@/core/workflow/repositories/IWorkflowFreezeRepository'

function normalizeEntityTypeSafe(entityType: string): string {
  try {
    return normalizeCheckableEntityType(entityType)
  } catch {
    return entityType.trim()
  }
}

function buildEntityTypeVariants(entityType: string): string[] {
  const trimmed = String(entityType || '').trim()
  const canonical = normalizeEntityTypeSafe(trimmed)
  return Array.from(
    new Set(
      [
        trimmed,
        canonical,
        canonical.toLowerCase(),
        canonical.toUpperCase(),
      ].filter((v) => v.length > 0)
    )
  )
}

function filterActiveRows(rows: unknown): WorkflowFreezeRecord[] {
  if (!Array.isArray(rows)) return []
  return rows.filter(
    (r: any) => r && (!r.status || String(r.status).toUpperCase() === 'ACTIVE')
  )
}

export class PrismaWorkflowFreezeRepository implements IWorkflowFreezeRepository {
  private getClient(tx?: unknown): any {
    return (tx as any) || db
  }

  async findActiveFreezes(
    entityType: string,
    entityId: string,
    tx?: unknown
  ): Promise<WorkflowFreezeRecord[]> {
    const client = this.getClient(tx)
    if (typeof client?.workflow_freeze?.findMany !== 'function') {
      return []
    }

    const variants = buildEntityTypeVariants(entityType)
    const rows = await client.workflow_freeze.findMany({
      where: {
        entity_type: variants.length > 1 ? { in: variants } : variants[0] ?? entityType,
        entity_id: entityId,
        status: 'ACTIVE',
      },
      orderBy: { created_ts: 'desc' },
    })

    return filterActiveRows(rows)
  }

  async findActiveFreezesBatch(
    entityType: string,
    entityIds: string[],
    tx?: unknown
  ): Promise<WorkflowFreezeRecord[]> {
    const uniqueIds = Array.from(new Set(entityIds.filter(Boolean)))
    if (uniqueIds.length === 0) return []

    const client = this.getClient(tx)
    if (typeof client?.workflow_freeze?.findMany !== 'function') {
      return []
    }

    const variants = buildEntityTypeVariants(entityType)
    const rows = await client.workflow_freeze.findMany({
      where: {
        entity_type: variants.length > 1 ? { in: variants } : variants[0] ?? entityType,
        entity_id: { in: uniqueIds },
        status: 'ACTIVE',
      },
      orderBy: { created_ts: 'desc' },
    })

    return filterActiveRows(rows)
  }

  async createFreeze(
    input: CreateWorkflowFreezeInput,
    tx?: unknown
  ): Promise<WorkflowFreezeRecord> {
    const client = this.getClient(tx)
    const canonicalEntityType = normalizeEntityTypeSafe(input.entityType)

    return client.workflow_freeze.create({
      data: {
        freeze_type: input.freezeType,
        entity_type: canonicalEntityType,
        entity_id: input.entityId,
        reason: input.reason,
        status: 'ACTIVE',
        created_ts: input.createdTs,
      },
    })
  }

  async clearFreeze(
    freezeId: string,
    clearedTs: bigint,
    clearedReason: string,
    tx?: unknown
  ): Promise<WorkflowFreezeRecord | null> {
    const client = this.getClient(tx)
    if (typeof client?.workflow_freeze?.update !== 'function') {
      return null
    }

    return client.workflow_freeze.update({
      where: { freeze_id: freezeId },
      data: {
        status: 'CLEARED',
        cleared_ts: clearedTs,
        cleared_reason: clearedReason,
      },
    })
  }
}
