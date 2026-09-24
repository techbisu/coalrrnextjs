/**
 * WorkflowMilestoneHook — dependency-inversion seam between the workflow core
 * and domain modules.
 *
 * Core's ManualMilestoneService must not import domain services (Clean
 * Architecture: dependencies point inward). Instead, each domain module
 * registers a hook for its entity_type at the composition boundary (API
 * routes / DI container). Core looks the hook up by entity_type and invokes
 * it without knowing the implementing module.
 *
 * Registration is idempotent (Map semantics) and safe to repeat per request.
 */
export interface WorkflowMilestoneHook {
  /** Auto-complete the workflow task matching this recorded milestone. */
  onMilestoneRecorded(entityId: string, milestoneCode: string, actorUserId: number): Promise<unknown>
}

const registry = new Map<string, WorkflowMilestoneHook>()

export function registerMilestoneHook(entityType: string, hook: WorkflowMilestoneHook): void {
  registry.set(entityType, hook)
}

export function getMilestoneHook(entityType: string): WorkflowMilestoneHook | undefined {
  return registry.get(entityType)
}

/** Test-only: clear all registrations. */
export function clearMilestoneHooks(): void {
  registry.clear()
}
