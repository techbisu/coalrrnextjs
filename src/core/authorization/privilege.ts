/**
 * Privilege predicate — the ONE definition of elevated privilege.
 *
 * Privilege = holding the wildcard permission (WILDCARD_PERMISSION).
 * There is deliberately NO role-name heuristic here: a role named
 * "Sub Administrator" grants nothing by its name, only by its grants.
 *
 * Pure and dependency-free so it is safe to import from client components,
 * server middleware, and core services alike.
 */
import { WILDCARD_PERMISSION } from '@/core/config/rbac.config'

export interface PrivilegeSubject {
  roles?: string[] | null
  permissions?: string[] | null
}

/**
 * True iff the subject holds the wildcard permission.
 *
 * Note: `roles` is accepted (and ignored) so call sites can pass a full auth
 * user; keeping the parameter documents that privilege is NEVER decided by
 * role name anywhere in the codebase.
 */
export function isPrivileged(subject: PrivilegeSubject | null | undefined): boolean {
  if (!subject) return false
  return (subject.permissions ?? []).includes(WILDCARD_PERMISSION)
}
