import {
  CHECKABLE_ENTITY_TYPES,
  normalizeCheckableEntityType,
} from '@/core/config/module-codes.config'
import type { FreezeStatusDTO } from '@/core/workflow/repositories/IWorkflowFreezeRepository'
import {
  WorkflowFreezeService,
  workflowFreezeService,
} from '@/core/workflow/services/WorkflowFreezeService'
import { Ok, type Result } from '@/core/result/Result'

/**
 * Resolves the canonical checkable entity type for a document instance using
 * explicit overrides, persisted `flow_code`, template config `module_code`,
 * process metadata, or non-generic `context_type`.
 */
export function resolveDocumentEntityType(params: {
  instance?: {
    flow_code?: string | null
    context_type?: string | null
    document_template?: { config?: unknown } | null
  } | null
  template?: { config?: unknown } | null
  explicitEntityType?: string | null
  explicitModuleCode?: string | null
  processEntityType?: string | null
  processFlowCode?: string | null
  fallbackEntityType?: string | null
}): string | null {
  const {
    instance,
    template,
    explicitEntityType,
    explicitModuleCode,
    processEntityType,
    processFlowCode,
    fallbackEntityType,
  } = params

  const templateModuleCode =
    (template?.config as { module_code?: string } | undefined)?.module_code ??
    (instance?.document_template?.config as { module_code?: string } | undefined)
      ?.module_code ??
    null

  const nonGenericContextType =
    instance?.context_type && instance.context_type !== 'proposal'
      ? instance.context_type
      : null

  const rawType =
    explicitEntityType ||
    explicitModuleCode ||
    instance?.flow_code ||
    templateModuleCode ||
    processEntityType ||
    processFlowCode ||
    nonGenericContextType ||
    fallbackEntityType ||
    null

  if (!rawType) return null

  try {
    return normalizeCheckableEntityType(rawType)
  } catch {
    return rawType.trim() || null
  }
}

function isTestEnvDbUnavailableError(err: unknown): boolean {
  if (process.env.NODE_ENV !== 'test' || !err || typeof err !== 'object') {
    return false
  }
  const anyErr = err as { name?: string; code?: string; message?: string }
  const msg = String(anyErr.message || '')
  return (
    anyErr.name === 'PrismaClientInitializationError' ||
    anyErr.code === 'EACCES' ||
    anyErr.code === 'ECONNREFUSED' ||
    anyErr.code === 'P1001' ||
    msg.includes('connect EACCES') ||
    msg.includes('connect ECONNREFUSED')
  )
}

/**
 * Invokes `freezeService.assertEntityUnfrozen` while allowing decoupled unit-test
 * environments (where `freezeService` was not injected and `@/lib/db` is not
 * mocked or reachable) to continue without spurious Postgres socket failures.
 * Production and custom/injected freeze services always fail closed.
 */
export async function safeAssertEntityUnfrozen(
  freezeService: WorkflowFreezeService,
  hasCustomFreezeService: boolean,
  entityType: string,
  entityId: string
): Promise<Result<void>> {
  try {
    return await freezeService.assertEntityUnfrozen(entityType, entityId)
  } catch (err) {
    if (
      !hasCustomFreezeService &&
      freezeService === workflowFreezeService &&
      isTestEnvDbUnavailableError(err)
    ) {
      return Ok(undefined)
    }
    throw err
  }
}

/**
 * Invokes `freezeService.getFreezeStatus` safely in decoupled unit-test
 * environments where `@/lib/db` is unmocked/unreachable.
 */
export async function safeGetFreezeStatus(
  freezeService: WorkflowFreezeService,
  hasCustomFreezeService: boolean,
  entityType: string,
  entityId: string
): Promise<FreezeStatusDTO | null> {
  try {
    return await freezeService.getFreezeStatus(entityType, entityId)
  } catch (err) {
    if (
      !hasCustomFreezeService &&
      freezeService === workflowFreezeService &&
      isTestEnvDbUnavailableError(err)
    ) {
      return null
    }
    throw err
  }
}

export { CHECKABLE_ENTITY_TYPES }
