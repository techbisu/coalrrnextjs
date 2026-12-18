/**
 * src/core/workflow/repositories/IWorkflowFreezeRepository.ts
 *
 * Module-agnostic workflow freeze repository port and DTO contract
 * over `disbursement.workflow_freeze`.
 */

export interface FreezeStatusDTO {
  isFrozen: boolean
  freezeId: string | null
  freezeType: string | null
  reason: string | null
  createdAtTs: number | null
  expiresAtTs: number | null
  remainingSeconds: number
  totalWindowDays: number
  windowElapsed: boolean
}

export interface WorkflowFreezeRecord {
  freeze_id: string
  entity_type: string
  entity_id: string
  freeze_type: string
  reason: string
  status: string
  created_ts: bigint | number
  cleared_ts?: bigint | number | null
  cleared_reason?: string | null
}

export interface CreateWorkflowFreezeInput {
  entityType: string
  entityId: string
  freezeType: string
  reason: string
  createdTs: bigint
}

export interface IWorkflowFreezeRepository {
  findActiveFreezes(
    entityType: string,
    entityId: string,
    tx?: unknown
  ): Promise<WorkflowFreezeRecord[]>

  findActiveFreezesBatch(
    entityType: string,
    entityIds: string[],
    tx?: unknown
  ): Promise<WorkflowFreezeRecord[]>

  createFreeze(
    input: CreateWorkflowFreezeInput,
    tx?: unknown
  ): Promise<WorkflowFreezeRecord>

  clearFreeze(
    freezeId: string,
    clearedTs: bigint,
    clearedReason: string,
    tx?: unknown
  ): Promise<WorkflowFreezeRecord | null>
}
